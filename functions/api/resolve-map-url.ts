const GOOGLE_DOMAIN_RE = /^(?:(?:www|maps)\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i;
const CONSENT_DOMAIN_RE = /^consent\.google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i;
const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
const OLC_PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
  Cookie:
    'CONSENT=YES+cb.20210720-07-p0.en+FX+410; SOCS=CAISHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiA_LyaBg',
};

function normalizeDigits(raw: string): string {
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

function formatPair(lat: number, lng: number): string {
  return `${Number(lat.toFixed(6))},${Number(lng.toFixed(6))}`;
}

function validNumbers(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

function validPair(latStr: string, lngStr: string): string | null {
  const lat = Number(latStr);
  const lng = Number(lngStr);
  return validNumbers(lat, lng) ? formatPair(lat, lng) : null;
}

function cleanInputUrl(raw: string): string {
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

function isGoogleSorryUrl(parsed: URL): boolean {
  return GOOGLE_DOMAIN_RE.test(parsed.hostname.toLowerCase()) && parsed.pathname.startsWith('/sorry');
}

function isAllowedMapUrl(raw: string, allowHelpers = false): URL | null {
  try {
    const cleaned = cleanInputUrl(raw).replace(/^http:\/\//i, 'https://');
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || parsed.port) return null;
    const host = parsed.hostname.toLowerCase();

    if (host === 'maps.app.goo.gl' || host === 'share.google') return parsed;
    if ((host === 'goo.gl' || host === 'g.co') && parsed.pathname.startsWith('/maps')) {
      return parsed;
    }
    if (allowHelpers && CONSENT_DOMAIN_RE.test(host)) return parsed;
    if (GOOGLE_DOMAIN_RE.test(host)) {
      if (host.startsWith('maps.')) return parsed;
      if (parsed.pathname.startsWith('/maps')) return parsed;
      if (allowHelpers && (parsed.pathname === '/share.google' || parsed.pathname === '/url')) {
        return parsed;
      }
      if (
        parsed.pathname === '/' &&
        (parsed.searchParams.has('q') || parsed.searchParams.has('ll') || parsed.searchParams.has('cid'))
      ) {
        return parsed;
      }
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

function unwrapHelperUrl(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  if (CONSENT_DOMAIN_RE.test(host)) {
    const cont = parsed.searchParams.get('continue');
    if (!cont) return null;
    const valid = isAllowedMapUrl(cont, true);
    return valid ? valid.toString() : null;
  }
  if (GOOGLE_DOMAIN_RE.test(host) && parsed.pathname === '/url') {
    const target = parsed.searchParams.get('q') || parsed.searchParams.get('url');
    if (!target) return null;
    const valid = isAllowedMapUrl(target, true);
    return valid ? valid.toString() : null;
  }
  return null;
}

function decodeCandidate(raw: string): string[] {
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

function parseDmsCoords(raw: string): string | null {
  const s = normalizeDigits(raw);
  const partRe =
    /(?:([NSEW])\s*)?(\d{1,3})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:\.\d+)?)\s*"?\s*([NSEW])?/gi;
  const matches = Array.from(s.matchAll(partRe));
  if (matches.length < 2) return null;
  const parseOne = (m: RegExpMatchArray) => {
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
  if ((a.hemi === 'E' || a.hemi === 'W') && (b.hemi === 'N' || b.hemi === 'S')) {
    lat = b.val;
    lng = a.val;
  }
  return validNumbers(lat, lng) ? formatPair(lat, lng) : null;
}

function decodeFullPlusCode(raw: string): string | null {
  const match = raw
    .toUpperCase()
    .match(/\b([23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,5})\b/);
  if (!match) return null;
  const clean = match[1].replace('+', '');
  if (clean.length < 10) return null;
  let lat = 0;
  let lng = 0;
  let latRes = 20;
  let lngRes = 20;
  for (let i = 0; i < 10; i += 2) {
    const ld = OLC_ALPHABET.indexOf(clean[i]);
    const lg = OLC_ALPHABET.indexOf(clean[i + 1]);
    if (ld < 0 || lg < 0) return null;
    const step = OLC_PAIR_RESOLUTIONS[i / 2];
    lat += ld * step;
    lng += lg * step;
    latRes = step;
    lngRes = step;
  }
  for (let i = 10; i < clean.length && i < 15; i++) {
    const idx = OLC_ALPHABET.indexOf(clean[i]);
    if (idx < 0) break;
    latRes /= 5;
    lngRes /= 4;
    lat += Math.floor(idx / 4) * latRes;
    lng += (idx % 4) * lngRes;
  }
  const fLat = lat - 90 + latRes / 2;
  const fLng = lng - 180 + lngRes / 2;
  return validNumbers(fLat, fLng) ? formatPair(fLat, fLng) : null;
}

function extractCoordsWithSource(
  raw: string
): { coords: string; source: 'exact' | 'url' | 'dms' | 'pluscode' } | null {
  if (!raw) return null;
  for (const rawVar of decodeCandidate(raw.trim())) {
    const s = normalizeDigits(rawVar);
    const mPin = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    if (mPin) {
      const p = validPair(mPin[1], mPin[2]);
      if (p) return { coords: p, source: 'exact' };
    }
    const mEmbed = s.match(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,2}\.\d+)/);
    if (mEmbed) {
      const p = validPair(mEmbed[2], mEmbed[1]);
      if (p) return { coords: p, source: 'exact' };
    }
    const mQ = s.match(
      /[?&](?:q|ll|query|destination|daddr|saddr|viewpoint|markers)=(?:[^&]*?(?:%7C|\|))?(-?\d{1,2}\.\d+)[,\s+]+(-?\d{1,3}\.\d+)/i
    );
    if (mQ) {
      const p = validPair(mQ[1], mQ[2]);
      if (p) return { coords: p, source: 'url' };
    }
    const mPath = s.match(
      /\/maps\/(?:search|place|dir)\/(?:[^?#]*\/)?(-?\d{1,2}\.\d+)\s*,\s*\+?\s*(-?\d{1,3}\.\d+)/i
    );
    if (mPath) {
      const p = validPair(mPath[1], mPath[2]);
      if (p) return { coords: p, source: 'url' };
    }
    const dms = parseDmsCoords(s);
    if (dms) return { coords: dms, source: 'dms' };
    const mAt = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    if (mAt) {
      const p = validPair(mAt[1], mAt[2]);
      if (p) return { coords: p, source: 'url' };
    }
    const plus = decodeFullPlusCode(s);
    if (plus) return { coords: plus, source: 'pluscode' };
    const mBare = s.match(/^\s*(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)\s*$/);
    if (mBare) {
      const p = validPair(mBare[1], mBare[2]);
      if (p) return { coords: p, source: 'exact' };
    }
  }
  return null;
}

function isGenericPlaceName(name: string): boolean {
  const low = name.trim().toLowerCase();
  return (
    !low ||
    low.length < 3 ||
    low === 'google maps' ||
    low === 'maps' ||
    low === 'google' ||
    low === 'find local businesses' ||
    low === 'خرائط google' ||
    low === 'خرائط كوكل' ||
    low.startsWith('http') ||
    /^\d+$/.test(low) ||
    /^(?:cid|ftid|place_id):/i.test(low)
  );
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

function extractPlaceNameFromUrlOrText(raw: string): string | null {
  if (!raw) return null;
  for (const variant of decodeCandidate(raw.trim())) {
    const mPlace = variant.match(/\/maps\/place\/([^/@?#]+)/i);
    if (mPlace?.[1]) {
      const c = safeDecodeParam(mPlace[1]);
      if (!isGenericPlaceName(c) && !extractCoordsWithSource(c)) return c;
    }
    const mQ = variant.match(/[?&](?:q|query|destination)=([^&#]+)/i);
    if (mQ?.[1]) {
      const c = safeDecodeParam(mQ[1]);
      if (!isGenericPlaceName(c) && !extractCoordsWithSource(c)) return c;
    }
    const mSearch = variant.match(/\/maps\/search\/([^/?#]+)/i);
    if (mSearch?.[1]) {
      const c = safeDecodeParam(mSearch[1]);
      if (!isGenericPlaceName(c) && !extractCoordsWithSource(c)) return c;
    }
  }
  const stripped = raw
    .replace(/https?:\/\/[^\s"'<>]+/gi, ' ')
    .replace(/\b(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps|share\.google)\/\S+/gi, ' ')
    .replace(/[•|·\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped && !isGenericPlaceName(stripped) && stripped.length <= 160) {
    return stripped;
  }
  return null;
}

function extractFromHtml(bodyText: string): {
  coords?: string;
  source?: 'html';
  nextUrl?: string;
  placeName?: string;
} {
  let placeName: string | undefined;
  const titleRaw =
    bodyText.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    bodyText.match(/<meta[^>]+itemprop=["']name["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    bodyText.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ||
    '';
  if (titleRaw) {
    const cleaned = titleRaw
      .replace(/\s*[-–|·]\s*(?:Google Maps|خرائط Google|Google).*$/i, '')
      .replace(/&amp;/gi, '&')
      .trim();
    if (cleaned && !isGenericPlaceName(cleaned) && cleaned.length <= 140) {
      placeName = cleaned;
    }
  }

  const metaPatterns = [
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i,
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'\s>]+)["']/i,
  ];
  for (const re of metaPatterns) {
    const match = bodyText.match(re)?.[1];
    if (!match) continue;
    const hit = extractCoordsWithSource(match);
    if (hit) return { coords: hit.coords, source: 'html', placeName };
    const next = isAllowedMapUrl(match, true);
    if (next) return { nextUrl: unwrapHelperUrl(next) || next.toString(), placeName };
  }

  const geoMatch = bodyText.match(
    /"GeoCoordinates"[\s\S]{0,200}?"latitude"\s*:\s*"?(-?\d{1,2}\.\d+)"?[\s\S]{0,80}?"longitude"\s*:\s*"?(-?\d{1,3}\.\d+)"?/i
  );
  if (geoMatch) {
    const p = validPair(geoMatch[1], geoMatch[2]);
    if (p) return { coords: p, source: 'html', placeName };
  }

  const staticImg =
    bodyText.match(/<meta[^>]+itemprop=["']image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    bodyText.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    '';
  if (staticImg && /markers=/i.test(staticImg)) {
    const markerHit = extractCoordsWithSource(staticImg);
    if (markerHit) return { coords: markerHit.coords, source: 'html', placeName };
  }

  const mapsUrls =
    bodyText.match(/https:\/\/(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps\/[^\s"'<>\\)]+/gi) || [];
  for (const u of mapsUrls.slice(0, 25)) {
    const hit = extractCoordsWithSource(u);
    if (hit) return { coords: hit.coords, source: 'html', placeName };
  }

  const pinMatch = bodyText.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (pinMatch) {
    const p = validPair(pinMatch[1], pinMatch[2]);
    if (p) return { coords: p, source: 'html', placeName };
  }

  const embedMatch = bodyText.match(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,2}\.\d+)/);
  if (embedMatch) {
    const p = validPair(embedMatch[2], embedMatch[1]);
    if (p) return { coords: p, source: 'html', placeName };
  }

  const jsRedirect = bodyText.match(
    /(?:location\.replace|window\.location\.href\s*=)\s*\(?\s*["'](https:\/\/[^"']+)["']/i
  )?.[1];
  if (jsRedirect) {
    const cleanTarget = isAllowedMapUrl(jsRedirect, true);
    if (cleanTarget) {
      return { nextUrl: unwrapHelperUrl(cleanTarget) || cleanTarget.toString(), placeName };
    }
  }

  const dynamicTarget = bodyText.match(
    /https:\/\/(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps(?:\/|\?)[^\s"'<>\\)]+/i
  )?.[0];
  if (dynamicTarget) {
    const cleanTarget = isAllowedMapUrl(dynamicTarget, false);
    if (cleanTarget) return { nextUrl: cleanTarget.toString(), placeName };
  }

  return { placeName };
}

interface GeoCandidate {
  query: string;
  level: 'name' | 'street' | 'city';
}

function buildProgressiveGeoQueries(raw: string): GeoCandidate[] {
  const decoded = safeDecodeParam(raw).slice(0, 180);
  if (!decoded || isGenericPlaceName(decoded)) return [];
  const seen = new Set<string>();
  const out: GeoCandidate[] = [];
  const push = (q: string, level: 'name' | 'street' | 'city') => {
    const clean = q.replace(/\s+/g, ' ').replace(/^[\s,،]+|[\s,،]+$/g, '').trim();
    if (!clean || isGenericPlaceName(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ query: clean, level });
  };

  const segments = decoded
    .split(/[,،]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  push(decoded, 'name');
  if (segments.length >= 3) {
    push(segments.slice(1).join(', '), 'street');
    if (segments.length >= 4) {
      push(segments.slice(2).join(', '), 'city');
      push(segments.slice(1, 3).join(', '), 'street');
    } else {
      push(segments.slice(segments.length - 2).join(', '), 'city');
    }
  } else if (segments.length === 2) {
    push(segments[1], 'city');
  }
  return out.slice(0, 4);
}

async function fetchNominatimSingle(
  clean: string
): Promise<{ coords: string; displayName?: string } | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3200);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=ar,en&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'MedRepFieldAssistant/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const arr = (await res.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
    const top = arr?.[0];
    if (!top?.lat || !top?.lon) return null;
    const pair = validPair(top.lat, top.lon);
    if (!pair) return null;
    return { coords: pair, displayName: top.display_name };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function geocodePlaceQuery(
  query: string
): Promise<{
  coords: string;
  displayName?: string;
  matchedQuery: string;
  approxLevel: 'name' | 'street' | 'city';
} | null> {
  const candidates = buildProgressiveGeoQueries(query);
  for (const cand of candidates) {
    const hit = await fetchNominatimSingle(cand.query);
    if (hit) {
      return {
        coords: hit.coords,
        displayName: hit.displayName,
        matchedQuery: cand.query,
        approxLevel: cand.level,
      };
    }
  }
  return null;
}

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

interface PagesEventContext {
  request: Request;
}

/** Cloudflare Pages Function mapped to POST /api/resolve-map-url */
export async function onRequestPost(context: PagesEventContext): Promise<Response> {
  let bodyObj: Record<string, unknown> = {};
  try {
    const rawText = await context.request.text();
    if (rawText.length > 16384) return jsonResponse({ error: 'طلب كبير جداً.' }, 413);
    const parsed = JSON.parse(rawText || '{}');
    if (parsed && typeof parsed === 'object') bodyObj = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'طلب غير صالح.' }, 400);
  }

  const rawInput = typeof bodyObj.url === 'string' ? bodyObj.url.trim() : '';
  const hintInput = typeof bodyObj.hint === 'string' ? bodyObj.hint.trim().slice(0, 200) : '';
  if (!rawInput || rawInput.length > 1500) {
    return jsonResponse({ error: 'رابط غير صالح.' }, 400);
  }

  let bestPlaceName = extractPlaceNameFromUrlOrText(rawInput) || undefined;
  const direct = extractCoordsWithSource(rawInput);
  if (direct) {
    return jsonResponse(
      {
        coords: direct.coords,
        resolvedUrl: cleanInputUrl(rawInput),
        placeName: bestPlaceName,
        source: direct.source,
        precision: 'exact',
      },
      200
    );
  }

  const initialUrl = isAllowedMapUrl(rawInput, true);
  if (!initialUrl) {
    if (rawInput.length >= 4 && !/https?:\/\//i.test(rawInput)) {
      const geo = await geocodePlaceQuery(
        hintInput && !rawInput.includes(hintInput) ? `${rawInput} ${hintInput}` : rawInput
      );
      if (geo) {
        return jsonResponse(
          {
            coords: geo.coords,
            placeName: bestPlaceName || rawInput,
            matchedQuery: geo.matchedQuery,
            approxLevel: geo.approxLevel,
            source: 'geocode',
            precision: 'approx',
          },
          200
        );
      }
    }
    return jsonResponse({ error: 'يُسمح فقط بروابط Google Maps الآمنة أو الإحداثيات.' }, 400);
  }

  const visited = new Set<string>();
  let lastValidMapsUrl = initialUrl.toString();

  try {
    let hops = 0;
    let finalUrlStr = unwrapHelperUrl(initialUrl) || initialUrl.toString();

    while (hops < 8) {
      const preHit = extractCoordsWithSource(finalUrlStr);
      if (preHit) {
        return jsonResponse(
          {
            coords: preHit.coords,
            resolvedUrl: finalUrlStr,
            placeName: bestPlaceName || extractPlaceNameFromUrlOrText(finalUrlStr) || undefined,
            source: preHit.source,
            precision: 'exact',
          },
          200
        );
      }

      if (!bestPlaceName) {
        bestPlaceName = extractPlaceNameFromUrlOrText(finalUrlStr) || undefined;
      }

      if (visited.has(finalUrlStr)) break;
      visited.add(finalUrlStr);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(finalUrlStr, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: FETCH_HEADERS,
        });

        if (response.status === 404) {
          return jsonResponse({ error: 'هذا الرابط غير صالح أو تم حذفه من Google Maps.' }, 404);
        }

        if (response.status >= 300 && response.status < 400) {
          const loc = response.headers.get('location');
          if (!loc) break;
          const nextParsed = new URL(loc, finalUrlStr);

          if (isGoogleSorryUrl(nextParsed)) break;

          const validated = isAllowedMapUrl(nextParsed.toString(), true);
          if (!validated) break;

          if (
            GOOGLE_DOMAIN_RE.test(validated.hostname.toLowerCase()) &&
            validated.pathname.startsWith('/maps')
          ) {
            lastValidMapsUrl = validated.toString();
          }

          const unwrapped = unwrapHelperUrl(validated);
          finalUrlStr = unwrapped || validated.toString();
          const redirHit = extractCoordsWithSource(finalUrlStr);
          if (redirHit) {
            return jsonResponse(
              {
                coords: redirHit.coords,
                resolvedUrl: finalUrlStr,
                placeName: bestPlaceName || extractPlaceNameFromUrlOrText(finalUrlStr) || undefined,
                source: redirHit.source,
                precision: 'exact',
              },
              200
            );
          }
          if (!bestPlaceName) {
            bestPlaceName = extractPlaceNameFromUrlOrText(finalUrlStr) || undefined;
          }
          hops += 1;
          continue;
        }

        const bodyText = (await response.text()).slice(0, 180000);
        const extracted = extractFromHtml(bodyText);
        if (extracted.placeName && !bestPlaceName) {
          bestPlaceName = extracted.placeName;
        }
        if (extracted.coords) {
          return jsonResponse(
            {
              coords: extracted.coords,
              resolvedUrl: lastValidMapsUrl,
              placeName: bestPlaceName,
              source: extracted.source || 'html',
              precision: 'exact',
            },
            200
          );
        }
        if (extracted.nextUrl && !visited.has(extracted.nextUrl)) {
          finalUrlStr = extracted.nextUrl;
          hops += 1;
          continue;
        }
        break;
      } finally {
        clearTimeout(timeout);
      }
    }

    const geoQuery = bestPlaceName || hintInput;
    if (geoQuery && !isGenericPlaceName(geoQuery)) {
      const geo = await geocodePlaceQuery(geoQuery);
      if (geo) {
        return jsonResponse(
          {
            coords: geo.coords,
            resolvedUrl: lastValidMapsUrl,
            placeName: bestPlaceName,
            matchedQuery: geo.matchedQuery,
            approxLevel: geo.approxLevel,
            source: 'geocode',
            precision: 'approx',
          },
          200
        );
      }
    }

    return jsonResponse(
      {
        error:
          'لم يُرجِع Google إحداثيات رقمية لهذا الرابط. يمكنك عرضه بالاسم داخل الخريطة أو تثبيت GPS.',
        resolvedUrl: lastValidMapsUrl,
        placeName: bestPlaceName,
      },
      422
    );
  } catch {
    return jsonResponse({ error: 'تعذر الاتصال بخدمة فك الرابط حالياً.' }, 502);
  }
}
