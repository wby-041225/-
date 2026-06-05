<template>
  <div class="monitor-page">
    <div ref="threeContainer" class="three-container"></div>

    <!-- 图例 -->
    <div class="legend">
      <div class="legend-item"><span class="dot green"></span>空闲充足 (≤50%)</div>
      <div class="legend-item"><span class="dot orange"></span>较多人 (51%-99%)</div>
      <div class="legend-item"><span class="dot red"></span>已满 (100%)</div>
      <div class="legend-item"><span class="dot gray"></span>已禁用</div>
    </div>

    <!-- 选中房间信息 -->
    <div class="info-popup" v-if="selectedRoom" :style="popupStyle">
      <h4>{{ selectedRoom.name }}</h4>
      <p>{{ selectedRoom.building }} {{ selectedRoom.floor }}楼</p>
      <p>座位：<span :style="{ color: statusColor, fontWeight: 'bold' }">{{ selectedRoom.occupied_seats }} / {{ selectedRoom.total_seats }}</span></p>
      <p>状态：<span :style="{ color: disabledColor }">{{ statusText }}</span></p>
      <button class="close-btn" @click="selectedRoom = null">×</button>
    </div>

    <!-- 视角控制 -->
    <div class="view-controls">
      <button v-for="v in views" :key="v.name" @click="setView(v)" class="view-btn">
        {{ v.label }}
      </button>
    </div>
  </div>
</template>

<script setup>
// 实时监控大屏 —— Three.js 3D 场景展示楼栋/楼层/自习室，颜色反映占用率，WebSocket 实时更新
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import http from '../api';

const threeContainer = ref(null);
const selectedRoom = ref(null);
const popupStyle = ref({});

let scene, camera, renderer, controls;
let roomMeshes = [];
let animationId;
let ws = null;

// 预设视角
const views = [
  { name: 'top', label: '俯视', pos: [0, 14, 1], target: [0, 0, 0] },
  { name: 'front', label: '正面', pos: [0, 3, 12], target: [0, 1.5, 0] },
  { name: 'side', label: '侧面', pos: [12, 3, 0], target: [0, 1.5, 0] },
  { name: 'perspective', label: '全景', pos: [8, 7, 8], target: [0, 1.5, 0] }
];

// 选中房间的占用率颜色
const statusColor = computed(() => {
  if (!selectedRoom.value) return '';
  if (selectedRoom.value.status === 0) return '#94a3b8';
  const occ = selectedRoom.value.occupied_seats;
  if (occ >= 40) return '#e74c3c';
  if (occ > 20) return '#f39c12';
  return '#27ae60';
});

const disabledColor = computed(() => {
  if (!selectedRoom.value || selectedRoom.value.status !== 0) return '';
  return '#94a3b8';
});

// 选中房间的状态文本
const statusText = computed(() => {
  if (!selectedRoom.value) return '';
  if (selectedRoom.value.status === 0) return '已禁用';
  const occ = selectedRoom.value.occupied_seats;
  if (occ >= 40) return '已满';
  if (occ > 20) return '较多人';
  return '空闲充足';
});

// 根据房间占用率返回方块颜色
function getRoomColor(room) {
  if (room.status === 0) return 0x6b7280;             // 禁用 - 灰色
  if (room.occupied_seats >= room.total_seats) return 0xe74c3c;  // 已满 - 红色
  if (room.occupied_seats > room.total_seats / 2) return 0xf39c12; // 拥挤 - 橙色
  return 0x27ae60;                                     // 空闲 - 绿色
}

// 根据房间占用率返回边框颜色
function getEdgeColor(room) {
  if (room.status === 0) return 0x9ca3af;
  if (room.occupied_seats >= room.total_seats) return 0xff4444;
  if (room.occupied_seats > room.total_seats / 2) return 0xffaa44;
  return 0x44ff44;
}

onMounted(async () => {
  await nextTick();
  initScene();
  await loadBuildings();
  animate();
  window.addEventListener('resize', onResize);
  connectWs();  // 建立 WebSocket 连接，实时接收座位变更
});

