// Real photographs for picture-based items.
//
// Pipeline: the question generator writes 2 or 3 caption-style search queries. Providers
// (Openverse, Wikimedia Commons, DuckDuckGo) return candidates. Code keeps only licences we may
// use (CC0, Public Domain Mark, CC BY, CC BY-SA), drops watermark-stock domains, and fetches each
// candidate through an SSRF-safe downloader. A header parser reads real dimensions, and a vision
// model checks whether the picture fits the scene and the two key words. At most six candidates
// are validated, two at a time. The client never receives an upstream URL: it gets an id and
// requests /image/:id, which streams the picture through the same guarded fetch.
//
// DuckDuckGo has no official API. The endpoints used here are unofficial, may change, may rate
// limit (HTTP 202 or 403) or block, and the licence filter they accept is not documented. Results
// from DuckDuckGo are marked licenceVerified: false, because the licence comes from the filter,
// not from the file. Unfiltered DuckDuckGo results (licence unknown) are skipped unless
// WJ_IMAGE_ALLOW_UNLICENSED=1 is set.

const crypto = require('crypto');
const dns = require('dns');
const https = require('https');
const net = require('net');
const { runJsonAgent } = require('./azureClient');
const store = require('./store');

const UA = 'WritingJourney-picture-finder/1.0 (practice app, server side)';
const SEARCH_TIMEOUT_MS = 8000;
const FETCH_TIMEOUT_MS = 8000;
const VALIDATE_TIMEOUT_MS = 25000;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const MIN_LONG_SIDE = 800;
const MIN_RATIO = 1 / 1.2; // portrait at most 1:1.2
const MAX_RATIO = 2.2; // landscape at most 2.2:1
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_LICENCE_CLASSES = new Set(['CC0', 'PDM', 'BY', 'BY-SA', 'DDG-CC']);
const DENY_HOSTS = ['shutterstock.com', 'gettyimages.com', 'alamy.com', 'istockphoto.com', 'dreamstime.com', 'depositphotos.com', 'adobestock.com', 'stock.adobe.com', '123rf.com'];
const DDG_FILTER = 'license:ModifyCommercially';
const IMAGE_MODES = new Set(['TOEIC:picture']);
const JSON_RULE = 'Return only one valid JSON object. Do not include markdown fences, commentary, or keys outside the requested shape.';

// ── Which tasks use a picture ───────────────────────────────────────────────

function needsImage(mode, task) {
  return IMAGE_MODES.has(`${String(mode || '').toUpperCase()}:${task?.kind}`);
}

// ── Text helpers ────────────────────────────────────────────────────────────

const STYLE_WORDS = /\b(photo|photos|photograph\w*|stock|illustrat\w*|vector|clip ?art|cartoon|hd|4k|wallpaper|background|image|images|picture|pictures|render|3d)\b/gi;

const LEADING_FILLER = /^(of|a|an|the|with|showing|in)\s+/;

