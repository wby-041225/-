const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { userAuth } = require('../middleware/auth');
const { broadcast } = require('../config/ws');

// 扫码占座
router.post('/occupy', userAuth, async (req, res) => {
  const { seatId, roomId } = req.body;
  if (!seatId || !roomId) return res.json({ code: 400, msg: '参数错误' });

  // 检查是否在开放时间内
  const [[openCfg]] = await pool.query(
    "SELECT config_value FROM system_config WHERE config_key = 'open_time'"
  );
  const [[closeCfg]] = await pool.query(
    "SELECT config_value FROM system_config WHERE config_key = 'close_time'"
  );
  const openTime = (openCfg && openCfg.config_value) || '06:00';
  const closeTime = (closeCfg && closeCfg.config_value) || '23:00';
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const [openH, openM] = openTime.split(':').map(Number);
  const [closeH, closeM] = closeTime.split(':').map(Number);
  const openMinutes = openH * 60 + openM;
  const closeMinutes = closeH * 60 + closeM;
  if (currentMinutes < openMinutes || currentMinutes >= closeMinutes) {
    return res.json({ code: 400, msg: `当前不在开放时间内（${openTime}-${closeTime}），无法占座` });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 未注册用户必须先填写个人信息
    if (!req.user.id) {
      await conn.rollback();
      return res.json({ code: 400, msg: 'PROFILE_INCOMPLETE' });
    }

    // 检查是否已完善个人信息
    const [users] = await conn.query(
      'SELECT name, student_id, phone FROM users WHERE id = ?',
      [req.user.id]
    );
    if (!users[0].name || !users[0].student_id || !users[0].phone) {
      await conn.rollback();
      return res.json({ code: 400, msg: 'PROFILE_INCOMPLETE' });
    }

    // 检查是否已有在用座位
    const [active] = await conn.query(
      'SELECT id FROM seat_records WHERE user_id = ? AND status IN (1, 2)',
      [req.user.id]
    );
    if (active.length) {
      await conn.rollback();
      return res.json({ code: 400, msg: '您已在使用一个座位，请先释放' });
    }

    // 检查座位和自习室状态
    const [seats] = await conn.query(
      'SELECT s.status, r.status AS room_status FROM seats s JOIN rooms r ON s.room_id = r.id WHERE s.id = ? AND s.room_id = ?',
      [seatId, roomId]
    );
    if (!seats.length) { await conn.rollback(); return res.json({ code: 404, msg: '座位不存在' }); }

    const s = seats[0];
    if (s.room_status === 0) { await conn.rollback(); return res.json({ code: 400, msg: '该自习室已关闭' }); }
    if (s.status === 1)     { await conn.rollback(); return res.json({ code: 400, msg: '该座位已被占用，请重新扫描其他空闲座位' }); }
    if (s.status === 2)     { await conn.rollback(); return res.json({ code: 400, msg: '该座位暂离中，请重新扫描其他空闲座位' }); }
    if (s.status === 3)     { await conn.rollback(); return res.json({ code: 400, msg: '该座位故障已禁用，请重新扫描其他空闲座位' }); }

    const [result] = await conn.query(
      'UPDATE seats SET status = 1 WHERE id = ? AND status = 0',
      [seatId]
    );
    if (result.affectedRows === 0) {
      await conn.rollback();
      return res.json({ code: 400, msg: '该座位已被占用，请重新扫描其他空闲座位' });
    }
    await conn.query('INSERT INTO seat_records (user_id, seat_id, room_id) VALUES (?, ?, ?)',
      [req.user.id, seatId, roomId]);

    await conn.commit();

    broadcast({ type: 'seat_update', roomId: Number(roomId), seatId: Number(seatId), status: 1 });
    res.json({ code: 200, msg: '占座成功' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ code: 500, msg: '服务器错误' });
  } finally {
    conn.release();
  }
});

// 释放座位
router.post('/release', userAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [records] = await conn.query(
      'SELECT id, seat_id, room_id FROM seat_records WHERE user_id = ? AND status IN (1, 2)',
      [req.user.id]
    );
    if (!records.length) { await conn.rollback(); return res.json({ code: 400, msg: '没有正在使用的座位' }); }

    const rec = records[0];
    await conn.query('UPDATE seats SET status = 0 WHERE id = ?', [rec.seat_id]);
    await conn.query(
      "UPDATE seat_records SET end_time = NOW(), status = 0, release_type = 'normal' WHERE id = ?",
      [rec.id]
    );

    await conn.commit();

    broadcast({ type: 'seat_update', roomId: rec.room_id, seatId: rec.seat_id, status: 0 });
    res.json({ code: 200, msg: '释放成功' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ code: 500, msg: '服务器错误' });
  } finally {
    conn.release();
  }
});

