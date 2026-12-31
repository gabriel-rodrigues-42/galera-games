import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: true, port: 4195, strictPort: true },
  preview: { host: true, port: 4195, strictPort: true },
  build: {
    chunkSizeWarningLimit: 900,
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
