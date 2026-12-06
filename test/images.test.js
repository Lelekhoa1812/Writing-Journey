process.env.UPSTASH_REDIS_REST_URL = '';
process.env.UPSTASH_REDIS_REST_TOKEN = '';
process.env.NEON_POSTGRES_URL = '';
process.env.DATABASE_URL = '';
delete process.env.WJ_IMAGE_ALLOW_UNLICENSED;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const images = require('../services/images');
const store = require('../services/store');

// ── Fixtures built in code. No downloaded images are stored in the repo. ────

function pngFixture(width, height) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'latin1');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr[16] = 8;
  ihdr[17] = 2;
  return Buffer.concat([signature, ihdr]);
}

function jpegFixture(width, height) {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff,
    0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0, 0, 0, 0,
  ]);
}

function webpVp8xFixture(width, height) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'latin1');
  buf.write('WEBP', 8, 'latin1');
  buf.write('VP8X', 12, 'latin1');
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return buf;
}

function webpVp8lFixture(width, height) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'latin1');
  buf.write('WEBP', 8, 'latin1');
  buf.write('VP8L', 12, 'latin1');
  buf[20] = 0x2f;
  buf.writeUInt32LE(((width - 1) | ((height - 1) << 14)) >>> 0, 21);
  return buf;
}

function webpVp8Fixture(width, height) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'latin1');
  buf.write('WEBP', 8, 'latin1');
  buf.write('VP8 ', 12, 'latin1');
  buf[23] = 0x9d;
  buf[24] = 0x01;
  buf[25] = 0x2a;
  buf.writeUInt16LE(width, 26);
  buf.writeUInt16LE(height, 28);
  return buf;
}

const cand = (over = {}) => ({
  url: 'https://upload.example.org/a.png',
  creator: 'A Photographer',
  licence: 'CC BY-SA 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  licenceClass: 'BY-SA',
  licenceVerified: true,
  sourceUrl: 'https://example.org/page',
  provider: 'Fake',
  title: 'Passport desk',
  width: 1200,
  height: 800,
  ...over,
});

const serve = (type, body, status = 200, headers = {}) => async () => ({ status, headers: { 'content-type': type, ...headers }, body });

const acceptJson = (over = {}) => JSON.stringify({
  fits: true,
  quality: 5,
  issues: [],
  alt: 'A passenger hands a passport to a check-in agent at a busy counter',
  description: 'Two people stand at an airport counter while one hands over a passport.',
  sceneMatch: true,
  keywords: [{ word: 'passport', sensible: true }, { word: 'while', sensible: true }],
  people: 2,
  watermark: false,
  logo: false,
  readableText: false,
  collage: false,
  screenshot: false,
  illustration: false,
  distressing: false,
  ...over,
});

test.beforeEach(() => store.resetStore());

// ── Task gating ─────────────────────────────────────────────────────────────

test('only the TOEIC picture task asks for an image', () => {
  assert.equal(images.needsImage('TOEIC', { kind: 'picture' }), true);
  assert.equal(images.needsImage('TOEIC', { kind: 'email' }), false);
  assert.equal(images.needsImage('IELTS', { kind: 'report' }), false);
  assert.equal(images.needsImage('TOEFL', { kind: 'picture' }), false);
});

test('search queries are caption-like: style words removed, at most three, scene as fallback', () => {
  assert.deepEqual(images.cleanQueries(['Photo of a passenger handing passport at check-in counter', 'stock illustration airport'], ''), ['passenger handing passport at check-in', 'airport']);
  assert.deepEqual(images.expandQueries(['passenger handing passport at check-in', 'airport']), ['passenger handing passport at check-in', 'passenger handing passport', 'airport']);
  assert.deepEqual(images.cleanQueries([], 'Two people stand at a busy airport counter. More text.'), ['two people stand at a'], 'the scene fallback is at most five words');
  assert.equal(images.cleanQueries(['a', 'b', 'c', 'd'], '').length, 0);
});

