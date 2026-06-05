<template>
  <div>
    <div>
      <h1 class="page-title">自习室管理</h1>
      <p class="page-desc">按楼栋查看和管理自习室，支持启停控制与座位管理</p>
    </div>
    <button class="refresh-float" @click="loadData" title="刷新">&#x21bb;</button>

    <!-- 概览统计 -->
    <div class="overview-row">
      <div class="overview-item">
        <span class="ov-val">{{ totalRooms }}</span>
        <span class="ov-lbl">自习室</span>
      </div>
      <div class="overview-item">
        <span class="ov-val green">{{ totalAvailable }}</span>
        <span class="ov-lbl">空闲座位</span>
      </div>
      <div class="overview-item">
        <span class="ov-val red">{{ totalOccupied }}</span>
        <span class="ov-lbl">使用中</span>
      </div>
      <div class="overview-item">
        <span class="ov-val orange">{{ totalAway }}</span>
        <span class="ov-lbl">暂离</span>
      </div>
      <div class="overview-item">
        <span class="ov-val gray">{{ totalDisabled }}</span>
        <span class="ov-lbl">故障</span>
      </div>
    </div>

    <!-- 楼栋标签栏 -->
    <div class="building-tabs">
      <div
        v-for="b in buildings"
        :key="b.id"
        class="bld-tab"
        :class="{ active: currentBuilding === b.id }"
        @click="switchBuilding(b.id)"
      >
        <span class="bld-tab-name">{{ b.name }}</span>
        <span class="bld-tab-sub">{{ getBuildingAvailable(b) }}空</span>
      </div>
    </div>

    <!-- 当前楼栋的房间列表 -->
    <div class="floor-list" v-if="currentFloors.length > 0">
      <div v-for="f in currentFloors" :key="f.floor" class="floor-group">
        <div class="floor-head">{{ f.floor }}F</div>
        <div class="room-grid">
          <div
            v-for="r in f.rooms"
            :key="r.id"
            class="room-card"
            :class="{ 'room-disabled': r.status === 0 }"
          >
            <div class="room-top">
              <div class="room-name-row">
                <span class="room-name">{{ r.name }}</span>
                <span class="room-total">共{{ r.total_seats }}座</span>
              </div>
              <label class="toggle-switch" @click.stop>
                <input type="checkbox" :checked="r.status === 1" @change="toggleRoom(r)">
                <span class="toggle-slider"></span>
              </label>
            </div>
            <div class="room-stats">
              <div class="room-stat">
                <span class="rs-val green">{{ r.total_seats - (r.occupied_seats || 0) - (r.away_seats || 0) - (r.disabled_seats || 0) }}</span>
                <span class="rs-lbl">空闲</span>
              </div>
              <div class="room-stat">
                <span class="rs-val red">{{ r.occupied_seats || 0 }}</span>
                <span class="rs-lbl">占用</span>
              </div>
              <div class="room-stat">
                <span class="rs-val orange">{{ r.away_seats || 0 }}</span>
                <span class="rs-lbl">暂离</span>
              </div>
              <div class="room-stat">
                <span class="rs-val gray">{{ r.disabled_seats || 0 }}</span>
                <span class="rs-lbl">故障</span>
              </div>
            </div>
            <div class="room-actions">
              <button class="btn-seats" @click="manageSeats(r)">座位管理</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="empty-state">
      <span class="empty-icon">📭</span>
      <span class="empty-text">暂无数据</span>
    </div>

    <!-- 座位管理弹窗 -->
    <div v-if="seatRoom" class="modal-overlay" @click.self="seatRoom = null">
      <div class="modal-box wide">
        <div class="modal-header">
          <h3>座位管理</h3>
          <span class="modal-sub">{{ seatRoom.building_name }} {{ seatRoom.floor }}F {{ seatRoom.name }}</span>
        </div>
        <div class="seat-legend">
          <span class="legend-item"><span class="legt-dot idle"></span>空闲</span>
          <span class="legend-item"><span class="legt-dot occupied"></span>占用</span>
          <span class="legend-item"><span class="legt-dot away"></span>暂离</span>
          <span class="legend-item"><span class="legt-dot disabled"></span>禁用</span>
        </div>
        <div class="seat-table-wrap">
          <table class="layui-table">
            <thead>
              <tr><th>座位号</th><th>状态</th><th>使用者</th><th>状态切换</th><th>二维码</th></tr>
            </thead>
            <tbody>
              <tr v-for="s in seatList" :key="s.id" :class="{ 'row-disabled': s.status === 3 }">
                <td><strong>{{ s.seat_number }}</strong></td>
                <td>
                  <span :class="getSeatStatusClass(s.status)">
                    {{ getSeatStatusText(s.status) }}
                  </span>
                </td>
                <td>{{ s.user_name || '-' }}</td>
                <td>
                  <select v-model="s._newStatus" class="status-select" @change="updateSeatStatus(s)">
                    <option :value="0">空闲</option>
                    <option :value="1">占用</option>
                    <option :value="2">暂离</option>
                    <option :value="3">禁用</option>
                  </select>
                </td>
                <td>
                  <button class="btn-sm" @click="showQR(s)">二维码</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="modal-footer">
          <button class="btn btn-cancel" @click="seatRoom = null">关闭</button>
        </div>
      </div>
    </div>

    <!-- 二维码弹窗 -->
    <div v-if="qrSeat" class="modal-overlay" @click.self="qrSeat = null">
      <div class="modal-box qr-modal">
        <h3>{{ qrSeat.seat_number }} 号座位二维码</h3>
        <p class="qr-info">{{ seatRoom.building_name }} {{ seatRoom.floor }}F {{ seatRoom.name }}</p>
        <div class="qr-wrap">
          <img :src="qrUrl" alt="二维码" class="qr-img" />
        </div>
        <p class="qr-code-text">编码：{{ qrSeat.id }}-{{ seatRoom.id }}</p>
        <button class="btn btn-cancel" @click="qrSeat = null">关闭</button>
      </div>
    </div>
  </div>
