const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { adminAuth } = require('../middleware/auth');
const { broadcast } = require('../config/ws');

// 获取所有配置
router.get('/', adminAuth, async (req, res) => {
  try {
    const [configs] = await pool.query('SELECT config_key, config_value FROM system_config');
    const data = {};
    configs.forEach(c => { data[c.config_key] = c.config_value; });
    res.json({ code: 200, data });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// 更新配置
router.put('/', adminAuth, async (req, res) => {
  const configs = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    for (const [key, value] of Object.entries(configs)) {
      await conn.query(
        'INSERT INTO system_config (config_key, config_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE config_value = ?',
        [key, String(value), String(value)]
      );
    }

    // 如果更新了开放/关闭时间，自动同步自习室状态
    const hasTimeChange = 'open_time' in configs || 'close_time' in configs;
    if (hasTimeChange) {
      const [[openCfg]] = await conn.query(
        "SELECT config_value FROM system_config WHERE config_key = 'open_time'"
      );
      const [[closeCfg]] = await conn.query(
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
      const inOpenHours = currentMinutes >= openMinutes && currentMinutes < closeMinutes;

      if (inOpenHours) {
        // 在开放时间内 → 自动开放所有自习室
        await conn.query('UPDATE rooms SET status = 1 WHERE status = 0');
        broadcast({ type: 'all_rooms_opened' });
      } else {
        // 不在开放时间内 → 强制关闭所有自习室并释放座位
        const [activeRecords] = await conn.query(
          'SELECT id, seat_id, room_id FROM seat_records WHERE status IN (1, 2)'
        );
        for (const r of activeRecords) {
          await conn.query('UPDATE seats SET status = 0 WHERE id = ?', [r.seat_id]);
          await conn.query(
            "UPDATE seat_records SET end_time = NOW(), status = 0, release_type = 'timeout' WHERE id = ?",
            [r.id]
          );
          broadcast({ type: 'seat_update', roomId: r.room_id, seatId: r.seat_id, status: 0, reason: 'closed' });
        }
        await conn.query('UPDATE rooms SET status = 0 WHERE status = 1');
        broadcast({ type: 'all_rooms_closed' });
      }
    }

    await conn.commit();
    res.json({ code: 200, msg: '保存成功' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ code: 500, msg: '服务器错误' });
  } finally {
    conn.release();
  }
});

module.exports = router;