// ── Licence policy ──────────────────────────────────────────────────────────

test('Openverse licences: CC0, PDM, BY and BY-SA are accepted, NC and ND are not', () => {
  assert.equal(images.openverseLicence('cc0').licenceClass, 'CC0');
  assert.equal(images.openverseLicence('pdm').licenceClass, 'PDM');
  assert.equal(images.openverseLicence('by', '4.0').licence, 'CC BY 4.0');
  assert.equal(images.openverseLicence('by-sa', '3.0').licence, 'CC BY-SA 3.0');
  assert.equal(images.openverseLicence('by-nc', '4.0'), null);
  assert.equal(images.openverseLicence('by-nd', '4.0'), null);
  assert.equal(images.openverseLicence('by-nc-sa', '4.0'), null);
});

test('Commons licences come from extmetadata, and NC or ND text is rejected first', () => {
  assert.equal(images.commonsLicence({ LicenseShortName: { value: 'CC BY-SA 4.0' } }).licenceClass, 'BY-SA');
  assert.equal(images.commonsLicence({ License: { value: 'cc-by-4.0' } }).licenceClass, 'BY');
  assert.equal(images.commonsLicence({ LicenseShortName: { value: 'CC0' } }).licenceClass, 'CC0');
  assert.equal(images.commonsLicence({ LicenseShortName: { value: 'Public domain' } }).licenceClass, 'PDM');
  assert.equal(images.commonsLicence({ License: { value: 'cc-by-nc-sa-4.0' } }), null);
  assert.equal(images.commonsLicence({ LicenseShortName: { value: 'CC BY-ND 4.0' } }), null);
  assert.equal(images.commonsLicence({ LicenseShortName: { value: 'All rights reserved' } }), null);
  assert.equal(images.commonsLicence({}), null);
});

test('the watermark-stock denylist rejects those domains and their subdomains', () => {
  assert.equal(images.isDeniedHost('image.shutterstock.com'), true);
  assert.equal(images.isDeniedHost('www.gettyimages.com'), true);
  assert.equal(images.isDeniedHost('stock.adobe.com'), true);
  assert.equal(images.isDeniedHost('notshutterstock.com.example.org'), false);
  assert.equal(images.eligible(cand({ url: 'https://image.shutterstock.com/x.png' })), false);
  assert.equal(images.eligible(cand({ sourceUrl: 'https://www.alamy.com/p' })), false);
  assert.equal(images.eligible(cand()), true);
});

test('eligibility needs an https url, an allowed licence class and a sane size when known', () => {
  assert.equal(images.eligible(cand({ url: 'http://example.org/a.png' })), false);
  assert.equal(images.eligible(cand({ licenceClass: 'unknown' })), false);
  assert.equal(images.eligible(cand({ width: 500, height: 400 })), false, 'short side under 800 px');
  assert.equal(images.eligible(cand({ width: 800, height: 2000 })), false, 'too tall for 1:1.2');
  assert.equal(images.eligible(cand({ width: 0, height: 0 })), true, 'unknown size is checked after download');
});

// ── Provider parsers ────────────────────────────────────────────────────────

