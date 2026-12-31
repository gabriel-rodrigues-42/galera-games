import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'exclude-qa-contact-sheet',
      closeBundle() {
        const sheet = path.resolve(import.meta.dirname, 'dist/assets/assets-contact-sheet.png');
        if (fs.existsSync(sheet)) {
          fs.rmSync(sheet, { force: true });
        }
      },
    },
  ],
  server: { host: true, port: 4195, strictPort: true },
  preview: { host: true, port: 4195, strictPort: true },
  build: {
    chunkSizeWarningLimit: 2600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('@dimforge/rapier3d-compat')) return 'vendor-rapier';
          if (id.includes('three') || id.includes('@react-three')) return 'vendor-three';
          if (id.includes('react') || id.includes('lucide-react')) return 'vendor-ui';
          return undefined;
        },
      },
    },
  },
});
