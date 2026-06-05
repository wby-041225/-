<template>
  <div>
    <h1 class="page-title">仪表盘</h1>
    <p class="page-desc">自习室实时概况 · 数据自动刷新</p>

    <!-- 核心统计卡片 4列 -->
    <div class="stat-grid">
      <div class="stat-card" v-for="s in topStats" :key="s.label">
        <div class="stat-icon" :style="{ background: s.bg }">{{ s.icon }}</div>
        <div class="stat-body">
          <div class="stat-value" :style="{ color: s.color }">{{ s.value }}</div>
          <div class="stat-label">{{ s.label }}</div>
          <div class="stat-sub">{{ s.sub }}</div>
        </div>
      </div>
    </div>

    <!-- 次级统计 6列 -->
    <div class="stat-grid stat-grid-sm">
      <div class="stat-card-sm" v-for="s in subStats" :key="s.label">
        <div class="sm-icon">{{ s.icon }}</div>
        <div class="sm-body">
          <div class="sm-value">{{ s.value }}</div>
          <div class="sm-label">{{ s.label }}</div>
        </div>
      </div>
    </div>

    <!-- 楼栋概览 -->
    <div class="card-full" v-if="buildingStats.length">
      <div class="card-header">
        <h3>楼栋概览</h3>
      </div>
      <div class="building-grid">
        <div class="building-card" v-for="b in buildingStats" :key="b.id">
          <div class="bld-name">{{ b.name }}</div>
          <div class="bld-stats">
            <div class="bld-stat">
              <span class="bld-val">{{ b.room_count || 0 }}</span>
              <span class="bld-lbl">自习室</span>
            </div>
            <div class="bld-stat">
              <span class="bld-val">{{ b.total_seats || 0 }}</span>
              <span class="bld-lbl">座位</span>
            </div>
            <div class="bld-stat">
              <span class="bld-val accent">{{ b.occupied_seats || 0 }}</span>
              <span class="bld-lbl">使用中</span>
            </div>
            <div class="bld-stat">
              <span class="bld-val green">{{ (b.total_seats || 0) - (b.occupied_seats || 0) }}</span>
              <span class="bld-lbl">空闲</span>
            </div>
          </div>
          <div class="bld-bar">
            <div class="bld-fill" :style="{
              width: b.total_seats ? (b.occupied_seats / b.total_seats * 100) + '%' : '0%',
              background: getProgressColor(b.occupied_seats, b.total_seats)
            }"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 自习室使用排行（全宽） -->
    <div class="card-full" v-if="roomUsage.length > 0">
      <div class="card-header">
        <h3>自习室使用排行</h3>
      </div>
      <div class="room-usage-wrap">
        <div class="room-usage-col" v-for="(col, ci) in roomUsageCols" :key="ci">
          <div v-for="(r, idx) in col" :key="r.id" class="room-usage-item">
            <span class="rank-badge" :class="'rank-' + (ci * quarterLen + idx + 1)">{{ ci * quarterLen + idx + 1 }}</span>
            <div class="room-usage-body">
              <div class="room-usage-info">
                <span class="room-name">
                  <span class="room-status-dot" :class="r.status === 0 ? 'disabled' : 'enabled'"></span>
                  {{ r.building }} {{ r.floor }}F {{ r.name }}
                </span>
                <span class="room-seats">{{ r.occupied_seats }}/{{ r.total_seats }}</span>
              </div>
              <div class="progress-bar">
                <div class="progress-fill" :style="{
                  width: r.total_seats ? (r.occupied_seats / r.total_seats * 100) + '%' : '0%',
                  background: getProgressColor(r.occupied_seats, r.total_seats)
                }"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div v-else class="card-full">
      <div class="empty-text">暂无数据，请确认自习室是否已配置</div>
    </div>
  </div>
</template>

<script setup>
// 仪表盘 —— 展示核心统计数据、楼栋概览、自习室使用排行（每30秒自动刷新）
import { ref, computed, onMounted, onUnmounted } from 'vue';
import http from '../api';