// 暂离
router.post('/temp-leave', userAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [records] = await conn.query(
      'SELECT id, seat_id, room_id FROM seat_records WHERE user_id = ? AND status = 1',
      [req.user.id]
    );
    if (!records.length) { await conn.rollback(); return res.json({ code: 400, msg: '没有正在使用的座位' }); }

    const rec = records[0];
    await conn.query('UPDATE seats SET status = 2 WHERE id = ?', [rec.seat_id]);
    await conn.query('UPDATE seat_records SET status = 2, temp_leave_at = NOW() WHERE id = ?', [rec.id]);

    await conn.commit();

    broadcast({ type: 'seat_update', roomId: rec.room_id, seatId: rec.seat_id, status: 2 });
    res.json({ code: 200, msg: '已暂离' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ code: 500, msg: '服务器错误' });
  } finally {
    conn.release();
  }
});

// 暂离返回
router.post('/return', userAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [records] = await conn.query(
      'SELECT id, seat_id, room_id FROM seat_records WHERE user_id = ? AND status = 2',
      [req.user.id]
    );
    if (!records.length) { await conn.rollback(); return res.json({ code: 400, msg: '没有暂离中的座位' }); }

    const rec = records[0];
    await conn.query('UPDATE seats SET status = 1 WHERE id = ?', [rec.seat_id]);
    await conn.query('UPDATE seat_records SET status = 1, temp_leave_at = NULL WHERE id = ?', [rec.id]);

    await conn.commit();

    broadcast({ type: 'seat_update', roomId: rec.room_id, seatId: rec.seat_id, status: 1 });
    res.json({ code: 200, msg: '已返回' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ code: 500, msg: '服务器错误' });
  } finally {
    conn.release();
  }
});

// 我的座位
router.get('/my', userAuth, async (req, res) => {
  try {
    const [records] = await pool.query(
      'SELECT sr.id AS record_id, sr.start_time, sr.status AS record_status, sr.temp_leave_at, ' +
      's.id AS seat_id, s.seat_number, s.status AS seat_status, ' +
      'r.id AS room_id, r.name AS room_name, b.name AS building_name ' +
      'FROM seat_records sr JOIN seats s ON sr.seat_id = s.id JOIN rooms r ON sr.room_id = r.id ' +
      'JOIN buildings b ON r.building_id = b.id ' +
      'WHERE sr.user_id = ? AND sr.status IN (1, 2) ORDER BY sr.start_time DESC LIMIT 1',
      [req.user.id]
    );
    if (!records.length) return res.json({ code: 200, data: null });

    const [configs] = await pool.query(
      "SELECT config_key, config_value FROM system_config WHERE config_key IN ('max_use_hours', 'temp_leave_minutes')"
    );
    const cfg = {};
    configs.forEach(c => { cfg[c.config_key] = c.config_value; });
    const maxUseMin = (parseInt(cfg.max_use_hours) || 4) * 60;
    const tempMin = parseInt(cfg.temp_leave_minutes) || 30;

    const rec = records[0];
    const now = new Date();
    const start = new Date(rec.start_time);
    let remaining;

    if (rec.record_status === 2 && rec.temp_leave_at) {
      remaining = Math.max(0, tempMin - Math.floor(Math.max(0, now - new Date(rec.temp_leave_at)) / 60000));
    } else {
      remaining = Math.max(0, maxUseMin - Math.floor(Math.max(0, now - start) / 60000));
    }

    res.json({ code: 200, data: { ...rec, remaining_minutes: remaining, max_use_minutes: maxUseMin, temp_leave_minutes: tempMin } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// 历史记录
router.get('/history', userAuth, async (req, res) => {
  const { page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;
  try {
    const [records] = await pool.query(
      'SELECT sr.*, s.seat_number, r.name AS room_name, ' +
      'TIMESTAMPDIFF(MINUTE, sr.start_time, COALESCE(sr.end_time, NOW())) AS duration_minutes ' +
      'FROM seat_records sr JOIN seats s ON sr.seat_id = s.id JOIN rooms r ON sr.room_id = r.id ' +
      'WHERE sr.user_id = ? ORDER BY sr.id DESC LIMIT ? OFFSET ?',
      [req.user.id, Number(pageSize), offset]
    );
    const [[{ total }]] = await pool.query(
      'SELECT COUNT(*) AS total FROM seat_records WHERE user_id = ?', [req.user.id]
    );
    res.json({ code: 200, data: { list: records, total } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

module.exports = router;
