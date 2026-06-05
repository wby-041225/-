<template>
  <div>
    <div class="page-header">
      <h1 class="page-title">数据统计</h1>
      <button class="export-btn" @click="exportExcel" :disabled="exporting">
        {{ exporting ? '导出中...' : '导出Excel' }}
      </button>
    </div>
    <div class="charts-grid">
      <!-- 左上：今日使用趋势 -->
      <div class="chart-card">
        <h3>今日使用趋势</h3>
        <div ref="hourlyChart" class="chart-box"></div>
      </div>

      <!-- 右上：近7天使用趋势 -->
      <div class="chart-card">
        <h3>近7天使用趋势</h3>
        <div ref="dailyChart" class="chart-box"></div>
      </div>

      <!-- 左下：各楼栋使用率对比 -->
      <div class="chart-card">
        <h3>各楼栋使用率对比</h3>
        <div ref="buildingChart" class="chart-box"></div>
      </div>

      <!-- 右下：自习室使用率对比 -->
      <div class="chart-card">
        <div class="chart-header-row">
          <h3>自习室使用率对比</h3>
          <div class="bld-tabs">
            <button
              v-for="b in buildings"
              :key="b"
              :class="['bld-tab', { active: roomBuilding === b }]"
              @click="onRoomBuildingChange(b)"
            >{{ b }}</button>
          </div>
        </div>
        <div ref="roomChart" class="chart-box"></div>
      </div>
    </div>
  </div>
</template>

<script setup>
// 数据统计页 —— ECharts 图表：今日趋势、近7天趋势、楼栋对比、自习室对比
import { ref, onMounted, onUnmounted } from 'vue';
import * as echarts from 'echarts';
import http from '../api';

const exporting = ref(false);
const roomChart = ref(null);
const hourlyChart = ref(null);
const buildingChart = ref(null);
const dailyChart = ref(null);
let charts = [];

const roomBuilding = ref('');   // 当前选中的楼栋（用于自习室对比的选项卡）
const buildings = ref([]);      // 楼栋列表（按 sort_order 排序）
let allRoomData = [];           // 所有自习室数据缓存

onMounted(async () => {
  try {
    const res = await http.get('/admin/stats/overview');
    if (res.code === 200) {
      const data = res.data;
      allRoomData = data.roomUsage || [];

      // 按 building_sort_order 排序楼栋
      const bMap = new Map();
      allRoomData.forEach(r => {
        if (r.building && !bMap.has(r.building)) {
          bMap.set(r.building, r.building_sort_order ?? 99);
        }
      });
      buildings.value = [...bMap.entries()]
        .sort((a, b) => a[1] - b[1])
        .map(e => e[0]);

      // 默认选中第一个楼栋
      if (buildings.value.length) {
        roomBuilding.value = buildings.value[0];
      }

      renderHourlyChart(data.hourlyStats || []);
      renderDailyChart(data.dailyStats || []);
      renderBuildingChart(allRoomData);
      renderRoomChart(allRoomData.filter(r => r.building === roomBuilding.value));
    }
  } catch (e) { console.error('Stats loadData failed:', e); }
});

onUnmounted(() => charts.forEach(c => c.dispose()));

