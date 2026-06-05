<template>
  <div>
    <h1 class="page-title">用户管理</h1>

    <!-- 标签切换 -->
    <div class="tab-bar">
      <button :class="['tab-btn', { active: tab === 'active' }]" @click="switchTab('active')">
        使用中 ({{ activeTotal }})
      </button>
      <button :class="['tab-btn', { active: tab === 'history' }]" @click="switchTab('history')">
        历史记录 ({{ historyTotal }})
      </button>
    </div>

    <div style="margin-bottom:16px;">
      <input v-model="keyword" placeholder="搜索姓名/学号/手机号" class="search-input" @input="search" />
    </div>

    <!-- 活跃用户 -->
    <table v-if="tab === 'active'" class="layui-table">
      <thead>
        <tr>
          <th>姓名</th>
          <th>学号</th>
          <th>手机号</th>
          <th>楼栋</th>
          <th>自习室</th>
          <th>座位号</th>
          <th>开始时间</th>
          <th>剩余时长</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="u in list" :key="u.id" :class="{ 'row-expired': u.is_expired }">
          <td>{{ u.name || '-' }}</td>
          <td>{{ u.student_id || '-' }}</td>
          <td>{{ u.phone || '-' }}</td>
          <td>{{ u.building_name || '-' }}</td>
          <td>{{ u.room_name }}</td>
          <td>{{ u.seat_number }}</td>
          <td>{{ formatTime(u.start_time) }}</td>
          <td>
            <span :style="{ color: u.is_expired ? '#e74c3c' : '#27ae60' }">
              {{ u.remaining_text }}
            </span>
          </td>
          <td>
            <span :class="u.seat_status === 1 ? 'tag-occupied' : 'tag-away'">
              {{ u.seat_status === 1 ? '占用中' : '暂离中' }}
            </span>
          </td>
          <td>
            <button class="btn-sm danger" @click="releaseUser(u)">释放</button>
          </td>
        </tr>
        <tr v-if="list.length === 0">
          <td colspan="10" style="text-align:center; color:#999;">暂无活跃用户</td>
        </tr>
      </tbody>
    </table>

    <!-- 历史记录 -->
    <table v-if="tab === 'history'" class="layui-table">
      <thead>
        <tr>
          <th>姓名</th>
          <th>学号</th>
          <th>手机号</th>
          <th>占座次数</th>
          <th>累计时长</th>
          <th>最近释放时间</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="h in list" :key="h.user_id">
          <td>{{ h.name || '-' }}</td>
          <td>{{ h.student_id || '-' }}</td>
          <td>{{ h.phone || '-' }}</td>
          <td>{{ h.use_count }} 次</td>
          <td>{{ h.total_hours_text }}</td>
          <td>{{ formatTime(h.last_release_time) }}</td>
          <td>
            <button class="btn-sm" @click="showDetail(h)">详情</button>
          </td>
        </tr>
        <tr v-if="list.length === 0">
          <td colspan="7" style="text-align:center; color:#999;">暂无历史记录</td>
        </tr>
      </tbody>
    </table>

    <div class="flex-between" style="margin-top:16px;">
      <span>共 {{ total }} 条</span>
      <div>
        <button class="btn-sm" :disabled="page <= 1" @click="changePage(-1)">上一页</button>
        <span style="margin:0 12px;">{{ page }}</span>
        <button class="btn-sm" :disabled="page * pageSize >= total" @click="changePage(1)">下一页</button>
      </div>
    </div>

    <!-- 用户详情弹窗 -->
    <div v-if="showDetailUser" class="modal" @click.self="showDetailUser = null">
      <div class="modal-box" style="width:780px; max-height:85vh;">
        <h3>{{ showDetailUser.name }} 的占座历史（共 {{ detailTotal }} 条）</h3>
        <table class="layui-table" style="margin-top:12px;">
          <thead>
            <tr><th>楼栋</th><th>自习室</th><th>座位号</th><th>开始时间</th><th>结束时间</th><th>时长</th><th>释放方式</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in detailList" :key="r.id">
              <td>{{ r.building_name || '-' }}</td>
              <td>{{ r.room_name }}</td>
              <td>{{ r.seat_number }}</td>
              <td>{{ formatTime(r.start_time) }}</td>
              <td>{{ formatTime(r.end_time) }}</td>
              <td>{{ Math.floor(r.duration_minutes / 60) }}时{{ r.duration_minutes % 60 }}分</td>
              <td>{{ releaseTypeText(r.release_type) }}</td>
            </tr>
            <tr v-if="detailList.length === 0">
              <td colspan="7" style="text-align:center; color:#999;">暂无记录</td>
            </tr>
          </tbody>
        </table>
        <div class="flex-between" style="margin-top:12px;">
          <span>共 {{ detailTotal }} 条</span>
          <div>
            <button class="btn-sm" :disabled="detailPage <= 1" @click="detailChangePage(-1)">上一页</button>
            <span style="margin:0 8px;">{{ detailPage }}</span>
            <button class="btn-sm" :disabled="detailPage * detailPageSize >= detailTotal" @click="detailChangePage(1)">下一页</button>
          </div>
        </div>
        <button class="btn btn-cancel" @click="showDetailUser = null" style="margin-top:12px;">关闭</button>
      </div>
    </div>
  </div>
</template>

<script setup>
// 用户管理页 —— 活跃用户列表（支持释放座位）+ 历史记录（支持搜索/分页/详情）
import { ref, onMounted } from 'vue';
import http from '../api';

