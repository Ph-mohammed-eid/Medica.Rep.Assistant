import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
    if ((host === 'google.com' || host === 'www.google.com') && !parsed.pathname.startsWith('/maps')) {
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
  const mQ = s.match(/[?&](?:q|ll|query|center|daddr|saddr)=(-?\d{1,2}\.\d+)[,%20\s+]+(-?\d{1,3}\.\d+)/i);
  if (mQ) return `${mQ[1]},${mQ[2]}`;
  const mAt = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  if (mAt) return `${mAt[1]},${mAt[2]}`;
  const mBare = s.match(/^\s*(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)\s*$/);
  if (mBare) return `${mBare[1]},${mBare[2]}`;
  return null;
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
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({ error: 'رابط غير صالح.' });
      return;
    }

    const directCoords = extractCoordsFromText(rawUrl);
    if (directCoords) {
      res.json({ coords: directCoords, resolvedUrl: rawUrl });
      return;
    }

    let currentUrl = isAllowedMapUrl(rawUrl);
    if (!currentUrl) {
      res.status(400).json({ error: 'يُسمح فقط بروابط Google Maps الآمنة.' });
      return;
    }

    try {
      let hops = 0;
      let finalUrlStr = currentUrl.toString();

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
            res.json({ coords: foundInUrl, resolvedUrl: finalUrlStr });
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
              res.json({ coords: coordsInRedirect, resolvedUrl: finalUrlStr });
              return;
            }
            hops += 1;
            continue;
          }

          // Fallback: inspect small prefix of HTML body for canonical og:url / coordinates
          const bodyText = (await response.text()).slice(0, 60000);
          const coordsInBody =
            extractCoordsFromText(bodyText.match(/meta[^>]+og:url[^>]+content="([^"]+)"/i)?.[1] || '') ||
            extractCoordsFromText(bodyText.match(/https:\/\/www\.google\.com\/maps[^\s"'<>]+/i)?.[0] || '');
          if (coordsInBody) {
            res.json({ coords: coordsInBody, resolvedUrl: finalUrlStr });
            return;
          }
          break;
        } finally {
          clearTimeout(timeout);
        }
      }

      res.status(422).json({
        error: 'لم يتم العثور على إحداثيات دقيقة داخل الرابط. يمكنك استخدام GPS أو لصق الرابط الطويل.',
        resolvedUrl: finalUrlStr,
      });
    } catch {
      res.status(502).json({ error: 'تعذر الوصول إلى خدمة فك الرابط حالياً.' });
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
