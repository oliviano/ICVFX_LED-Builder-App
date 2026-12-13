import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Production builds get a strict Content Security Policy: everything is bundled,
// and user media is only reachable through the app's own media:// protocol.
// (Not applied in dev, where Vite's hot reload needs inline scripts and websockets.)
const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: media:",
  "media-src 'self' blob: media:",
  "connect-src 'self' data: blob: media:",
  "worker-src 'self' blob:",
].join('; ');

const cspPlugin: Plugin = {
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`),
};

export default defineConfig({
  plugins: [react(), tailwindcss(), cspPlugin],
  // Pre-bundle the heavy dependencies up front so the first launch doesn't open on a blank window.
  optimizeDeps: {
    include: [
      'react',
      'react-dom/client',
      'three',
      'three/addons/loaders/OBJLoader.js',
      '@react-three/fiber',
      '@react-three/drei',
      'zustand',
      'zustand/react/shallow',
      'lucide-react',
      'radix-ui',
      'clsx',
      'tailwind-merge',
      'class-variance-authority',
    ],
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src/renderer'),
      '@shared': path.resolve(import.meta.dirname, 'src/shared'),
    },
  },
});
