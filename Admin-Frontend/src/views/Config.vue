<template>
  <div>
    <h1 class="page-title">系统配置</h1>
    <div class="config-card">
      <div class="form-group">
        <label>站点名称</label>
        <input v-model="config.site_name" class="input" />
      </div>
      <div class="form-group">
        <label>开放时间</label>
        <input v-model="config.open_time" type="time" class="input" />
      </div>
      <div class="form-group">
        <label>关闭时间</label>
        <input v-model="config.close_time" type="time" class="input" />
      </div>
      <div class="form-group">
        <label>单次最长使用时间（小时）</label>
        <input v-model.number="config.max_use_hours" type="number" class="input" style="width:120px;" />
      </div>
      <div class="form-group">
        <label>暂离保留时间（分钟）</label>
        <input v-model.number="config.temp_leave_minutes" type="number" class="input" style="width:120px;" />
      </div>
      <button class="btn" @click="save" :disabled="saving">{{ saving ? '保存中...' : '保存配置' }}</button>
      <span v-if="msg" :style="{ color: msgColor, marginLeft: '12px' }">{{ msg }}</span>
    </div>
  </div>
</template>

<script setup>
// 系统配置页 —— 站点名称、开放/关闭时间、最大使用时长、暂离保留时间
import { ref, onMounted } from 'vue';
import http from '../api';

const config = ref({ site_name: '', open_time: '06:00', close_time: '23:00', max_use_hours: 4, temp_leave_minutes: 30 });
const saving = ref(false);
const msg = ref('');
const msgColor = ref('#27ae60');

// 加载当前配置
onMounted(async () => {
  const res = await http.get('/admin/config');
  if (res.code === 200 && res.data) {
    config.value = { ...config.value, ...res.data };
  }
});

// 保存配置
async function save() {
  saving.value = true;
  msg.value = '';
  try {
    const res = await http.put('/admin/config', config.value);
    msg.value = res.msg || '保存成功';
    msgColor.value = res.code === 200 ? '#27ae60' : '#e74c3c';
  } catch (e) {
    msg.value = '保存失败';
    msgColor.value = '#e74c3c';
  }
  saving.value = false;
}
</script>

<style scoped>
.page-title { font-size: 22px; font-weight: bold; margin-bottom: 20px; color: #1e293b; }
.config-card { background: #fff; border-radius: 12px; padding: 32px; max-width: 600px; }
.form-group { margin-bottom: 20px; }
.form-group label { display: block; margin-bottom: 8px; font-size: 14px; color: #475569; font-weight: 500; }
.input { width: 100%; padding: 10px 14px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 14px; outline: none; box-sizing: border-box; }
.input:focus { border-color: #4A90D9; }
.btn { padding: 10px 28px; background: #4A90D9; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-size: 14px; }
.btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