function cleanQuery(text) {
  let query = String(text || '')
    .toLowerCase()
    .replace(STYLE_WORDS, ' ')
    .replace(/[^a-z0-9' -]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Words left behind by a removed style word ("photo of a ...") are dropped from the start only.
  while (LEADING_FILLER.test(query)) query = query.replace(LEADING_FILLER, '');
  // Long phrases return few or no hits, so a caption keeps at most five whole words.
  return query.split(' ').slice(0, 5).join(' ');
}

// A long query that finds nothing is retried with its first three words. The first three
// words of a caption carry the main subject, so the retry still matches photos of the scene.
function expandQueries(queries) {
  const out = [];
  queries.forEach((query) => {
    out.push(query);
    const words = query.split(' ');
    if (words.length > 3) out.push(words.slice(0, 3).join(' '));
  });
  return [...new Set(out)].slice(0, 4);
}

// Queries are caption-like phrases. The scene's first clause is the fallback when the model gives none.
function cleanQueries(list, scene = '') {
  const out = [];
  (Array.isArray(list) ? list : []).forEach((item) => {
    const query = cleanQuery(item);
    if (query.length >= 3 && !out.includes(query)) out.push(query);
  });
  if (!out.length) {
    const fallback = cleanQuery(String(scene).split(/[.;]/)[0]).split(' ').slice(0, 7).join(' ');
    if (fallback.length >= 3) out.push(fallback);
  }
  return out.slice(0, 3);
}

function stripHtml(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function isDeniedHost(host) {
  const name = String(host || '').toLowerCase();
  return DENY_HOSTS.some((domain) => name === domain || name.endsWith(`.${domain}`));
}

function hostOf(url) {
  try {
    return new URL(String(url)).hostname;
  } catch (error) {
    return '';
  }
}

// ── Licence policy ──────────────────────────────────────────────────────────

const CC0_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';
const PDM_URL = 'https://creativecommons.org/publicdomain/mark/1.0/';

// Openverse codes arrive as cc0, pdm, by, by-sa (the request already asks for commercial and modification).
function openverseLicence(code, version = '') {
  const v = String(version || '').trim();
  const key = String(code || '').toLowerCase();
  if (key === 'cc0') return { licence: 'CC0', licenceUrl: CC0_URL, licenceClass: 'CC0', licenceVerified: true };
  if (key === 'pdm') return { licence: 'Public Domain Mark', licenceUrl: PDM_URL, licenceClass: 'PDM', licenceVerified: true };
  if (key === 'by') return { licence: `CC BY ${v}`.trim(), licenceUrl: `https://creativecommons.org/licenses/by/${v || '4.0'}/`, licenceClass: 'BY', licenceVerified: true };
  if (key === 'by-sa') return { licence: `CC BY-SA ${v}`.trim(), licenceUrl: `https://creativecommons.org/licenses/by-sa/${v || '4.0'}/`, licenceClass: 'BY-SA', licenceVerified: true };
  return null; // NC, ND and anything else
}

// Commons reports licences as extmetadata text. NC and ND are rejected before any version matching.
function commonsLicence(meta = {}) {
  const text = `${meta.License?.value || ''} ${meta.LicenseShortName?.value || ''}`.toLowerCase();
  if (!text.trim()) return null;
  if (/(^|[^a-z])(nc|nd)([^a-z]|$)|-nc|-nd|noncommercial|non-commercial|no derivative/.test(text)) return null;
  const urlValue = meta.LicenseUrl?.value || '';
  if (/cc0/.test(text)) return { licence: 'CC0', licenceUrl: CC0_URL, licenceClass: 'CC0', licenceVerified: true };
  if (/public domain|\bpdm\b/.test(text)) return { licence: 'Public Domain Mark', licenceUrl: PDM_URL, licenceClass: 'PDM', licenceVerified: true };
  const sa = text.match(/cc[- ]?by[- ]?sa[- ]?(\d(?:\.\d)?)/);
  if (sa) return { licence: `CC BY-SA ${sa[1]}`, licenceUrl: urlValue || `https://creativecommons.org/licenses/by-sa/${sa[1]}/`, licenceClass: 'BY-SA', licenceVerified: true };
  const by = text.match(/cc[- ]?by[- ]?(\d(?:\.\d)?)/);
  if (by) return { licence: `CC BY ${by[1]}`, licenceUrl: urlValue || `https://creativecommons.org/licenses/by/${by[1]}/`, licenceClass: 'BY', licenceVerified: true };
  return null;
}

function allowUnlicensed(env = process.env) {
  return env.WJ_IMAGE_ALLOW_UNLICENSED === '1';
}

// ── Provider parsers (pure, tested with fixtures) ───────────────────────────

function parseOpenverse(json) {
  const rows = Array.isArray(json?.results) ? json.results : [];
  return rows.map((row) => {
    const licence = openverseLicence(row.license, row.license_version);
    if (!licence || !/^https:\/\//.test(String(row.url || ''))) return null;
    return {
      url: row.url,
      thumbUrl: row.thumbnail || '',
      width: Number(row.width) || 0,
      height: Number(row.height) || 0,
      title: stripHtml(row.title),
      creator: stripHtml(row.creator),
      ...licence,
      licenceUrl: row.license_url || licence.licenceUrl,
      sourceUrl: row.foreign_landing_url || '',
      provider: 'Openverse',
    };
  }).filter(Boolean);
}

function parseCommons(json) {
  const pages = Array.isArray(json?.query?.pages) ? json.query.pages : [];
  return pages.map((page) => {
    const info = page?.imageinfo?.[0];
    if (!info || !ALLOWED_TYPES.has(String(info.mime || '').toLowerCase())) return null;
    const licence = commonsLicence(info.extmetadata || {});
    if (!licence) return null;
    const title = String(page.title || '').replace(/^File:/, '');
    return {
      url: info.thumburl || info.url,
      thumbUrl: info.thumburl || '',
      width: Number(info.thumbwidth || info.width) || 0,
      height: Number(info.thumbheight || info.height) || 0,
      title: stripHtml(title),
      creator: stripHtml(info.extmetadata?.Artist?.value),
      ...licence,
      sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(page.title || ''))}`,
      provider: 'Wikimedia Commons',
    };
  }).filter((row) => row && /^https:\/\//.test(row.url || ''));
}

// DuckDuckGo results carry no licence. Filtered results are labelled by the filter they came
// from and are not verified per image. Unfiltered results are 'unknown' and kept only when allowed.
function parseDuckDuckGo(rows, filtered) {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    if (!/^https:\/\//.test(String(row?.image || ''))) return null;
    if (!filtered && !allowUnlicensed()) return null;
    return {
      url: row.image,
      thumbUrl: row.thumbnail || '',
      width: Number(row.width) || 0,
      height: Number(row.height) || 0,
      title: stripHtml(row.title),
      creator: '',
      licence: filtered ? 'Creative Commons (filter only, not checked per image)' : 'Licence unknown',
      licenceUrl: '',
      licenceClass: filtered ? 'DDG-CC' : 'unknown',
      licenceVerified: false,
      sourceUrl: /^https?:\/\//.test(String(row.url || '')) ? row.url : '',
      provider: 'DuckDuckGo',
    };
  }).filter(Boolean);
}

// ── Search providers (network; http is injectable for tests) ────────────────

const defaultHttp = {
  async getText(url, headers = {}) {
    const response = await fetch(url, {
      headers: { 'User-Agent': UA, ...headers },
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });
    if (!response.ok) throw Object.assign(new Error(`http_${response.status}`), { status: response.status });
    return response.text();
  },
};

async function searchOpenverse(query, { http = defaultHttp } = {}) {
  const params = new URLSearchParams({ q: query, license_type: 'commercial,modification', page_size: '20', mature: 'false' });
  const text = await http.getText(`https://api.openverse.org/v1/images/?${params}`, { Accept: 'application/json' });
  return parseOpenverse(JSON.parse(text));
}

async function searchCommons(query, { http = defaultHttp } = {}) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: '20',
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '1280',
  });
  const text = await http.getText(`https://commons.wikimedia.org/w/api.php?${params}`, { Accept: 'application/json' });
  return parseCommons(JSON.parse(text));
}

async function ddgRequest(query, filter, http) {
  const pageParams = new URLSearchParams({ q: query, iax: 'images', ia: 'images' });
  if (filter) pageParams.set('iaf', filter);
  const page = await http.getText(`https://duckduckgo.com/?${pageParams}`, { Accept: 'text/html' });
  const token = (page.match(/vqd=['"]([^'"]+)['"]/) || page.match(/vqd=([\d-]+)/) || [])[1];
  if (!token) throw new Error('duckduckgo_no_token');
  const params = new URLSearchParams({ l: 'us-en', o: 'json', q: query, vqd: token, p: '1' });
  if (filter) params.set('f', `,,,,,,,,${filter}`);
  const json = JSON.parse(await http.getText(`https://duckduckgo.com/i.js?${params}`, { Accept: 'application/json', Referer: 'https://duckduckgo.com/' }));
  return Array.isArray(json?.results) ? json.results : [];
}

// The filtered request runs first. The unfiltered one runs only when WJ_IMAGE_ALLOW_UNLICENSED=1
// and the filtered search returned nothing. Its results are marked 'Licence unknown'.
async function searchDuckDuckGo(query, { http = defaultHttp } = {}) {
  let rows = await ddgRequest(query, DDG_FILTER, http);
  let filtered = true;
  if (!rows.length && allowUnlicensed()) {
    rows = await ddgRequest(query, '', http);
    filtered = false;
  }
  return parseDuckDuckGo(rows, filtered);
}

const PROVIDERS = [
  { name: 'Openverse', search: searchOpenverse },
  { name: 'Wikimedia Commons', search: searchCommons },
  { name: 'DuckDuckGo', search: searchDuckDuckGo },
];

// ── Network safety: https only, public addresses only, capped redirects, size and type caps ──

function fail(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function isPublicAddress(ip) {
  const version = net.isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || b === 0)) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (version === 6) {
    const low = ip.toLowerCase();
    const mapped = low.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicAddress(mapped[1]);
    if (low === '::' || low === '::1' || low.startsWith('::')) return false;
    if (/^f[cd]/.test(low)) return false; // unique local fc00::/7
    if (/^fe[89ab]/.test(low)) return false; // link local fe80::/10
    if (low.startsWith('ff')) return false; // multicast
    if (low.startsWith('2001:db8')) return false; // documentation
    return true;
  }
  return false;
}

function parsePublicHttpsUrl(raw) {
  let url;
  try {
    url = new URL(String(raw));
  } catch (error) {
    throw fail('bad_url');
  }
  if (url.protocol !== 'https:') throw fail('scheme');
  if (url.username || url.password) throw fail('credentials');
  if (url.port && url.port !== '443') throw fail('port');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || /\.(localhost|local|internal)$/.test(host)) throw fail('host');
  if (net.isIP(host)) {
    if (!isPublicAddress(host)) throw fail('address');
  } else if (!host.includes('.')) {
    throw fail('host');
  }
  return url;
}

