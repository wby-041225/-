// 微信小程序 —— 网络请求封装
// 自动附带 Token、401 过期自动重登录、统一错误处理
const app = getApp();

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    const fullUrl = `${app.globalData.baseUrl}${url}`;

    const getToken = () => wx.getStorageSync('token') || app.globalData.token;

    const doRequest = (retryAuth) => {
      const currentToken = getToken();
      wx.request({
        url: fullUrl,
        method: options.method || 'GET',
        data: options.data || {},
        timeout: 8000,
        header: {
          'Content-Type': 'application/json',
          ...(currentToken ? { 'Authorization': `Bearer ${currentToken}` } : {})
        },
        success(res) {
          if (res.statusCode === 200) {
            if (res.data.code === 401) {
              // Token 过期 → 清除本地 Token，重新登录后重试一次
              if (retryAuth) {
                wx.removeStorageSync('token');
                app.globalData.token = '';
                app.ensureLogin().then((ok) => {
                  if (ok) doRequest(false);  // 重试请求（不再递归重试）
                  else reject(res.data);
                });
                return;
              }
              reject(res.data);
              return;
            }
            resolve(res.data);
          } else {
            reject(res);
          }
        },
        fail(err) {
          console.error('请求失败:', fullUrl, err.errMsg);
          wx.showToast({ title: '请检查后端服务是否启动', icon: 'none', duration: 2000 });
          reject(err);
        }
      });
    };

    doRequest(true);  // 首次请求，允许 Token 过期时自动重试
  });
}

// 导出快捷方法
module.exports = {
  get: (url, data) => request(url, { method: 'GET', data }),
  post: (url, data) => request(url, { method: 'POST', data }),
  put: (url, data) => request(url, { method: 'PUT', data }),
  del: (url, data) => request(url, { method: 'DELETE', data })
};
