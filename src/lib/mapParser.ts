import type { Doctor } from '../types';

export interface LatLng {
  lat: number;
  lng: number;
}

export type MapResolveSource = 'exact' | 'url' | 'html' | 'pluscode' | 'dms' | 'geocode';

export interface ResolveMapResult {
  coords?: string;
  resolvedUrl?: string;
  placeName?: string;
  matchedQuery?: string;
  source?: MapResolveSource;
  precision?: 'exact' | 'approx';
  approxLevel?: 'name' | 'street' | 'city';
  error?: string;
}

export interface MapEmbedInfo {
  src: string | null;
  mode: 'exact' | 'query' | 'address' | null;
  queryLabel?: string;
}

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
const OLC_SEPARATOR = '+';
const OLC_PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];
const OLC_GRID_ROWS = 5;
const OLC_GRID_COLS = 4;

/** Convert Arabic-Indic / Persian digits and Arabic punctuation to ASCII equivalents */
export function normalizeDigits(raw: string): string {
  if (!raw) return '';
  let out = raw;
  for (let i = 0; i < 10; i++) {
    out = out.replaceAll(ARABIC_INDIC_DIGITS[i], String(i));
    out = out.replaceAll(EXTENDED_ARABIC_DIGITS[i], String(i));
  }
  return out
    .replace(/٫/g, '.')
    .replace(/،/g, ',')
    .replace(/−/g, '-')
    .replace(/[′’‘]/g, "'")
    .replace(/[″“”]/g, '"')
    .replace(/º/g, '°');
}

export function formatCoordPair(lat: number, lng: number): string {
  return `${Number(lat.toFixed(6))},${Number(lng.toFixed(6))}`;
}

export function validLatLngNumbers(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

function validLatLngPair(latStr: string, lngStr: string): string | null {
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!validLatLngNumbers(lat, lng)) return null;
  return formatCoordPair(lat, lng);
}

/** Extract clean HTTPS URL from pasted share text, or normalize protocol-less Google Maps links */
export function normalizeMapInput(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const embedded = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (embedded) return embedded[0].replace(/[),.;\]،؛]+$/, '');
  if (
    /^(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps|share\.google|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/(?:maps|share\.google))/i.test(
      trimmed
    )
  ) {
    return `https://${trimmed.replace(/[),.;\]،؛]+$/, '')}`;
  }
  return trimmed;
}

function decodeMapVariants(raw: string): string[] {
  const unescaped = raw
    .replace(/&amp;/gi, '&')
    .replace(/&#61;/gi, '=')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\//g, '/');
  const out = [unescaped];
  let curr = unescaped;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(curr);
      if (next === curr) break;
      out.push(next);
      curr = next;
    } catch {
      break;
    }
  }
  return out;
}

/** Parse Degrees-Minutes-Seconds like 33°20'26.2"N 44°24'03.2"E */
export function parseDmsCoords(raw?: string): string | null {
  if (!raw) return null;
  const s = normalizeDigits(raw);
  const partRe =
    /(?:([NSEW])\s*)?(\d{1,3})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:\.\d+)?)\s*"?\s*([NSEW])?/gi;
  const matches = Array.from(s.matchAll(partRe));
  if (matches.length < 2) return null;

  const parseOne = (m: RegExpMatchArray): { val: number; hemi: string } | null => {
    const hemi = (m[1] || m[5] || '').toUpperCase();
    const deg = Number(m[2]);
    const min = Number(m[3]);
    const sec = Number(m[4]);
    if (!Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) return null;
    if (min >= 60 || sec >= 60) return null;
    let val = deg + min / 60 + sec / 3600;
    if (hemi === 'S' || hemi === 'W') val = -val;
    return { val, hemi };
  };

  const a = parseOne(matches[0]);
  const b = parseOne(matches[1]);
  if (!a || !b) return null;

  let lat = a.val;
  let lng = b.val;
  if (
    (a.hemi === 'E' || a.hemi === 'W') &&
    (b.hemi === 'N' || b.hemi === 'S')
  ) {
    lat = b.val;
    lng = a.val;
  }
  if (!validLatLngNumbers(lat, lng)) return null;
  return formatCoordPair(lat, lng);
}

