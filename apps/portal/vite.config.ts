import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: {
      '/api': 'http://127.0.0.1:5173',
      '/games': 'http://127.0.0.1:5173',
      '/preview': 'http://127.0.0.1:5173',
      '/qa-artifacts': 'http://127.0.0.1:5173',
    },
  },
});
