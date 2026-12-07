import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { registerApiRoutes } from './server/routes.js';
import { getDb, PUBLIC_PRODUCT_DIR } from './server/storage.js';

export function createApiOnlyApp(): express.Express {
  getDb();
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      frameguard: false,
    })
  );
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use('/uploads/products', express.static(PUBLIC_PRODUCT_DIR, { maxAge: '7d' }));

  // Serve dynamic OpenGraph metadata on /owner-accept when crawled by WhatsApp/Meta preview bots
  app.get('/owner-accept', (req, res, next) => {
    const ua = String(req.headers['user-agent'] || '');
    if (!/(whatsapp|facebookexternalhit|facebot|twitterbot|slackbot)/i.test(ua)) {
      return next();
    }
    const orderNum = typeof req.query.order === 'string' ? req.query.order.trim() : '';
    const db = getDb();
    const order = orderNum
      ? db.orders.find((o) => o.orderNumber === orderNum || o.id === orderNum)
      : undefined;
    const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .toString()
      .split(',')[0]
      .trim();
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '')
      .toString()
      .split(',')[0]
      .trim();
    const origin = host ? `${proto}://${host}` : '';
    const rawImg = order?.items[0]?.image || '';
    const ogImg = rawImg.startsWith('http') ? rawImg : rawImg && origin ? `${origin}${rawImg}` : '';
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const title = order
      ? `Accept Order ${order.orderNumber} · ${db.storeSettings.storeName}`
      : `Owner Order Acceptance · ${db.storeSettings.storeName}`;
    const desc = order
      ? `${order.items[0]?.title || 'Order'}${order.items.length > 1 ? ` + ${order.items.length - 1} more` : ''} — ₹${order.totalInr}`
      : 'Review and confirm customer orders on WhatsApp.';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${esc(title)}</title>` +
        `<meta property="og:title" content="${esc(title)}" />` +
        `<meta property="og:description" content="${esc(desc)}" />` +
        (ogImg ? `<meta property="og:image" content="${esc(ogImg)}" />` : '') +
        `<meta property="og:type" content="website" /></head><body></body></html>`
    );
  });

  registerApiRoutes(app);
  return app;
}

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  const app = createApiOnlyApp();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        return res.sendFile(indexHtml);
      }
      return res.status(404).send('Production build not found.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Printoo.3D_27 store server listening on http://localhost:${PORT}`);
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