// Checked again at connect time, so a DNS answer cannot switch to a private address after the URL check.
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address))) return callback(fail('blocked_address'));
    if (options && options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

function httpsGet(url, { timeoutMs, maxBytes }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const req = https.request(url, {
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'image/jpeg,image/png,image/webp' },
      lookup: safeLookup,
    }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400) {
        res.resume();
        return done(resolve, { status, headers: res.headers, body: null });
      }
      if (Number(res.headers['content-length'] || 0) > maxBytes) {
        res.destroy();
        return done(reject, fail('too_large'));
      }
      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (total > maxBytes) {
          res.destroy();
          done(reject, fail('too_large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => done(resolve, { status, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', (error) => done(reject, error));
      return undefined;
    });
    const timer = setTimeout(() => req.destroy(fail('timeout')), timeoutMs);
    req.on('error', (error) => done(reject, error));
    req.end();
  });
}

function sniffMatches(type, buffer) {
  if (type === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (type === 'image/png') return buffer.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === 'image/webp') return buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP';
  return false;
}

async function fetchImage(rawUrl, { transport = httpsGet, timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_BYTES } = {}) {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = parsePublicHttpsUrl(current); // every hop, including redirects, is checked before any request
    const res = await transport(url.href, { timeoutMs, maxBytes });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers?.location;
      if (!location) throw fail('bad_redirect');
      current = new URL(location, url).href;
      continue;
    }
    if (res.status !== 200) throw fail(`http_${res.status}`);
    const type = String(res.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_TYPES.has(type)) throw fail('bad_type');
    const buffer = res.body;
    if (!buffer || buffer.length === 0 || buffer.length > maxBytes) throw fail('too_large');
    if (!sniffMatches(type, buffer)) throw fail('bad_magic');
    return { buffer, contentType: type, finalUrl: url.href };
  }
  throw fail('too_many_redirects');
}

