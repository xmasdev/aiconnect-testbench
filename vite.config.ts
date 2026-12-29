import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `base: './'` lets the built page run from any folder, such as a GitHub Pages project site.
export default defineConfig({ base: './', plugins: [react()], build: { chunkSizeWarningLimit: 4000 } });
