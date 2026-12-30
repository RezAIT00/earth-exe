import { defineConfig } from 'vite'
export default defineConfig({
  base: './', server: { host: '127.0.0.1', port: 5184, strictPort: true, hmr: false, watch: { ignored: ['**/artifacts/**','**/docs/**','**/tools/**'] } },
  build: { target: 'es2022', assetsInlineLimit: 4096, chunkSizeWarningLimit: 950, sourcemap: false }
})