// 顶部 4 个核心统计卡片
const topStats = ref([
  { label: '自习室总数', value: 0, sub: '', icon: '🏫', color: '#4A90D9', bg: '#e8f4fd' },
  { label: '总座位数', value: 0, sub: '', icon: '💺', color: '#8e44ad', bg: '#f4ecf7' },
  { label: '当前占用', value: 0, sub: '', icon: '🔴', color: '#e74c3c', bg: '#fdedec' },
  { label: '空闲座位', value: 0, sub: '', icon: '🟢', color: '#27ae60', bg: '#eafaf1' }
]);

// 次级 6 个小统计卡片
const subStats = ref([
  { label: '已启用', value: 0, icon: '✅' },
  { label: '已关闭', value: 0, icon: '🚫' },
  { label: '在线用户', value: 0, icon: '👤' },
  { label: '故障座位', value: 0, icon: '⚠️' },
  { label: '今日使用', value: 0, icon: '📊' },
  { label: '占用率', value: '0%', icon: '📈' }
]);

const buildingStats = ref([]);
const roomUsage = ref([]);

// 将使用排行分成 4 列展示
const quarterLen = computed(() => Math.ceil(roomUsage.value.length / 4));
const roomUsageCols = computed(() => [
  roomUsage.value.slice(0, quarterLen.value),
  roomUsage.value.slice(quarterLen.value, quarterLen.value * 2),
  roomUsage.value.slice(quarterLen.value * 2, quarterLen.value * 3),
  roomUsage.value.slice(quarterLen.value * 3)
]);

let _timer = null;

onMounted(() => {
  loadData();
  _timer = setInterval(loadData, 30000);  // 每30秒自动刷新
});

onUnmounted(() => {
  if (_timer) { clearInterval(_timer); _timer = null; }
});

// 加载仪表盘数据
async function loadData() {
  try {
    const res = await http.get('/admin/dashboard');
    if (res.code === 200) {
      const d = res.data;
      // 填充核心统计
      topStats.value[0].value = d.roomCount;
      topStats.value[0].sub = `已启用${d.enabledRooms}间`;
      topStats.value[1].value = d.totalSeats;
      topStats.value[1].sub = `已用${d.occupiedSeats}个`;
      topStats.value[2].value = d.occupiedSeats;
      topStats.value[2].sub = `活跃${d.activeUsers || 0}人`;
      topStats.value[3].value = d.availableSeats;
      topStats.value[3].sub = d.peakHour ? `高峰${d.peakHour.hour}:00` : '';

      // 填充次级统计
      subStats.value[0].value = d.enabledRooms;
      subStats.value[1].value = d.disabledRooms;
      subStats.value[2].value = d.activeUsers || 0;
      subStats.value[3].value = d.disabledSeats || 0;
      subStats.value[4].value = d.todayRecords;
      subStats.value[5].value = (d.occupancyRate || 0).toFixed(3) + '%';

      buildingStats.value = d.buildingStats || [];

      // 按占用率降序排列
      roomUsage.value = [...(d.roomUsage || [])].sort((a, b) => {
        const rateA = a.total_seats ? a.occupied_seats / a.total_seats : 0;
        const rateB = b.total_seats ? b.occupied_seats / b.total_seats : 0;
        return rateB - rateA;
      });
    }
  } catch (e) { console.error('Dashboard loadData failed:', e); }
}

// 根据占用率返回进度条颜色
function getProgressColor(occupied, total) {
  if (!total) return '#e2e8f0';
  const rate = occupied / total;
  if (rate >= 1) return '#e74c3c';    // 满 —— 红色
  if (rate >= 0.7) return '#f39c12';  // 拥挤 —— 橙色
  if (rate >= 0.4) return '#4A90D9';  // 正常 —— 蓝色
  return '#27ae60';                   // 空闲 —— 绿色
}
</script>

