// Pinia 认证状态 —— 管理 Token 和用户昵称，持久化到 localStorage
import { defineStore } from 'pinia';

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem('admin_token') || '',  // 从本地恢复登录态
    nickname: ''
  }),
  getters: {
    isLoggedIn: (state) => !!state.token  // 是否已登录
  },
  actions: {
    // 登录：保存 Token 到 state 和 localStorage
    login(token, nickname) {
      this.token = token;
      this.nickname = nickname;
      localStorage.setItem('admin_token', token);
    },
    // 退出：清除 Token
    logout() {
      this.token = '';
      this.nickname = '';
      localStorage.removeItem('admin_token');
    }
  }
});