const tab = ref('active');          // 当前选项卡：active | history
const list = ref([]);               // 用户列表
const total = ref(0);               // 当前选项卡总数
const activeTotal = ref(0);         // 活跃用户总数（选项卡角标）
const historyTotal = ref(0);        // 历史记录总数（选项卡角标）
const page = ref(1);
const pageSize = 20;
const keyword = ref('');            // 搜索关键词
const showDetailUser = ref(null);   // 详情弹窗中的用户
const detailList = ref([]);         // 用户详情列表
const detailTotal = ref(0);         // 详情记录总数
const detailPage = ref(1);          // 详情当前页
const detailPageSize = 10;          // 详情每页条数

onMounted(() => { loadData(); loadCounts(); });

// 切换选项卡
function switchTab(t) {
  tab.value = t;
  page.value = 1;
  keyword.value = '';
  loadData();
}

function search() { page.value = 1; loadData(); }
function changePage(d) { page.value += d; loadData(); }

// 加载两个选项卡的计数（用于角标显示）
async function loadCounts() {
  try {
    const [activeRes, historyRes] = await Promise.all([
      http.get('/admin/users', { params: { page: 1, pageSize: 1 } }),
      http.get('/admin/users/history', { params: { page: 1, pageSize: 1 } })
    ]);
    if (activeRes.code === 200) activeTotal.value = activeRes.data.total;
    if (historyRes.code === 200) historyTotal.value = historyRes.data.total;
  } catch (e) { console.error('Users loadCounts failed:', e); }
}

// 加载当前选项卡的列表数据
async function loadData() {
  try {
    const url = tab.value === 'active' ? '/admin/users' : '/admin/users/history';
    const res = await http.get(url, { params: { page: page.value, pageSize, keyword: keyword.value } });
    if (res.code === 200) {
      list.value = res.data.list;
      total.value = res.data.total;
    }
  } catch (e) { console.error('Users loadData failed:', e); }
}

// 管理员释放用户座位
async function releaseUser(u) {
  if (!confirm(`确定释放用户 ${u.name || u.student_id} 的座位吗？`)) return;
  try {
    const res = await http.post(`/admin/users/${u.id}/release`);
    if (res.code === 200) {
      loadData();
      loadCounts();
    } else {
      alert(res.msg);
    }
  } catch (e) { console.error('Users releaseUser failed:', e); }
}

// 查看用户历史详情
async function showDetail(h) {
  showDetailUser.value = h;
  detailPage.value = 1;
  await loadDetail();
}

// 加载详情列表（按学号查询，合并同学生所有历史记录）
async function loadDetail() {
  if (!showDetailUser.value) return;
  try {
    const params = {
      page: detailPage.value,
      pageSize: detailPageSize,
      student_id: showDetailUser.value.student_id  // 按学号查，涵盖所有历史 user_id
    };
    const res = await http.get(`/admin/users/${showDetailUser.value.user_id}/history`, { params });
    if (res.code === 200) {
      detailList.value = res.data.list;
      detailTotal.value = res.data.total;
    }
  } catch (e) { console.error('Users showDetail failed:', e); }
}

// 详情弹窗翻页
function detailChangePage(d) {
  detailPage.value += d;
  loadDetail();
}

// 格式化时间展示
function formatTime(t) {
  if (!t) return '-';
  const d = new Date(t);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 释放方式文本映射
function releaseTypeText(type) {
  const map = { normal: '用户释放', admin: '管理员释放', timeout: '超时释放', auto: '自动释放' };
  return map[type] || type || '-';
}
</script>

<style scoped>
.page-title { font-size: 22px; font-weight: bold; margin-bottom: 16px; color: #1e293b; }
.tab-bar { display: flex; gap: 8px; margin-bottom: 16px; }
.tab-btn {
  padding: 8px 20px; border: 1px solid #e2e8f0; background: #fff; border-radius: 8px;
  cursor: pointer; font-size: 14px; color: #64748b;
}
.tab-btn.active { background: #4A90D9; color: #fff; border-color: #4A90D9; }
.flex-between { display: flex; justify-content: space-between; align-items: center; }
.search-input { width: 280px; padding: 10px 14px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 14px; outline: none; }
.search-input:focus { border-color: #4A90D9; }
.btn { padding: 10px 24px; background: #4A90D9; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-size: 14px; }
.btn-cancel { background: #94a3b8; }
.btn-sm { padding: 4px 12px; border: 1px solid #e2e8f0; background: #fff; border-radius: 4px; cursor: pointer; font-size: 12px; margin-right: 4px; }
.btn-sm:hover { background: #f1f5f9; }
.btn-sm:disabled { opacity: 0.4; cursor: not-allowed; }
.btn-sm.danger { color: #e74c3c; border-color: #fecaca; }
.btn-sm.danger:hover { background: #fff1f0; }
.tag-occupied { color: #e74c3c; font-weight: 500; }
.tag-away { color: #f39c12; font-weight: 500; }
.row-expired { background: #fff1f0; }
.modal { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.4); display: flex; justify-content: center; align-items: center; z-index: 1000; }
.modal-box { background: #fff; border-radius: 12px; padding: 28px; width: 460px; max-height: 80vh; overflow-y: auto; }
.modal-box h3 { margin-bottom: 16px; font-size: 16px; }
</style>
