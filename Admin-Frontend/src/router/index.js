// Vue Router 配置 —— Hash 模式 + 路由懒加载 + 登录守卫
import { createRouter, createWebHashHistory } from 'vue-router';

// 路由表（meta.auth 表示需要登录）
const routes = [
  { path: '/login', name: 'Login', component: () => import('../views/Login.vue') },
  { path: '/', name: 'Dashboard', component: () => import('../views/Dashboard.vue'), meta: { auth: true } },
  { path: '/rooms', name: 'Rooms', component: () => import('../views/Rooms.vue'), meta: { auth: true } },
  { path: '/monitor', name: 'Monitor', component: () => import('../views/Monitor.vue'), meta: { auth: true } },
  { path: '/users', name: 'Users', component: () => import('../views/Users.vue'), meta: { auth: true } },
  { path: '/stats', name: 'Stats', component: () => import('../views/Stats.vue'), meta: { auth: true } }
];

const router = createRouter({ history: createWebHashHistory(), routes });

// 全局路由守卫：未登录跳登录页，已登录访问 /login 则跳首页
router.beforeEach((to, _from, next) => {
  const hasToken = !!localStorage.getItem('admin_token');
  if (to.meta.auth && !hasToken) {
    next('/login');
  } else if (to.path === '/login' && hasToken) {
    next('/');
  } else {
    next();
  }
});

export default router;
