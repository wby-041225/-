// 自习室详情页 —— 座位网格（每行8个）+ 扫码占座 + WebSocket 实时更新
const api = require('../../utils/api');
const app = getApp();

Page({
  data: {
    roomId: '',
    roomName: '',
    openTime: '06:00',       // 开放时间
    closeTime: '23:00',      // 关闭时间
    seats: [],               // 座位网格数据（按行分组）
    totalSeats: 0,           // 总座位数
    available: 0,            // 空闲座位数
    availableClass: 'success', // 自习室状态样式
    loading: true,
    showUserForm: false,     // 是否显示个人信息填写组件
    pendingSeat: null        // 待占座位信息
  },

  onShow() {
    // 页面显示时重新加载并重连 WebSocket
    if (this.data.roomId) {
      this.loadSeats();
    }
  },

  onHide() {
    if (this._ws) { this._ws.close(); this._ws = null; }
  },

  onLoad(options) {
    this.setData({
      roomId: Number(options.id),
      roomName: decodeURIComponent(options.name || '自习室')
    });
  },

  onUnload() {
    if (this._ws) { this._ws.close(); this._ws = null; }
  },

  // 建立 WebSocket 连接，监听座位变更和自习室关闭
  connectWs() {
    if (this._ws) return;
    try {
      const wsUrl = app.globalData.baseUrl.replace('http://', 'ws://').replace('https://', 'wss://');
      this._ws = wx.connectSocket({ url: wsUrl, timeout: 10000 });
      this._ws.onOpen(() => { console.log('WS connected'); });
      this._ws.onMessage((msg) => {
        try {
          const data = JSON.parse(msg.data);
          // 本自习室的座位变更 → 刷新座位图
          if (data.type === 'seat_update' && data.roomId === this.data.roomId) {
            this.loadSeats();
          }
          // 本自习室被管理员关闭
          if (data.type === 'room_status' && data.roomId === this.data.roomId && data.status === 0) {
            this.setData({ availableClass: 'closed' });
            wx.showModal({
              title: '自习室已关闭',
              content: '该自习室已被管理员关闭，请尽快离开',
              showCancel: false,
              confirmText: '知道了',
              success: () => { wx.navigateBack(); }
            });
          }
          // 闭馆时间到，所有自习室关闭
          if (data.type === 'all_rooms_closed') {
            this.setData({ availableClass: 'closed' });
            wx.showModal({
              title: '已闭馆',
              content: '已到关闭时间，所有自习室已关闭',
              showCancel: false,
              confirmText: '知道了',
              success: () => { wx.navigateBack(); }
            });
          }
        } catch (_) { /* ignore */ }
      });
      this._ws.onError(() => { this._ws = null; });
      this._ws.onClose(() => { this._ws = null; });
    } catch (e) { /* ignore */ }
  },

  // 加载座位数据
  async loadSeats() {
    try {
      const res = await api.get(`/api/rooms/detail/${this.data.roomId}`);
      if (res && res.code === 403) {
        this.setData({ loading: false, availableClass: 'closed' });
        wx.showModal({
          title: '自习室已关闭',
          content: res.msg || '该自习室已被管理员关闭',
          showCancel: false,
          confirmText: '返回',
          success: () => { wx.navigateBack(); }
        });
        return;
      }
      if (!res || res.code !== 200) { this.setData({ loading: false }); return; }
      const seatList = res.data.seats || [];
      const room = res.data.room || {};

      // 将座位列表拆分成多行，每行8个座位
      const rows = [];
      for (let i = 0; i < seatList.length; i += 8) {
        rows.push({
          row: Math.floor(i / 8) + 1,
          seats: seatList.slice(i, i + 8).map(s => ({
            id: s.id,
            no: s.seat_number,
            status: s.status,
            statusCss: ['available', 'occupied', 'away', 'disabled'][s.status] || 'available',  // 0=空闲 1=占用 2=暂离 3=禁用
            isMine: false
          }))
        });
      }

      const available = seatList.filter(s => s.status === 0).length;
      const totalSeats = seatList.length;
      this.setData({
        seats: rows,
        totalSeats,
        available,
        availableClass: this.getAvailableClass(totalSeats - available, totalSeats),
        roomName: this.data.roomName || room.name || '',
        openTime: res.data.open_time || '06:00',
        closeTime: res.data.close_time || '23:00',
        loading: false
      });
      this.connectWs();
    } catch (e) {
      this.setData({ loading: false });
    }

    // 标记当前用户的座位
    this.loadMySeat();
  },

  // 获取当前用户的座位并高亮标记
  async loadMySeat() {
    try {
      await app.ensureLogin();
      const res = await api.get('/api/seat/my');
      if (!res || res.code !== 200 || !res.data) return;
      const mySeatId = res.data.seat_id;
      const seats = this.data.seats.map(row => ({
        ...row,
        seats: row.seats.map(s => ({
          ...s,
          isMine: s.id === mySeatId
        }))
      }));
      this.setData({ seats });
    } catch (e) { /* handled */ }
  },

  // 点击座位
  onSeatTap(e) {
    const { no, status, mine: isMine } = e.currentTarget.dataset;

    if (isMine) {
      wx.showToast({ title: '这是您的座位', icon: 'none' });
      return;
    }

    const messages = {
      available: null,
      occupied: '该座位已被占用，请选择其他空闲座位',
      away: '该座位使用者暂时离开，请选择其他空闲座位',
      disabled: '该座位因故障已禁用，请选择其他空闲座位'
    };

    if (status === 'available') {
      // 空闲座位 → 提示扫码占座
      wx.showModal({
        title: '座位 ' + no,
        content: '该座位空闲，是否扫码占座？',
        confirmText: '扫码占座',
        cancelText: '取消',
        success: (res) => {
          if (res.confirm) { this.onScanHere(); }
        }
      });
      return;
    }

    // 非空闲座位 → 提示不可用
    const msg = messages[status] || '该座位不可用';
    wx.showModal({
      title: '座位 ' + no,
      content: msg,
      showCancel: false,
      confirmText: '知道了'
    });
  },

  // 在当前自习室扫码占座
  onScanHere() {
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

          const useRoomId = roomId || this.data.roomId;
          this._doOccupy(seatId, useRoomId);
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
        this.loadSeats();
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

  onProfileSaved() {
    const { pendingSeat } = this.data;
    if (pendingSeat) {
      this._doOccupy(pendingSeat.seatId, pendingSeat.roomId);
    }
  },

  onProfileCancel() {
    this.setData({ showUserForm: false, pendingSeat: null });
  },

  // 手动刷新
  onRefresh() {
    wx.showLoading({ title: '刷新中...' });
    this.loadSeats().then(() => wx.hideLoading());
  },

  getAvailableClass(occupied, total) {
    if (total === 0) return 'danger';
    const rate = occupied / total;
    if (rate >= 1) return 'danger';
    if (rate > 0.5) return 'warning';
    return 'success';
  }
});
