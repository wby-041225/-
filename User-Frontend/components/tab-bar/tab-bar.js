// 自定义底部导航栏 —— 首页 / 我的座位 / 个人中心
Component({
  properties: {
    current: {
      type: String,
      value: 'seatList'  // 当前选中的页面标识
    }
  },
  methods: {
    switchTab(e) {
      const tab = e.currentTarget.dataset.tab;
      const pages = {
        seatList: '/pages/seatList/seatList',   // 首页
        mySeat: '/pages/mySeat/mySeat',          // 我的座位
        profile: '/pages/profile/profile'        // 个人中心
      };

      if (tab !== this.properties.current) {
        wx.switchTab({ url: pages[tab] });
      }
    }
  }
});
