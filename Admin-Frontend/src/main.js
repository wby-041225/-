// Vue 应用入口 —— 挂载 Pinia 状态管理、Vue Router、LayUI 样式
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import 'layui/dist/css/layui.css';

const app = createApp(App);
app.use(createPinia());  // 状态管理
app.use(router);          // 路由
app.mount('#app');
