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

interface ServerlessReq {
  method?: string;
  body?: unknown;
}

interface ServerlessRes {
  status: (code: number) => ServerlessRes;
  json: (payload: Record<string, unknown>) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: ServerlessReq, res: ServerlessRes): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  let bodyObj: Record<string, unknown> = {};
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed === 'object') bodyObj = parsed as Record<string, unknown>;
    } catch {
      res.status(400).json({ error: 'طلب غير صالح.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    bodyObj = req.body as Record<string, unknown>;
  }

  const rawUrl = typeof bodyObj.url === 'string' ? bodyObj.url.trim() : '';
  if (!rawUrl || rawUrl.length > 1000) {
    res.status(400).json({ error: 'رابط غير صالح.' });
    return;
  }

  const directCoords = extractCoordsFromText(rawUrl);
  if (directCoords) {
    res.status(200).json({ coords: directCoords, resolvedUrl: rawUrl });
    return;
  }

  const initialUrl = isAllowedMapUrl(rawUrl);
  if (!initialUrl) {
    res.status(400).json({ error: 'يُسمح فقط بروابط Google Maps الآمنة.' });
    return;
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
          res.status(200).json({ coords: foundInUrl, resolvedUrl: finalUrlStr });
          return;
        }

        if (response.status >= 300 && response.status < 400) {
          const loc = response.headers.get('location');
          if (!loc) break;
          const nextParsed = new URL(loc, finalUrlStr);
          const validated = isAllowedMapUrl(nextParsed.toString());
          if (!validated) {
            res.status(400).json({ error: 'الرابط المُعاد توجيهه ليس من Google Maps.' });
            return;
          }
          finalUrlStr = validated.toString();
          const coordsInRedirect = extractCoordsFromText(finalUrlStr);
          if (coordsInRedirect) {
            res.status(200).json({ coords: coordsInRedirect, resolvedUrl: finalUrlStr });
            return;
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
          res.status(200).json({ coords: coordsInBody, resolvedUrl: finalUrlStr });
          return;
        }
        break;
      } finally {
        clearTimeout(timeout);
      }
    }

    res.status(422).json({
      error:
        'لم يتم العثور على إحداثيات دقيقة داخل الرابط. يمكنك استخدام GPS أو لصق الرابط الطويل.',
      resolvedUrl: finalUrlStr,
    });
  } catch {
    res.status(502).json({ error: 'تعذر الوصول إلى خدمة فك الرابط حالياً.' });
  }
}
