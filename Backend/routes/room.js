const express = require('express');
const router = express.Router();
const pool = require('../config/db');

// 自习室层级结构（仅启用的自习室）
router.get('/hierarchy', async (req, res) => {
  try {
    const [buildings] = await pool.query(
      'SELECT id, name FROM buildings ORDER BY sort_order'
    );

    const [rooms] = await pool.query(
      'SELECT r.id, r.name, r.building_id, r.floor, r.total_seats, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status = 1) AS occupied_seats, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status = 2) AS away_seats, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status = 3) AS disabled_seats ' +
      'FROM rooms r WHERE r.status = 1 ORDER BY r.building_id, r.floor, r.name'
    );

    const result = buildings.map(b => {
      const buildingRooms = rooms.filter(r => r.building_id === b.id);
      const floorsMap = {};
      buildingRooms.forEach(r => {
        if (!floorsMap[r.floor]) floorsMap[r.floor] = [];
        floorsMap[r.floor].push(r);
      });
      return {
        building: b.name,
        floors: Object.entries(floorsMap)
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([floor, roomList]) => ({ floor: Number(floor), rooms: roomList }))
      };
    });

    res.json({ code: 200, data: result });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// 自习室详情（含座位）
router.get('/detail/:id', async (req, res) => {
  try {
    const [rooms] = await pool.query(
      'SELECT r.*, b.name AS building FROM rooms r JOIN buildings b ON r.building_id = b.id WHERE r.id = ?',
      [req.params.id]
    );
    if (!rooms.length) return res.json({ code: 404, msg: '自习室不存在' });
    if (rooms[0].status === 0) return res.json({ code: 403, msg: '该自习室已关闭' });

    const [seats] = await pool.query(
      'SELECT id, seat_number, status FROM seats WHERE room_id = ? ORDER BY seat_number',
      [req.params.id]
    );

    const [configs] = await pool.query(
      "SELECT config_key, config_value FROM system_config WHERE config_key IN ('open_time', 'close_time')"
    );
    const cfg = {};
    configs.forEach(c => { cfg[c.config_key] = c.config_value; });

    res.json({
      code: 200,
      data: {
        room: rooms[0],
        seats,
        open_time: cfg.open_time || '06:00',
        close_time: cfg.close_time || '23:00'
      }
    });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

module.exports = router;