</template>

<script setup>
// 自习室管理页 —— 按楼栋/楼层查看自习室卡片，支持启停控制、座位管理和二维码查看
import { ref, computed, onMounted } from 'vue';
import http from '../api';

const buildings = ref([]);          // 楼栋层级数据
const currentBuilding = ref(0);     // 当前选中的楼栋ID
const seatRoom = ref(null);         // 座位管理弹窗中的自习室
const seatList = ref([]);           // 座位列表
const qrSeat = ref(null);           // 二维码弹窗中的座位
const qrUrl = ref('');             // 二维码图片URL

// 当前楼栋的楼层列表
const currentFloors = computed(() => {
  const b = buildings.value.find(b => b.id === currentBuilding.value);
  return b ? b.floors : [];
});

// 汇总统计 —— 自习室总数
const totalRooms = computed(() => {
  let count = 0;
  buildings.value.forEach(b => b.floors.forEach(f => { count += f.rooms.length; }));
  return count;
});

// 汇总统计 —— 空闲座位数（仅计已启用的自习室）
const totalAvailable = computed(() => sumSeats(r => r.total_seats - (r.occupied_seats||0) - (r.away_seats||0) - (r.disabled_seats||0)));
const totalOccupied = computed(() => sumSeats(r => r.occupied_seats || 0));   // 占用中
const totalAway = computed(() => sumSeats(r => r.away_seats || 0));           // 暂离
const totalDisabled = computed(() => sumSeats(r => r.disabled_seats || 0));   // 故障

// 累加所有已启用自习室的座位数据
function sumSeats(fn) {
  let total = 0;
  buildings.value.forEach(b => b.floors.forEach(f => f.rooms.forEach(r => {
    if (r.status === 1) total += fn(r);
  })));
  return total;
}

// 计算某楼栋的空闲座位数
function getBuildingAvailable(b) {
  let total = 0;
  b.floors.forEach(f => f.rooms.forEach(r => {
    if (r.status === 1) total += r.total_seats - (r.occupied_seats||0) - (r.away_seats||0) - (r.disabled_seats||0);
  }));
  return total;
}

onMounted(loadData);

// 加载楼栋-楼层-自习室层级数据
async function loadData() {
  try {
    const res = await http.get('/admin/rooms/hierarchy');
    if (res.code === 200 && res.data.length > 0) {
      buildings.value = res.data;
      // 保持当前选中的楼栋（如果仍存在）
      const stillExists = res.data.some(b => b.id === currentBuilding.value);
      if (!stillExists || !currentBuilding.value) {
        currentBuilding.value = res.data[0].id;
      }
    }
  } catch (e) { console.error('Rooms loadData failed:', e); }
}

function switchBuilding(id) {
  currentBuilding.value = id;
}

// 启用/关闭自习室
async function toggleRoom(r) {
  try {
    const res = await http.put(`/admin/rooms/${r.id}/toggle`);
    if (res.code === 200) {
      r.status = res.data.status;
      setTimeout(loadData, 300);  // 延迟刷新以获取最新统计
    }
  } catch (e) { console.error('Rooms toggleRoom failed:', e); }
}

