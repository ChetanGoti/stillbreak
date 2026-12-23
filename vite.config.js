import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// The inlined game is 1.6 MB. Left in <head> it hides the page until all of it arrives, so move it below the loader.
const loaderFirst = { name: 'loader-first', enforce: 'post', generateBundle(_, out) { for (const f of Object.values(out)) if (f.fileName.endsWith('.html')) { const end = f.source.indexOf('</head>'), at = f.source.indexOf('<script type="module"'); if (at < 0 || at > end) this.error('inlined script not found in <head>'); const big = f.source.slice(at, end), rest = f.source.slice(0, at) + f.source.slice(end), body = rest.lastIndexOf('</body>'); f.source = rest.slice(0, body) + big + rest.slice(body); } } };
// `npm run build` writes one self-contained dist/index.html that opens straight from disk.
export default defineConfig({ base: './', plugins: [viteSingleFile(), loaderFirst], build: { target: 'es2022', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 5000 }, server: { hmr: false } });
