// 首页 —— 楼栋切换 + 自习室列表 + 扫码占座
const api = require('../../utils/api');
const app = getApp();

Page({
  data: {
    buildings: [],           // 楼栋列表
    currentBuilding: 0,      // 当前选中的楼栋ID
    currentBuildingName: '', // 当前楼栋名称
    currentRooms: [],        // 当前楼栋的楼层+自习室数据
    loading: true,
    refreshing: false,
    totalRooms: 0,           // 自习室总数
    totalAvailable: 0,       // 空闲座位总数
    totalOccupied: 0,        // 占用中座位数
    totalAway: 0,            // 暂离座位数
    totalDisabled: 0,        // 故障座位数
    showUserForm: false,     // 是否显示个人信息填写组件
    pendingSeat: null        // 待占座位信息（个人信息未完善时暂存）
  },

  onShow() {
    this.loadData();
  },

  onHide() {
    if (this._ws) { this._ws.close(); this._ws = null; }
  },

  onUnload() {
    if (this._ws) { this._ws.close(); this._ws = null; }
  },

  // 下拉刷新
  async onRefresh() {
    this.setData({ refreshing: true });
    await this.loadData();
    this.setData({ refreshing: false });
  },

  // 建立 WebSocket 连接，监听座位状态实时更新
  connectWs() {
    if (this._ws) return;
    try {
      const wsUrl = app.globalData.baseUrl.replace('http://', 'ws://').replace('https://', 'wss://');
      this._ws = wx.connectSocket({ url: wsUrl, timeout: 10000 });
      this._ws.onOpen(() => { console.log('WS connected'); });
      this._ws.onMessage((msg) => {
        try {
          const data = JSON.parse(msg.data);
          // 座位变更 / 房间启停 / 全部开放 / 全部关闭 → 刷新列表
          if (data.type === 'seat_update' || data.type === 'room_status' || data.type === 'all_rooms_opened' || data.type === 'all_rooms_closed') {
            this.loadData();
          }
        } catch (_) { /* ignore */ }
      });
      this._ws.onError(() => { this._ws = null; });
      this._ws.onClose(() => { this._ws = null; });
    } catch (e) { this._ws = null; }
  },

  // 加载楼栋-楼层-自习室层级数据
  async loadData() {
    this.setData({ loading: true });
    try {
      const res = await api.get('/api/rooms/hierarchy');
      if (!res || res.code !== 200) {
        this.setData({ loading: false });
        return;
      }

      let totalRooms = 0, totalAvailable = 0, totalOccupied = 0, totalAway = 0, totalDisabled = 0;

      const buildings = res.data.map((b, bi) => {
        let bTotal = 0, bAvailable = 0;

        const floors = (b.floors || []).map(f => {
          const rooms = (f.rooms || []).map(r => {
            const total = r.total_seats || 40;
            const occupied = r.occupied_seats || 0;
            const away = r.away_seats || 0;
            const disabled = r.disabled_seats || 0;
            const available = total - occupied - away - disabled;
            bAvailable += available;
            bTotal += total;
            totalRooms++;
            totalOccupied += occupied;
            totalAway += away;
            totalDisabled += disabled;
            return {
              ...r,
              total_seats: total,
              occupied_seats: occupied,
              available,
              availableClass: this.getAvailableClass(occupied + away + disabled, total)
            };
          });
          return { floor: f.floor, rooms };
        });

        totalAvailable += bAvailable;

        return {
          id: bi + 1,
          name: b.building,
          totalSeats: bTotal,
          totalAvailable: bAvailable,
          floors
        };
      });

      // 默认选中第一个楼栋
      const first = buildings[0];
      this.setData({
        buildings,
        totalRooms,
        totalAvailable,
        totalOccupied,
        totalAway,
        totalDisabled,
        currentBuilding: first ? first.id : 0,
        currentBuildingName: first ? first.name : '',
        currentRooms: first ? first.floors : []
      });
      this.connectWs();
    } catch (e) { /* handled */ }
    this.setData({ loading: false });
  },

  // 切换楼栋选项卡
  switchBuilding(e) {
    const id = e.currentTarget.dataset.id;
    const b = this.data.buildings.find(b => b.id === id);
    if (b) {
      this.setData({
        currentBuilding: id,
        currentBuildingName: b.name,
        currentRooms: b.floors
      });
    }
  },

  // 进入自习室详情（座位网格页）
  goToRoom(e) {
    const id = e.currentTarget.dataset.roomId;
    const room = this.findRoom(id);
    const name = room ? room.name : '';
    wx.navigateTo({
      url: `/pages/roomDetail/roomDetail?id=${id}&name=${encodeURIComponent(name)}`
    });
  },

  findRoom(id) {
    for (const b of this.data.buildings) {
      for (const f of b.floors) {
        for (const r of f.rooms) {
          if (r.id === id) return r;
        }
      }
    }
    return null;
  },

  // 扫码占座 —— 解析二维码内容（格式：seatId-roomId）
  onScan() {
    app.ensureLogin().then((ok) => {
      if (!ok) {
        wx.showToast({ title: '请先登录', icon: 'none' });
        return;
      }
      wx.scanCode({
        onlyFromCamera: true,
        scanType: ['qrCode'],
        success: async (res) => {
          const parts = res.result.split('-');
          const seatId = Number(parts[0]);
          const roomId = Number(parts[1]);
          if (seatId && roomId) {
            this._doOccupy(seatId, roomId);
          } else {
            wx.showToast({ title: '无效的二维码', icon: 'none' });
          }
        }
      });
    });
  },

  // 执行占座请求
  async _doOccupy(seatId, roomId) {
    try {
      const resp = await api.post('/api/seat/occupy', { seatId, roomId });
      if (resp && resp.code === 200) {
        wx.showToast({ title: '占座成功', icon: 'success' });
        wx.vibrateShort();
        this.setData({ showUserForm: false, pendingSeat: null });
        this.loadData();
      } else if (resp && resp.msg === 'PROFILE_INCOMPLETE') {
        this.setData({ showUserForm: true, pendingSeat: { seatId, roomId } });
      } else if (resp) {
        wx.showModal({
          title: '无法占座',
          content: resp.msg || '操作失败',
          showCancel: false,
          confirmText: '知道了'
        });
      }
    } catch (e) {
      wx.showToast({ title: '网络错误', icon: 'none' });
    }
  },

  // 个人信息保存成功后继续占座
  onProfileSaved() {
    const { pendingSeat } = this.data;
    if (pendingSeat) {
      this._doOccupy(pendingSeat.seatId, pendingSeat.roomId);
    }
  },

  // 取消填写个人信息
  onProfileCancel() {
    this.setData({ showUserForm: false, pendingSeat: null });
  },

  // 根据占用率返回样式类名
  getAvailableClass(occupied, total) {
    if (total === 0) return 'danger';
    const rate = occupied / total;
    if (rate >= 1) return 'danger';     // 满 —— 红色
    if (rate > 0.5) return 'warning';   // 拥挤 —— 橙色
    return 'success';                   // 空闲 —— 绿色
  }
});
