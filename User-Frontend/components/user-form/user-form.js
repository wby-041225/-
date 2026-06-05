// 个人信息填写组件 —— 占座前必填（姓名/学号/手机号），保存到服务器和本地
const api = require('../../utils/api');
const app = getApp();

Component({
  properties: {
    show: {
      type: Boolean,
      value: false       // 控制弹窗显隐
    }
  },

  data: {
    name: '',
    studentId: '',
    phone: '',
    loading: false
  },

  lifetimes: {
    attached() {
      // 组件挂载时从 globalData 预填已有信息
      const userInfo = app.globalData.userInfo;
      if (userInfo) {
        this.setData({
          name: userInfo.name || '',
          studentId: userInfo.studentId || userInfo.student_id || '',
          phone: userInfo.phone || ''
        });
      }
    }
  },

  methods: {
    stopPropagation() {},

    onClose(e) {
      if (e.target.dataset.type === 'mask' || e.type === 'tap') {
        this.triggerEvent('cancel');
      }
    },

    onNameInput(e)       { this.setData({ name: e.detail.value }); },
    onStudentIdInput(e)  { this.setData({ studentId: e.detail.value }); },
    onPhoneInput(e)      { this.setData({ phone: e.detail.value }); },

    async onSubmit() {
      const { name, studentId, phone } = this.data;

      // 表单校验
      if (!name.trim())       { return wx.showToast({ title: '请输入姓名', icon: 'none' }); }
      if (!studentId.trim())  { return wx.showToast({ title: '请输入学号', icon: 'none' }); }
      if (!phone.trim())      { return wx.showToast({ title: '请输入手机号', icon: 'none' }); }
      if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
        return wx.showToast({ title: '手机号格式不正确', icon: 'none' });
      }

      this.setData({ loading: true });

      try {
        // 保存到服务器
        const res = await api.put('/api/user/profile', {
          name: name.trim(),
          studentId: studentId.trim(),
          phone: phone.trim()
        });

        if (res && res.code === 200) {
          // 同步到本地缓存
          const userInfo = {
            name: name.trim(),
            studentId: studentId.trim(),
            phone: phone.trim()
          };
          app.globalData.userInfo = userInfo;
          wx.setStorageSync('userInfo', userInfo);

          // 如果后端返回了新 Token（首次注册），更新全局 Token
          if (res.data && res.data.token) {
            app.updateToken(res.data.token);
          }

          wx.showToast({ title: '信息已保存', icon: 'success' });
          this.setData({ loading: false });
          this.triggerEvent('success', { userInfo });  // 通知父组件保存成功
        } else {
          wx.showToast({ title: (res && res.msg) || '保存失败', icon: 'none' });
          this.setData({ loading: false });
        }
      } catch (e) {
        wx.showToast({ title: '网络错误', icon: 'none' });
        this.setData({ loading: false });
      }
    }
  }
});
