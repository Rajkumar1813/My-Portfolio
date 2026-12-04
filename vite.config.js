import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { host: true },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('node_modules/three/')) return 'vendor-three';
          if (id.includes('@react-three')) return 'vendor-r3f';
          if (id.includes('@firebase/firestore') || id.includes('firebase/firestore')) {
            return 'vendor-firestore';
          }
          if (id.includes('firebase')) return 'vendor-firebase-core';
          if (id.includes('framer-motion')) return 'vendor-motion';
          if (id.includes('react-dom') || id.includes('react-router') || id.includes('node_modules/react/')) {
            return 'vendor-react';
          }
        },
      },
    },
  },
});
