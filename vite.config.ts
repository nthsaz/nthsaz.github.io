import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The page lives in web/, the code in src/. The repository's own root is the published site: see scripts/site.mjs.
export default defineConfig({
  root: at('./web'),
  base: './',
  resolve: { alias: [{ find: /^\/src\//, replacement: at('./src/') }] },
  server: { fs: { allow: [at('.')] } },
  plugins: [viteSingleFile()],
  build: { target: 'es2022', outDir: at('./dist'), emptyOutDir: true },
  test: { root: at('.') },
});
