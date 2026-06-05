// 个人中心页 —— 显示个人信息与座位状态（信息通过扫码占座流程填写，不在此页直接编辑）
const api = require('../../utils/api');
const app = getApp();

Page({
  data: {
    hasSeat: false,          // 是否有正在使用的座位
    userInfo: null,          // 用户信息
    seatInfo: null,          // 座位详细信息
    startTimeStr: ''         // 开始时间
  },

  onShow() {
    this.loadData();
  },

  // 加载用户信息 + 座位状态
  async loadData() {
    try {
      await app.ensureLogin();
      const [profileRes, seatRes] = await Promise.all([
        api.get('/api/user/profile'),
        api.get('/api/seat/my')
      ]);

      const userInfo = (profileRes && profileRes.code === 200) ? profileRes.data : null;
      const hasSeat = seatRes && seatRes.code === 200 && seatRes.data;
      const seatInfo = hasSeat ? seatRes.data : null;

      this.setData({
        userInfo,
        hasSeat,
        seatInfo,
        startTimeStr: seatInfo ? this.formatTime(seatInfo.start_time) : ''
      });
    } catch (e) {
      this.setData({ hasSeat: false, userInfo: null, seatInfo: null });
    }
  },

  formatTime(t) {
    if (!t) return '';
    const d = new Date(t);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },

  // 扫码占座（仅已注册用户可见此按钮）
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
          try {
            const resp = await api.post('/api/seat/occupy', { seatId, roomId });
            if (resp && resp.code === 200) {
              wx.showToast({ title: '占座成功', icon: 'success' });
              wx.vibrateShort();
              that.loadData();
            } else if (resp) {
              wx.showModal({ title: '无法占座', content: resp.msg, showCancel: false, confirmText: '知道了' });
            }
          } catch (e) {
            wx.showToast({ title: '网络错误', icon: 'none' });
          }
        }
      });
    });
  },

  // 释放座位
  async onRelease() {
    wx.showModal({
      title: '确认离开',
      content: '确定要释放当前座位吗？',
      confirmText: '确定离开',
      confirmColor: '#f5222d',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          const resp = await api.post('/api/seat/release');
          if (resp && resp.code === 200) {
            wx.showToast({ title: '已释放', icon: 'success' });
            this.setData({ hasSeat: false, seatInfo: null, startTimeStr: '' });
          } else if (resp) {
            wx.showToast({ title: resp.msg, icon: 'none' });
          }
        } catch (e) {
          wx.showToast({ title: '操作失败', icon: 'none' });
        }
      }
    });
  },

  // 意见反馈
  onFeedback() {
    wx.showModal({
      title: '意见反馈',
      content: '如有意见或建议，请联系管理员',
      showCancel: false,
      confirmText: '知道了'
    });
  },

  // 关于我们
  onAbout() {
    wx.showModal({
      title: '关于',
      content: '自习室实时空位查询系统\n版本 v1.2.0\n为同学们提供便捷的座位查询与占座服务',
      showCancel: false,
      confirmText: '知道了'
    });
  }
});
