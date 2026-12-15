// Audio harness dev server: no HMR and no file watching, so other agents' edits (public/
// assets, engine files) can't reload the harness page mid-render. Restart it after edits.
import { defineConfig } from 'vite';

export default defineConfig({
  root: new URL('../../..', import.meta.url).pathname,
  base: './',
  server: { host: '127.0.0.1', port: 4304, strictPort: true, hmr: false, watch: { ignored: ['**/*'] } },
});
