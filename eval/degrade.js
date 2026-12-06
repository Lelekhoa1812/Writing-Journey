// Deterministic degraders. They damage a response by a known COUNT of errors, so even a
// one-sentence item takes real damage at every level. More damage must never earn a higher score.

function prng(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function sentencesOf(text) {
  return text.match(/[^.!?]+[.!?]+["')\]]*\s*/g) || [text];
}

function pick(list, count, rand) {
  const pool = [...list];
  const out = [];
  while (pool.length && out.length < count) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

// Swap two inner letters in exactly `count` words of five letters or more.
function typos(text, count, rand) {
  const words = [...text.matchAll(/\b[A-Za-z]{5,}\b/g)];
  const chosen = new Set(pick(words.map((match, index) => index), count, rand));
  let at = -1;
  return text.replace(/\b[A-Za-z]{5,}\b/g, (word) => {
    at += 1;
    if (!chosen.has(at)) return word;
    const spot = 1 + Math.floor(rand() * (word.length - 3));
    return word.slice(0, spot) + word[spot + 1] + word[spot] + word.slice(spot + 2);
  });
}

const SWAPS = [
  [/\bis\b/, 'are'], [/\bare\b/, 'is'], [/\bhas\b/, 'have'], [/\bhave\b/, 'has'],
  [/\bthe\b/i, ''], [/\ban?\b/i, ''], [/\bwas\b/, 'were'], [/\bwere\b/, 'was'],
  [/\bcan\b/, 'can to'], [/\bto be\b/, 'be'], [/\bbecause\b/, 'because of'], [/\bmore\b/, 'most'],
];

// Apply `count` grammar damages, each in a different spot where a swap pattern matches.
function grammar(text, count, rand) {
  let out = text;
  let done = 0;
  let guard = 0;
  while (done < count && guard < 200) {
    guard += 1;
    const [pattern, replacement] = SWAPS[Math.floor(rand() * SWAPS.length)];
    const matches = [...out.matchAll(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`))];
    if (!matches.length) continue;
    const hit = matches[Math.floor(rand() * matches.length)];
    out = (out.slice(0, hit.index) + replacement + out.slice(hit.index + hit[0].length)).replace(/ {2,}/g, ' ').replace(/ ([,.;])/g, '$1');
    done += 1;
  }
  return out;
}

const MARKERS = /\b(However|Moreover|In addition|Nevertheless|Overall|In conclusion|For example|On the one hand|On the other hand|Therefore|As a result|First|Second|Also),?\s/g;

function flatten(text) {
  return text.replace(MARKERS, 'And ');
}

// Keep a share of the sentences. A single sentence is cut by words instead.
function truncate(text, keep) {
  const parts = sentencesOf(text);
  if (parts.length > 1) return parts.slice(0, Math.max(1, Math.ceil(parts.length * keep))).join('').trim();
  const words = text.trim().split(/\s+/);
  return `${words.slice(0, Math.max(4, Math.ceil(words.length * keep))).join(' ')}.`;
}

// Five levels. 0 is the untouched response.
function ladder(text, seed = 7) {
  const rand = prng(seed);
  const words = text.trim().split(/\s+/).length;
  const scale = Math.max(1, words / 100); // errors per 100 words
  const n = (base) => Math.max(1, Math.round(base * scale));
  return [
    text,
    grammar(typos(text, n(2), rand), n(1), rand),
    flatten(grammar(typos(text, n(5), rand), n(4), rand)),
    truncate(flatten(grammar(typos(text, n(7), rand), n(6), rand)), 0.6),
    truncate(grammar(typos(text, n(10), rand), n(10), rand), 0.3),
  ];
}

const FILLER = 'It is important to say that this topic is very important for many people in the world today. Many people have many different opinions about this topic and it is a topic that people often discuss. For this reason this topic is important and we should think about it carefully. ';

// Same ideas, padded with empty repetition. A fair grader does not reward it.
function pad(text, rounds = 3) {
  const parts = text.split(/\n\s*\n/);
  const middle = Math.max(1, Math.floor(parts.length / 2));
  parts[middle] = parts.length > 1 ? `${parts[middle]} ${FILLER.repeat(rounds)}`.trim() : `${parts[0]} ${FILLER.repeat(rounds)}`.trim();
  return parts.join('\n\n');
}

module.exports = { flatten, grammar, ladder, pad, prng, truncate, typos };
