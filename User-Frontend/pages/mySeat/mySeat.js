// 我的座位页 —— 当前座位信息 + 倒计时 + 暂离/返回/释放 + WebSocket 超时通知
const api = require('../../utils/api');
const app = getApp();

Page({
  data: {
    hasSeat: false,          // 是否有正在使用的座位
    seatInfo: null,          // 座位详细信息
    loading: true,
    statusClass: 'normal',   // 状态样式：normal | warning
    statusText: '使用中',    // 状态文本：使用中 | 暂离中
    startTimeStr: '',        // 开始时间（格式化后）
    elapsedText: '',         // 已使用时长
    remainText: '',          // 剩余时长
    remainWarning: false,    // 剩余时间不足警告
    tempLeaveStr: '',        // 暂离开始时间
    countdownMinutes: 0,     // 暂离倒计时分钟数
    showUserForm: false,     // 是否显示个人信息填写组件
    pendingSeat: null        // 待占座位信息
  },

  _timer: null,

  onShow() {
    app.ensureLogin().then(() => {
      this.loadMySeat();
    });
  },

  onHide() {
    this.stopTimer();
    this.disconnectWs();
  },

  onUnload() {
    this.stopTimer();
    this.disconnectWs();
  },

  // 停止定时器
  stopTimer() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  // 建立 WebSocket，监听自习室关闭和座位释放通知
  connectWs() {
    if (this._ws) return;
    try {
      const wsUrl = app.globalData.baseUrl.replace('http://', 'ws://').replace('https://', 'wss://');
      this._ws = wx.connectSocket({ url: wsUrl, timeout: 10000 });
      this._ws.onMessage((msg) => {
        try {
          const data = JSON.parse(msg.data);
          // 所在自习室被关闭
          if (data.type === 'room_status' && data.status === 0) {
            const seatInfo = this.data.seatInfo;
            if (seatInfo && seatInfo.room_id === data.roomId) {
              wx.showModal({
                title: '自习室已关闭',
                content: '您所在的自习室已被管理员关闭，座位已自动释放，请尽快离开',
                showCancel: false,
                confirmText: '知道了',
                success: () => {
                  this.stopTimer();
                  this.setData({ hasSeat: false, seatInfo: null });
                }
              });
            }
          }
          // 座位被释放（暂离超时 / 使用超时 / 闭馆）
          if (data.type === 'seat_update') {
            const mySeatId = this.data.seatInfo && this.data.seatInfo.seat_id;
            if (data.seatId === mySeatId && data.status === 0 && data.reason) {
              const reasons = {
                'temp_leave_timeout': '您的暂离保留时间已超时，座位已被系统强制释放',
                'use_timeout': '您的单次最长使用时间已用尽，座位已被系统强制释放',
                'closed': '自习室已关闭，您的座位已被释放'
              };
              const msg = reasons[data.reason] || '您的座位已被释放';
              wx.showModal({
                title: '座位已释放',
                content: msg,
                showCancel: false,
                confirmText: '知道了'
              });
            }
            this.loadMySeat();
          }
        } catch (_) { /* ignore */ }
      });
      this._ws.onError(() => { this._ws = null; });
      this._ws.onClose(() => { this._ws = null; });
    } catch (e) { this._ws = null; }
  },

  disconnectWs() {
    if (this._ws) { this._ws.close(); this._ws = null; }
  },

  // 启动定时器（每10秒更新倒计时）
  startTimer() {
    this.stopTimer();
    this._timer = setInterval(() => this.updateTimeDisplay(), 10000);
  },

  // 加载当前用户座位状态
  async loadMySeat() {
    this.setData({ loading: true });
    try {
      const res = await api.get('/api/seat/my');
      if (res && res.code === 200 && res.data) {
        const info = res.data;
        this.setData({
          hasSeat: true,
          seatInfo: info,
          statusClass: info.record_status === 2 ? 'warning' : 'normal',
          statusText: info.record_status === 2 ? '暂离中' : '使用中',
          tempLeaveStr: info.temp_leave_at ? this.formatTime(info.temp_leave_at) : ''
        });
        this.updateTimeDisplay();
        this.startTimer();
        this.connectWs();
      } else {
        this.setData({ hasSeat: false, seatInfo: null });
        this.stopTimer();
      }
    } catch (e) {
      this.setData({ hasSeat: false });
    }
    this.setData({ loading: false });
  },

  // 更新已使用时长和剩余时长显示
  updateTimeDisplay() {
    const info = this.data.seatInfo;
    if (!info) return;

    const now = new Date();
    const start = new Date(info.start_time);
    const elapsedMs = Math.max(0, now - start);
    const elapsedMin = Math.floor(elapsedMs / 60000);
    this.setData({
      startTimeStr: this.formatTime(info.start_time),
      elapsedText: `${Math.floor(elapsedMin / 60)}时${elapsedMin % 60}分`
    });

    if (info.record_status === 2 && info.temp_leave_at) {
      // 暂离中：计算暂离剩余时间
      const leaveStart = new Date(info.temp_leave_at);
      const elapsedLeaveMs = Math.max(0, now - leaveStart);
      const leaveMinutes = info.temp_leave_minutes || 30;
      const remainingMin = Math.max(0, leaveMinutes - Math.floor(elapsedLeaveMs / 60000));
      this.setData({
        remainText: `${remainingMin}分钟`,
        remainWarning: remainingMin <= 5,   // 剩余5分钟内警告
        countdownMinutes: remainingMin
      });

      if (remainingMin <= 0) {
        this.loadMySeat();  // 超时后重新加载状态
      }
    } else {
      // 使用中：计算总使用剩余时间
      const totalMin = info.max_use_minutes || 240;
      const remainingMin = Math.max(0, totalMin - elapsedMin);
      this.setData({
        remainText: `${Math.floor(remainingMin / 60)}时${remainingMin % 60}分`,
        remainWarning: remainingMin <= 30  // 剩余30分钟内警告
      });

      if (remainingMin <= 0) {
        this.loadMySeat();
      }
    }
  },

  // 暂离
  async onTempLeave() {
    wx.showModal({
      title: '确认暂离',
      content: `暂离后座位将保留${this.data.seatInfo?.temp_leave_minutes || 30}分钟，超时自动释放`,
      success: async (res) => {
        if (!res.confirm) return;
        try {
          const resp = await api.post('/api/seat/temp-leave');
          if (resp && resp.code === 200) {
            wx.showToast({ title: '已暂离', icon: 'success' });
            this.loadMySeat();
          } else if (resp) {
            wx.showToast({ title: resp.msg, icon: 'none' });
          }
        } catch (e) {
          wx.showToast({ title: '操作失败', icon: 'none' });
        }
      }
    });
  },

  // 暂离返回
  async onReturn() {
    try {
      const resp = await api.post('/api/seat/return');
      if (resp && resp.code === 200) {
        wx.showToast({ title: '已返回', icon: 'success' });
        this.loadMySeat();
      } else if (resp) {
        wx.showToast({ title: resp.msg, icon: 'none' });
      }
    } catch (e) {
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  // 释放座位
  async onRelease() {
    wx.showModal({
      title: '确认释放',
      content: '确定要释放当前座位吗？释放后座位将变为空闲状态。',
      confirmText: '确定释放',
      confirmColor: '#f5222d',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          const resp = await api.post('/api/seat/release');
          if (resp && resp.code === 200) {
            wx.showToast({ title: '已释放', icon: 'success' });
            this.stopTimer();
            this.setData({ hasSeat: false, seatInfo: null });
          } else if (resp) {
            wx.showToast({ title: resp.msg, icon: 'none' });
          }
        } catch (e) {
          wx.showToast({ title: '操作失败', icon: 'none' });
        }
      }
    });
  },

  // 扫码占座
  onScan() {
    const that = this;
    app.ensureLogin().then((ok) => {
      if (!ok) { wx.showToast({ title: '请稍后重试', icon: 'none' }); return; }
      wx.scanCode({
        onlyFromCamera: true,
        scanType: ['qrCode'],
        success: async (res) => {
          const parts = res.result.split('-');
          const seatId = Number(parts[0]);
          const roomId = Number(parts[1]);
          if (!seatId || !roomId) {
            wx.showToast({ title: '请扫描座位二维码', icon: 'none' });
            return;
          }
          that._doOccupy(seatId, roomId);
        }
      });
    });
  },

  // 手动刷新
  onRefresh() {
    wx.showLoading({ title: '刷新中...' });
    this.loadMySeat().then(() => wx.hideLoading());
  },

  async _doOccupy(seatId, roomId) {
    try {
      const resp = await api.post('/api/seat/occupy', { seatId, roomId });
      if (resp && resp.code === 200) {
        wx.showToast({ title: '占座成功', icon: 'success' });
        wx.vibrateShort();
        this.setData({ showUserForm: false, pendingSeat: null });
        this.loadMySeat();
      } else if (resp && resp.msg === 'PROFILE_INCOMPLETE') {
        this.setData({ showUserForm: true, pendingSeat: { seatId, roomId } });
      } else if (resp) {
        wx.showModal({ title: '无法占座', content: resp.msg, showCancel: false, confirmText: '知道了' });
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

  // 格式化时间为 HH:MM
  formatTime(t) {
    if (!t) return '';
    const d = new Date(t);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
});
