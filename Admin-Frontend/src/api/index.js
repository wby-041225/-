// Axios 实例 —— 统一请求基路径、Token 注入、401 拦截
import axios from 'axios';

const http = axios.create({ baseURL: '/api' });

// 请求拦截器：自动附带 Token
http.interceptors.request.use((config) => {
  const token = localStorage.getItem('admin_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// 响应拦截器：自动解包 data，401 时跳转登录页
http.interceptors.response.use(
  (res) => res.data,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('admin_token');
      window.location.hash = '#/login';
    }
    return Promise.reject(err);
  }
);

export default http;
