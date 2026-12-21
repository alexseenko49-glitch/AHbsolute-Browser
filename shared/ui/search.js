// AHbsolute Browser — omnibox logic shared by all platforms:
// URL-vs-query detection, search URL building, suggestion endpoints.
// Pure module (no DOM) — unit-tested in shared/tests.
//
// NOTE: android/app/src/main/java/com/ahbsolute/browser/SearchEngines.kt mirrors
// this logic for the native Android omnibox. Keep the two in sync.

export const SEARCH_ENGINES = {
  google: {
    name: 'Google',
    search: 'https://www.google.com/search?q=%s',
    suggest: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s',
  },
  yandex: {
    name: 'Яндекс',
    search: 'https://yandex.ru/search/?text=%s',
    suggest: 'https://suggest.yandex.ru/suggest-ff.cgi?part=%s',
  },
  bing: {
    name: 'Bing',
    search: 'https://www.bing.com/search?q=%s',
    suggest: 'https://api.bing.com/osjson.aspx?query=%s',
  },
  duckduckgo: {
    name: 'DuckDuckGo',
    search: 'https://duckduckgo.com/?q=%s',
    suggest: 'https://duckduckgo.com/ac/?type=list&q=%s',
  },
};

/** Internal pages reachable through the ahb:// scheme. */
export const INTERNAL_PAGES = ['newtab', 'settings', 'history', 'bookmarks'];

// Top-level domains we recognise for bare "word.tld" inputs without a scheme.
// Two-letter TLDs are accepted (country codes) except a few that are really
// file extensions; longer TLDs must be in this list of popular gTLDs. Anything
// else ("node.js", "report.pdf", "weather") is searched. Users can always type
// an explicit https:// to force navigation.
const NOT_CC_TLD = new Set(['js', 'ts', 'rb', 'kt', 'db', 'hs', 'cs', 'gz', 'xz']);
const GTLDS = new Set(
  (
    'com net org info biz edu gov mil int name pro mobi asia tel travel museum aero coop jobs cat post xxx ' +
    'app dev page io ai xyz online site store shop tech blog cloud club top live news space website fun ' +
    'world today life art design studio media agency digital network email link click host press social ' +
    'games game video music tv one wiki guru solutions services support software systems center company ' +
    'group team zone city moscow tatar kim ltd inc llc gmbh bank finance money law health care school ' +
    'academy education science global int localhost test example invalid onion ' +
    'рф рус онлайн сайт москва дети орг ком укр бел срб қаз'
  ).split(' '),
);
function isKnownTld(tld) {
  const t = tld.toLowerCase();
  if (t.startsWith('xn--')) return true;
  if (/^[a-z]{2}$/.test(t)) return !NOT_CC_TLD.has(t);
  return GTLDS.has(t);
}
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

/**
 * Classifies omnibox input.
 * @returns {{ type: 'url' | 'search' | 'empty', url?: string, query?: string }}
 */
