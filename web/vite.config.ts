import {defineConfig} from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';

// base './' so the build can be served from any path on zoro.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
});