// ── Header parsing for real dimensions (PNG, JPEG, WebP) ────────────────────

const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function jpegInfo(buf) {
  let i = 2;
  while (i + 9 <= buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    if (JPEG_SOF.has(marker)) {
      return { type: 'jpeg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    const length = buf.readUInt16BE(i + 2);
    if (length < 2) return null;
    i += 2 + length;
  }
  return null;
}

function webpInfo(buf) {
  const chunk = buf.toString('latin1', 12, 16);
  if (chunk === 'VP8 ' && buf.length >= 30) {
    return { type: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L' && buf.length >= 25) {
    const b0 = buf[21];
    const b1 = buf[22];
    const b2 = buf[23];
    const b3 = buf[24];
    return { type: 'webp', width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
  }
  if (chunk === 'VP8X' && buf.length >= 30) {
    return { type: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  }
  return null;
}

function imageInfo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  if (buf[0] === 0x89 && buf.toString('latin1', 12, 16) === 'IHDR') {
    return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) return jpegInfo(buf);
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return webpInfo(buf);
  return null;
}

function sizeOk(width, height) {
  if (!width || !height) return false;
  const ratio = width / height;
  return Math.max(width, height) >= MIN_LONG_SIDE && ratio >= MIN_RATIO && ratio <= MAX_RATIO;
}

// ── Vision validation ───────────────────────────────────────────────────────

const squash = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function buildValidatorPrompt({ scene, keywords }) {
  return {
    name: 'Picture Validator Agent',
    system: `You check one photograph for a TOEIC Writing practice item: "Write ONE sentence that is based on the picture", using two given words. Look only at the image. Describe what is visible, not what the item text says. Be strict about quality. ${JSON_RULE}`,
    user: `The item's scene: ${scene}\nKey words: ${keywords[0]} / ${keywords[1]}\n\nReturn JSON: {"fits": true or false (clear, realistic, suitable for describing), "quality": 1 to 5, "issues": ["short problem", ...], "alt": "one sentence of alt text describing only what is visible", "description": "25 to 50 words describing the picture", "sceneMatch": true if the picture shows the scene, "keywords": [{"word": "${keywords[0]}", "sensible": true if a learner can naturally use it in a sentence about this picture}, {"word": "${keywords[1]}", "sensible": ...}], "people": number of people visible, "watermark": true if a watermark is visible, "logo": true if a logo or brand is prominent, "readableText": true if readable text is prominent, "collage": true if several photos are combined, "screenshot": true if it is a screenshot or a diagram, "illustration": true if it is a drawing, cartoon or render, "distressing": true if it shows violence, injury or distress}`,
  };
}

function clampText(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

// A candidate is accepted only when every check passes. Anything unparsable counts as a rejection.
function normaliseValidation(raw, keywords = []) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const quality = Math.max(0, Math.min(5, Math.round(Number(data.quality)) || 0));
  const list = Array.isArray(data.keywords) ? data.keywords : [];
  const keywordOk = keywords.length === 2 && keywords.every((word) => list.some((item) => squash(item?.word) === squash(word) && item?.sensible === true));
  const alt = clampText(data.alt, 180);
  const blocked = ['watermark', 'logo', 'collage', 'screenshot', 'illustration', 'distressing'].filter((flag) => data[flag] === true);
  const issues = [...(Array.isArray(data.issues) ? data.issues : []).map((item) => clampText(item, 120)).filter(Boolean), ...blocked.map((flag) => `${flag} visible`)].slice(0, 6);
  const accept = data.fits === true && quality >= 4 && data.sceneMatch === true && keywordOk && blocked.length === 0 && alt.length >= 10;
  return {
    accept,
    fits: data.fits === true,
    quality,
    issues,
    alt,
    description: clampText(data.description, 400),
    sceneMatch: data.sceneMatch === true,
    keywordOk,
    people: Math.max(0, Math.min(50, Math.round(Number(data.people)) || 0)),
  };
}

// ── Candidate checks and the pipeline ───────────────────────────────────────

function licenceAllowed(candidate) {
  if (candidate.licenceClass === 'unknown') return allowUnlicensed() && Boolean(candidate.licence);
  return ALLOWED_LICENCE_CLASSES.has(candidate.licenceClass) && Boolean(candidate.licence);
}

function eligible(candidate) {
  if (!/^https:\/\//.test(String(candidate.url || ''))) return false;
  if (isDeniedHost(hostOf(candidate.url)) || isDeniedHost(hostOf(candidate.sourceUrl))) return false;
  if (!licenceAllowed(candidate)) return false;
  if (candidate.width && candidate.height && !sizeOk(candidate.width, candidate.height)) return false;
  return true;
}

function publicImage(record) {
  return {
    id: record.id,
    alt: record.alt,
    creator: record.creator || '',
    licence: record.licence,
    licenceUrl: record.licenceUrl || '',
    licenceVerified: record.licenceVerified === true,
    sourceUrl: record.sourceUrl || '',
    provider: record.provider,
    width: record.width,
    height: record.height,
  };
}

async function checkCandidate(candidate, ctx) {
  const started = Date.now();
  const event = (stage, ok, reason) => ctx.onEvent({ stage, ok, reason, provider: candidate.provider, query: ctx.query, title: candidate.title, ms: Date.now() - started });
  let fetched;
  try {
    fetched = await fetchImage(candidate.url, { transport: ctx.transport });
  } catch (error) {
    event('fetch', false, error.code || error.message);
    return { reason: `${candidate.provider}: fetch ${error.code || 'failed'}` };
  }
  const info = imageInfo(fetched.buffer);
  if (!info || !sizeOk(info.width, info.height)) {
    event('fetch', false, 'size or format');
    return { reason: `${candidate.provider}: size or format rejected` };
  }
  event('fetch', true, '');
  const dataUri = `data:${fetched.contentType};base64,${fetched.buffer.toString('base64')}`;
  const prompt = buildValidatorPrompt({ scene: ctx.scene, keywords: ctx.keywords });
  const verdict = await runJsonAgent({
    client: ctx.client,
    model: ctx.model,
    name: prompt.name,
    system: prompt.system,
    user: prompt.user,
    images: [dataUri],
    validate: (raw) => normaliseValidation(raw, ctx.keywords),
    fallback: null,
    timeoutMs: VALIDATE_TIMEOUT_MS,
    maxTokens: 700,
    temperature: 0,
    maxRetries: 2,
    callModel: ctx.callModel,
  });
  if (!verdict.data) {
    event('validate', false, 'validator unavailable');
    return { reason: `${candidate.provider}: validator unavailable` };
  }
  if (!verdict.data.accept) {
    event('validate', false, verdict.data.issues.join('; ') || 'not suitable');
    return { reason: `${candidate.provider}: ${verdict.data.issues.join('; ') || 'not suitable'}` };
  }
  event('validate', true, '');
  return {
    record: {
      id: store.newId(),
      upstream: fetched.finalUrl,
      alt: verdict.data.alt,
      description: verdict.data.description,
      creator: candidate.creator || '',
      licence: candidate.licence,
      licenceUrl: candidate.licenceUrl || '',
      licenceClass: candidate.licenceClass,
      licenceVerified: candidate.licenceVerified === true,
      sourceUrl: candidate.sourceUrl || '',
      provider: candidate.provider,
      title: candidate.title || '',
      width: info.width,
      height: info.height,
      createdAt: new Date().toISOString(),
    },
  };
}

function queryKey(query) {
  return crypto.createHash('sha1').update(cleanQuery(query)).digest('hex');
}

// A query seen before gives its last accepted picture back. That picture is still validated again,
// because the scene and key words of this item may differ.
async function cachedCandidate(query) {
  const id = await store.imageQueryId(queryKey(query));
  const record = id ? await store.loadImage(id) : null;
  if (!record) return null;
  return {
    url: record.upstream,
    creator: record.creator,
    licence: record.licence,
    licenceUrl: record.licenceUrl,
    licenceClass: record.licenceClass,
    licenceVerified: record.licenceVerified,
    sourceUrl: record.sourceUrl,
    provider: record.provider,
    title: record.title,
    width: record.width,
    height: record.height,
  };
}

async function runSearch(provider, query, ctx) {
  const started = Date.now();
  try {
    const candidates = await provider.search(query, { http: ctx.http });
    ctx.onEvent({ stage: 'search', ok: true, provider: provider.name, query, count: candidates.length, ms: Date.now() - started });
    return candidates;
  } catch (error) {
    ctx.onEvent({ stage: 'search', ok: false, provider: provider.name, query, reason: error.code || error.message, ms: Date.now() - started });
    return [];
  }
}

// Finds a validated picture for an item. Returns { image, reason }. image is null when nothing passed.
async function findPictureImage(options = {}) {
  const now = options.now || Date.now;
  const started = now();
  const budgetMs = options.budgetMs || 75000;
  const maxValidate = options.maxValidate || 6;
  const parallel = Math.max(1, options.parallel || 2);
  const providers = options.providers || PROVIDERS;
  const ctxBase = {
    client: options.client,
    model: options.model,
    callModel: options.callModel,
    transport: options.transport,
    http: options.http,
    scene: options.scene || '',
    keywords: options.keywords || [],
    onEvent: options.onEvent || (() => {}),
  };
  const queries = expandQueries(cleanQueries(options.queries, options.scene));
  const tried = new Set();
  const reasons = [];
  let validated = 0;
  const overBudget = () => now() - started > budgetMs;

  for (const query of queries) {
    if (validated >= maxValidate || overBudget()) break;
    // A cached picture for this query is validated first. The providers are searched only if it fails.
    const cached = await cachedCandidate(query).catch(() => null);
    if (cached && !tried.has(String(cached.url))) {
      tried.add(String(cached.url));
      validated += 1;
      const outcome = eligible(cached) ? await checkCandidate(cached, { ...ctxBase, query }) : { reason: 'cached picture no longer eligible' };
      if (outcome.record) {
        await store.saveImage(outcome.record);
        await store.rememberImageQuery(queryKey(query), outcome.record.id);
        return { image: publicImage(outcome.record), reason: '' };
      }
      reasons.push(outcome.reason);
    }
    if (validated >= maxValidate || overBudget()) break;
    const searched = await Promise.all(providers.map((provider) => runSearch(provider, query, ctxBase)));
    const pool = searched.flat();
    const fresh = [];
    pool.forEach((candidate) => {
      const key = String(candidate.url || '');
      if (!eligible(candidate) || tried.has(key)) return;
      tried.add(key);
      const sizeKey = `${candidate.width}x${candidate.height}:${String(candidate.title || '').toLowerCase()}`;
      if (fresh.some((item) => `${item.width}x${item.height}:${String(item.title || '').toLowerCase()}` === sizeKey && item.width)) return;
      fresh.push(candidate);
    });
    if (!fresh.length) {
      reasons.push(`no eligible candidates for "${query}"`);
      continue;
    }
    for (let index = 0; index < fresh.length && validated < maxValidate && !overBudget(); index += parallel) {
      const batch = fresh.slice(index, index + Math.min(parallel, maxValidate - validated));
      validated += batch.length;
      const outcomes = await Promise.all(batch.map((candidate) => checkCandidate(candidate, { ...ctxBase, query })));
      const hit = outcomes.find((outcome) => outcome.record);
      if (hit) {
        await store.saveImage(hit.record);
        await store.rememberImageQuery(queryKey(query), hit.record.id);
        return { image: publicImage(hit.record), reason: '' };
      }
      outcomes.forEach((outcome) => reasons.push(outcome.reason));
    }
  }
  if (overBudget()) reasons.push('time budget used');
  return { image: null, reason: reasons.length ? reasons.slice(0, 4).join(' | ') : 'no candidate found' };
}

module.exports = {
  CC0_URL,
  DDG_FILTER,
  expandQueries,
  DENY_HOSTS,
  MAX_BYTES,
  MIN_LONG_SIDE,
  PROVIDERS,
  cleanQueries,
  commonsLicence,
  eligible,
  fetchImage,
  findPictureImage,
  imageInfo,
  isDeniedHost,
  isPublicAddress,
  needsImage,
  normaliseValidation,
  openverseLicence,
  parseCommons,
  parseDuckDuckGo,
  parseOpenverse,
  parsePublicHttpsUrl,
  publicImage,
  safeLookup,
  searchCommons,
  searchDuckDuckGo,
  searchOpenverse,
  sizeOk,
  stripHtml,
};
