import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  base: './',
  plugins: [vue()],
  publicDir: 'node_modules/@tdh-keyboard/pinyin/data',
});
