// Live check of the picture validator's dark and monochrome rejection, on saved sample photos.
// Costs real NIM vision calls, so it is not part of npm test.
// Run: node -r dotenv/config eval/picture_quality.js <dir-with-item-json-and-pN.jpg>
// Labels: a photo is "dark" when a person judged it mostly dark or black and white. Those labels come from a
// hand review of the 12-item live sample (items 2, 4, 6, 12). Results go to eval/results/ (git-ignored).

const fs = require('fs');
const path = require('path');
const { getNimPool } = require('../services/nimClient');
const { runJsonAgent } = require('../services/azureClient');
const images = require('../services/images');

const DARK_LABELS = new Set([2, 4, 6, 12]);
const OUT = path.join(__dirname, 'results', 'picture_quality.json');

function dataUriFor(buffer) {
  const isWebp = buffer.slice(0, 4).toString() === 'RIFF' && buffer.slice(8, 12).toString() === 'WEBP';
  const type = isWebp ? 'image/webp' : 'image/jpeg';
  return `data:${type};base64,${buffer.toString('base64')}`;
}

async function judge(dir, index, client) {
  const item = JSON.parse(fs.readFileSync(path.join(dir, `item${index}.json`), 'utf8'));
  const scene = item.stimulus.scene;
  const keywords = item.stimulus.keywords;
  const buffer = fs.readFileSync(path.join(dir, `p${index}.jpg`));
  const prompt = images.buildValidatorPrompt({ scene, keywords });
  const verdict = await runJsonAgent({
    client,
    model: 'llm',
    name: prompt.name,
    system: prompt.system,
    user: prompt.user,
    images: [dataUriFor(buffer)],
    validate: (raw) => raw,
    fallback: null,
    timeoutMs: 90000,
    maxTokens: 700,
    temperature: 0,
    maxRetries: 2,
  });
  const decision = images.normaliseValidation(verdict.data, keywords);
  return {
    item: index,
    scene: scene.slice(0, 60),
    labelDark: DARK_LABELS.has(index),
    dark: verdict.data?.dark === true,
    monochrome: verdict.data?.monochrome === true,
    accept: decision.accept,
    failed: decision.failed,
  };
}

async function main() {
  const dir = process.argv[2];
  if (!dir) throw new Error('Pass the directory that holds item1.json and p1.jpg to p12.jpg.');
  const client = getNimPool();
  const rows = [];
  for (let index = 1; index <= 12; index += 1) {
    rows.push(await judge(dir, index, client));
    const row = rows[rows.length - 1];
    console.log(`item ${String(index).padStart(2)} label=${row.labelDark ? 'dark ' : 'bright'} flagged dark=${row.dark} mono=${row.monochrome} accept=${row.accept}`);
  }
  const darkRows = rows.filter((row) => row.labelDark);
  const brightRows = rows.filter((row) => !row.labelDark);
  const summary = {
    darkRejected: darkRows.filter((row) => !row.accept).length,
    darkTotal: darkRows.length,
    brightRejected: brightRows.filter((row) => !row.accept).length,
    brightTotal: brightRows.length,
    brightAccepted: brightRows.filter((row) => row.accept).length,
  };
  console.log(JSON.stringify(summary));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), summary, rows }, null, 2));
}

main().catch((error) => {
  console.error('picture_quality failed:', error.message);
  process.exit(1);
});