export function classifyInput(raw) {
  const input = String(raw ?? '').trim();
  if (!input) return { type: 'empty' };

  // Explicit search prefix: "? cats" always searches.
  if (input.startsWith('?')) return { type: 'search', query: input.slice(1).trim() };

  // Whitespace inside → a query (URLs can't contain raw spaces).
  if (/\s/.test(input)) return { type: 'search', query: input };

  // Internal pages: ahb://settings, ahb:settings, about:settings shorthand.
  const internal = input.match(/^(?:ahb:(?:\/\/)?|about:)([a-z]+)\/?$/i);
  if (internal && INTERNAL_PAGES.includes(internal[1].toLowerCase())) {
    return { type: 'url', url: `ahb://${internal[1].toLowerCase()}` };
  }
  if (/^about:blank$/i.test(input)) return { type: 'url', url: 'about:blank' };

  // Explicit scheme.
  const scheme = input.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme) {
    const s = scheme[1].toLowerCase();
    if (s === 'http' || s === 'https') {
      try {
        return { type: 'url', url: new URL(input).href };
      } catch {
        return { type: 'search', query: input };
      }
    }
    if (s === 'file' || s === 'view-source' || s === 'data' || s === 'mailto') {
      return { type: 'url', url: input };
    }
    // "localhost:3000" or "example.com:8080/path" — scheme-looking host:port.
    if (!/^[a-z][a-z0-9+.-]*:\d+/i.test(input)) {
      // Unknown schemes (javascript:, chrome:, …) are searched, never executed.
      return { type: 'search', query: input };
    }
  }

  // Host-like input without scheme.
  const hostPart = input.split(/[/?#]/)[0];
  const [host, port] = splitHostPort(hostPart);
  if (port !== null && !/^\d{1,5}$/.test(port)) return { type: 'search', query: input };

  const lower = host.toLowerCase();
  const isLocal = lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local');
  const isIp = IPV4.test(lower) || /^\[[0-9a-f:]+\]$/i.test(lower);
  const labels = lower.split('.');
  const looksLikeDomain =
    labels.length >= 2 &&
    labels.every((l) => /^[a-z0-9\u00a1-\uffff](?:[a-z0-9\u00a1-\uffff-]*[a-z0-9\u00a1-\uffff])?$/i.test(l)) &&
    isKnownTld(labels[labels.length - 1]);

  if (isLocal || isIp || looksLikeDomain) {
    // Local addresses default to http, everything else to https.
    const proto = isLocal || isIp ? 'http' : 'https';
    try {
      return { type: 'url', url: new URL(`${proto}://${input}`).href };
    } catch {
      /* fall through to search */
    }
  }
  return { type: 'search', query: input };
}

function splitHostPort(hostPart) {
  if (hostPart.startsWith('[')) {
    const end = hostPart.indexOf(']');
    const host = hostPart.slice(0, end + 1);
    const rest = hostPart.slice(end + 1);
    return [host, rest.startsWith(':') ? rest.slice(1) : null];
  }
  const idx = hostPart.lastIndexOf(':');
  if (idx === -1) return [hostPart, null];
  return [hostPart.slice(0, idx), hostPart.slice(idx + 1)];
}

/** Resolves the search URL template for the given search settings. */
export function searchTemplate(search) {
  if (search?.engine === 'custom' && typeof search.customTemplate === 'string' && search.customTemplate.includes('%s')) {
    return search.customTemplate;
  }
  return (SEARCH_ENGINES[search?.engine] || SEARCH_ENGINES.google).search;
}

/** Builds a search URL; `%s` is replaced by the URI-encoded query (all occurrences). */
export function buildSearchUrl(search, query) {
  const q = encodeURIComponent(String(query ?? '').trim()).replace(/%20/g, '+');
  return searchTemplate(search).split('%s').join(q);
}

/** Suggestion endpoint (OpenSearch JSON format) or null for custom engines. */
export function suggestUrl(search, query) {
  const eng = SEARCH_ENGINES[search?.engine];
  if (!eng || !eng.suggest) return null;
  return eng.suggest.replace('%s', encodeURIComponent(String(query ?? '')));
}

/** Parses an OpenSearch suggestion response `["q", ["a","b",…]]` defensively. */
export function parseSuggestions(json, limit = 6) {
  try {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    if (Array.isArray(data) && Array.isArray(data[1])) {
      return data[1].filter((s) => typeof s === 'string').slice(0, limit);
    }
    // DuckDuckGo non-list format: [{phrase: "..."}]
    if (Array.isArray(data)) {
      return data.map((x) => x && x.phrase).filter((s) => typeof s === 'string').slice(0, limit);
    }
  } catch {
    /* ignore */
  }
  return [];
}

/** Resolves omnibox input to the URL that should be loaded. */
export function resolveInput(raw, search) {
  const c = classifyInput(raw);
  if (c.type === 'empty') return null;
  if (c.type === 'url') return c.url;
  return buildSearchUrl(search, c.query);
}

/** Pretty URL for display in the omnibox (hides scheme for https, keeps ahb://). */
export function displayUrl(url) {
  if (!url) return '';
  if (url.startsWith('ahb://newtab')) return '';
  try {
    const u = new URL(url);
    if (u.protocol === 'https:') return decodeSafe(url.slice('https://'.length)).replace(/\/$/, '');
  } catch {
    /* ignore */
  }
  return url;
}

function decodeSafe(s) {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
}
