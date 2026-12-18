import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In development the browser calls /api on this server, and Vite forwards it to Express.
    // Same origin for the browser, so no CORS setup is needed while developing.
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
});