/** Offline Open Location Code (full Plus Code >= 8 chars, e.g. 7H768C93+8R) decoder */
export function decodeFullPlusCode(raw?: string): string | null {
  if (!raw) return null;
  const match = raw
    .toUpperCase()
    .match(/\b([23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,5})\b/);
  if (!match) return null;
  const clean = match[1].replace(OLC_SEPARATOR, '');
  if (clean.length < 10) return null;

  let lat = 0;
  let lng = 0;
  let latRes = 20;
  let lngRes = 20;

  const pairLen = Math.min(clean.length, 10);
  for (let i = 0; i < pairLen; i += 2) {
    const latDigit = OLC_ALPHABET.indexOf(clean[i]);
    const lngDigit = OLC_ALPHABET.indexOf(clean[i + 1]);
    if (latDigit < 0 || lngDigit < 0) return null;
    const step = OLC_PAIR_RESOLUTIONS[i / 2];
    lat += latDigit * step;
    lng += lngDigit * step;
    latRes = step;
    lngRes = step;
  }

  for (let i = 10; i < clean.length && i < 15; i++) {
    const idx = OLC_ALPHABET.indexOf(clean[i]);
    if (idx < 0) break;
    const row = Math.floor(idx / OLC_GRID_COLS);
    const col = idx % OLC_GRID_COLS;
    latRes /= OLC_GRID_ROWS;
    lngRes /= OLC_GRID_COLS;
    lat += row * latRes;
    lng += col * lngRes;
  }

  const finalLat = lat - 90 + latRes / 2;
  const finalLng = lng - 180 + lngRes / 2;
  if (!validLatLngNumbers(finalLat, finalLng)) return null;
  return formatCoordPair(finalLat, finalLng);
}

/** Match coordinates in strict accuracy order (exact building pin beats camera viewport) */
export function extractCoordsWithMeta(
  raw?: string
): { coords: string; source: MapResolveSource } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const variants = decodeMapVariants(trimmed);

  for (const rawVar of variants) {
    const s = normalizeDigits(rawVar);

    // 1. Exact Google Maps building pin (!3dLAT!4dLNG)
    const mPin = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    if (mPin) {
      const p = validLatLngPair(mPin[1], mPin[2]);
      if (p) return { coords: p, source: 'exact' };
    }

    // 2. Google Maps embed pb format (!2dLNG!3dLAT)
    const mEmbed = s.match(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,2}\.\d+)/);
    if (mEmbed) {
      const p = validLatLngPair(mEmbed[2], mEmbed[1]);
      if (p) return { coords: p, source: 'exact' };
    }

    // 3. Explicit URL query params (intentionally skip generic staticmap?center=)
    const mQ = s.match(
      /[?&](?:q|ll|query|destination|daddr|saddr|viewpoint|markers)=(?:[^&]*?(?:%7C|\|))?(-?\d{1,2}\.\d+)[,\s+]+(-?\d{1,3}\.\d+)/i
    );
    if (mQ) {
      const p = validLatLngPair(mQ[1], mQ[2]);
      if (p) return { coords: p, source: 'url' };
    }

    // 4. Path coordinates (/maps/place/33.3,+44.4 or /maps/dir//33.3,44.4)
    const mPath = s.match(
      /\/maps\/(?:search|place|dir)\/(?:[^?#]*\/)?(-?\d{1,2}\.\d+)\s*,\s*\+?\s*(-?\d{1,3}\.\d+)/i
    );
    if (mPath) {
      const p = validLatLngPair(mPath[1], mPath[2]);
      if (p) return { coords: p, source: 'url' };
    }

    // 5. DMS coordinates inside text or URL
    const dms = parseDmsCoords(s);
    if (dms) return { coords: dms, source: 'dms' };

    // NOTE: Intentionally skip Google Maps viewport camera center (@LAT,LNG)
    // because @lat,lng represents the screen center, NOT the exact clinic pin.

    // 7. Full offline Plus Code
    const plus = decodeFullPlusCode(s);
    if (plus) return { coords: plus, source: 'pluscode' };

    // 8. Bare decimal pair (handles Arabic digits & Arabic comma via normalizeDigits)
    const mBare = s.match(/^\s*(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)\s*$/);
    if (mBare) {
      const p = validLatLngPair(mBare[1], mBare[2]);
      if (p) return { coords: p, source: 'exact' };
    }

    // 9. Standalone decimal pair embedded inside short share note (only when no URL is present)
    if (!/https?:\/\//i.test(s)) {
      const mEmbedded = s.match(/(?:^|\s)(-?\d{1,2}\.\d{3,})\s*[,\s]\s*(-?\d{1,3}\.\d{3,})(?:\s|$)/);
      if (mEmbedded) {
        const p = validLatLngPair(mEmbedded[1], mEmbedded[2]);
        if (p) return { coords: p, source: 'exact' };
      }
    }
  }

  return null;
}

