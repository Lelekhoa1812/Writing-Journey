// Live trial of the picture pipeline: generation, search, fetch, vision validation.
// Costs real NIM and provider calls, so it is not part of npm test.
// Run: DOTENV_CONFIG_PATH=/path/to/.env node -r dotenv/config eval/images.js
// Results go to eval/results/ (git-ignored).

const fs = require('fs');
const path = require('path');
const topics = require('../services/topics');
const { generateQuestion } = require('../services/orchestrator');

const OUT_DIR = path.join(__dirname, 'results');

const SCENE_SET_2 = [
  'a supermarket checkout with a cashier',
  'a hotel lobby with suitcases on a trolley',
  'a construction site with workers in helmets',
  'a primary school classroom during a lesson',
  'a dentist waiting room with magazines',
  'a post office counter with parcels',
  'a bus station ticket office',
  'a warehouse loading dock with pallets',
  'a gym with weights and a trainer',
  'a car repair garage with a mechanic',
  'a museum gallery with visitors looking at paintings',
  'a beach with umbrellas and families',
  'a laundry room with washing machines',
  'a pharmacy counter with a pharmacist',
  'a tram stop in a busy city street',
  'an office kitchen at lunchtime',
  'a parking lot with a delivery van',
  'a cinema foyer with a ticket queue',
  'a farm field at harvest time',
  'a restaurant terrace at night',
];

const mean = (values) => (values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0);
const pct = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : 'n/a');

function summarise(events, items) {
  const providers = [...new Set(events.filter((event) => event.provider).map((event) => event.provider))];
  const perProvider = providers.map((name) => {
    const searches = events.filter((event) => event.stage === 'search' && event.provider === name);
    const searchHits = searches.filter((event) => event.ok && event.count > 0);
    const fetches = events.filter((event) => event.stage === 'fetch' && event.provider === name);
    const validations = events.filter((event) => event.stage === 'validate' && event.provider === name);
    const accepted = validations.filter((event) => event.ok);
    return {
      provider: name,
      searches: searches.length,
      searchSuccess: pct(searchHits.length, searches.length),
      candidatesReturned: searches.reduce((sum, event) => sum + (event.count || 0), 0),
      meanSearchMs: mean(searches.filter((event) => event.ok).map((event) => event.ms)),
      downloads: fetches.length,
      downloadOk: pct(fetches.filter((event) => event.ok).length, fetches.length),
      validated: validations.length,
      validationPass: pct(accepted.length, validations.length),
      accepted: accepted.length,
      meanValidateMs: mean(validations.map((event) => event.ms)),
    };
  });
  const found = items.filter((item) => item.imageFound);
  const latencies = items.map((item) => item.ms);
  // Every rejected candidate counted once by its code (fetch:http_429, validate:logo, ...).
  const rejectionsByCode = {};
  events.filter((event) => !event.ok && event.code && event.stage !== 'search').forEach((event) => {
    event.code.split(',').forEach((code) => { rejectionsByCode[code] = (rejectionsByCode[code] || 0) + 1; });
  });
  return {
    rejectionsByCode: Object.fromEntries(Object.entries(rejectionsByCode).sort((a, b) => b[1] - a[1])),
    items: items.length,
    imagesFound: found.length,
    imageSuccess: pct(found.length, items.length),
    fallbacks: items.length - found.length,
    fallbackRate: pct(items.length - found.length, items.length),
    meanItemMs: mean(latencies),
    perProvider,
  };
}

async function main() {
  // Set 1 is the 20 runs from SCENES (18 scenes and two variants). Set 2 is a separate list of 20 scenes,
  // written after the pipeline was tuned, to check that the tuning does not only fit SCENES.
  const scenes = topics.LISTS.scene;
  const set1 = [...scenes, `${scenes[0]} with customers`, `${scenes[1]} with staff`].slice(0, 20);
  const set2 = SCENE_SET_2;
  const queries = process.env.WJ_TRIAL_SET === '2' ? set2 : set1;
  const events = [];
  const items = [];

  for (const [index, scene] of queries.entries()) {
    const started = Date.now();
    const before = events.length;
    const row = { index: index + 1, scene, imageFound: false, provider: '', title: '', licence: '', alt: '', reason: '', ms: 0, error: '' };
    try {
      const item = await generateQuestion({ mode: 'TOEIC', part: '1', topic: scene }, {
        onImageEvent: (event) => events.push({ ...event, scene }),
      });
      row.imageFound = Boolean(item.stimulus?.image);
      row.reason = item.verified?.image?.reason || '';
      if (row.imageFound) {
        const image = item.stimulus.image;
        row.provider = image.provider;
        row.licence = image.licence;
        row.alt = image.alt;
        const accepted = events.slice(before).filter((event) => event.stage === 'validate' && event.ok).pop();
        row.title = accepted?.title || '';
      }
    } catch (error) {
      row.error = error.message;
    }
    row.ms = Date.now() - started;
    items.push(row);
    console.log(`[${row.index}/${queries.length}] ${row.imageFound ? `OK ${row.provider}: ${row.title} (${row.licence})` : `fallback: ${row.error || row.reason}`}`);
  }

  const summary = summarise(events, items);
  // Per-key request and 429 counts for the Pixabay pool. Counts only, never the keys.
  summary.pixabayKeys = require('../services/pixabayPool').sharedPixabayPool()?.stats() || null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `images-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify({ summary, items, events }, null, 2));

  console.log('\nSummary');
  console.log(JSON.stringify({ items: summary.items, imagesFound: summary.imagesFound, imageSuccess: summary.imageSuccess, fallbackRate: summary.fallbackRate, meanItemMs: summary.meanItemMs, rejectionsByCode: summary.rejectionsByCode }, null, 2));
  console.table(summary.perProvider);
  console.log('Sample of chosen pictures');
  items.filter((item) => item.imageFound).slice(0, 10).forEach((item) => console.log(`- "${item.scene}" -> ${item.provider}: ${item.title} | ${item.licence}`));
  console.log(`Full results: ${file}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
