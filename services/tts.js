// Fish Audio text-to-speech with a rotating key pool.
// The free s3-pro-free model is the default. A paid model only runs when FISH_AUDIO_TTS_MODEL
// is set on purpose. Keys are never logged.

const FISH_URL = 'https://api.fish.audio/v1/tts';
const DEFAULT_MODEL = 's3-pro-free';
const MAX_CHARS = 3000;
const CHUNK_CHARS = 420;
const TIMEOUT_MS = 30000;
const COOL_MS = { 429: 20000, 402: 6 * 3600000, 401: 3600000, 403: 3600000 };

const state = new Map();

function loadFishKeys(env = process.env) {
  const keys = [];
  for (let slot = 1; slot <= 9; slot += 1) {
    const value = String(env[`FISH_AUDIO_API_KEY_${slot}`] || '').trim();
    if (value && !keys.includes(value)) keys.push(value);
  }
  return keys;
}

function resetTts() {
  state.clear();
}

// Remove markup the voice should not read aloud.
function speakable(text) {
  return String(text || '')
    .replace(/<->[\s\S]*?<\/->/g, '')
    .replace(/<\+>([\s\S]*?)<\/\+>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*?([^*]+)\*\*?/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\[(\d+)\]/g, '')
    .replace(/https?:\/\/\S+/g, 'link')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitChunks(text, limit = CHUNK_CHARS) {
  const sentences = String(text).match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [];
  const chunks = [];
  let current = '';
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };
  sentences.forEach((sentence) => {
    if (sentence.length > limit) {
      push();
      const words = sentence.split(/\s+/);
      words.forEach((word) => {
        if ((current + ' ' + word).length > limit) push();
        current = `${current} ${word}`.trim();
      });
      push();
      return;
    }
    if ((current + sentence).length > limit) push();
    current += sentence;
  });
  push();
  return chunks;
}

function nextKey(keys, now = Date.now()) {
  const ready = keys
    .map((key, index) => ({ key, index, until: state.get(index)?.until || 0, used: state.get(index)?.used || 0 }))
    .filter((item) => item.until <= now);
  if (!ready.length) return null;
  ready.sort((left, right) => left.used - right.used || left.index - right.index);
  return ready[0];
}

function bump(index, patch) {
  const current = state.get(index) || { used: 0, until: 0 };
  state.set(index, { ...current, ...patch });
}

async function fishCall(apiKey, text, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || TIMEOUT_MS);
  try {
    const body = {
      text,
      format: 'mp3',
      mp3_bitrate: 128,
      latency: 'balanced',
      normalize: true,
    };
    if (options.voice) body.reference_id = options.voice;
    if (options.speed && options.speed !== 1) body.prosody = { speed: options.speed, volume: 0 };
    const response = await (options.fetchImpl || fetch)(FISH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        model: options.model,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const error = new Error(`Fish Audio returned ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return Buffer.from(await response.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

async function speakChunk(keys, text, options) {
  let lastStatus = 'none';
  for (let attempt = 0; attempt < Math.min(keys.length, 4); attempt += 1) {
    const pick = nextKey(keys);
    if (!pick) break;
    bump(pick.index, { used: pick.used + 1 });
    try {
      const audio = await fishCall(pick.key, text, options);
      if (!audio.length) throw Object.assign(new Error('Empty audio'), { status: 502 });
      return audio;
    } catch (error) {
      const status = error.status || (error.name === 'AbortError' ? 408 : 0);
      lastStatus = status || 'transport';
      if (status === 400 || status === 422) break;
      bump(pick.index, { until: Date.now() + (COOL_MS[status] || 10000) });
    }
  }
  const error = new Error(`Speech is unavailable right now (${lastStatus}).`);
  error.code = 'tts_unavailable';
  throw error;
}

async function synthesize(input, options = {}) {
  const keys = options.keys || loadFishKeys();
  if (!keys.length) {
    const error = new Error('Fish Audio keys are missing.');
    error.code = 'tts_unconfigured';
    throw error;
  }
  const text = speakable(input).slice(0, MAX_CHARS);
  if (text.length < 2) {
    const error = new Error('There is nothing to read aloud.');
    error.code = 'tts_empty';
    throw error;
  }
  const model = options.model || process.env.FISH_AUDIO_TTS_MODEL || DEFAULT_MODEL;
  const chunks = splitChunks(text);
  const parts = [];
  const deadline = Date.now() + (options.budgetMs || 60000);
  // A short sequential run keeps each key under its pace and preserves sentence order.
  for (const chunk of chunks) {
    if (Date.now() > deadline) throw Object.assign(new Error('Speech took too long.'), { code: 'tts_unavailable' });
    parts.push(await speakChunk(keys, chunk, { ...options, model }));
  }
  return { audio: Buffer.concat(parts), chunks: chunks.length, chars: text.length, model };
}

module.exports = {
  CHUNK_CHARS,
  DEFAULT_MODEL,
  MAX_CHARS,
  loadFishKeys,
  resetTts,
  speakable,
  splitChunks,
  synthesize,
};
