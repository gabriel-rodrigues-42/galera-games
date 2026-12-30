import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: {
      '/api': 'http://127.0.0.1:4200',
      '/games': 'http://127.0.0.1:4200',
      '/preview': 'http://127.0.0.1:4200',
      '/qa-artifacts': 'http://127.0.0.1:4200',
    },
  },
});
