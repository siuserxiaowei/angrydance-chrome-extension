export const SITE_ORIGIN = 'https://angrydance.com';
export const MAX_IMAGE_URL_LENGTH = 1800;
export const MAX_PROMPT_LENGTH = 500;
export const UTM_SOURCE = 'chrome_extension';

const VALID_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV6_V4_MAPPED_HEX_RE = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i;
const IPV6_V4_MAPPED_DOT_RE = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i;

const SITE_LOCALE_PREFIX_MAP = Object.freeze({
  en: '',
  ja: '',
  ko: '',
  zh_CN: '/zh',
  zh: '/zh',
  'zh-cn': '/zh',
  es: '/es',
  pt_BR: '/pt',
  pt: '/pt',
  'pt-br': '/pt',
});

/**
 * Maps any extension locale code to angrydance.com's 4 live site locale prefixes.
 * `en`, `ja`, and `ko` resolve to `""` to avoid 301 redirect hops.
 *
 * @param {string | undefined} locale
 * @returns {string}
 */
export function getSiteLocalePrefix(locale) {
  if (typeof locale !== 'string' || !locale.trim()) {
    return '';
  }
  const trimmed = locale.trim();
  if (Object.prototype.hasOwnProperty.call(SITE_LOCALE_PREFIX_MAP, trimmed)) {
    return SITE_LOCALE_PREFIX_MAP[trimmed];
  }
  const lowered = trimmed.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(SITE_LOCALE_PREFIX_MAP, lowered)) {
    return SITE_LOCALE_PREFIX_MAP[lowered];
  }
  if (lowered.startsWith('zh')) return '/zh';
  if (lowered.startsWith('es')) return '/es';
  if (lowered.startsWith('pt')) return '/pt';
  return '';
}

/**
 * Checks whether 4 IPv4 octets fall in private, loopback, link-local, or non-routable ranges.
 *
 * @param {number} a
 * @param {number} b
 * @param {number} c
 * @param {number} d
 * @returns {boolean}
 */
function isPrivateIpv4Octets(a, b, c, d) {
  if (
    [a, b, c, d].some(
      (n) => !Number.isInteger(n) || n < 0 || n > 255
    )
  ) {
    return true;
  }
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  return false;
}

/**
 * Returns true if the parsed hostname points to localhost, private networks,
 * link-local addresses, or internal DNS suffixes.
 *
 * @param {string} rawHostname
 * @returns {boolean}
 */
function isPrivateOrBlockedHost(rawHostname) {
  if (typeof rawHostname !== 'string' || !rawHostname) {
    return true;
  }

  let host = rawHostname.toLowerCase().replace(/\.+$/, '');
  if (!host) {
    return true;
  }

  // Strip IPv6 brackets from URL.hostname (e.g. "[::1]" -> "::1").
  const isBracketedIpv6 = host.startsWith('[') && host.endsWith(']');
  if (isBracketedIpv6) {
    host = host.slice(1, -1);
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }

  // Check IPv4 dotted quad.
  const ipv4Match = IPV4_RE.exec(host);
  if (ipv4Match) {
    return isPrivateIpv4Octets(
      Number(ipv4Match[1]),
      Number(ipv4Match[2]),
      Number(ipv4Match[3]),
      Number(ipv4Match[4])
    );
  }

  // Check IPv6 addresses (loopback, unspecified, ULA, link-local, IPv4-mapped private).
  if (isBracketedIpv6 || host.includes(':')) {
    if (
      host === '::1' ||
      host === '::' ||
      host === '0:0:0:0:0:0:0:1' ||
      host === '0:0:0:0:0:0:0:0'
    ) {
      return true;
    }

    const mappedHex = IPV6_V4_MAPPED_HEX_RE.exec(host);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      return isPrivateIpv4Octets(
        (hi >> 8) & 0xff,
        hi & 0xff,
        (lo >> 8) & 0xff,
        lo & 0xff
      );
    }

    const mappedDot = IPV6_V4_MAPPED_DOT_RE.exec(host);
    if (mappedDot) {
      const m = IPV4_RE.exec(mappedDot[1]);
      if (!m) return true;
      return isPrivateIpv4Octets(
        Number(m[1]),
        Number(m[2]),
        Number(m[3]),
        Number(m[4])
      );
    }

    // Unique local (fc00::/7) and link-local (fe80::/10).
    if (/^(fc|fd|fe[89ab])/i.test(host)) {
      return true;
    }

    return false;
  }

  // Reject single-label intranet hostnames without a TLD dot.
  if (!host.includes('.')) {
    return true;
  }

  return false;
}

