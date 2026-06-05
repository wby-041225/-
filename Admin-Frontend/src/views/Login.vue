<template>
  <div class="login-page">
    <div class="login-card">
      <h1 class="title">自习室管理系统</h1>
      <p class="sub">管理员登录</p>

      <form @submit.prevent="onLogin">
        <input v-model="username" placeholder="用户名" class="input"
          autocomplete="username" />
        <input v-model="password" type="password" placeholder="密码" class="input"
          autocomplete="current-password" />
        <button type="submit" class="btn" :disabled="loading">
          {{ loading ? '登录中...' : '登 录' }}
        </button>
      </form>

      <p v-if="error" class="error">{{ error }}</p>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import http from '../api';
import { useAuthStore } from '../stores/auth';

const router = useRouter();
const auth = useAuthStore();
const username = ref('');
const password = ref('');
const loading = ref(false);
const error = ref('');

onMounted(() => {
  if (auth.isLoggedIn) router.replace('/');
});

async function onLogin() {
  if (!username.value || !password.value) {
    error.value = '请输入账号和密码';
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const res = await http.post('/admin/login', { username: username.value, password: password.value });
    if (res.code === 200) {
      auth.login(res.data.token, res.data.nickname || '管理员');
      router.push('/');
    } else {
      error.value = res.msg;
    }
  } catch (e) {
    error.value = '服务器连接失败，请检查后端是否启动';
  }
  loading.value = false;
}
</script>

<style scoped>
.login-page {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: #f1f5f9;
}

.login-card {
  background: #fff;
  padding: 52px 48px;
  border-radius: 16px;
  width: 400px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.06), 0 8px 24px rgba(0,0,0,0.04);
}

.title {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  color: #0f172a;
  letter-spacing: 0.5px;
}

.sub {
  margin: 6px 0 36px;
  font-size: 14px;
  color: #94a3b8;
}

.input {
  display: block;
  width: 100%;
  padding: 12px 16px;
  margin-bottom: 14px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 15px;
  color: #334155;
  outline: none;
  box-sizing: border-box;
  background: #f8fafc;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.input:focus {
  border-color: #4A90D9;
  box-shadow: 0 0 0 3px rgba(74,144,217,0.1);
  background: #fff;
}

.input::placeholder {
  color: #cbd5e1;
}

.btn {
  width: 100%;
  padding: 13px;
  margin-top: 8px;
  background: #0f172a;
  color: #fff;
  border: none;
  border-radius: 8px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s;
}

.btn:hover { background: #1e293b; }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }

.error {
  color: #dc2626;
  margin: 16px 0 0;
  text-align: center;
  font-size: 13px;
  padding: 10px;
  background: #fef2f2;
  border-radius: 8px;
}
</style>
