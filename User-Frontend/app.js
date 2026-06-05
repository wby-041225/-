// 自习室小程序 —— 应用入口
// 负责全局数据管理、微信静默登录、Token 持久化
App({
  globalData: {
    userInfo: null,                 // 用户信息（姓名/学号/手机号）
    token: '',                      // JWT Token
    registered: false,              // 是否已注册（填写过个人信息）
    baseUrl: 'http://172.18.42.151:3000'  // 后端 API 地址
  },

  onLaunch() {
    // 从本地存储恢复 Token
    const token = wx.getStorageSync('token');
    if (token) {
      this.globalData.token = token;
    }
    // 启动时自动登录（静默，不阻塞页面加载）
    this.autoLogin();
  },

  // 微信静默登录 —— 通过 wx.login 获取 code，换取后端 JWT Token
  // 新用户：返回 registered=false，不自动创建用户行
  // 老用户：返回 registered=true + 用户信息
  autoLogin() {
    this._loginPromise = new Promise((resolve) => {
      wx.login({
        success: (res) => {
          if (!res.code) { resolve(false); return; }
          wx.request({
            url: `${this.globalData.baseUrl}/api/user/login`,
            method: 'POST',
            data: { code: res.code },
            timeout: 8000,
            success: (resp) => {
              if (resp.statusCode === 200 && resp.data.code === 200) {
                const { token, user, registered } = resp.data.data;
                this.globalData.token = token;
                this.globalData.userInfo = user;          // 未注册时为 null
                this.globalData.registered = !!registered;
                wx.setStorageSync('token', token);        // 持久化 Token
                resolve(true);
              } else {
                resolve(false);
              }
            },
            fail: () => resolve(false)
          });
        },
        fail: () => resolve(false)
      });
    });
  },

  // 确保已登录 —— 页面可调用此方法等待登录完成后再执行操作
  ensureLogin() {
    if (this.globalData.token) return Promise.resolve(true);
    if (!this._loginPromise) this.autoLogin();
    return this._loginPromise.then((ok) => {
      if (!ok) this._loginPromise = null;  // 失败清除缓存，下次重新尝试
      return ok;
    });
  },

  // 注册完成后更新 Token（新 Token 包含用户 id）
  updateToken(token) {
    this.globalData.token = token;
    this.globalData.registered = true;
    wx.setStorageSync('token', token);
  }
});
