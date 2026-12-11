import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
export default defineConfig({build:{rollupOptions:{input:{
  report:fileURLToPath(new URL('./index.html',import.meta.url)),
  method:fileURLToPath(new URL('./method.html',import.meta.url))
}}}});
