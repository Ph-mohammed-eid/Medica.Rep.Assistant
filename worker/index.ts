const ALLOWED_MAP_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'google.com',
  'www.google.com',
  'maps.google.com',
]);

function isAllowedMapUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_MAP_HOSTS.has(host)) return null;
    if (host === 'goo.gl' && !parsed.pathname.startsWith('/maps')) return null;
    if (
      (host === 'google.com' || host === 'www.google.com') &&
      !parsed.pathname.startsWith('/maps')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractCoordsFromText(raw: string): string | null {
  if (!raw) return null;
  const s = raw.trim();
  const mPin = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (mPin) return `${mPin[1]},${mPin[2]}`;
  const mQ = s.match(
    /[?&](?:q|ll|query|center|daddr|saddr)=(-?\d{1,2}\.\d+)[,%20\s+]+(-?\d{1,3}\.\d+)/i
  );
  if (mQ) return `${mQ[1]},${mQ[2]}`;
  const mAt = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  if (mAt) return `${mAt[1]},${mAt[2]}`;
  const mBare = s.match(/^\s*(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)\s*$/);
  if (mBare) return `${mBare[1]},${mBare[2]}`;
  return null;
}

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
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

  const rawUrl = typeof bodyObj.url === 'string' ? bodyObj.url.trim() : '';
  if (!rawUrl || rawUrl.length > 1000) {
    return jsonResponse({ error: 'رابط غير صالح.' }, 400);
  }

  const directCoords = extractCoordsFromText(rawUrl);
  if (directCoords) {
    return jsonResponse({ coords: directCoords, resolvedUrl: rawUrl }, 200);
  }

  const initialUrl = isAllowedMapUrl(rawUrl);
  if (!initialUrl) {
    return jsonResponse({ error: 'يُسمح فقط بروابط Google Maps الآمنة.' }, 400);
  }

  try {
    let hops = 0;
    let finalUrlStr = initialUrl.toString();

    while (hops < 6) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch(finalUrlStr, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; MapLinkResolver/1.0)',
          },
        });

        const foundInUrl = extractCoordsFromText(finalUrlStr);
        if (foundInUrl) {
          return jsonResponse({ coords: foundInUrl, resolvedUrl: finalUrlStr }, 200);
        }

        if (response.status >= 300 && response.status < 400) {
          const loc = response.headers.get('location');
          if (!loc) break;
          const nextParsed = new URL(loc, finalUrlStr);
          const validated = isAllowedMapUrl(nextParsed.toString());
          if (!validated) {
            return jsonResponse({ error: 'الرابط المُعاد توجيهه ليس من Google Maps.' }, 400);
          }
          finalUrlStr = validated.toString();
          const coordsInRedirect = extractCoordsFromText(finalUrlStr);
          if (coordsInRedirect) {
            return jsonResponse({ coords: coordsInRedirect, resolvedUrl: finalUrlStr }, 200);
          }
          hops += 1;
          continue;
        }

        const bodyText = (await response.text()).slice(0, 60000);
        const coordsInBody =
          extractCoordsFromText(
            bodyText.match(/meta[^>]+og:url[^>]+content="([^"]+)"/i)?.[1] || ''
          ) ||
          extractCoordsFromText(
            bodyText.match(/https:\/\/www\.google\.com\/maps[^\s"'<>]+/i)?.[0] || ''
          );
        if (coordsInBody) {
          return jsonResponse({ coords: coordsInBody, resolvedUrl: finalUrlStr }, 200);
        }
        break;
      } finally {
        clearTimeout(timeout);
      }
    }

    return jsonResponse(
      {
        error:
          'لم يتم العثور على إحداثيات دقيقة داخل الرابط. يمكنك استخدام GPS أو لصق الرابط الطويل.',
        resolvedUrl: finalUrlStr,
      },
      422
    );
  } catch {
    return jsonResponse({ error: 'تعذر الوصول إلى خدمة فك الرابط حالياً.' }, 502);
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