onUnmounted(() => {
  if (ws) { ws.close(); ws = null; }
  cancelAnimationFrame(animationId);
  window.removeEventListener('resize', onResize);
  if (renderer) renderer.dispose();
  if (controls) controls.dispose();
});

// 初始化 Three.js 场景、相机、渲染器、灯光
function initScene() {
  const box = threeContainer.value;
  if (!box) return;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a2e);
  scene.fog = new THREE.Fog(0x1a1a2e, 15, 40);  // 雾效增强深度感

  camera = new THREE.PerspectiveCamera(45, box.clientWidth / box.clientHeight, 0.5, 60);
  camera.position.set(8, 7, 8);
  camera.lookAt(0, 1.5, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(box.clientWidth, box.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  box.appendChild(renderer.domElement);

  // 轨道控制器（旋转/缩放/平移）
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.5, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 3;
  controls.maxDistance = 18;
  controls.maxPolarAngle = Math.PI / 2 + 0.2;  // 限制不能翻到底部
  controls.update();

  // 射线检测 —— 点击选中房间
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  renderer.domElement.addEventListener('click', (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(roomMeshes.filter(m => m.userData.roomData));
    if (hits.length) {
      const room = hits[0].object.userData.roomData;
      selectedRoom.value = room;
      popupStyle.value = { top: e.clientY - rect.top + 'px', left: e.clientX - rect.left + 'px' };
    } else {
      selectedRoom.value = null;
    }
  });

  // 地面
  const groundGeo = new THREE.PlaneGeometry(30, 30);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x16213e, roughness: 0.8 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 网格辅助线
  const grid = new THREE.GridHelper(30, 30, 0x334155, 0x1e293b);
  scene.add(grid);

  // 灯光系统
  const ambient = new THREE.AmbientLight(0x8899aa, 1.2);   // 环境光
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xffffff, 3);       // 主方向光（投影）
  sun.position.set(8, 14, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 50;
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  scene.add(sun);

  const hemi = new THREE.HemisphereLight(0x8899cc, 0x334455, 0.6);  // 半球光（天空+地面）
  scene.add(hemi);
}

// 从后端加载自习室数据并构建 3D 场景
async function loadBuildings() {
  // 清理旧模型
  roomMeshes.forEach(m => {
    if (m.geometry) m.geometry.dispose();
    if (m.material) m.material.dispose();
    scene.remove(m);
  });
  roomMeshes = [];

  try {
    const res = await http.get('/admin/rooms');
    if (res.code !== 200) return;
    const rooms = res.data;

    // 按楼栋→楼层分组
    const buildingGroups = {};
    rooms.forEach(r => {
      if (!buildingGroups[r.building_name]) buildingGroups[r.building_name] = {};
      if (!buildingGroups[r.building_name][r.floor]) buildingGroups[r.building_name][r.floor] = [];
      buildingGroups[r.building_name][r.floor].push(r);
    });

    // 4栋楼的位置（2×2排列）
    const buildingNames = Object.keys(buildingGroups);
    const positions = [
      [-4.5, 0, -3], [4.5, 0, -3],
      [-4.5, 0, 3], [4.5, 0, 3]
    ];

    buildingNames.forEach((bName, bi) => {
      const [bx, _, bz] = positions[bi];
      createBuilding(bx, bz, bName, buildingGroups[bName]);
      createLabel(bName, bx, 4.5, bz, '#ffffff', 24);  // 楼栋名称标签
    });
  } catch (e) { console.error('Monitor loadBuildings failed:', e); }
}

// 创建一栋楼的 3D 模型（框架 + 4层 × 4房间）
function createBuilding(bx, bz, name, floors) {
  const bw = 2.8, bd = 1.8;
  const floorH = 0.85;
  const totalH = 4 * floorH;

  // 楼体线框
  const frameGeo = new THREE.BoxGeometry(bw, totalH, bd);
  const frameEdges = new THREE.EdgesGeometry(frameGeo);
  const frameLine = new THREE.LineSegments(
    frameEdges,
    new THREE.LineBasicMaterial({ color: 0x4a627a, transparent: true, opacity: 0.5 })
  );
  frameLine.position.set(bx, totalH / 2, bz);
  scene.add(frameLine);
  roomMeshes.push(frameLine);

  // 逐层构建
  const floorKeys = Object.keys(floors).sort();
  floorKeys.forEach((fk) => {
    const floorNum = parseInt(fk);
    const fy = (floorNum - 1) * floorH + floorH / 2;
    const floorRooms = floors[fk] || [];

    // 楼层平台
    const platGeo = new THREE.BoxGeometry(bw - 0.1, 0.06, bd - 0.1);
    const plat = new THREE.Mesh(platGeo, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.3 }));
    plat.position.set(bx, floorNum * floorH, bz);
    plat.receiveShadow = true;
    plat.castShadow = true;
    scene.add(plat);
    roomMeshes.push(plat);

    // 楼层标签
    createLabel(floorNum + 'F', bx, floorNum * floorH, bz + bd / 2 + 0.3, '#94a3b8', 14);

    // 4个自习室方块（2×2排列）
    const roomW = 1.15, roomD = 0.7, roomH = 0.65;
    const positions = [
      [-0.62, fy, -0.38], [0.62, fy, -0.38],
      [-0.62, fy, 0.38], [0.62, fy, 0.38]
    ];

    floorRooms.sort((a, b) => a.name.localeCompare(b.name));
    floorRooms.forEach((room, ri) => {
      if (ri >= 4) return;
      const [rx, ry, rz] = positions[ri];
      const color = getRoomColor(room);
      const isDisabled = room.status === 0;

      const roomGeo = new THREE.BoxGeometry(roomW, roomH, roomD);
      const emissiveIntensity = isDisabled ? 0.05 : 0.4;
      const roughness = isDisabled ? 0.8 : 0.3;
      const opacity = isDisabled ? 0.5 : 1;

      const roomMat = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness: 0.1,
        emissive: color,
        emissiveIntensity,
        transparent: isDisabled,
        opacity
      });
      const roomMesh = new THREE.Mesh(roomGeo, roomMat);
      roomMesh.position.set(bx + rx, ry, bz + rz);
      roomMesh.castShadow = true;
      roomMesh.receiveShadow = true;
      roomMesh.userData = { roomData: { ...room }, type: 'room' };
      scene.add(roomMesh);
      roomMeshes.push(roomMesh);

      // 房间边框
      const edgeGeo = new THREE.EdgesGeometry(roomGeo);
      const edgeColor = getEdgeColor(room);
      const edgeOpacity = isDisabled ? 0.3 : 0.7;
      const edgeLine = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: edgeOpacity })
      );
      edgeLine.position.copy(roomMesh.position);
      scene.add(edgeLine);
      roomMeshes.push(edgeLine);

      // 房间名标签
      const shortName = room.name.split('-').pop().replace('自习室', '');
      const labelColor = isDisabled ? '#6b7280' : '#cbd5e1';
      createLabel(shortName, bx + rx, ry - roomH / 2 - 0.15, bz + rz, labelColor, 10);
    });
  });
}

