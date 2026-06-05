<template>
  <!-- 登录页不套侧边栏，直接渲染 -->
  <div v-if="$route.path === '/login'"><router-view /></div>
  <!-- 主布局：左侧固定侧边栏 + 右侧内容区 -->
  <div v-else class="layout">
    <aside class="sidebar">
      <div class="logo">自习室管理</div>

      <!-- 导航菜单 -->
      <nav class="nav">
        <router-link v-for="item in menu" :key="item.path" :to="item.path"
          class="nav-item" :class="{ active: $route.path === item.path }">
          {{ item.name }}
        </router-link>
      </nav>

      <!-- 系统配置入口 -->
      <div class="config-entry" @click="openConfig">
        <span class="config-icon">&#x2699;</span>
        <span>系统配置</span>
      </div>

      <!-- 底部用户信息 + 退出 -->
      <div class="user-info">
        <span>管理员</span>
        <a href="#" @click.prevent="logout">退出</a>
      </div>
    </aside>
    <main class="main"><router-view /></main>

    <!-- 系统配置弹窗 -->
    <div v-if="showConfig" class="modal-overlay" @click.self="showConfig = false">
      <div class="config-modal">
        <h3>系统配置</h3>
        <div class="form-group">
          <label>站点名称</label>
          <input v-model="config.site_name" class="input" />
        </div>
        <div class="form-row">
          <div class="form-group" style="flex:1;">
            <label>开放时间</label>
            <input v-model="config.open_time" type="time" class="input" />
          </div>
          <div class="form-group" style="flex:1;">
            <label>关闭时间</label>
            <input v-model="config.close_time" type="time" class="input" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group" style="flex:1;">
            <label>最长使用（小时）</label>
            <input v-model.number="config.max_use_hours" type="number" class="input" min="1" max="24" />
          </div>
          <div class="form-group" style="flex:1;">
            <label>暂离保留（分钟）</label>
            <input v-model.number="config.temp_leave_minutes" type="number" class="input" min="5" max="120" />
          </div>
        </div>
        <div class="modal-actions">
          <span v-if="msg" :class="msgType">{{ msg }}</span>
          <button class="btn-cancel" @click="showConfig = false">取消</button>
          <button class="btn-save" @click="saveConfig" :disabled="saving">
            {{ saving ? '保存中...' : '保存' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { useAuthStore } from './stores/auth';
import router from './router';
import http from './api';

const auth = useAuthStore();

// 侧边栏菜单
const menu = [
  { path: '/', name: '仪表盘' },
  { path: '/monitor', name: '实时监控大屏' },
  { path: '/rooms', name: '自习室管理' },
  { path: '/users', name: '用户管理' },
  { path: '/stats', name: '数据统计' }
];

function logout() {
  auth.logout();
  router.push('/login');
}

// ====== 系统配置弹窗 ======
const showConfig = ref(false);
const saving = ref(false);
const msg = ref('');
const msgType = ref('msg-ok');
const config = reactive({ site_name: '', open_time: '06:00', close_time: '23:00', max_use_hours: 4, temp_leave_minutes: 30 });

async function openConfig() {
  showConfig.value = true;
  msg.value = '';
  try {
    const res = await http.get('/admin/config');
    if (res.code === 200 && res.data) {
      Object.assign(config, res.data);
    }
  } catch (e) { /* ignore */ }
}

async function saveConfig() {
  saving.value = true;
  msg.value = '';
  try {
    const res = await http.put('/admin/config', config);
    msg.value = res.msg || '保存成功';
    msgType.value = res.code === 200 ? 'msg-ok' : 'msg-err';
  } catch (e) {
    msg.value = '保存失败';
    msgType.value = 'msg-err';
  }
  saving.value = false;
}
</script>

<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; }

.layout { display: flex; min-height: 100vh; }

/* 左侧固定侧边栏 */
.sidebar {
  position: fixed;
  top: 0; left: 0;
  width: 220px; height: 100vh;
  background: #1e293b; color: #fff;
  display: flex; flex-direction: column;
  z-index: 100;
}
.logo {
  padding: 24px 20px;
  font-size: 20px; font-weight: bold;
  border-bottom: 1px solid #334155;
  text-align: center; flex-shrink: 0;
}
.nav {
  flex: 1; padding: 12px 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 4px;
}

.nav-item {
  display: flex; align-items: center;
  margin: 0 10px; padding: 16px 20px;
  border-radius: 10px;
  color: #94a3b8; text-decoration: none;
  font-size: 15px; font-weight: 500;
  transition: all 0.15s;
  position: relative;
}

.nav-item:hover {
  color: #e2e8f0; background: rgba(255,255,255,0.04);
}

.nav-item.active {
  color: #fff; background: rgba(74,144,217,0.15);
}

.nav-item.active::before {
  content: '';
  position: absolute; left: 0; top: 50%;
  transform: translateY(-50%);
  width: 3px; height: 28px;
  border-radius: 2px;
  background: #4A90D9;
}

/* 系统配置入口 */
.config-entry {
  margin: 8px 12px; padding: 14px 18px;
  border-radius: 10px;
  font-size: 14px; color: #94a3b8; font-weight: 500;
  cursor: pointer;
  display: flex; align-items: center; gap: 10px;
  transition: all 0.2s;
  background: rgba(255,255,255,0.03);
  border: 1px solid rgba(255,255,255,0.06);
}
.config-entry:hover {
  color: #fff;
  background: rgba(74,144,217,0.1);
  border-color: rgba(74,144,217,0.25);
}
.config-icon { font-size: 18px; flex-shrink: 0; }

.user-info {
  padding: 16px 24px;
  border-top: 1px solid #334155;
  font-size: 13px;
  display: flex; justify-content: space-between; align-items: center;
  flex-shrink: 0;
}
.user-info a { color: #f87171; text-decoration: none; }

/* 右侧主内容区 */
.main {
  flex: 1; margin-left: 220px;
  background: #f1f5f9; padding: 24px;
  min-height: 100vh;
}

/* ====== 系统配置弹窗 ====== */
.modal-overlay {
  position: fixed; inset: 0;
  background: rgba(15,23,42,0.5);
  display: flex; justify-content: center; align-items: center;
  z-index: 1000;
}
.config-modal {
  background: #fff; border-radius: 16px;
  padding: 32px; width: 480px;
  box-shadow: 0 20px 60px rgba(0,0,0,0.2);
}
.config-modal h3 {
  margin: 0 0 24px; font-size: 18px; color: #1e293b;
}

.form-group { margin-bottom: 18px; }
.form-group label {
  display: block; margin-bottom: 6px;
  font-size: 13px; color: #64748b; font-weight: 500;
}
.form-row { display: flex; gap: 16px; }

.input {
  width: 100%; padding: 10px 14px;
  border: 1px solid #e2e8f0; border-radius: 8px;
  font-size: 14px; outline: none; box-sizing: border-box;
  color: #334155;
}
.input:focus { border-color: #4A90D9; box-shadow: 0 0 0 3px rgba(74,144,217,0.1); }

.modal-actions {
  display: flex; align-items: center; justify-content: flex-end;
  gap: 12px; margin-top: 24px;
}
.msg-ok { color: #16a34a; font-size: 13px; margin-right: auto; }
.msg-err { color: #dc2626; font-size: 13px; margin-right: auto; }

.btn-cancel {
  padding: 9px 22px; border: 1px solid #e2e8f0;
  background: #fff; color: #64748b;
  border-radius: 8px; font-size: 14px; cursor: pointer;
}
.btn-cancel:hover { background: #f8fafc; }

.btn-save {
  padding: 9px 22px; border: none;
  background: #0f172a; color: #fff;
  border-radius: 8px; font-size: 14px; cursor: pointer;
}
.btn-save:hover { background: #1e293b; }
.btn-save:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
