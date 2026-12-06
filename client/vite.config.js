import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/evaluate': 'http://127.0.0.1:3000',
      '/generate-question': 'http://127.0.0.1:3000',
      '/chat-assist': 'http://127.0.0.1:3000',
      '/chat-reset': 'http://127.0.0.1:3000',
      '/catalog': 'http://127.0.0.1:3000',
      '/memory': 'http://127.0.0.1:3000',
      '/tts': 'http://127.0.0.1:3000',
      '/health': 'http://127.0.0.1:3000',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
