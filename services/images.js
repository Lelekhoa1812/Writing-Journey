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
const { loadPixabayKeys, redact: redactText, sharedPixabayPool } = require('./pixabayPool');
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
// PEXELS and PIXABAY come only from the keyed providers above, which run only when their key is set.
const ALLOWED_LICENCE_CLASSES = new Set(['CC0', 'PDM', 'BY', 'BY-SA', 'DDG-CC', 'PEXELS', 'PIXABAY']);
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
      filesize: Number(row.filesize) || 0,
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
  // Returns the status and headers without throwing, so the Pixabay pool can read rate limits.
  async getResponse(url, headers = {}) {
    const response = await fetch(url, {
      headers: { 'User-Agent': UA, ...headers },
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });
    return { status: response.status, headers: response.headers, text: response.ok ? await response.text() : '' };
  },
  async getText(url, headers = {}) {
    const response = await fetch(url, {
      headers: { 'User-Agent': UA, ...headers },
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      const retryAfter = Number(response.headers.get('retry-after')) || 0; // seconds, when the provider sends them
      throw Object.assign(new Error(`http_${response.status}`), { status: response.status, retryAfter });
    }
    return response.text();
  },
};

async function searchOpenverse(query, { http = defaultHttp } = {}) {
  // category=photograph drops illustrations and digitised art, which the validator rejects anyway.
  const params = new URLSearchParams({ q: query, license_type: 'commercial,modification', category: 'photograph', page_size: '20', mature: 'false' });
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

// ── Optional keyed providers (off unless the key variable is set) ───────────
// Pexels: https://www.pexels.com/api/documentation/ (Pexels licence, free commercial use, no attribution
// required; the API guidelines ask for a prominent link to Pexels, which the attribution line gives).
// Pixabay: https://pixabay.com/api/docs/ (Pixabay Content License, free commercial use, attribution not
// required). Pixabay's API docs say requests must be cached for 24 hours, that permanent hotlinking is not
// allowed, and that images should be downloaded to your own server first. So a Pixabay picture is stored as
// bytes in our own store (services/store.js saveImage) and served from there, search results are cached for
// 24 hours, and a Pixabay record is never re-fetched from its upstream URL.

const PEXELS_LICENCE_URL = 'https://www.pexels.com/license/';
const PIXABAY_LICENCE_URL = 'https://pixabay.com/service/license-summary/';

function parsePexels(json) {
  const photos = Array.isArray(json?.photos) ? json.photos : [];
  return photos.map((photo) => {
    const src = photo?.src || {};
    // The served file is the 940 px rendition, not the original, so it stays inside the serving cap.
    if (!/^https:\/\//.test(String(src.large2x || ''))) return null;
    return {
      url: src.large2x,
      thumbUrl: src.large2x,
      width: Number(photo.width) || 0,
      height: Number(photo.height) || 0,
      title: stripHtml(photo.alt),
      creator: stripHtml(photo.photographer),
      licence: 'Pexels licence',
      licenceUrl: PEXELS_LICENCE_URL,
      licenceClass: 'PEXELS',
      licenceVerified: true,
      sourceUrl: /^https:\/\//.test(String(photo.url || '')) ? photo.url : '',
      provider: 'Pexels',
    };
  }).filter(Boolean);
}

function parsePixabay(json) {
  const hits = Array.isArray(json?.hits) ? json.hits : [];
  return hits.map((hit) => {
    if (!/^https:\/\//.test(String(hit.largeImageURL || ''))) return null;
    return {
      url: hit.largeImageURL,
      thumbUrl: hit.webformatURL || '',
      width: Number(hit.imageWidth) || 0,
      height: Number(hit.imageHeight) || 0,
      title: stripHtml(hit.tags),
      creator: stripHtml(hit.user),
      licence: 'Pixabay Content Licence',
      licenceUrl: PIXABAY_LICENCE_URL,
      licenceClass: 'PIXABAY',
      licenceVerified: true,
      sourceUrl: /^https:\/\//.test(String(hit.pageURL || '')) ? hit.pageURL : '',
      provider: 'Pixabay',
    };
  }).filter(Boolean);
}

// The key goes in a header (Pexels) or the query string (Pixabay, its documented method). It is never logged.
async function searchPexels(query, { http = defaultHttp, env = process.env } = {}) {
  const key = env.PEXELS_API_KEY;
  if (!key) return [];
  const params = new URLSearchParams({ query, per_page: '20' });
  const text = await http.getText(`https://api.pexels.com/v1/search?${params}`, { Accept: 'application/json', Authorization: key });
  return parsePexels(JSON.parse(text));
}

// Round-robin over the Pixabay keys. A key that answers 429, or whose window is spent, is cooled and the
// next key is tried, up to three keys per search. Keys are redacted from any error text.
const PIXABAY_CACHE_S = 60 * 60 * 24;

async function searchPixabay(query, { http = defaultHttp, env = process.env, pool = sharedPixabayPool(env) } = {}) {
  if (!pool) return [];
  const cacheKey = `pixabay:${crypto.createHash('sha1').update(query.slice(0, 100).toLowerCase()).digest('hex')}`;
  const cached = await store.cachedSearch(cacheKey).catch(() => null);
  if (Array.isArray(cached)) return cached;
  const order = pool.order();
  if (!order.length) throw Object.assign(new Error('keys_cooling'), { code: 'keys_cooling' });
  for (const index of order.slice(0, 3)) {
    const key = pool.take(index);
    const params = new URLSearchParams({ key, q: query.slice(0, 100), image_type: 'photo', safesearch: 'true', per_page: '20', min_width: '800', min_height: '600' });
    let res;
    try {
      res = await http.getResponse(`https://pixabay.com/api/?${params}`, { Accept: 'application/json' });
    } catch (error) {
      throw Object.assign(new Error(redactText(error.message, pool.keys)), { code: 'network' });
    }
    pool.observe(index, res);
    if (res.status === 429) continue;
    if (res.status !== 200) throw Object.assign(new Error(`http_${res.status}`), { code: `http_${res.status}`, status: res.status });
    const parsed = parsePixabay(JSON.parse(res.text));
    await store.cacheSearch(cacheKey, parsed, PIXABAY_CACHE_S).catch(() => {});
    return parsed;
  }
  throw Object.assign(new Error('http_429'), { code: 'http_429', status: 429 });
}

const PROVIDERS = [
  { name: 'Openverse', search: searchOpenverse },
  { name: 'Wikimedia Commons', search: searchCommons },
  { name: 'DuckDuckGo', search: searchDuckDuckGo },
];

// The keyed providers join the list only when their variable is set. Keyed results rank before DuckDuckGo.
function activeProviders(env = process.env) {
  const list = [PROVIDERS[0], PROVIDERS[1]];
  if (env.PEXELS_API_KEY) list.push({ name: 'Pexels', search: searchPexels });
  if (loadPixabayKeys(env).length) list.push({ name: 'Pixabay', search: searchPixabay });
  // Pixabay ranks first when keys are present, because it measured best (see README). WJ_PIXABAY_FIRST=0 restores the old order.
  if (env.WJ_PIXABAY_FIRST !== '0' && loadPixabayKeys(env).length) {
    const pixabay = list.pop();
    list.unshift(pixabay);
  }
  return [...list, PROVIDERS[2]];
}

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

// Openverse thumbnail URLs answer HTTP 406 ("Could not satisfy the request Accept header") to
// Accept: image/*, so previews ask for */*. The content type and magic bytes are still checked.
function httpsGet(url, { timeoutMs, maxBytes, accept = 'image/jpeg,image/png,image/webp' }) {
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
      headers: { 'User-Agent': UA, Accept: accept },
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

async function fetchImage(rawUrl, { transport = httpsGet, timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_BYTES, accept } = {}) {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = parsePublicHttpsUrl(current); // every hop, including redirects, is checked before any request
    const res = await transport(url.href, { timeoutMs, maxBytes, accept });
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
    system: `You check one photograph for a TOEIC Writing practice item: "Write ONE sentence that is based on the picture", using two given words. Look only at the image. Describe what is visible, not what the item text says. Blocking problems are: a watermark, a readable logo or brand, prominent text, a collage, a screenshot or diagram, a drawing or render, or distress. Extra people, objects or background details are NOT problems, and a scene detail that is not visible is not a reason to reject when the setting and main activity match. ${JSON_RULE}`,
    user: `Search scene (a loose guide only): ${scene}\n\nThe item will be rebuilt around whatever the picture really shows, so judge the picture itself. Return JSON: {"fits": true or false (clear, realistic, suitable for describing), "quality": 1 to 5, "issues": ["short problem", ...], "alt": "one sentence of alt text describing only what is visible", "description": "25 to 50 words describing the picture: who is where, what they are doing, objects visible", "sceneMatch": true if the picture shows broadly the same kind of everyday setting or activity as the search scene (it need not match every detail), "suggestedKeywords": ["word or phrase 1", "word or phrase 2"] (two different kinds, for example a noun phrase and a verb or conjunction, both visible in or natural for this picture, 1 to 3 words each), "keywords": [{"word": "${keywords[0]}", "sensible": true if a learner can naturally use it in a sentence about this picture}, {"word": "${keywords[1]}", "sensible": ...}], "people": number of people visible, "watermark": true if a watermark is visible, "logo": true if a logo or brand is prominent, "readableText": true if readable text is prominent, "collage": true if several photos are combined, "screenshot": true if it is a screenshot or a diagram, "illustration": true if it is a drawing, cartoon or render, "distressing": true if it shows violence, injury or distress, "dark": true if the photo is mostly dark or underexposed so the scene is hard to see at a glance, "monochrome": true if the photo is black and white or nearly grayscale}`,
  };
}

function clampText(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

// A candidate is accepted only when every check passes. Anything unparsable counts as a rejection.
// Any of these makes a picture unusable for a learner. dark and monochrome were added after a live sample showed
// dark and black-and-white photos passing; they are hard rejections, so such a photo never reaches the learner.
const HARD_FLAGS = ['watermark', 'logo', 'readableText', 'collage', 'screenshot', 'illustration', 'distressing', 'dark', 'monochrome'];
const FLAG_LABELS = { dark: 'too dark to see the scene', monochrome: 'black and white' };

function normaliseValidation(raw, keywords = []) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const quality = Math.max(0, Math.min(5, Math.round(Number(data.quality)) || 0));
  const list = Array.isArray(data.keywords) ? data.keywords : [];
  const keywordOk = keywords.length === 2 && keywords.every((word) => list.some((item) => squash(item?.word) === squash(word) && item?.sensible === true));
  const alt = clampText(data.alt, 180);
  // Hard rejections: content that makes the picture unusable or unsafe for a learner. Never softened.
  const blocked = HARD_FLAGS.filter((flag) => data[flag] === true);
  const issues = [...(Array.isArray(data.issues) ? data.issues : []).map((item) => clampText(item, 120)).filter(Boolean), ...blocked.map((flag) => FLAG_LABELS[flag] || `${flag} visible`)].slice(0, 6);
  // Soft preferences: a clear, on-scene photo may pass with a weaker keyword match or a quality of 3.
  const sceneOk = data.sceneMatch === true;
  const qualityOk = quality >= 3 && (data.fits === true || quality >= 4);
  // The item is rebuilt around the picture, so the generator's key words no longer gate acceptance. The picture
  // must instead supply two usable, different key words of its own.
  const suggested = (Array.isArray(data.suggestedKeywords) ? data.suggestedKeywords : []).map((item) => clampText(item, 28)).filter(Boolean);
  const suggestedKeywords = suggested.length === 2 && suggested[0].toLowerCase() !== suggested[1].toLowerCase() ? suggested : [];
  const keywordsOk = suggestedKeywords.length === 2;
  const accept = blocked.length === 0 && sceneOk && qualityOk && keywordsOk && alt.length >= 10;
  // Failed checks, one code each, so the trial can count rejections by reason.
  const failed = [
    ...blocked.map((flag) => `hard:${flag}`),
    ...(sceneOk ? [] : ['scene:mismatch']),
    ...(qualityOk ? [] : ['quality:low']),
    ...(keywordsOk ? [] : ['keyword:not_sensible']),
    ...(alt.length >= 10 ? [] : ['alt:short']),
  ];
  return {
    accept,
    failed: accept ? [] : failed,
    fits: data.fits === true,
    quality,
    issues,
    alt,
    description: clampText(data.description, 400),
    sceneMatch: data.sceneMatch === true,
    keywordOk,
    suggestedKeywords,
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
  // A file the provider says is larger than the serving cap would fail at /image/:id, so it is skipped before any download.
  if (candidate.filesize && candidate.filesize > MAX_BYTES) return false;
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

// The vision check sees a small preview when the provider has one (an Openverse thumbnail), so it
// downloads less and is faster. The full file is still fetched, in parallel, and must pass the same
// safety and size checks, because that is the file the learner receives at /image/:id.
// A host that answers 429 is left alone for a minute, so the other candidates from it are not fetched into the same limit.
const HOST_COOLDOWN_MS = 60000;

function coolingDown(ctx, url) {
  return (ctx.cooldown?.get(hostOf(url)) || 0) > Date.now();
}

async function checkCandidate(candidate, ctx) {
  const started = Date.now();
  // code is a stable machine-readable rejection reason (for example fetch:http_429), used by the trial summary.
  const event = (stage, ok, reason, code = '') => ctx.onEvent({ stage, ok, reason, code, provider: candidate.provider, query: ctx.query, title: candidate.title, ms: Date.now() - started });
  const previewUrl = candidate.thumbUrl && candidate.thumbUrl !== candidate.url ? candidate.thumbUrl : '';
  if (coolingDown(ctx, candidate.url) || (previewUrl && coolingDown(ctx, previewUrl))) {
    event('fetch', false, 'host cooling down', 'fetch:cooldown');
    return { reason: `${candidate.provider}: host cooling down`, code: 'fetch:cooldown' };
  }
  const fullPromise = fetchImage(candidate.url, { transport: ctx.transport }).then((value) => ({ value }), (error) => ({ error }));
  let fetched;
  try {
    fetched = previewUrl ? await fetchImage(previewUrl, { transport: ctx.transport, accept: '*/*' }) : await fullPromise.then((result) => { if (result.error) throw result.error; return result.value; });
  } catch (error) {
    const code = `${previewUrl ? 'preview' : 'fetch'}:${error.code || 'failed'}`;
    if (error.code === 'http_429') ctx.cooldown?.set(hostOf(previewUrl || candidate.url), Date.now() + HOST_COOLDOWN_MS);
    event('fetch', false, error.code || error.message, code);
    return { reason: `${candidate.provider}: fetch ${error.code || 'failed'}`, code };
  }
  const info = previewUrl ? { width: candidate.width, height: candidate.height } : imageInfo(fetched.buffer);
  if (!info || !sizeOk(info.width, info.height)) {
    event('fetch', false, 'size or format', 'size:format');
    return { reason: `${candidate.provider}: size or format rejected`, code: 'size:format' };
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
    event('validate', false, 'validator unavailable', 'validate:unavailable');
    return { reason: `${candidate.provider}: validator unavailable`, code: 'validate:unavailable' };
  }
  if (!verdict.data.accept) {
    const codes = verdict.data.failed.length ? verdict.data.failed : ['validate:not_suitable'];
    event('validate', false, verdict.data.issues.join('; ') || 'not suitable', codes.join(','));
    return { reason: `${candidate.provider}: ${verdict.data.issues.join('; ') || 'not suitable'}`, code: codes[0] };
  }
  event('validate', true, '');
  // The record points at the full file, never the preview, so /image/:id serves what was checked.
  let full = fetched;
  let fullInfo = info;
  if (previewUrl) {
    const result = await fullPromise;
    if (result.error) {
      const code = `full:${result.error.code || 'failed'}`;
      event('fetch', false, result.error.code || result.error.message, code);
      return { reason: `${candidate.provider}: full image ${result.error.code || 'failed'}`, code };
    }
    full = result.value;
    fullInfo = imageInfo(full.buffer);
    if (!fullInfo || !sizeOk(fullInfo.width, fullInfo.height)) {
      event('fetch', false, 'size or format', 'size:format');
      return { reason: `${candidate.provider}: size or format rejected`, code: 'size:format' };
    }
  }
  const mustStore = /pixabay/i.test(String(candidate.provider || ''));
  if (mustStore && full.buffer.length > 650000) {
    event('fetch', false, 'too large to store', 'size:store');
    return { reason: `${candidate.provider}: picture too large to store`, code: 'size:store' };
  }
  return {
    blob: mustStore ? { contentType: full.contentType, buffer: full.buffer } : undefined,
    record: {
      id: store.newId(),
      upstream: full.finalUrl,
      alt: verdict.data.alt,
      description: verdict.data.description,
      keywords: verdict.data.suggestedKeywords,
      creator: candidate.creator || '',
      licence: candidate.licence,
      licenceUrl: candidate.licenceUrl || '',
      licenceClass: candidate.licenceClass,
      licenceVerified: candidate.licenceVerified === true,
      sourceUrl: candidate.sourceUrl || '',
      provider: candidate.provider,
      title: candidate.title || '',
      width: fullInfo.width,
      height: fullInfo.height,
      createdAt: new Date().toISOString(),
    },
  };
}

// A stable identity for a photo across searches: its page on the provider, else its file URL.
function pictureKey(item) {
  return String(item.sourceUrl || item.upstream || item.url || '').slice(0, 120);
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
  // A Pixabay URL is only valid for 24 hours and must not be hotlinked, so its record is not reused here.
  if (/pixabay/i.test(String(record.provider || ''))) return null;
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

// A provider that answers 429 is asked again once after its Retry-After (at most two seconds), so a
// busy anonymous limit costs a short wait instead of the whole search.
async function searchWithRetry(provider, query, http) {
  try {
    return await provider.search(query, { http });
  } catch (error) {
    if (error.status !== 429) throw error;
    await new Promise((resolve) => setTimeout(resolve, Math.min(Number(error.retryAfter) || 1, 2) * 1000));
    return provider.search(query, { http });
  }
}

async function runSearch(provider, query, ctx) {
  const started = Date.now();
  try {
    const candidates = await searchWithRetry(provider, query, ctx.http);
    ctx.onEvent({ stage: 'search', ok: true, provider: provider.name, query, count: candidates.length, ms: Date.now() - started });
    return candidates;
  } catch (error) {
    ctx.onEvent({ stage: 'search', ok: false, provider: provider.name, query, reason: error.code || error.message, ms: Date.now() - started });
    return [];
  }
}

// Finds a validated picture for an item. Returns { image, reason }. image is null when nothing passed.
// A cached picture for each query is tried first. Then every query is searched at once on every
// provider, and the candidates are validated in rank order (provider, then query, then smaller file)
// a few at a time, until one passes or the budget runs out.
async function findPictureImage(options = {}) {
  const now = options.now || Date.now;
  const started = now();
  const budgetMs = options.budgetMs || 75000;
  const maxValidate = options.maxValidate || 6;
  const parallel = Math.max(1, options.parallel || 2);
  const providers = options.providers || activeProviders();
  const ctxBase = {
    client: options.client,
    model: options.model,
    callModel: options.callModel,
    transport: options.transport,
    http: options.http,
    scene: options.scene || '',
    keywords: options.keywords || [],
    onEvent: options.onEvent || (() => {}),
    cooldown: new Map(),
  };
  const queries = expandQueries(cleanQueries(options.queries, options.scene));
  const tried = new Set();
  // Pictures used lately are skipped, so back-to-back items do not show the same photo.
  const avoid = new Set((options.avoid || []).map(String));
  const seenBefore = (candidate) => avoid.has(pictureKey(candidate));
  const reasons = [];
  let validated = 0;
  const overBudget = () => now() - started > budgetMs;

  // A cached picture for a query is validated first. The providers are searched only if it fails.
  for (const query of queries) {
    if (validated >= maxValidate || overBudget()) break;
    const cached = await cachedCandidate(query).catch(() => null);
    if (!cached || tried.has(String(cached.url)) || seenBefore(cached)) continue;
    tried.add(String(cached.url));
    validated += 1;
    const outcome = eligible(cached) ? await checkCandidate(cached, { ...ctxBase, query }) : { reason: 'cached picture no longer eligible' };
    if (outcome.record && (await store.saveImage(outcome.record, outcome.blob))) {
      await store.rememberImageQuery(queryKey(query), outcome.record.id);
      return { image: publicImage(outcome.record), picture: { scene: outcome.record.description, keywords: outcome.record.keywords, key: pictureKey(outcome.record) }, reason: '' };
    }
    reasons.push(outcome.reason);
  }
  if (validated >= maxValidate || overBudget()) {
    reasons.push('time budget used');
    return { image: null, reason: reasons.slice(0, 4).join(' | ') };
  }

  // Every query goes to every provider at once. Results keep their rank: provider, query order, file size.
  const searched = await Promise.all(queries.map((query) => Promise.all(providers.map((provider) => runSearch(provider, query, ctxBase)))));
  const ranked = [];
  searched.forEach((perQuery, queryIndex) => {
    perQuery.forEach((candidates, providerIndex) => {
      candidates.forEach((candidate) => ranked.push({ candidate, query: queries[queryIndex], providerIndex, queryIndex }));
    });
  });
  ranked.sort((a, b) => a.providerIndex - b.providerIndex || a.queryIndex - b.queryIndex || (a.candidate.filesize || Infinity) - (b.candidate.filesize || Infinity));
  const fresh = [];
  const eligibleQueries = new Set();
  ranked.forEach(({ candidate, query }) => {
    const key = String(candidate.url || '');
    if (!eligible(candidate) || tried.has(key) || seenBefore(candidate)) return;
    tried.add(key);
    eligibleQueries.add(query);
    const sizeKey = `${candidate.width}x${candidate.height}:${String(candidate.title || '').toLowerCase()}`;
    if (fresh.some((item) => item.candidate.width && `${item.candidate.width}x${item.candidate.height}:${String(item.candidate.title || '').toLowerCase()}` === sizeKey)) return;
    fresh.push({ candidate, query });
  });
  queries.filter((query) => !eligibleQueries.has(query)).forEach((query) => reasons.push(`no eligible candidates for "${query}"`));

  for (let index = 0; index < fresh.length && validated < maxValidate && !overBudget(); index += parallel) {
    const batch = fresh.slice(index, index + Math.min(parallel, maxValidate - validated));
    validated += batch.length;
    const outcomes = await Promise.all(batch.map(({ candidate, query }) => checkCandidate(candidate, { ...ctxBase, query })));
    const hitIndex = outcomes.findIndex((outcome) => outcome.record);
    if (hitIndex >= 0) {
      const hit = outcomes[hitIndex];
      if (await store.saveImage(hit.record, hit.blob)) {
        await store.rememberImageQuery(queryKey(batch[hitIndex].query), hit.record.id);
        return { image: publicImage(hit.record), picture: { scene: hit.record.description, keywords: hit.record.keywords, key: pictureKey(hit.record) }, reason: '' };
      }
      reasons.push(`${hit.record.provider}: could not store the picture`);
      continue;
    }
    outcomes.forEach((outcome) => reasons.push(outcome.reason));
  }
  if (overBudget()) reasons.push('time budget used');
  return { image: null, reason: reasons.length ? reasons.slice(0, 4).join(' | ') : 'no candidate found' };
}

module.exports = {
  CC0_URL,
  buildValidatorPrompt,
  DDG_FILTER,
  expandQueries,
  DENY_HOSTS,
  MAX_BYTES,
  MIN_LONG_SIDE,
  PROVIDERS,
  activeProviders,
  parsePexels,
  parsePixabay,
  searchPexels,
  searchPixabay,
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
