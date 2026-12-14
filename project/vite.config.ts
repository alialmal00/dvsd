import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

const SPA_ROUTES = [
  'login',
  'logout',
  'register',
  'verify',
  'forgot-password',
  'reset-password',
  'select-role',
  'admin',
  'admin/content',
  'about',
  'terms',
  'privacy',
  'blog',
  'contact',
  'faq',
  'app',
  'app/take-class-exam',
  'student',
  'teacher',
  'university',
  'dashboard',
  'panel',
  'home',
];

function spaFallbackCopies() {
  return {
    name: 'spa-fallback-copies',
    apply: 'build' as const,
    closeBundle() {
      const dist = path.resolve(__dirname, 'dist');
      const indexFile = path.join(dist, 'index.html');
      if (!fs.existsSync(indexFile)) return;
      const html = fs.readFileSync(indexFile, 'utf8');
      for (const route of SPA_ROUTES) {
        const dir = path.join(dist, route);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), html);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), spaFallbackCopies()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 6484,
    allowedHosts: true,
  },
});
