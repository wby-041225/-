// Vite 构建配置 —— Vue 插件 + 路径别名 + 开发代理
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))  // @ 指向 src 目录
    }
  },
  server: {
    port: 8080,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: true },  // API 代理到后端
      '/ws':  { target: 'ws://localhost:3000', ws: true, changeOrigin: true }  // WebSocket 代理
    }
  }
});