<style scoped>
.page-title { font-size: 22px; font-weight: bold; margin-bottom: 2px; color: #1e293b; }
.page-desc { color: #94a3b8; font-size: 13px; margin-bottom: 20px; }

.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 16px;
}
.stat-card {
  background: #fff;
  border-radius: 14px;
  padding: 22px 20px;
  display: flex;
  align-items: flex-start;
  gap: 16px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.06);
  transition: box-shadow 0.2s, transform 0.2s;
}
.stat-card:hover { box-shadow: 0 4px 14px rgba(0,0,0,0.1); transform: translateY(-2px); }
.stat-icon {
  width: 52px; height: 52px; border-radius: 14px;
  display: flex; align-items: center; justify-content: center;
  font-size: 26px; flex-shrink: 0;
}
.stat-value { font-size: 30px; font-weight: 700; line-height: 1.1; }
.stat-label { color: #475569; font-size: 13px; font-weight: 500; margin-top: 2px; }
.stat-sub { color: #94a3b8; font-size: 11px; margin-top: 2px; }

.stat-grid-sm {
  grid-template-columns: repeat(6, 1fr);
  margin-bottom: 20px;
}
.stat-card-sm {
  background: #fff;
  border-radius: 12px;
  padding: 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.05);
}
.sm-icon { font-size: 22px; }
.sm-value { font-size: 22px; font-weight: 700; color: #1e293b; }
.sm-label { font-size: 12px; color: #94a3b8; }

.building-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
.building-card {
  background: #f8fafc;
  border-radius: 12px;
  padding: 16px 18px;
  border: 1px solid #e2e8f0;
}
.bld-name { font-size: 16px; font-weight: 600; color: #1e293b; margin-bottom: 12px; }
.bld-stats { display: flex; justify-content: space-between; margin-bottom: 10px; }
.bld-stat { text-align: center; }
.bld-val { font-size: 20px; font-weight: 700; color: #334155; display: block; }
.bld-val.accent { color: #e74c3c; }
.bld-val.green { color: #27ae60; }
.bld-lbl { font-size: 11px; color: #94a3b8; }
.bld-bar { height: 6px; background: #e2e8f0; border-radius: 3px; overflow: hidden; }
.bld-fill { height: 100%; border-radius: 3px; transition: width 0.5s ease; }

.card-full {
  background: #fff; border-radius: 14px;
  padding: 20px; box-shadow: 0 1px 4px rgba(0,0,0,0.06);
  margin-bottom: 20px;
}
.card-header { margin-bottom: 16px; }
.card-header h3 { font-size: 15px; font-weight: 600; color: #1e293b; margin: 0; }

.room-usage-wrap { display: flex; gap: 24px; }
.room-usage-col { flex: 1; min-width: 0; }
.room-usage-item {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 7px 0; border-bottom: 1px solid #f8fafc; min-width: 0;
}
.room-usage-item:last-child { border-bottom: none; }

.rank-badge {
  width: 24px; height: 24px; border-radius: 6px;
  display: flex; align-items: center; justify-content: center;
  font-size: 12px; font-weight: 700; color: #94a3b8;
  background: #f1f5f9; flex-shrink: 0; margin-top: 2px;
}
.rank-badge.rank-1 { background: #fef3c7; color: #d97706; }
.rank-badge.rank-2 { background: #e2e8f0; color: #64748b; }
.rank-badge.rank-3 { background: #fed7aa; color: #c2410c; }

.room-usage-body { flex: 1; min-width: 0; }
.room-usage-info { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px; }
.room-name { font-size: 13px; color: #334155; display: flex; align-items: center; gap: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.room-status-dot { display: inline-block; width: 5px; height: 5px; border-radius: 50%; flex-shrink: 0; }
.room-status-dot.enabled { background: #27ae60; }
.room-status-dot.disabled { background: #e74c3c; }
.room-seats { font-size: 11px; color: #64748b; font-weight: 500; flex-shrink: 0; }
.progress-bar { height: 6px; background: #f1f5f9; border-radius: 3px; overflow: hidden; }
.progress-fill { height: 100%; border-radius: 3px; transition: width 0.5s ease; }

.empty-text { text-align: center; color: #94a3b8; padding: 40px 0; font-size: 13px; }

@media (max-width: 1300px) {
  .stat-grid { grid-template-columns: repeat(2, 1fr); }
  .stat-grid-sm { grid-template-columns: repeat(3, 1fr); }
  .building-grid { grid-template-columns: repeat(2, 1fr); }
}
</style>