// 使用 Canvas 纹理创建文字标签
function createLabel(text, x, y, z, color, fontSize) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.font = `bold ${fontSize}px "Microsoft YaHei","PingFang SC",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 32);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(x, y, z);
  sprite.scale.set(2, 0.5, 1);
  scene.add(sprite);
  roomMeshes.push(sprite);
}

// 建立 WebSocket 连接，监听座位状态变更
function connectWs() {
  if (ws) { ws.close(); ws = null; }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws`;
  ws = new WebSocket(wsUrl);
  ws.onmessage = (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data.type === 'seat_update') {
          updateRoomColor(data.roomId);  // 座位变化 → 更新房间颜色
        } else if (data.type === 'room_status' || data.type === 'all_rooms_opened' || data.type === 'all_rooms_closed') {
          loadBuildings();  // 房间启停 → 重建场景
        }
    } catch (_) { /* ignore */ }
  };
  ws.onclose = () => { ws = null; };
}

// 单个房间颜色实时更新（不重建整个场景）
async function updateRoomColor(roomId) {
  try {
    const res = await http.get(`/admin/rooms/${roomId}/seats`);
    if (res.code !== 200) return;
    const occupied = res.data.filter(s => s.status === 1).length;
    const total = res.data.length;

    roomMeshes.forEach(m => {
      if (m.userData?.roomData?.id === roomId && m.userData?.type === 'room') {
        const room = m.userData.roomData;
        const isDisabled = room.status === 0;
        const color = isDisabled ? 0x6b7280 : (occupied >= total ? 0xe74c3c : occupied > total / 2 ? 0xf39c12 : 0x27ae60);
        m.material.color.setHex(color);
        m.material.emissive.setHex(color);
        m.material.emissiveIntensity = isDisabled ? 0.05 : 0.4;
        m.material.opacity = isDisabled ? 0.5 : 1;
        room.occupied_seats = occupied;
      }
    });

    // 如果选中的房间被更新，同步更新弹窗数据
    if (selectedRoom.value?.id === roomId) {
      selectedRoom.value = { ...selectedRoom.value, occupied_seats: occupied };
    }
  } catch (e) { console.error('Monitor updateRoomColor failed:', e); }
}