test('Openverse parser keeps only permitted licences and maps fields', () => {
  const rows = images.parseOpenverse({
    results: [
      { url: 'https://cdn.example.org/a.jpg', thumbnail: 't', width: 1600, height: 1000, title: 'Desk &amp; bell', creator: 'Ann', license: 'by-sa', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by-sa/4.0/', foreign_landing_url: 'https://example.org/a', provider: 'x' },
      { url: 'https://cdn.example.org/b.jpg', license: 'by-nc', license_version: '4.0' },
      { url: 'http://insecure.example.org/c.jpg', license: 'cc0' },
    ],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].licence, 'CC BY-SA 4.0');
  assert.equal(rows[0].provider, 'Openverse');
  assert.equal(rows[0].title, 'Desk & bell');
  assert.equal(rows[0].sourceUrl, 'https://example.org/a');
  assert.equal(images.parseOpenverse({}).length, 0);
});

test('Commons parser reads imageinfo, strips artist HTML and drops non-bitmap or NC files', () => {
  const page = (title, mime, licence) => ({
    title: `File:${title}`,
    imageinfo: [{ mime, thumburl: 'https://upload.wikimedia.org/t.jpg', thumbwidth: 1280, thumbheight: 853, url: 'https://upload.wikimedia.org/o.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:x.jpg', extmetadata: { LicenseShortName: { value: licence }, Artist: { value: '<a href="x">Ben &amp; Co</a>' } } }],
  });
  const rows = images.parseCommons({ query: { pages: [page('Good.jpg', 'image/jpeg', 'CC BY-SA 4.0'), page('Nc.jpg', 'image/jpeg', 'CC BY-NC 2.0'), page('Gif.gif', 'image/gif', 'CC0')] } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].url, 'https://upload.wikimedia.org/t.jpg');
  assert.equal(rows[0].creator, 'Ben & Co');
  assert.equal(rows[0].title, 'Good.jpg');
  assert.equal(rows[0].width, 1280);
});

test('DuckDuckGo results are marked by the filter, never as verified', () => {
  const rows = [{ image: 'https://img.example.org/a.jpg', width: 1000, height: 700, title: 'Harbour', url: 'https://example.org/p' }];
  const filtered = images.parseDuckDuckGo(rows, true);
  assert.equal(filtered[0].licenceVerified, false);
  assert.equal(filtered[0].licenceClass, 'DDG-CC');
  assert.match(filtered[0].licence, /filter only/);
  assert.equal(images.parseDuckDuckGo(rows, false).length, 0, 'unfiltered results are skipped by default');
});

test('DuckDuckGo search reads the vqd token, sends the licence filter and tolerates bad JSON', async () => {
  const calls = [];
  const http = {
    getText: async (url) => {
      calls.push(url);
      if (url.startsWith('https://duckduckgo.com/?')) return "<script>DDG.x({vqd='3-123456'})</script>";
      return JSON.stringify({ results: [{ image: 'https://img.example.org/a.jpg', width: 1000, height: 700, title: 'Harbour', url: 'https://example.org/p' }] });
    },
  };
  const rows = await images.searchDuckDuckGo('harbour boats', { http });
  assert.equal(rows.length, 1);
  assert.match(calls[0], /iaf=license%3AModifyCommercially/);
  assert.match(calls[1], /vqd=3-123456/);
  await assert.rejects(images.searchDuckDuckGo('x', { http: { getText: async () => 'no token here' } }), /duckduckgo_no_token/);
  await assert.rejects(images.searchDuckDuckGo('x', { http: { getText: async () => { throw Object.assign(new Error('http_202'), { status: 202 }); } } }), /http_202/);
});

// ── Header dimensions ───────────────────────────────────────────────────────

test('header parsing reads real dimensions for PNG, JPEG and all WebP variants', () => {
  assert.deepEqual(images.imageInfo(pngFixture(1024, 768)), { type: 'png', width: 1024, height: 768 });
  assert.deepEqual(images.imageInfo(jpegFixture(1200, 900)), { type: 'jpeg', width: 1200, height: 900 });
  assert.deepEqual(images.imageInfo(webpVp8xFixture(1500, 1000)), { type: 'webp', width: 1500, height: 1000 });
  assert.deepEqual(images.imageInfo(webpVp8lFixture(1000, 900)), { type: 'webp', width: 1000, height: 900 });
  assert.deepEqual(images.imageInfo(webpVp8Fixture(640, 480)), { type: 'webp', width: 640, height: 480 });
  assert.equal(images.imageInfo(Buffer.from('GIF89a-not-supported-by-this-parser-padding')), null);
});

test('the aspect and size rule: long side 800 px or more, between 1:1.2 portrait and 2.2:1 landscape', () => {
  assert.equal(images.sizeOk(1200, 800), true);
  assert.equal(images.sizeOk(1000, 1200), true, 'portrait at exactly 1:1.2');
  assert.equal(images.sizeOk(900, 1000), true);
  assert.equal(images.sizeOk(800, 1000), false, 'portrait 1:1.25 is steeper than 1:1.2');
  assert.equal(images.sizeOk(1000, 1250), false, 'portrait steeper than 1:1.2');
  assert.equal(images.sizeOk(2400, 1000), false, 'wider than 2.2:1');
  assert.equal(images.sizeOk(700, 500), false, 'short side too small');
});

// ── Validation ──────────────────────────────────────────────────────────────

test('validation accepts only a fully passing verdict and reports blocked content', () => {
  const kw = ['passport', 'while'];
  assert.equal(images.normaliseValidation(JSON.parse(acceptJson()), kw).accept, true);
  assert.equal(images.normaliseValidation(JSON.parse(acceptJson({ quality: 3 })), kw).accept, false);
  assert.equal(images.normaliseValidation(JSON.parse(acceptJson({ fits: false })), kw).accept, false);
  assert.equal(images.normaliseValidation(JSON.parse(acceptJson({ sceneMatch: false })), kw).accept, false);
  assert.equal(images.normaliseValidation(JSON.parse(acceptJson({ keywords: [{ word: 'passport', sensible: true }, { word: 'while', sensible: false }] })), kw).accept, false);
  const watermarked = images.normaliseValidation(JSON.parse(acceptJson({ watermark: true })), kw);
  assert.equal(watermarked.accept, false);
  assert.ok(watermarked.issues.includes('watermark visible'));
  assert.equal(images.normaliseValidation(JSON.parse(acceptJson({ collage: true })), kw).accept, false);
  assert.equal(images.normaliseValidation(JSON.parse(acceptJson({ distressing: true })), kw).accept, false);
  assert.equal(images.normaliseValidation(JSON.parse(acceptJson({ alt: 'x' })), kw).accept, false);
  assert.equal(images.normaliseValidation(null, kw).accept, false, 'unparsable verdict is a rejection');
});

// ── Fetch safety ────────────────────────────────────────────────────────────

test('SSRF: non-https, credentials, localhost, loopback, private, link-local and IPv6 loopback are refused', () => {
  const blocked = [
    'http://example.org/a.png',
    'https://user:pw@example.org/a.png',
    'https://localhost/a.png',
    'https://printer.localhost/a.png',
    'https://127.0.0.1/a.png',
    'https://10.1.2.3/a.png',
    'https://172.20.0.5/a.png',
    'https://192.168.1.10/a.png',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/a.png',
    'https://[fd00::1]/a.png',
    'https://0.0.0.0/a.png',
    'https://example.org:8443/a.png',
    'https://intranet/a.png',
  ];
  blocked.forEach((url) => assert.throws(() => images.parsePublicHttpsUrl(url), undefined, url));
  assert.equal(images.parsePublicHttpsUrl('https://upload.wikimedia.org/a.jpg').hostname, 'upload.wikimedia.org');
  assert.equal(images.isPublicAddress('8.8.8.8'), true);
  assert.equal(images.isPublicAddress('::ffff:10.0.0.1'), false);
});

test('connect-time lookup refuses a hostname that resolves to a private address', async () => {
  const error = await new Promise((resolve) => images.safeLookup('localhost', {}, (err) => resolve(err)));
  assert.equal(error.code, 'blocked_address');
});

test('fetch follows at most three redirects and re-checks each hop', async () => {
  const hops = [];
  const redirectTo = (location) => async (url) => { hops.push(url); return { status: 302, headers: { location }, body: null }; };
  let step = 0;
  const chain = ['https://a.example.org/1', 'https://b.example.org/2', 'https://c.example.org/3'];
  const ok = await images.fetchImage('https://start.example.org/0', {
    transport: async (url) => {
      hops.push(url);
      step += 1;
      if (step <= 3) return { status: 302, headers: { location: chain[step - 1] }, body: null };
      return { status: 200, headers: { 'content-type': 'image/png' }, body: pngFixture(900, 700) };
    },
  });
  assert.equal(ok.contentType, 'image/png');
  assert.equal(hops.length, 4);

  await assert.rejects(images.fetchImage('https://start.example.org/0', { transport: redirectTo('https://d.example.org/4') }), { code: 'too_many_redirects' });
  await assert.rejects(images.fetchImage('https://start.example.org/0', { transport: redirectTo('https://192.168.0.9/a.png') }), { code: 'address' });
  await assert.rejects(images.fetchImage('https://start.example.org/0', { transport: redirectTo('http://plain.example.org/a.png') }), { code: 'scheme' });
  await assert.rejects(images.fetchImage('https://start.example.org/0', { transport: redirectTo('https://127.0.0.1/a.png') }), { code: 'address' });
});

test('fetch accepts only jpeg, png and webp, checks the magic bytes and caps the size', async () => {
  await assert.rejects(images.fetchImage('https://a.example.org/x', { transport: serve('text/html', Buffer.from('<html>')) }), { code: 'bad_type' });
  await assert.rejects(images.fetchImage('https://a.example.org/x', { transport: serve('image/gif', pngFixture(900, 700)) }), { code: 'bad_type' });
  await assert.rejects(images.fetchImage('https://a.example.org/x', { transport: serve('image/png', jpegFixture(900, 700)) }), { code: 'bad_magic' });
  await assert.rejects(images.fetchImage('https://a.example.org/x', { transport: serve('image/png', Buffer.alloc(images.MAX_BYTES + 1, 1)) }), { code: 'too_large' });
  await assert.rejects(images.fetchImage('https://a.example.org/x', { transport: serve('image/png', pngFixture(900, 700), 404) }), { code: 'http_404' });
  const good = await images.fetchImage('https://a.example.org/x', { transport: serve('image/jpeg; charset=binary', jpegFixture(900, 700)) });
  assert.equal(good.contentType, 'image/jpeg');
});

// ── Pipeline with mocks ─────────────────────────────────────────────────────

test('the pipeline validates a candidate and returns a public record without the upstream URL', async () => {
  const seenImages = [];
  const result = await images.findPictureImage({
    queries: ['passenger handing passport at check-in counter'],
    scene: 'Two people stand at an airport counter.',
    keywords: ['passport', 'while'],
    providers: [{ name: 'Fake', search: async () => [cand()] }],
    transport: serve('image/png', pngFixture(1200, 800)),
    callModel: async ({ images: sent }) => { seenImages.push(...sent); return acceptJson(); },
  });
  assert.ok(result.image, result.reason);
  assert.equal(result.image.provider, 'Fake');
  assert.equal(result.image.licence, 'CC BY-SA 4.0');
  assert.equal(result.image.alt, 'A passenger hands a passport to a check-in agent at a busy counter');
  assert.equal(result.image.upstream, undefined);
  assert.equal(JSON.stringify(result.image).includes('upload.example.org'), false);
  assert.match(seenImages[0], /^data:image\/png;base64,/);
  const record = await store.loadImage(result.image.id);
  assert.equal(record.upstream, 'https://upload.example.org/a.png');
});

test('when no candidate passes, the result says why and makes no image', async () => {
  let calls = 0;
  const result = await images.findPictureImage({
    queries: ['harbour boats'],
    scene: 'Boats in a harbour.',
    keywords: ['harbour', 'while'],
    providers: [{ name: 'Fake', search: async () => [cand({ url: 'https://u.example.org/1.png', title: 'Harbour one' }), cand({ url: 'https://u.example.org/2.png', title: 'Harbour two' })] }],
    transport: serve('image/png', pngFixture(1200, 800)),
    callModel: async () => { calls += 1; return acceptJson({ quality: 2 }); },
  });
  assert.equal(result.image, null);
  assert.equal(calls, 2);
  assert.match(result.reason, /not suitable|quality|Fake/);
});

test('at most six candidates are validated, and the rest are never downloaded', async () => {
  let downloads = 0;
  let validations = 0;
  const pool = Array.from({ length: 10 }, (_, i) => cand({ url: `https://u.example.org/${i}.png`, title: `Harbour ${i}` }));
  const result = await images.findPictureImage({
    queries: ['harbour boats'],
    scene: 'Boats.',
    keywords: ['harbour', 'while'],
    providers: [{ name: 'Fake', search: async () => pool }],
    transport: async (...args) => { downloads += 1; return serve('image/png', pngFixture(1200, 800))(...args); },
    callModel: async () => { validations += 1; return acceptJson({ fits: false }); },
  });
  assert.equal(result.image, null);
  assert.equal(validations, 6);
  assert.equal(downloads, 6);
});

test('a repeat query validates the cached picture first and skips the provider search', async () => {
  let searches = 0;
  const options = (callModel) => ({
    queries: ['passenger handing passport at check-in counter'],
    scene: 'Two people at a counter.',
    keywords: ['passport', 'while'],
    providers: [{ name: 'Fake', search: async () => { searches += 1; return [cand()]; } }],
    transport: serve('image/png', pngFixture(1200, 800)),
    callModel,
  });
  const first = await images.findPictureImage(options(async () => acceptJson()));
  assert.ok(first.image);
  assert.equal(searches, 1);
  const second = await images.findPictureImage(options(async () => acceptJson()));
  assert.ok(second.image);
  assert.notEqual(second.image.id, first.image.id);
  assert.equal(searches, 1, 'the cached picture was enough, so no search ran');
});

test('an unlicensed DuckDuckGo result is ignored unless WJ_IMAGE_ALLOW_UNLICENSED=1', async () => {
  const unlicensed = cand({ provider: 'DuckDuckGo', licence: 'Licence unknown', licenceClass: 'unknown', licenceVerified: false });
  assert.equal(images.eligible(unlicensed), false);
  process.env.WJ_IMAGE_ALLOW_UNLICENSED = '1';
  try {
    assert.equal(images.eligible(unlicensed), true);
  } finally {
    delete process.env.WJ_IMAGE_ALLOW_UNLICENSED;
  }
});

test('a provider that throws is recorded as an event and the others still run', async () => {
  const events = [];
  const result = await images.findPictureImage({
    queries: ['harbour boats'],
    scene: 'Boats.',
    keywords: ['passport', 'while'],
    providers: [
      { name: 'Broken', search: async () => { throw Object.assign(new Error('http_503'), { code: 'http_503' }); } },
      { name: 'Fake', search: async () => [cand()] },
    ],
    transport: serve('image/png', pngFixture(1200, 800)),
    callModel: async () => acceptJson(),
    onEvent: (event) => events.push(event),
  });
  assert.ok(result.image);
  assert.ok(events.some((event) => event.stage === 'search' && event.provider === 'Broken' && event.ok === false));
});

// ── Pipeline wiring in question generation ──────────────────────────────────

test('a TOEIC picture item carries the validated image, and a failed image keeps the text item with a reason', async () => {
  const { generateQuestion } = require('../services/orchestrator');
  const scene = 'Two people in business clothes stand at a counter in a busy airport terminal. One of them is handing a passport to a staff member while a suitcase rests beside the counter.';
  const question = JSON.stringify({ scene, keywords: ['passport', 'while'], imageQueries: ['passenger handing passport at airport check-in counter'] });
  const callModel = async ({ images: sent }) => (sent && sent.length ? acceptJson() : question);

  const withImage = await generateQuestion({ mode: 'TOEIC', part: '1' }, {
    client: {}, slm: 'small', skipVerify: true, callModel,
    imageProviders: [{ name: 'Fake', search: async () => [cand()] }],
    imageTransport: serve('image/png', pngFixture(1200, 800)),
  });
  assert.equal(withImage.stimulus.image.provider, 'Fake');
  assert.equal(withImage.stimulus.imageQueries, undefined, 'queries stay server-side');
  assert.equal(withImage.verified.image.found, true);

  const failing = await generateQuestion({ mode: 'TOEIC', part: '1' }, {
    client: {}, slm: 'small', skipVerify: true,
    callModel: async ({ images: sent }) => (sent && sent.length ? acceptJson({ quality: 1 }) : question),
    imageProviders: [{ name: 'Fake', search: async () => [cand()] }],
    imageTransport: serve('image/png', pngFixture(1200, 800)),
  });
  assert.equal(failing.stimulus.image, undefined);
  assert.equal(failing.verified.image.found, false);
  assert.ok(failing.verified.image.reason.length > 0);
  assert.ok(failing.question.includes('Picture (described)'));
});

test('skipImage and WJ_IMAGES=0 turn the picture step off', async () => {
  const { generateQuestion } = require('../services/orchestrator');
  const scene = 'Two people in business clothes stand at a counter in a busy airport terminal. One of them is handing a passport to a staff member while a suitcase rests beside the counter.';
  const callModel = async ({ images: sent }) => (sent && sent.length ? acceptJson() : JSON.stringify({ scene, keywords: ['passport', 'while'], imageQueries: ['passenger at airport counter'] }));
  const skipped = await generateQuestion({ mode: 'TOEIC', part: '1' }, { client: {}, slm: 'small', skipVerify: true, skipImage: true, callModel, imageProviders: [{ name: 'Fake', search: async () => { throw new Error('should not search'); } }] });
  assert.equal(skipped.stimulus.image, undefined);
  assert.equal(skipped.verified.image, undefined);
  process.env.WJ_IMAGES = '0';
  try {
    const off = await generateQuestion({ mode: 'TOEIC', part: '1' }, { client: {}, slm: 'small', skipVerify: true, callModel, imageProviders: [{ name: 'Fake', search: async () => { throw new Error('should not search'); } }] });
    assert.equal(off.verified.image, undefined);
  } finally {
    delete process.env.WJ_IMAGES;
  }
});

// ── Client wiring ───────────────────────────────────────────────────────────

test('Stimulus renders the picture from /image/:id with alt text, attribution and an error fallback', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'client', 'src', 'components', 'Stimulus.jsx'), 'utf8');
  assert.match(source, /src=\{`\/image\/\$\{image\.id\}`\}/);
  assert.match(source, /alt=\{image\.alt\}/);
  assert.match(source, /rel="noopener noreferrer"/);
  assert.match(source, /onError=\{\(\) => setState\('error'\)\}/);
  assert.doesNotMatch(source, /upstream|dangerouslySetInnerHTML=\{\{ __html: image/);
});

// ── /image/:id route ────────────────────────────────────────────────────────

const app = require('../index');
let server;
let base;
test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

test('GET /image/:id returns 404 for malformed or unknown ids', async () => {
  assert.equal((await fetch(`${base}/image/not-an-id`)).status, 404);
  assert.equal((await fetch(`${base}/image/${'a'.repeat(24)}`)).status, 404);
});

test('GET /image/:id refuses an upstream address that is not public, and never echoes it', async () => {
  const id = 'b'.repeat(24);
  await store.saveImage({ id, upstream: 'https://127.0.0.1/secret.png', alt: 'x', licence: 'CC0', provider: 'Fake', creator: '', sourceUrl: '' });
  const response = await fetch(`${base}/image/${id}`);
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /127\.0\.0\.1|secret/);
});

test('GET /image/:id is rate limited per learner', async () => {
  const cookie = `wj_lid=${'c'.repeat(24)}`;
  let last;
  for (let i = 0; i < 241; i += 1) last = await fetch(`${base}/image/${'d'.repeat(24)}`, { headers: { cookie } });
  assert.equal(last.status, 429);
  assert.ok(last.headers.get('retry-after'));
});
