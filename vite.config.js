import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// `npm run build` writes one self-contained dist/index.html that opens straight from disk.
export default defineConfig({ base: './', plugins: [viteSingleFile()], build: { target: 'es2022', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 5000 }, server: { hmr: false } });
