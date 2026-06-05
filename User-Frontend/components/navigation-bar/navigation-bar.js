// 自定义导航栏组件 —— 适配不同机型的刘海屏/灵动岛安全区域
Component({
  options: {
    multipleSlots: true,
    addGlobalClass: true,
    styleIsolation: 'shared'
  },
  properties: {
    extClass: { type: String, value: '' },
    title: { type: String, value: '' },
    background: { type: String, value: 'rgba(255, 255, 255, 1)' },
    color: { type: String, value: 'rgba(0, 0, 0, 1)' },
    back: { type: Boolean, value: true },        // 是否显示返回按钮
    homeButton: { type: Boolean, value: false },  // 是否显示首页按钮
    showBack: { type: Boolean, value: true },
    showScan: { type: Boolean, value: false },
    loading: { type: Boolean, value: false }
  },
  lifetimes: {
    attached() {
      const systemInfo = wx.getSystemInfoSync();
      const menuButton = wx.getMenuButtonBoundingClientRect();
      const statusBarHeight = systemInfo.statusBarHeight;

      // 以胶囊按钮为基准计算导航栏高度，保证胶囊在导航栏内上下等距
      const capsulePadTop = menuButton.top - statusBarHeight;
      const navBarHeight = menuButton.bottom + capsulePadTop;

      this.setData({
        ios: systemInfo.platform === 'ios',
        statusBarHeight: statusBarHeight,
        navBarHeight: navBarHeight,
        // 右侧自定义按钮贴在胶囊左边，间距8px
        rightBtnRight: systemInfo.windowWidth - menuButton.left + 8
      });
    }
  },
  methods: {
    back() {
      this.triggerEvent('back');
      wx.navigateBack();
    },
    home() {
      this.triggerEvent('home');
      wx.switchTab({ url: '/pages/seatList/seatList' });
    },
    onScan() {
      this.triggerEvent('onScan');
    }
  }
});