export function extractExactCoords(raw?: string): string | null {
  return extractCoordsWithMeta(raw)?.coords || null;
}

function safeDecodeParam(value: string): string {
  let curr = value.replace(/\+/g, ' ');
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(curr);
      if (next === curr) break;
      curr = next;
    } catch {
      break;
    }
  }
  return curr.replace(/\s+/g, ' ').trim();
}

/** Extract meaningful place name / address / short Plus Code query from a Maps link or shared text */
export function extractPlaceQuery(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const isGeneric = (q: string) => {
    const low = q.trim().toLowerCase();
    return (
      !low ||
      low.length < 3 ||
      low === 'google maps' ||
      low === 'maps' ||
      low === 'خرائط google' ||
      low === 'خرائط كوكل' ||
      /^https?:/i.test(low) ||
      /^\d+$/.test(low)
    );
  };

  // Match on HTML/JS-unescaped string first so %26 (&) inside q= never splits the query,
  // then safely percent-decode the captured value into readable Arabic/UTF-8 text.
  const variants = decodeMapVariants(trimmed);
  for (const variant of variants) {
    // /maps/place/Al+Amal+Pharmacy/
    const mPlace = variant.match(/\/maps\/place\/([^/@?#]+)/i);
    if (mPlace?.[1]) {
      const candidate = safeDecodeParam(mPlace[1]);
      if (!isGeneric(candidate) && !extractExactCoords(candidate)) return candidate;
    }

    // /maps/search/?api=1&query=... or ?q=...
    const mQ = variant.match(/[?&](?:q|query|destination)=([^&#]+)/i);
    if (mQ?.[1]) {
      const candidate = safeDecodeParam(mQ[1]);
      if (
        !isGeneric(candidate) &&
        !/^(?:cid|ftid|place_id):/i.test(candidate) &&
        !extractExactCoords(candidate)
      ) {
        return candidate;
      }
    }

    // /maps/search/NAME
    const mSearchPath = variant.match(/\/maps\/search\/([^/?#]+)/i);
    if (mSearchPath?.[1]) {
      const candidate = safeDecodeParam(mSearchPath[1]);
      if (!isGeneric(candidate) && !extractExactCoords(candidate)) return candidate;
    }
  }

  // Non-URL lines accompanying a shared link (e.g. "صيدلية الأمل\nhttps://maps.app.goo.gl/...")
  const textWithoutUrls = trimmed
    .replace(/https?:\/\/[^\s"'<>]+/gi, ' ')
    .replace(/\b(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps|share\.google)\/\S+/gi, ' ')
    .replace(/[•|·\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (textWithoutUrls && !isGeneric(textWithoutUrls) && textWithoutUrls.length <= 160) {
    return textWithoutUrls;
  }

  return null;
}

export function isShortMapsUrl(url?: string): boolean {
  if (!url) return false;
  const normalized = normalizeMapInput(url);
  return /^https?:\/\/(?:maps\.app\.goo\.gl|share\.google|(?:goo\.gl|g\.co)\/maps)\//i.test(
    normalized
  );
}

export function isDirectMapValue(raw?: string): boolean {
  if (!raw) return false;
  const s = normalizeMapInput(raw);
  return /^https?:\/\//i.test(s) || !!extractExactCoords(s);
}

export function getDoctorMapsUrl(doc: Partial<Doctor>, defaultDistrict = ''): string {
  const coords = extractExactCoords(doc.coords) || extractExactCoords(doc.mapLink);
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`;
  }
  const normalized = normalizeMapInput(doc.mapLink);
  if (normalized && /^https?:\/\//i.test(normalized)) {
    return normalized.replace(/^http:\/\//i, 'https://');
  }
  const parts = [doc.name, doc.pharmacy, doc.mainStreet, doc.subStreet, doc.district || defaultDistrict]
    .map((x) => (x || '').trim())
    .filter(Boolean);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(' '))}`;
}

/** Build the best possible inline Google Maps iframe URL for displaying a doctor directly inside the app */
export function getMapEmbedInfo(
  doc: Partial<Doctor> | null,
  zoom: number,
  mapType: 'm' | 'k',
  defaultDistrict = ''
): MapEmbedInfo {
  if (!doc) return { src: null, mode: null };
  const exact = extractExactCoords(doc.coords) || extractExactCoords(doc.mapLink);
  if (exact) {
    return {
      src: `https://maps.google.com/maps?q=${encodeURIComponent(exact)}&z=${zoom}&t=${mapType}&output=embed`,
      mode: 'exact',
      queryLabel: exact,
    };
  }
  const placeQuery = extractPlaceQuery(doc.mapLink);
  if (placeQuery) {
    return {
      src: `https://maps.google.com/maps?q=${encodeURIComponent(placeQuery)}&z=${zoom}&t=${mapType}&output=embed`,
      mode: 'query',
      queryLabel: placeQuery,
    };
  }
  const addrParts = [doc.pharmacy, doc.mainStreet, doc.subStreet, doc.district || defaultDistrict]
    .map((x) => (x || '').trim())
    .filter(Boolean);
  if (addrParts.length >= 2) {
    const label = addrParts.join(' ');
    return {
      src: `https://maps.google.com/maps?q=${encodeURIComponent(label)}&z=${zoom}&t=${mapType}&output=embed`,
      mode: 'address',
      queryLabel: label,
    };
  }
  return { src: null, mode: null };
}

export function parseLatLng(raw?: string | null): LatLng | null {
  const coords = extractExactCoords(raw || undefined);
  if (!coords) return null;
  const [latStr, lngStr] = coords.split(',');
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!validLatLngNumbers(lat, lng)) return null;
  return { lat, lng };
}

/** Resolve any shared Google Maps link via backend proxy (with optional place hint for short Plus Codes / ambiguous names) */
export async function resolveShortMapUrl(
  url: string,
  hint = ''
): Promise<ResolveMapResult> {
  const trimmed = (url || '').trim();
  const direct = extractCoordsWithMeta(trimmed);
  const normalized = normalizeMapInput(trimmed);
  const placeFromText = extractPlaceQuery(trimmed);

  if (direct) {
    return {
      coords: direct.coords,
      resolvedUrl: normalized,
      placeName: placeFromText || undefined,
      source: direct.source,
      precision: 'exact',
    };
  }

  try {
    const res = await fetch('/api/resolve-map-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: trimmed,
        hint: (hint || placeFromText || '').slice(0, 200),
      }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        error:
          'خدمة فك الروابط غير مفعّلة على هذه النسخة بعد. حدّث النشر أو ألصق الإحداثيات مباشرة.',
      };
    }
    const data = (await res.json()) as ResolveMapResult;
    if (!res.ok) {
      return {
        error: data.error || 'تعذر فك الرابط.',
        resolvedUrl: data.resolvedUrl,
        placeName: data.placeName || placeFromText || undefined,
      };
    }
    if (!data.coords || data.precision === 'approx' || data.source === 'geocode') {
      return {
        error:
          data.error ||
          'لا يحتوي هذا الرابط على موقع دقيق مضبوط — لم يتم عرض أو حفظ أي موقع تقريبي.',
        resolvedUrl: data.resolvedUrl,
        placeName: data.placeName || placeFromText || undefined,
      };
    }
    return {
      coords: data.coords,
      resolvedUrl: data.resolvedUrl,
      placeName: data.placeName || placeFromText || undefined,
      source: data.source || 'url',
      precision: 'exact',
    };
  } catch {
    return { error: 'تأكد من توفر الإنترنت لفك الروابط المختصرة.' };
  }
}
