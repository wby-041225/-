// 用户端路由 —— 登录、个人信息
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { generateToken, userAuth } = require('../middleware/auth');

// 微信静默登录（用户无感知）
// 仅查询是否存在，不自动创建用户
router.post('/login', async (req, res) => {
  const { code } = req.body;
  if (!code) return res.json({ code: 400, msg: '缺少登录凭证' });

  try {
    // 实际部署时调用微信接口换取 openid
    const openid = 'wx_' + code;

    const [users] = await pool.query('SELECT * FROM users WHERE openid = ?', [openid]);
    if (users.length === 0) {
      // 用户未注册，返回 openid 令牌（无 id），前端引导填写个人信息
      const token = generateToken({ openid });
      return res.json({ code: 200, data: { token, user: null, registered: false } });
    }

    // 已有用户
    const user = users[0];

    const token = generateToken({ id: user.id, openid: user.openid });
    res.json({ code: 200, data: { token, user, registered: true } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// 获取个人信息
router.get('/profile', userAuth, async (req, res) => {
  try {
    const [users] = await pool.query(
      'SELECT id, name, student_id, phone FROM users WHERE id = ?', [req.user.id]
    );
    if (!users.length) return res.json({ code: 404, msg: '用户不存在' });
    res.json({ code: 200, data: users[0] });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// 保存个人信息（首次填写=创建用户，再次=更新）
router.put('/profile', userAuth, async (req, res) => {
  const { name, studentId, phone } = req.body;
  if (!name || !studentId || !phone) {
    return res.json({ code: 400, msg: '请填写完整的个人信息' });
  }
  try {
    if (req.user.id) {
      // 已注册用户 → 更新
      await pool.query(
        'UPDATE users SET name = ?, student_id = ?, phone = ? WHERE id = ?',
        [name.trim(), studentId.trim(), phone.trim(), req.user.id]
      );
    } else {
      // 未注册用户 → 创建用户行
      const [result] = await pool.query(
        'INSERT INTO users (openid, name, student_id, phone) VALUES (?, ?, ?, ?)',
        [req.user.openid, name.trim(), studentId.trim(), phone.trim()]
      );
      req.user.id = result.insertId;
    }

    // 返回新 token（包含 id）
    const token = generateToken({ id: req.user.id, openid: req.user.openid });
    res.json({ code: 200, msg: '保存成功', data: { token } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

module.exports = router;