/**
 * Validates that a candidate image URL is a public http/https URL safe to forward
 * to Angry Dance Studio via hash fragment.
 *
 * Rejects non-http(s), data:, blob:, oversized (>1800 chars), credential-bearing URLs,
 * localhost, loopback, private RFC1918 / link-local IPv4/IPv6, and .local/.internal hosts.
 *
 * @param {unknown} raw
 * @returns {string | null} Normalized URL string if safe and public, otherwise null.
 */
export function validatePublicImageUrl(raw) {
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LENGTH) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return null;
  }

  if (parsed.href.length > MAX_IMAGE_URL_LENGTH) {
    return null;
  }

  return parsed.href;
}

/**
 * Builds a clean, localized Angry Dance launch URL with strict query-before-hash ordering
 * and privacy-safe `#image=<encoded>` hash forwarding.
 *
 * @param {object} [options]
 * @param {string} [options.effectId] - Target effect slug (or `'studio'` for root studio).
 * @param {string} [options.path] - Explicit site path (e.g. `'/'`, `'/tools/bpm-beat-sync-calculator'`).
 * @param {string} [options.locale] - Extension locale (`en`, `zh_CN`, `ja`, `ko`, `es`, `pt_BR`).
 * @param {string} [options.surface] - Attribution surface for `utm_medium` (e.g. `'popup_hero'`, `'context_menu'`).
 * @param {string} [options.imageUrl] - Optional candidate image URL (validated & placed in `#image=`).
 * @param {string} [options.prompt] - Optional prompt prefill placed in `?prompt=`.
 * @param {string} [options.campaign] - Optional `utm_campaign`.
 * @param {string} [options.content] - Optional `utm_content`.
 * @returns {string}
 */
export function buildLaunchUrl({
  effectId,
  path,
  locale = 'en',
  surface = 'popup',
  imageUrl,
  prompt,
  campaign,
  content,
} = {}) {
  // Pass through verified non-angrydance external URLs (e.g. GitHub Pages docs).
  if (typeof path === 'string' && /^https?:\/\//i.test(path.trim())) {
    try {
      const ext = new URL(path.trim());
      if (ext.origin !== SITE_ORIGIN) {
        return ext.href;
      }
      path = ext.pathname;
    } catch {
      path = '/';
    }
  }

  const rawEffect =
    typeof effectId === 'string' && VALID_SLUG_RE.test(effectId.trim())
      ? effectId.trim().toLowerCase()
      : '';

  let basePath;
  if (typeof path === 'string' && path.trim()) {
    const cleaned = path.trim().split('#')[0].split('?')[0];
    basePath = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  } else if (rawEffect && rawEffect !== 'studio') {
    basePath = `/effects/${rawEffect}`;
  } else {
    basePath = '/';
  }

  const prefix = getSiteLocalePrefix(locale);
  const alreadyLocalized = /^\/(zh|es|pt)(\/|$)/.test(basePath);
  let localizedPath;
  if (!prefix || alreadyLocalized) {
    localizedPath = basePath;
  } else {
    localizedPath = basePath === '/' ? prefix : `${prefix}${basePath}`;
  }

  const url = new URL(localizedPath, SITE_ORIGIN);

  if (rawEffect && rawEffect !== 'studio') {
    url.searchParams.set('tool', rawEffect);
  }

  if (typeof prompt === 'string' && prompt.trim()) {
    url.searchParams.set(
      'prompt',
      prompt.trim().slice(0, MAX_PROMPT_LENGTH)
    );
  }

  url.searchParams.set('utm_source', UTM_SOURCE);
  url.searchParams.set(
    'utm_medium',
    typeof surface === 'string' && surface.trim() ? surface.trim() : 'popup'
  );

  if (typeof campaign === 'string' && campaign.trim()) {
    url.searchParams.set('utm_campaign', campaign.trim());
  }

  if (typeof content === 'string' && content.trim()) {
    url.searchParams.set('utm_content', content.trim());
  }

  const validImage = imageUrl ? validatePublicImageUrl(imageUrl) : null;
  if (validImage) {
    url.hash = `image=${encodeURIComponent(validImage)}`;
  } else if (basePath === '/' || rawEffect === 'studio') {
    url.hash = 'studio';
  }

  return url.href;
}
