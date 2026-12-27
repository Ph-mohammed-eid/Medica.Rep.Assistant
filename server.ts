import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GOOGLE_DOMAIN_RE = /^(?:(?:www|maps)\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i;
const CONSENT_DOMAIN_RE = /^consent\.google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i;

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

function cleanInputUrl(raw: string): string {
  const trimmed = raw.trim();
  const embedded = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (embedded) return embedded[0].replace(/[),.;\]]+$/, '');
  if (/^(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps|share\.google|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps)\//i.test(trimmed)) {
    return `https://${trimmed.replace(/[),.;\]]+$/, '')}`;
  }
  return trimmed;
}

function isAllowedMapUrl(raw: string, allowConsent = false): URL | null {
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
    if (allowConsent && CONSENT_DOMAIN_RE.test(host)) {
      return parsed;
    }
    if (GOOGLE_DOMAIN_RE.test(host)) {
      if (host.startsWith('maps.')) return parsed;
      if (parsed.pathname.startsWith('/maps')) return parsed;
      if (parsed.pathname === '/' && (parsed.searchParams.has('q') || parsed.searchParams.has('ll'))) {
        return parsed;
      }
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

function unwrapConsentUrl(parsed: URL): string | null {
  if (!CONSENT_DOMAIN_RE.test(parsed.hostname.toLowerCase())) return null;
  const cont = parsed.searchParams.get('continue');
  if (!cont) return null;
  const valid = isAllowedMapUrl(cont, false);
  return valid ? valid.toString() : null;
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

function matchCoordsSingle(s: string): string | null {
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
  const mQ = s.match(
    /[?&](?:q|ll|query|center|destination|daddr|saddr|viewpoint|markers)=(?:[^&]*?(?:%7C|\|))?(-?\d{1,2}\.\d+)[,\s+]+(-?\d{1,3}\.\d+)/i
  );
  if (mQ) {
    const p = validPair(mQ[1], mQ[2]);
    if (p) return p;
  }
  const mPath = s.match(/\/maps\/(?:search|place|dir)\/(?:[^?#]*\/)?(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i);
  if (mPath) {
    const p = validPair(mPath[1], mPath[2]);
    if (p) return p;
  }
  const mAt = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  if (mAt) {
    const p = validPair(mAt[1], mAt[2]);
    if (p) return p;
  }
  const mJson = s.match(
    /"(?:lat|latitude)"\s*:\s*(-?\d{1,2}\.\d+)\s*,\s*"(?:lng|lon|longitude)"\s*:\s*(-?\d{1,3}\.\d+)/i
  );
  if (mJson) {
    const p = validPair(mJson[1], mJson[2]);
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
    const hit = matchCoordsSingle(variant);
    if (hit) return hit;
  }
  return null;
}

function extractCoordsFromHtml(bodyText: string): { coords?: string; nextUrl?: string } {
  const patterns = [
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i,
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    /<meta[^>]+itemprop=["']image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'\s>]+)["']/i,
  ];
  for (const re of patterns) {
    const match = bodyText.match(re)?.[1];
    if (!match) continue;
    const coords = extractCoordsFromText(match);
    if (coords) return { coords };
    const next = isAllowedMapUrl(match, true);
    if (next) {
      const unwrapped = unwrapConsentUrl(next);
      return { nextUrl: unwrapped || next.toString() };
    }
  }

  const mapsUrls = bodyText.match(/https:\/\/(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps[^\s"'<>\\)]+/gi) || [];
  for (const u of mapsUrls.slice(0, 15)) {
    const coords = extractCoordsFromText(u);
    if (coords) return { coords };
  }

  const staticMap = bodyText.match(/https:\/\/maps\.google(?:apis)?\.com\/maps\/api\/staticmap[^\s"'<>\\)]+/i)?.[0];
  if (staticMap) {
    const coords = extractCoordsFromText(staticMap);
    if (coords) return { coords };
  }

  const rawHit = extractCoordsFromText(bodyText);
  if (rawHit) return { coords: rawHit };

  return {};
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/resolve-map-url', async (req, res) => {
    const rawInput = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawInput || rawInput.length > 1500) {
      res.status(400).json({ error: 'رابط غير صالح.' });
      return;
    }

    const directCoords = extractCoordsFromText(rawInput);
    if (directCoords) {
      res.json({ coords: directCoords, resolvedUrl: cleanInputUrl(rawInput) });
      return;
    }

    const initialUrl = isAllowedMapUrl(rawInput, true);
    if (!initialUrl) {
      res.status(400).json({ error: 'يُسمح فقط بروابط Google Maps الآمنة.' });
      return;
    }

    try {
      let hops = 0;
      let finalUrlStr = unwrapConsentUrl(initialUrl) || initialUrl.toString();

      while (hops < 8) {
        const foundBeforeFetch = extractCoordsFromText(finalUrlStr);
        if (foundBeforeFetch) {
          res.json({ coords: foundBeforeFetch, resolvedUrl: finalUrlStr });
          return;
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        try {
          const response = await fetch(finalUrlStr, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: FETCH_HEADERS,
          });

          if (response.status >= 300 && response.status < 400) {
            const loc = response.headers.get('location');
            if (!loc) break;
            const nextParsed = new URL(loc, finalUrlStr);
            const validated = isAllowedMapUrl(nextParsed.toString(), true);
            if (!validated) {
              res.status(400).json({ error: 'الرابط المُعاد توجيهه ليس من Google Maps.' });
              return;
            }
            const unwrapped = unwrapConsentUrl(validated);
            finalUrlStr = unwrapped || validated.toString();
            const coordsInRedirect = extractCoordsFromText(finalUrlStr);
            if (coordsInRedirect) {
              res.json({ coords: coordsInRedirect, resolvedUrl: finalUrlStr });
              return;
            }
            hops += 1;
            continue;
          }

          const bodyText = (await response.text()).slice(0, 150000);
          const extracted = extractCoordsFromHtml(bodyText);
          if (extracted.coords) {
            res.json({ coords: extracted.coords, resolvedUrl: finalUrlStr });
            return;
          }
          if (extracted.nextUrl && extracted.nextUrl !== finalUrlStr) {
            finalUrlStr = extracted.nextUrl;
            hops += 1;
            continue;
          }
          break;
        } finally {
          clearTimeout(timeout);
        }
      }

      res.status(422).json({
        error:
          'لم تظهر إحداثيات دقيقة داخل الرابط المختصر. افتح الرابط ثم انسخ الإحداثيات أو استخدم GPS.',
        resolvedUrl: finalUrlStr,
      });
    } catch {
      res.status(502).json({ error: 'تعذر الاتصال بخدمة فك الرابط حالياً.' });
    }
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
