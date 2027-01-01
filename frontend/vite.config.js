import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Vercel exposes this non-secret hostname at build time. Inject only this
  // hostname (not all Vercel environment variables) for generated share links.
  define: {
    __SV_PUBLIC_PRODUCTION_URL__: JSON.stringify(process.env.VERCEL_PROJECT_PRODUCTION_URL || ''),
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
  },
});