// 切换预设视角
function setView(v) {
  camera.position.set(...v.pos);
  controls.target.set(...v.target);
  controls.update();
}

// 渲染循环
function animate() {
  animationId = requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

// 窗口大小变化时适配
function onResize() {
  const box = threeContainer.value;
  if (!box) return;
  camera.aspect = box.clientWidth / box.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(box.clientWidth, box.clientHeight);
}
</script>

<style scoped>
.monitor-page {
  position: relative;
  width: 100%;
  height: calc(100vh - 48px);
  overflow: hidden;
  background: #1a1a2e;
}

.three-container {
  width: 100%;
  height: 100%;
}

.legend {
  position: absolute;
  bottom: 24px;
  left: 24px;
  background: rgba(15, 23, 42, 0.9);
  backdrop-filter: blur(8px);
  border: 1px solid #334155;
  border-radius: 10px;
  padding: 14px 18px;
  display: flex;
  gap: 24px;
  z-index: 10;
}
.legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #cbd5e1;
  font-size: 13px;
}
.dot {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  box-shadow: 0 0 8px;
}
.dot.green { background: #27ae60; box-shadow: 0 0 8px #27ae60; }
.dot.orange { background: #f39c12; box-shadow: 0 0 8px #f39c12; }
.dot.red { background: #e74c3c; box-shadow: 0 0 8px #e74c3c; }
.dot.gray { background: #6b7280; box-shadow: 0 0 4px #6b7280; }

.info-popup {
  position: absolute;
  background: rgba(15, 23, 42, 0.95);
  backdrop-filter: blur(8px);
  border: 1px solid #475569;
  border-radius: 10px;
  padding: 16px 20px;
  color: #e2e8f0;
  z-index: 20;
  min-width: 180px;
  pointer-events: auto;
  transform: translate(-50%, -110%);
}
.info-popup h4 {
  margin: 0 0 4px;
  font-size: 15px;
  color: #fff;
}
.info-popup p {
  margin: 2px 0;
  font-size: 13px;
  color: #94a3b8;
}
.close-btn {
  position: absolute;
  top: 6px;
  right: 10px;
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 18px;
  padding: 0;
}

.view-controls {
  position: absolute;
  top: 16px;
  right: 24px;
  display: flex;
  gap: 8px;
  z-index: 10;
}
.view-btn {
  padding: 6px 14px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid #475569;
  border-radius: 6px;
  color: #cbd5e1;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}
.view-btn:hover {
  background: #334155;
  color: #fff;
  border-color: #4A90D9;
}
</style>