// 导出 Excel
async function exportExcel() {
  exporting.value = true;
  try {
    const token = localStorage.getItem('admin_token');
    const resp = await fetch('/api/admin/stats/export', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!resp.ok) throw new Error('导出失败');
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `自习室数据统计_${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    console.error('Export failed:', e);
    alert('导出失败，请重试');
  }
  exporting.value = false;
}

// 切换楼栋选项卡
function onRoomBuildingChange(b) {
  roomBuilding.value = b;
  renderRoomChart(allRoomData.filter(r => r.building === b));
}

// 今日每小时使用趋势（柱状图）
function renderHourlyChart(data) {
  if (!hourlyChart.value) return;
  disposeChart(hourlyChart.value);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const counts = hours.map(h => {
    const found = data.find(d => d.hour === h);
    return found ? found.count : 0;
  });
  const chart = echarts.init(hourlyChart.value);
  chart.setOption({
    tooltip: { trigger: 'axis', formatter: (p) => `${p[0].axisValue}:00 - ${p[0].value}次使用` },
    grid: { left: 20, right: 20, bottom: 30, top: 20, containLabel: true },
    xAxis: { type: 'category', data: hours.map(h => `${h}:00`), axisLabel: { rotate: 45, fontSize: 10 } },
    yAxis: { type: 'value' },
    series: [{
      type: 'bar', data: counts, barMaxWidth: 16,
      itemStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: '#4A90D9' }, { offset: 1, color: '#a5c8f0' }
        ]),
        borderRadius: [4, 4, 0, 0]
      }
    }]
  });
  charts.push(chart);
}

// 近7天使用趋势（折线图）
function renderDailyChart(data) {
  if (!dailyChart.value) return;
  disposeChart(dailyChart.value);
  const chart = echarts.init(dailyChart.value);
  chart.setOption({
    tooltip: { trigger: 'axis' },
    grid: { left: 20, right: 20, bottom: 30, top: 20, containLabel: true },
    xAxis: { type: 'category', data: data.map(d => d.date) },
    yAxis: { type: 'value' },
    series: [{
      type: 'line', data: data.map(d => d.count), smooth: true,
      itemStyle: { color: '#4A90D9' },
      areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
        { offset: 0, color: 'rgba(74,144,217,0.3)' },
        { offset: 1, color: 'rgba(74,144,217,0.05)' }
      ])}
    }]
  });
  charts.push(chart);
}

// 各楼栋使用率对比（柱状图）
function renderBuildingChart(roomData) {
  if (!buildingChart.value || !roomData.length) return;
  disposeChart(buildingChart.value);

  // 按楼栋汇总座位和使用数据
  const bldMap = {};
  roomData.forEach(r => {
    const b = r.building || '未知';
    if (!bldMap[b]) bldMap[b] = { total: 0, occupied: 0 };
    bldMap[b].total += r.total_seats || 0;
    bldMap[b].occupied += r.occupied_seats || 0;
  });
  const buildings = Object.entries(bldMap).map(([name, v]) => ({
    name,
    rate: v.total ? (v.occupied / v.total * 100) : 0,
    total: v.total,
    occupied: v.occupied
  }));

  const chart = echarts.init(buildingChart.value);
  chart.setOption({
    tooltip: {
      trigger: 'axis',
      formatter: (p) => {
        const d = buildings[p[0].dataIndex];
        return `${d.name}<br/>使用率: ${d.rate.toFixed(1)}%<br/>${d.occupied}/${d.total}`;
      }
    },
    grid: { left: 20, right: 30, bottom: 30, top: 20, containLabel: true },
    xAxis: { type: 'category', data: buildings.map(b => b.name) },
    yAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
    series: [{
      type: 'bar', data: buildings.map(b => Number(b.rate.toFixed(1))), barMaxWidth: 50,
      itemStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: '#4A90D9' }, { offset: 1, color: '#a5c8f0' }
        ]),
        borderRadius: [6, 6, 0, 0]
      },
      label: { show: true, position: 'top', formatter: '{c}%', fontSize: 12, color: '#334155' }
    }]
  });
  charts.push(chart);
}

// 自习室使用率对比（总座位 vs 已占用 分组柱状图）
function renderRoomChart(data) {
  if (!roomChart.value) return;
  disposeChart(roomChart.value);
  const sorted = [...data].sort((a, b) => b.total_seats - a.total_seats);  // 按总座位降序
  const chart = echarts.init(roomChart.value);
  chart.setOption({
    tooltip: { trigger: 'axis' },
    legend: { data: ['总座位', '已占用'], bottom: 0 },
    grid: { left: 20, right: 20, bottom: 40, top: 20, containLabel: true },
    xAxis: { type: 'category', data: sorted.map(d => d.name), axisLabel: { rotate: 30, fontSize: 10 } },
    yAxis: { type: 'value' },
    series: [
      { name: '总座位', type: 'bar', data: sorted.map(d => d.total_seats), barMaxWidth: 24, barGap: '30%',
        itemStyle: { color: (params) => sorted[params.dataIndex].status === 0 ? '#94a3b8' : '#4A90D9' },
        tooltip: { formatter: (params) => {
          const d = sorted[params.dataIndex];
          return `${d.name}${d.status === 0 ? ' (已关闭)' : ''}<br/>总座位: ${d.total_seats}`;
        }}
      },
      { name: '已占用', type: 'bar', data: sorted.map(d => d.occupied_seats), itemStyle: { color: '#e74c3c' }, barMaxWidth: 24 }
    ]
  });
  charts.push(chart);
}

// 销毁已存在的图表实例，避免重复初始化
function disposeChart(el) {
  const existing = echarts.getInstanceByDom(el);
  if (existing) existing.dispose();
}
</script>

<style scoped>
.page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
.page-title { font-size: 22px; font-weight: bold; color: #1e293b; margin: 0; }
.export-btn {
  padding: 8px 20px; background: #27ae60; color: #fff; border: none;
  border-radius: 8px; font-size: 14px; cursor: pointer; white-space: nowrap;
  transition: background 0.2s;
}
.export-btn:hover { background: #219a52; }
.export-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.charts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
.chart-card { background: #fff; border-radius: 12px; padding: 24px; box-shadow: 0 1px 4px rgba(0,0,0,0.06); }
.chart-card h3 { font-size: 16px; margin: 0; color: #1e293b; }
.chart-box { width: 100%; height: 330px; }

.chart-header-row {
  display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;
}
.bld-tabs { display: flex; gap: 4px; }
.bld-tab {
  padding: 3px 12px; border: 1px solid #e2e8f0; border-radius: 4px;
  background: #f8fafc; font-size: 12px; color: #64748b; cursor: pointer; outline: none;
  transition: all 0.15s;
}
.bld-tab:hover { border-color: #4A90D9; color: #4A90D9; }
.bld-tab.active { background: #4A90D9; color: #fff; border-color: #4A90D9; }
</style>
