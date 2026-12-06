const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_CHARS, loadFishKeys, resetTts, speakable, splitChunks, synthesize } = require('../services/tts');

test.beforeEach(() => resetTts());

function audio(bytes) {
  return { ok: true, status: 200, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
}

test('loadFishKeys reads slots 1 to 9 and drops blanks and duplicates', () => {
  const keys = loadFishKeys({ FISH_AUDIO_API_KEY_1: 'a', FISH_AUDIO_API_KEY_2: ' ', FISH_AUDIO_API_KEY_3: 'a', FISH_AUDIO_API_KEY_9: 'z' });
  assert.deepEqual(keys, ['a', 'z']);
});

test('speakable removes markup, code, links and citations', () => {
  const text = speakable('## Title\n**Bold** `code` [1] see https://example.com <+>fast</+> <->hidden</-> end');
  assert.doesNotMatch(text, /[#*`<>]|\[1\]|https/);
  assert.match(text, /Bold/);
  assert.match(text, /fast/);
  assert.doesNotMatch(text, /hidden/);
});

test('splitChunks keeps every chunk under the limit and loses no words', () => {
  const text = Array.from({ length: 80 }, (_, i) => `Sentence number ${i} ends here.`).join(' ');
  const chunks = splitChunks(text);
  assert.ok(chunks.length > 1);
  chunks.forEach((chunk) => assert.ok(chunk.length <= 520));
  assert.equal(chunks.join(' ').replace(/\s+/g, ' ').trim(), text);
});

test('synthesize joins chunk audio in order and sends the free model', async () => {
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, auth: init.headers.Authorization, model: init.headers.model, text: JSON.parse(init.body).text });
    return audio([sent.length]);
  };
  const text = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} ends here.`).join(' ');
  const result = await synthesize(text, { keys: ['k1', 'k2'], fetchImpl });
  assert.equal(result.audio.length, result.chunks);
  assert.deepEqual([...result.audio], sent.map((_, i) => i + 1));
  assert.equal(sent[0].model, 's3-pro-free');
  assert.match(sent[0].auth, /^Bearer k/);
});

test('a 429 rotates to the next key', async () => {
  const used = [];
  const fetchImpl = async (url, init) => {
    used.push(init.headers.Authorization);
    return used.length === 1 ? { ok: false, status: 429 } : audio([1, 2, 3]);
  };
  const result = await synthesize('Hello there, this is a test.', { keys: ['k1', 'k2'], fetchImpl });
  assert.equal(result.audio.length, 3);
  assert.deepEqual(used, ['Bearer k1', 'Bearer k2']);
});

test('missing keys, empty text and total failure raise coded errors', async () => {
  await assert.rejects(() => synthesize('Hello', { keys: [] }), { code: 'tts_unconfigured' });
  await assert.rejects(() => synthesize('   ', { keys: ['k'] }), { code: 'tts_empty' });
  await assert.rejects(() => synthesize('Hello world.', { keys: ['k'], fetchImpl: async () => ({ ok: false, status: 500 }) }), { code: 'tts_unavailable' });
});

test('input over the limit is cut, not rejected', async () => {
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push(JSON.parse(init.body).text); return audio([1]); };
  const result = await synthesize('word '.repeat(2000), { keys: ['k'], fetchImpl });
  assert.ok(result.chars <= MAX_CHARS);
  assert.ok(sent.join(' ').length <= MAX_CHARS + sent.length);
});
