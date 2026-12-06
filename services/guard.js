// Numeric grounding for tutor replies. A number of 10 or more that appears in neither the
// published limits, the tool results, the student's message nor the score snapshot is an
// invention. The tutor gets one chance to rewrite; a reply that still invents is flagged.

function numbersIn(text) {
  return new Set(String(text || '').match(/\d+(?:\.\d+)?/g) || []);
}

function sourcesFrom(messages = []) {
  return messages.map((item) => String(item.content || '')).join('\n');
}

function ungroundedNumbers(reply, sources) {
  const allowed = numbersIn(sources);
  const claimed = [...numbersIn(String(reply || '').replace(/```[\s\S]*?```/g, ' '))];
  return claimed.filter((value) => Number(value) >= 10 && !allowed.has(value));
}

function correctionNote(bad) {
  return `Your draft states ${bad.join(', ')}, which appear in neither the published limits nor the tool results. Rewrite the answer using only published numbers. If a figure is not published, say that it is not published. Keep it short.`;
}

const { extractJson } = require('./jsonUtils');

const RULEISH = /\b(scale|band|score|scored|minutes?|words?|reported|out of|points?|average|averaged|rated|rating|half)\b/i;

// Reference-guided check. A model compares the reply to the published facts and must QUOTE each
// problem. A quote that is not in the reply is ignored, so a false alarm costs nothing.
async function contradictions({ client, reply, facts, timeoutMs }) {
  if (!RULEISH.test(reply)) return [];
  try {
    const result = await client.complete({
      messages: [
        { role: 'system', content: 'You fact-check a tutor reply against PUBLISHED FACTS. List only sentences in the reply that contradict the facts, or that state a scale, number, rule or conversion the facts do not contain. Quote each one exactly as written in the reply. Opinions, advice and writing tips are not claims. If there is none, return {"contradictions":[]}. Return only that JSON.' },
        { role: 'user', content: `PUBLISHED FACTS:\n${String(facts).slice(0, 9000)}\n\nREPLY:\n${reply}` },
      ],
      json: true,
      role: 'slm',
      timeoutMs,
      maxTokens: 500,
      temperature: 0,
    });
    const parsed = extractJson(result.text);
    const flat = reply.replace(/\s+/g, ' ').toLowerCase();
    return (Array.isArray(parsed?.contradictions) ? parsed.contradictions : [])
      .map((item) => String(typeof item === 'string' ? item : item?.quote || '').trim())
      .filter((quote) => quote.length > 8 && flat.includes(quote.replace(/\s+/g, ' ').toLowerCase()))
      .slice(0, 3);
  } catch (error) {
    return [];
  }
}

// The confusions that matter most, caught without a model. Each returns the offending sentences.
const TRAPS = [
  {
    exam: 'TOEFL',
    fix: 'Each TOEFL task is rated 0 to 5, and the Writing section is reported on a 1 to 6 band in half steps.',
    // The section is reported 1 to 6. Only a task is rated 0 to 5.
    test: (sentence) => /\b(section|overall|final|reported|report)\b/i.test(sentence) && /\b0\s*(to|-|–)\s*5\b/.test(sentence) && !/\btask\b/i.test(sentence) && !/1\s*(to|-|–)\s*6/.test(sentence),
  },
  {
    exam: 'TOEFL',
    fix: 'ETS does not publish how task ratings combine into the 1 to 6 band.',
    test: (sentence) => /\b(averag|mean of|rounded)/i.test(sentence) && /\b(tasks?|section|writing)\b/i.test(sentence),
  },
  {
    exam: 'PTE',
    fix: 'PTE trait scores are whole points on each trait, not half-bands.',
    test: (sentence) => /\bhalf[- ]?band/i.test(sentence) && !/\b(not|no|never|unlike|isn.t|aren.t)\b/i.test(sentence),
  },
];

function knownTraps(reply, mode) {
  const flat = String(reply || '').replace(/\s+/g, ' ').replace(/(\d)\.(\d)/g, '$1\u0001$2');
  const sentences = (flat.match(/[^.!?]+[.!?]+/g) || []).map((part) => part.replace(/\u0001/g, '.'));
  return sentences
    .map((sentence) => sentence.trim())
    .filter((sentence) => TRAPS.some((trap) => trap.exam === mode && trap.test(sentence)))
    .slice(0, 3);
}

// Last resort when a rewrite repeats the error: swap each offending sentence for the published fact.
function repairTraps(reply, mode) {
  const bad = knownTraps(reply, mode);
  if (!bad.length) return reply;
  const flat = String(reply || '').replace(/\s+/g, ' ');
  let out = flat;
  const used = new Set();
  bad.forEach((sentence) => {
    const trap = TRAPS.find((item) => item.exam === mode && item.test(sentence));
    if (!trap) return;
    out = out.replace(sentence, used.has(trap.fix) ? '' : trap.fix);
    used.add(trap.fix);
  });
  return out.replace(/\s{2,}/g, ' ').trim();
}

function claimNote(quotes) {
  return `A fact-check found these statements that the published limits and tool results do not support: ${quotes.map((quote) => `"${quote}"`).join('; ')}. Rewrite the answer without them, using only the published facts. If something is not published, say so. Keep it short.`;
}

module.exports = { repairTraps, knownTraps, claimNote, contradictions, correctionNote, numbersIn, sourcesFrom, ungroundedNumbers };