// 打开座位管理弹窗
async function manageSeats(r) {
  seatRoom.value = r;
  const res = await http.get(`/admin/rooms/${r.id}/seats`);
  if (res.code === 200) {
    seatList.value = res.data.map(s => ({ ...s, _newStatus: s.status }));
  }
}

// 管理员手动切换座位状态（空闲/占用/暂离/禁用）
async function updateSeatStatus(s) {
  const newStatus = s._newStatus;
  try {
    const res = await http.put(`/admin/seats/${s.id}/status`, { status: newStatus });
    if (res.code === 200) {
      s.status = newStatus;
    } else {
      s._newStatus = s.status;  // 失败时还原
      alert(res.msg);
    }
  } catch (e) {
    console.error('Rooms updateSeatStatus failed:', e);
    s._newStatus = s.status;
  }
}

// 显示座位二维码
function showQR(s) {
  qrSeat.value = s;
  qrUrl.value = `/api/admin/seats/${s.id}/qrcode`;
}

// 座位状态文本映射
function getSeatStatusText(status) {
  return { 0: '空闲', 1: '占用', 2: '暂离', 3: '禁用' }[status] || '未知';
}

// 座位状态样式映射
function getSeatStatusClass(status) {
  return { 0: 'tag-green', 1: 'tag-red', 2: 'tag-orange', 3: 'tag-gray' }[status] || '';
}
</script>

