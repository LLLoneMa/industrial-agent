import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
export default defineConfig({ base: './', publicDir: 'node_modules/@tdh-keyboard/pinyin/data', server: { port: 5192, strictPort: true }, plugins: [vue()] });
