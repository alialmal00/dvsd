// Production server for the React single-page app
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 6484;

app.disable('x-powered-by');
app.set('trust proxy', 1);

const distPath = path.join(__dirname, 'dist');
const publicPath = path.join(__dirname, 'public');

app.use((req, res, next) => {
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
});

try {
  const compression = await import('compression');
  app.use(compression.default({ threshold: 1024 }));
} catch (_) {
  // compression is optional
}

// Compatibility: بعضی buildهای قدیمی یا cache مرورگر هنوز /index.css را درخواست می‌کنند.
// برای جلوگیری از MIME error، یک CSS خالی با type صحیح برمی‌گردانیم.
app.get('/index.css', (req, res) => {
  res.type('text/css; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.send('/* index.css intentionally empty; styles are bundled by Vite */\n');
});

// اگر سایت پشت Cloudflare نباشد یا اسکریپت چالش توسط HTML/cache درخواست شود،
// نباید fallback با text/plain/html باعث خطای MIME شود. یک JS خالی و امن برمی‌گردانیم.
app.get('/cdn-cgi/challenge-platform/scripts/jsd/main.js', (req, res) => {
  res.type('application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.send(';\n');
});

const staticOptions = {
  dotfiles: 'deny',
  index: false,
  fallthrough: true,
  maxAge: '1d',
  immutable: true,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    if (filePath.endsWith('.js')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    }
    if (filePath.endsWith('.css')) {
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
    }
    if (/\.(png|jpg|jpeg|webp|gif|svg|ico|woff2?)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    }
  }
};

if (fs.existsSync(publicPath)) {
  app.use(express.static(publicPath, { ...staticOptions, maxAge: '1h', immutable: false }));
}

if (fs.existsSync(distPath)) {
  app.use(express.static(distPath, staticOptions));
}

app.get('/health', (req, res) => res.json({ status: 'OK', service: 'frontend' }));

// SPA fallback: every non-file route should return index.html
app.get('*', (req, res) => {
  // اگر درخواست برای فایل واقعی/استاتیک است و وجود ندارد، نباید index.html برگردانیم؛
  // وگرنه مرورگر برای فایل‌های CSS/JS خطای MIME text/html می‌گیرد.
  if (path.extname(req.path)) {
    return res.status(404).type('text/plain').send('Static asset not found');
  }

  const indexPath = path.join(distPath, 'index.html');

  if (!fs.existsSync(indexPath)) {
    res.status(500).type('html').send(`
      <!doctype html>
      <html lang="fa" dir="rtl">
        <head><meta charset="utf-8"><title>آزمونیک</title></head>
        <body style="font-family:sans-serif;padding:24px">
          <h1>اپلیکیشن هنوز build نشده است</h1>
          <p>لطفاً دستور <code>npm run build</code> را اجرا کنید و سپس سرور را ری‌استارت کنید.</p>
        </body>
      </html>
    `);
    return;
  }

  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(indexPath);
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Frontend server running on port ${PORT}`);
  console.log(`Serving React build from: ${distPath}`);
});

server.keepAliveTimeout = Number(process.env.KEEP_ALIVE_TIMEOUT_MS || 65000);
server.headersTimeout = Number(process.env.HEADERS_TIMEOUT_MS || 70000);
server.requestTimeout = Number(process.env.REQUEST_TIMEOUT_MS || 60000);

function shutdown(signal) {
  console.log(`${signal} received, shutting down frontend gracefully...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