<style scoped>
.page-title { font-size: 22px; font-weight: bold; margin-bottom: 2px; color: #1e293b; }
.page-desc { color: #94a3b8; font-size: 13px; margin-bottom: 16px; }

.refresh-float {
  position: fixed; bottom: 32px; right: 32px; z-index: 999;
  width: 48px; height: 48px; border-radius: 50%;
  background: #4A90D9; color: #fff; border: none;
  font-size: 22px; cursor: pointer;
  box-shadow: 0 4px 14px rgba(74,144,217,0.4);
  display: flex; align-items: center; justify-content: center;
  transition: transform 0.2s, box-shadow 0.2s;
}
.refresh-float:hover { transform: scale(1.1); box-shadow: 0 6px 20px rgba(74,144,217,0.55); }
.refresh-float:active { transform: scale(0.95); }

/* 概览栏 */
.overview-row {
  display: flex; gap: 12px; margin-bottom: 16px;
  background: #fff; border-radius: 12px; padding: 16px 20px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.05);
}
.overview-item { flex: 1; text-align: center; }
.ov-val { font-size: 24px; font-weight: 700; color: #334155; display: block; }
.ov-val.green { color: #27ae60; }
.ov-val.red { color: #e74c3c; }
.ov-val.orange { color: #f39c12; }
.ov-val.gray { color: #94a3b8; }
.ov-lbl { font-size: 12px; color: #94a3b8; }

/* 楼栋标签 */
.building-tabs {
  display: flex; gap: 8px; margin-bottom: 16px;
}
.bld-tab {
  flex: 1; padding: 14px 20px; background: #fff;
  border-radius: 12px; text-align: center; cursor: pointer;
  box-shadow: 0 1px 3px rgba(0,0,0,0.05);
  transition: all 0.2s;
  border: 2px solid transparent;
}
.bld-tab:hover { box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
.bld-tab.active { border-color: #4A90D9; background: #e8f4fd; }
.bld-tab-name { font-size: 16px; font-weight: 600; color: #1e293b; display: block; }
.bld-tab-sub { font-size: 12px; color: #27ae60; font-weight: 500; }

/* 楼层分组 */
.floor-group { margin-bottom: 20px; }
.floor-head {
  font-size: 15px; font-weight: 600; color: #64748b;
  padding: 8px 12px; background: #f8fafc; border-radius: 8px; margin-bottom: 10px;
}

/* 房间卡片网格 */
.room-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
.room-card {
  background: #fff; border-radius: 12px; padding: 16px 18px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.05);
  border-left: 4px solid #27ae60;
  transition: box-shadow 0.2s;
}
.room-card:hover { box-shadow: 0 3px 10px rgba(0,0,0,0.1); }
.room-card.room-disabled { border-left-color: #e74c3c; opacity: 0.7; background: #fef2f2; }

.room-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.room-name-row { display: flex; flex-direction: column; }
.room-name { font-size: 16px; font-weight: 600; color: #1e293b; }
.room-total { font-size: 12px; color: #94a3b8; margin-top: 2px; }

/* 切换开关 */
.toggle-switch { display: inline-flex; align-items: center; cursor: pointer; }
.toggle-switch input { display: none; }
.toggle-slider {
  width: 42px; height: 24px; background: #cbd5e1; border-radius: 12px;
  position: relative; transition: background 0.2s;
}
.toggle-slider::after {
  content: ''; position: absolute; width: 20px; height: 20px; background: #fff;
  border-radius: 50%; top: 2px; left: 2px; transition: transform 0.2s;
}
.toggle-switch input:checked + .toggle-slider { background: #4A90D9; }
.toggle-switch input:checked + .toggle-slider::after { transform: translateX(18px); }

/* 房间统计 */
.room-stats { display: flex; gap: 12px; margin-bottom: 12px; }
.room-stat { text-align: center; flex: 1; }
.rs-val { font-size: 18px; font-weight: 700; display: block; }
.rs-val.green { color: #27ae60; }
.rs-val.red { color: #e74c3c; }
.rs-val.orange { color: #f39c12; }
.rs-val.gray { color: #94a3b8; }
.rs-lbl { font-size: 11px; color: #94a3b8; }

.room-actions { text-align: right; }
.btn-seats {
  padding: 6px 16px; border: 1px solid #4A90D9; background: #fff;
  color: #4A90D9; border-radius: 6px; cursor: pointer; font-size: 13px;
  transition: all 0.2s;
}
.btn-seats:hover { background: #4A90D9; color: #fff; }

/* 通用 */
.btn { padding: 10px 24px; border: none; border-radius: 8px; cursor: pointer; font-size: 14px; }
.btn:hover { opacity: 0.85; }
.btn-cancel { background: #94a3b8; color: #fff; }
.btn-sm { padding: 4px 12px; border: 1px solid #e2e8f0; background: #fff; border-radius: 4px; cursor: pointer; font-size: 12px; }
.btn-sm:hover { background: #f1f5f9; }
.row-disabled { opacity: 0.5; }

/* 弹窗 */
.modal-overlay {
  position: fixed; top: 0; left: 0; width: 100%; height: 100%;
  background: rgba(0,0,0,0.4); display: flex; justify-content: center; align-items: center; z-index: 1000;
}
.modal-box { background: #fff; border-radius: 14px; padding: 28px; width: 480px; max-height: 85vh; overflow-y: auto; }
.modal-box.wide { width: 860px; }
.modal-box h3 { margin-bottom: 4px; font-size: 17px; color: #1e293b; }
.modal-header { margin-bottom: 16px; }
.modal-sub { font-size: 13px; color: #94a3b8; }
.modal-footer { margin-top: 16px; text-align: right; }

/* 座位图例 */
.seat-legend { display: flex; gap: 20px; margin-bottom: 14px; font-size: 12px; color: #64748b; }
.legend-item { display: flex; align-items: center; gap: 6px; }
.legt-dot { display: inline-block; width: 12px; height: 12px; border-radius: 3px; }
.legt-dot.idle { background: #27ae60; }
.legt-dot.occupied { background: #e74c3c; }
.legt-dot.away { background: #f39c12; }
.legt-dot.disabled { background: #94a3b8; }

.seat-table-wrap { max-height: 450px; overflow-y: auto; }
.status-select { padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 4px; font-size: 12px; outline: none; }

.tag-green { color: #27ae60; font-weight: 500; }
.tag-red { color: #e74c3c; font-weight: 500; }
.tag-orange { color: #f39c12; font-weight: 500; }
.tag-gray { color: #94a3b8; font-weight: 500; text-decoration: line-through; }

/* 二维码弹窗 */
.qr-modal { width: 380px; text-align: center; }
.qr-info { color: #64748b; font-size: 13px; margin-bottom: 16px; }
.qr-wrap { display: flex; justify-content: center; margin-bottom: 12px; }
.qr-img { width: 240px; height: 240px; }
.qr-code-text { font-size: 12px; color: #94a3b8; margin-bottom: 16px; font-family: monospace; }

.empty-state { text-align: center; padding: 60px 0; }
.empty-icon { font-size: 48px; }
.empty-text { color: #94a3b8; font-size: 14px; display: block; margin-top: 8px; }

@media (max-width: 1100px) {
  .room-grid { grid-template-columns: 1fr; }
  .overview-row { flex-wrap: wrap; gap: 8px; }
}
</style>
