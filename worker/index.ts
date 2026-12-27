const GOOGLE_DOMAIN_RE = /^(?:(?:www|maps)\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i;
const CONSENT_DOMAIN_RE = /^consent\.google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i;

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  Cookie:
    'CONSENT=YES+cb.20210720-07-p0.en+FX+410; SOCS=CAISHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiA_LyaBg',
};

function cleanInputUrl(raw: string): string {
  const trimmed = raw.trim();
  const embedded = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (embedded) return embedded[0].replace(/[),.;\]]+$/, '');
  if (
    /^(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps|share\.google|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/(?:maps|share\.google))/i.test(
      trimmed
    )
  ) {
    return `https://${trimmed.replace(/[),.;\]]+$/, '')}`;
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
    if (allowHelpers && CONSENT_DOMAIN_RE.test(host)) {
      return parsed;
    }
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

function validPair(latStr: string, lngStr: string): string | null {
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return null;
  return `${latStr},${lngStr}`;
}

function decodeCandidate(raw: string): string[] {
  const unescaped = raw
    .replace(/&amp;/gi, '&')
    .replace(/&#61;/gi, '=')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\//g, '/');
  const out = [unescaped];
  let curr = unescaped;
  for (let i = 0; i < 2; i++) {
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

function matchCoordsFromUrl(s: string): string | null {
  const mPin = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (mPin) {
    const p = validPair(mPin[1], mPin[2]);
    if (p) return p;
  }
  const mEmbed = s.match(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,2}\.\d+)/);
  if (mEmbed) {
    const p = validPair(mEmbed[2], mEmbed[1]);
    if (p) return p;
  }
  // Note: intentionally exclude generic staticmap?center= which may reflect server IP location
  const mQ = s.match(
    /[?&](?:q|ll|query|destination|daddr|saddr|viewpoint|markers)=(?:[^&]*?(?:%7C|\|))?(-?\d{1,2}\.\d+)[,\s+]+(-?\d{1,3}\.\d+)/i
  );
  if (mQ) {
    const p = validPair(mQ[1], mQ[2]);
    if (p) return p;
  }
  const mPath = s.match(
    /\/maps\/(?:search|place|dir)\/(?:[^?#]*\/)?(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i
  );
  if (mPath) {
    const p = validPair(mPath[1], mPath[2]);
    if (p) return p;
  }
  const mAt = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  if (mAt) {
    const p = validPair(mAt[1], mAt[2]);
    if (p) return p;
  }
  const mBare = s.match(/^\s*(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)\s*$/);
  if (mBare) {
    const p = validPair(mBare[1], mBare[2]);
    if (p) return p;
  }
  return null;
}

function extractCoordsFromText(raw: string): string | null {
  if (!raw) return null;
  for (const variant of decodeCandidate(raw.trim())) {
    const hit = matchCoordsFromUrl(variant);
    if (hit) return hit;
  }
  return null;
}

function extractFromHtml(bodyText: string): { coords?: string; nextUrl?: string } {
  const metaPatterns = [
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i,
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'\s>]+)["']/i,
  ];
  for (const re of metaPatterns) {
    const match = bodyText.match(re)?.[1];
    if (!match) continue;
    const coords = extractCoordsFromText(match);
    if (coords) return { coords };
    const next = isAllowedMapUrl(match, true);
    if (next) {
      return { nextUrl: unwrapHelperUrl(next) || next.toString() };
    }
  }

  // Only trust explicit place-pin markers from staticmap (never generic center=)
  const staticImg =
    bodyText.match(/<meta[^>]+itemprop=["']image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    bodyText.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    '';
  if (staticImg && /markers=/i.test(staticImg)) {
    const markerCoords = extractCoordsFromText(staticImg);
    if (markerCoords) return { coords: markerCoords };
  }

  // Check explicit embedded Google Maps URLs with pin coordinates (!3d...!4d... or /place/...@...)
  const mapsUrls =
    bodyText.match(/https:\/\/(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps\/[^\s"'<>\\)]+/gi) || [];
  for (const u of mapsUrls.slice(0, 20)) {
    const coords = extractCoordsFromText(u);
    if (coords) return { coords };
  }

  // Check unambiguous pin pattern !3dLAT!4dLNG directly inside HTML payload
  const pinMatch = bodyText.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (pinMatch) {
    const p = validPair(pinMatch[1], pinMatch[2]);
    if (p) return { coords: p };
  }

  // Check share.google / Firebase Dynamic Links embedded target URL
  const dynamicTarget = bodyText.match(
    /https:\/\/(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps(?:\/|\?)[^\s"'<>\\)]+/i
  )?.[0];
  if (dynamicTarget) {
    const cleanTarget = isAllowedMapUrl(dynamicTarget, false);
    if (cleanTarget) {
      return { nextUrl: cleanTarget.toString() };
    }
  }

  return {};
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

async function handleResolveMapUrl(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }

  let bodyObj: Record<string, unknown> = {};
  try {
    const rawText = await request.text();
    if (rawText.length > 16384) {
      return jsonResponse({ error: 'طلب كبير جداً.' }, 413);
    }
    const parsed = JSON.parse(rawText || '{}');
    if (parsed && typeof parsed === 'object') {
      bodyObj = parsed as Record<string, unknown>;
    }
  } catch {
    return jsonResponse({ error: 'طلب غير صالح.' }, 400);
  }

  const rawInput = typeof bodyObj.url === 'string' ? bodyObj.url.trim() : '';
  if (!rawInput || rawInput.length > 1500) {
    return jsonResponse({ error: 'رابط غير صالح.' }, 400);
  }

  const directCoords = extractCoordsFromText(rawInput);
  if (directCoords) {
    return jsonResponse({ coords: directCoords, resolvedUrl: cleanInputUrl(rawInput) }, 200);
  }

  const initialUrl = isAllowedMapUrl(rawInput, true);
  if (!initialUrl) {
    return jsonResponse({ error: 'يُسمح فقط بروابط Google Maps الآمنة.' }, 400);
  }

  const visited = new Set<string>();
  let lastValidMapsUrl = initialUrl.toString();

  try {
    let hops = 0;
    let finalUrlStr = unwrapHelperUrl(initialUrl) || initialUrl.toString();

    while (hops < 8) {
      const foundBeforeFetch = extractCoordsFromText(finalUrlStr);
      if (foundBeforeFetch) {
        return jsonResponse({ coords: foundBeforeFetch, resolvedUrl: finalUrlStr }, 200);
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
          return jsonResponse(
            { error: 'هذا الرابط غير صالح أو تم حذفه من Google Maps.' },
            404
          );
        }

        if (response.status >= 300 && response.status < 400) {
          const loc = response.headers.get('location');
          if (!loc) break;
          const nextParsed = new URL(loc, finalUrlStr);

          if (isGoogleSorryUrl(nextParsed)) {
            return jsonResponse(
              {
                error:
                  'حظرت خوادم Google هذا الفحص التلقائي مؤقتاً — يمكنك فتح الرابط مباشرة أو تثبيت GPS.',
                resolvedUrl: lastValidMapsUrl,
              },
              422
            );
          }

          const validated = isAllowedMapUrl(nextParsed.toString(), true);
          if (!validated) {
            return jsonResponse(
              {
                error:
                  'هذا الرابط يحوّل إلى صفحة خارج Google Maps (ربما رابط بحث share.google). افتح الموقع في تطبيق الخرائط وانسخ الرابط أو استخدم GPS.',
                resolvedUrl: lastValidMapsUrl,
              },
              422
            );
          }

          if (
            GOOGLE_DOMAIN_RE.test(validated.hostname.toLowerCase()) &&
            validated.pathname.startsWith('/maps')
          ) {
            lastValidMapsUrl = validated.toString();
          }

          const unwrapped = unwrapHelperUrl(validated);
          finalUrlStr = unwrapped || validated.toString();
          const coordsInRedirect = extractCoordsFromText(finalUrlStr);
          if (coordsInRedirect) {
            return jsonResponse({ coords: coordsInRedirect, resolvedUrl: finalUrlStr }, 200);
          }
          hops += 1;
          continue;
        }

        const bodyText = (await response.text()).slice(0, 180000);
        const extracted = extractFromHtml(bodyText);
        if (extracted.coords) {
          return jsonResponse({ coords: extracted.coords, resolvedUrl: lastValidMapsUrl }, 200);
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

    return jsonResponse(
      {
        error:
          'لم يحتوي هذا الرابط على إحداثيات ثابتة — يمكنك فتحه مباشرة في الخرائط، أو تثبيت موقعك (GPS)، أو لصق الإحداثيات.',
        resolvedUrl: lastValidMapsUrl,
      },
      422
    );
  } catch {
    return jsonResponse({ error: 'تعذر الاتصال بخدمة فك الرابط حالياً.' }, 502);
  }
}

interface WorkerEnv {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return jsonResponse({ ok: true }, 200);
    }
    if (url.pathname === '/api/resolve-map-url') {
      return handleResolveMapUrl(request);
    }
    return env.ASSETS.fetch(request);
  },
};
