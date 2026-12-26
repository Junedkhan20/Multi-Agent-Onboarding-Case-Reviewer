import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { PORT = '4000' } = loadEnv(mode, '..', 'PORT');
  return {
    plugins: [react()],
    // Same-origin in development too, so the API needs no CORS.
    server: { port: 5173, proxy: { '/api': `http://127.0.0.1:${PORT}` } },
  };
});
