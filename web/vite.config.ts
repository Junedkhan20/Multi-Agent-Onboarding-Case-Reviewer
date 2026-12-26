import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { PORT = '4000' } = loadEnv(mode, '..', 'PORT');
  return {
    plugins: [react(), tailwindcss()],
    build: {
      // The Content-Security-Policy allows fonts from this origin only, not from data: URLs.
      assetsInlineLimit: 0,
      // Ant Design makes the main file large. Pages load on demand, in files of their own.
      chunkSizeWarningLimit: 1200,
    },
    // Same-origin in development too, so the API needs no CORS.
    server: { port: 5173, proxy: { '/api': `http://127.0.0.1:${PORT}` } },
  };
});
