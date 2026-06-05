const ExcelJS = require('exceljs');
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const pool = require('../config/db');
const { generateToken, adminAuth } = require('../middleware/auth');
const { broadcast } = require('../config/ws');

// ======================== 登录 ========================

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.json({ code: 400, msg: '请输入账号和密码' });

  try {
    const [rows] = await pool.query('SELECT * FROM admins WHERE username = ?', [username]);
    if (!rows.length) return res.json({ code: 400, msg: '账号或密码错误' });

    const valid = await bcrypt.compare(password, rows[0].password);
    if (!valid) return res.json({ code: 400, msg: '账号或密码错误' });

    const token = generateToken({ id: rows[0].id, username: rows[0].username, isAdmin: true });
    res.json({ code: 200, data: { token, nickname: rows[0].username } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// ======================== 仪表盘 ========================

router.get('/dashboard', adminAuth, async (req, res) => {
  try {
    const [[roomStats]] = await pool.query(
      'SELECT COUNT(*) AS total, ' +
      'SUM(CASE WHEN status = 1 THEN total_seats ELSE 0 END) AS seats, ' +
      'SUM(CASE WHEN status = 0 THEN 1 ELSE 0 END) AS disabled_rooms, ' +
      'SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) AS enabled_rooms ' +
      'FROM rooms'
    );
    const [[seatStats]] = await pool.query(
      'SELECT COUNT(*) AS total, ' +
      'SUM(CASE WHEN s.status IN (1, 2) THEN 1 ELSE 0 END) AS occupied, ' +
      'SUM(CASE WHEN s.status = 3 THEN 1 ELSE 0 END) AS disabled ' +
      'FROM seats s JOIN rooms r ON s.room_id = r.id WHERE r.status = 1'
    );
    const [[userCount]] = await pool.query('SELECT COUNT(*) AS total FROM users');
    const [[activeUsers]] = await pool.query(
      "SELECT COUNT(DISTINCT user_id) AS total FROM seat_records WHERE status IN (1, 2)"
    );
    const [[todayRecords]] = await pool.query(
      "SELECT COUNT(*) AS total FROM seat_records WHERE DATE(start_time) = CURDATE()"
    );
    const [[peakHour]] = await pool.query(
      "SELECT HOUR(start_time) AS hour, COUNT(*) AS cnt FROM seat_records " +
      "WHERE DATE(start_time) = CURDATE() GROUP BY HOUR(start_time) ORDER BY cnt DESC LIMIT 1"
    );
    const [[currentHourCount]] = await pool.query(
      "SELECT COUNT(*) AS cnt FROM seat_records WHERE status IN (1, 2)"
    );
    const [roomUsage] = await pool.query(
      'SELECT r.id, r.name, b.name AS building, r.floor, r.total_seats, r.status, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status IN (1, 2)) AS occupied_seats ' +
      'FROM rooms r JOIN buildings b ON r.building_id = b.id ORDER BY b.sort_order, r.floor, r.name'
    );
    const [buildingStats] = await pool.query(
      'SELECT b.id, b.name, ' +
      'COUNT(DISTINCT r.id) AS room_count, ' +
      'SUM(r.total_seats) AS total_seats, ' +
      'SUM((SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status != 0)) AS occupied_seats ' +
      'FROM buildings b ' +
      'LEFT JOIN rooms r ON r.building_id = b.id AND r.status = 1 ' +
      'GROUP BY b.id, b.name ORDER BY b.sort_order'
    );

    const totalSeats = roomStats.seats || 0;
    const occupiedSeats = seatStats.occupied || 0;

    res.json({
      code: 200,
      data: {
        roomCount: roomStats.total || 0,
        enabledRooms: roomStats.enabled_rooms || 0,
        disabledRooms: roomStats.disabled_rooms || 0,
        totalSeats,
        occupiedSeats,
        availableSeats: totalSeats - occupiedSeats,
        disabledSeats: seatStats.disabled || 0,
        occupancyRate: totalSeats > 0 ? (occupiedSeats / totalSeats) * 100 : 0,
        userCount: userCount.total || 0,
        activeUsers: activeUsers.total || 0,
        todayRecords: todayRecords.total || 0,
        currentOccupied: currentHourCount.cnt || 0,
        peakHour: peakHour || null,
        buildingStats,
        roomUsage
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// ======================== 自习室管理 ========================

router.get('/rooms', adminAuth, async (req, res) => {
  try {
    const [rooms] = await pool.query(
      'SELECT r.*, b.name AS building_name, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status IN (1, 2)) AS occupied_seats, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status = 3) AS disabled_seats ' +
      'FROM rooms r JOIN buildings b ON r.building_id = b.id ORDER BY r.id'
    );
    res.json({ code: 200, data: rooms });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// 按楼栋分组的自习室列表
router.get('/rooms/hierarchy', adminAuth, async (req, res) => {
  try {
    const [buildings] = await pool.query('SELECT id, name FROM buildings ORDER BY sort_order');
    const [rooms] = await pool.query(
      'SELECT r.*, b.name AS building_name, b.id AS building_id, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status = 1) AS occupied_seats, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status = 2) AS away_seats, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status = 3) AS disabled_seats ' +
      'FROM rooms r JOIN buildings b ON r.building_id = b.id ORDER BY b.sort_order, r.floor, r.name'
    );

    const result = buildings.map(b => {
      const buildingRooms = rooms.filter(r => r.building_id === b.id);
      const floorsMap = {};
      buildingRooms.forEach(r => {
        if (!floorsMap[r.floor]) floorsMap[r.floor] = [];
        floorsMap[r.floor].push(r);
      });
      return {
        id: b.id,
        name: b.name,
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

router.put('/rooms/:id/toggle', adminAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query('SELECT status FROM rooms WHERE id = ?', [req.params.id]);
    if (!rows.length) { await conn.rollback(); return res.json({ code: 404, msg: '自习室不存在' }); }
    const newStatus = rows[0].status === 1 ? 0 : 1;

    await conn.query('UPDATE rooms SET status = ? WHERE id = ?', [newStatus, req.params.id]);

    // 关闭自习室时强制释放所有正在使用的座位
    if (newStatus === 0) {
      const [activeRecords] = await conn.query(
        'SELECT sr.id, sr.seat_id, sr.user_id FROM seat_records sr ' +
        'JOIN seats s ON sr.seat_id = s.id ' +
        'WHERE s.room_id = ? AND sr.status IN (1, 2)',
        [req.params.id]
      );

      for (const rec of activeRecords) {
        await conn.query('UPDATE seats SET status = 0 WHERE id = ?', [rec.seat_id]);
        await conn.query(
          "UPDATE seat_records SET end_time = NOW(), status = 0, release_type = 'admin' WHERE id = ?",
          [rec.id]
        );
      }

      // 将该自习室所有座位设为空闲（未关联使用记录的座位）
      await conn.query('UPDATE seats SET status = 0 WHERE room_id = ?', [req.params.id]);
    }

    await conn.commit();

    broadcast({ type: 'room_status', roomId: Number(req.params.id), status: newStatus });
    res.json({ code: 200, msg: newStatus ? '已启用' : '已关闭，所有座位已释放', data: { status: newStatus } });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ code: 500, msg: '服务器错误' });
  } finally {
    conn.release();
  }
});

// ======================== 座位管理 ========================

router.get('/rooms/:id/seats', adminAuth, async (req, res) => {
  try {
    const [seats] = await pool.query(
      'SELECT s.*, u.name AS user_name, u.student_id AS user_student_id, sr.start_time AS occupy_start ' +
      'FROM seats s ' +
      'LEFT JOIN seat_records sr ON s.id = sr.seat_id AND sr.status IN (1, 2) ' +
      'LEFT JOIN users u ON sr.user_id = u.id ' +
      'WHERE s.room_id = ? ORDER BY s.seat_number',
      [req.params.id]
    );
    res.json({ code: 200, data: seats });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

router.put('/seats/:id/status', adminAuth, async (req, res) => {
  const { status } = req.body; // 0=空闲 1=占用 2=暂离 3=禁用
  if (![0, 1, 2, 3].includes(status)) {
    return res.json({ code: 400, msg: '无效的状态值' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [seats] = await conn.query('SELECT * FROM seats WHERE id = ?', [req.params.id]);
    if (!seats.length) { await conn.rollback(); return res.json({ code: 404, msg: '座位不存在' }); }
    const seat = seats[0];

    // 设为空闲时释放关联记录
    if (status === 0 && seat.status !== 0) {
      await conn.query(
        "UPDATE seat_records SET end_time = NOW(), status = 0, release_type = 'admin' " +
        "WHERE seat_id = ? AND status IN (1, 2)",
        [seat.id]
      );
    }

    await conn.query('UPDATE seats SET status = ? WHERE id = ?', [status, seat.id]);
    await conn.commit();

    broadcast({ type: 'seat_update', roomId: seat.room_id, seatId: seat.id, status });
    res.json({ code: 200, msg: '状态更新成功' });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ code: 500, msg: '服务器错误' });
  } finally {
    conn.release();
  }
});

// ======================== 用户管理 ========================

// 活跃用户（正在使用座位的）
router.get('/users', adminAuth, async (req, res) => {
  const { page = 1, pageSize = 20, keyword = '' } = req.query;
  const offset = (page - 1) * pageSize;
  try {
    let where = '';
    const params = [];
    if (keyword) {
      where = 'AND (u.name LIKE ? OR u.student_id LIKE ? OR u.phone LIKE ?)';
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw);
    }

    const [users] = await pool.query(
      'SELECT u.id, u.name, u.student_id, u.phone, ' +
      'sr.id AS record_id, sr.start_time, sr.status AS seat_status, sr.temp_leave_at, ' +
      's.seat_number, s.id AS seat_id, r.name AS room_name, r.id AS room_id, b.name AS building_name ' +
      'FROM users u ' +
      'JOIN seat_records sr ON u.id = sr.user_id AND sr.status IN (1, 2) ' +
      'JOIN seats s ON sr.seat_id = s.id ' +
      'JOIN rooms r ON sr.room_id = r.id ' +
      'JOIN buildings b ON r.building_id = b.id ' +
      'WHERE 1=1 ' + where + ' ORDER BY sr.start_time DESC LIMIT ? OFFSET ?',
      [...params, Number(pageSize), offset]
    );

    const [[{ total }]] = await pool.query(
      'SELECT COUNT(*) AS total FROM users u ' +
      'JOIN seat_records sr ON u.id = sr.user_id AND sr.status IN (1, 2) WHERE 1=1 ' + where,
      params
    );

    // 获取配置
    const [configs] = await pool.query(
      "SELECT config_key, config_value FROM system_config WHERE config_key IN ('max_use_hours', 'temp_leave_minutes')"
    );
    const cfg = {};
    configs.forEach(c => { cfg[c.config_key] = c.config_value; });
    const maxUseMin = (parseInt(cfg.max_use_hours) || 4) * 60;
    const tempLeaveMin = parseInt(cfg.temp_leave_minutes) || 30;

    const now = new Date();
    const list = users.map(u => {
      const start = new Date(u.start_time);
      let remainingMs;

      if (u.seat_status === 2 && u.temp_leave_at) {
        const leaveStart = new Date(u.temp_leave_at);
        remainingMs = tempLeaveMin * 60000 - Math.max(0, now - leaveStart);
      } else {
        remainingMs = maxUseMin * 60000 - Math.max(0, now - start);
      }

      const remaining = Math.max(0, Math.floor(remainingMs / 60000));
      return {
        ...u,
        remaining_minutes: remaining,
        remaining_text: remainingMs <= 0 ? '已超时' : `${Math.floor(remaining / 60)}时${remaining % 60}分`,
        is_expired: remainingMs <= 0
      };
    });

    res.json({ code: 200, data: { list, total } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// 管理员释放用户
router.post('/users/:id/release', adminAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [records] = await conn.query(
      'SELECT id, seat_id, room_id FROM seat_records WHERE user_id = ? AND status IN (1, 2)',
      [req.params.id]
    );
    if (!records.length) { await conn.rollback(); return res.json({ code: 400, msg: '该用户没有正在使用的座位' }); }

    const rec = records[0];
    await conn.query('UPDATE seats SET status = 0 WHERE id = ?', [rec.seat_id]);
    await conn.query(
      "UPDATE seat_records SET end_time = NOW(), status = 0, release_type = 'admin' WHERE id = ?",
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

// ======================== 历史记录 ========================

router.get('/users/history', adminAuth, async (req, res) => {
  const { page = 1, pageSize = 20, keyword = '' } = req.query;
  const offset = (page - 1) * pageSize;
  try {
    const params = [];
    let having = '';
    if (keyword) {
      having = 'HAVING name LIKE ? OR student_id LIKE ?';
      const kw = `%${keyword}%`;
      params.push(kw, kw);
    }

    const [records] = await pool.query(
      'SELECT MIN(u.id) AS user_id, u.name, u.student_id, MAX(u.phone) AS phone, ' +
      'COUNT(sr.id) AS use_count, ' +
      'SUM(TIMESTAMPDIFF(MINUTE, sr.start_time, COALESCE(sr.end_time, NOW()))) AS total_minutes, ' +
      'MAX(sr.end_time) AS last_release_time ' +
      'FROM seat_records sr JOIN users u ON sr.user_id = u.id ' +
      'WHERE sr.status = 0 GROUP BY u.name, u.student_id ' + having +
      ' ORDER BY last_release_time DESC LIMIT ? OFFSET ?',
      [...params, Number(pageSize), offset]
    );

    const [[{ total }]] = await pool.query(
      'SELECT COUNT(*) AS total FROM (' +
      'SELECT 1 FROM seat_records sr JOIN users u ON sr.user_id = u.id ' +
      'WHERE sr.status = 0 GROUP BY u.name, u.student_id' +
      (keyword ? ' HAVING u.name LIKE ? OR u.student_id LIKE ?' : '') +
      ') AS t',
      keyword ? [`%${keyword}%`, `%${keyword}%`] : []
    );

    const list = records.map(r => ({
      ...r,
      total_hours_text: r.total_minutes ? `${Math.floor(r.total_minutes / 60)}时${r.total_minutes % 60}分` : '0时0分'
    }));

    res.json({ code: 200, data: { list, total } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

router.get('/users/:id/history', adminAuth, async (req, res) => {
  const { page = 1, pageSize = 20, student_id } = req.query;
  const offset = (page - 1) * pageSize;
  try {
    // 如果传了 student_id，则查出该学号所有 user_id，合并查询
    let userIds = [req.params.id];
    if (student_id) {
      const [dupUsers] = await pool.query(
        'SELECT id FROM users WHERE student_id = ?', [student_id]
      );
      if (dupUsers.length > 0) {
        userIds = dupUsers.map(u => u.id);
      }
    }

    const placeholders = userIds.map(() => '?').join(',');
    const [records] = await pool.query(
      'SELECT sr.*, s.seat_number, r.name AS room_name, b.name AS building_name, ' +
      'TIMESTAMPDIFF(MINUTE, sr.start_time, COALESCE(sr.end_time, NOW())) AS duration_minutes ' +
      'FROM seat_records sr JOIN seats s ON sr.seat_id = s.id JOIN rooms r ON sr.room_id = r.id ' +
      'JOIN buildings b ON r.building_id = b.id ' +
      `WHERE sr.user_id IN (${placeholders}) AND sr.status = 0 ` +
      'ORDER BY sr.id DESC LIMIT ? OFFSET ?',
      [...userIds, Number(pageSize), offset]
    );
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM seat_records WHERE user_id IN (${placeholders}) AND status = 0`,
      userIds
    );
    res.json({ code: 200, data: { list: records, total } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// ======================== 数据统计 ========================

router.get('/stats/overview', adminAuth, async (req, res) => {
  try {
    const [roomUsage] = await pool.query(
      'SELECT r.id, r.name, b.name AS building, b.sort_order AS building_sort_order, r.floor, r.total_seats, r.status, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status IN (1, 2)) AS occupied_seats ' +
      'FROM rooms r JOIN buildings b ON r.building_id = b.id ORDER BY b.sort_order, r.floor, r.name'
    );
    const [dailyStats] = await pool.query(
      'SELECT DATE(start_time) AS date, COUNT(*) AS count FROM seat_records ' +
      'WHERE start_time >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) GROUP BY DATE(start_time) ORDER BY date'
    );
    const [hourlyStats] = await pool.query(
      'SELECT HOUR(start_time) AS hour, COUNT(*) AS count FROM seat_records ' +
      'WHERE DATE(start_time) = CURDATE() GROUP BY HOUR(start_time) ORDER BY hour'
    );
    res.json({ code: 200, data: { roomUsage, dailyStats, hourlyStats } });
  } catch (err) {
    res.status(500).json({ code: 500, msg: '服务器错误' });
  }
});

// ======================== 数据导出 ========================

router.get('/stats/export', adminAuth, async (req, res) => {
  try {
    // 自习室数据
    const [roomUsage] = await pool.query(
      'SELECT r.id, r.name AS room_name, b.name AS building, b.sort_order, r.floor, r.total_seats, r.status, ' +
      '(SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status IN (1, 2)) AS occupied_seats ' +
      'FROM rooms r JOIN buildings b ON r.building_id = b.id ORDER BY b.sort_order, r.floor, r.name'
    );
    // 近7天趋势
    const [dailyStats] = await pool.query(
      'SELECT DATE(start_time) AS date, COUNT(*) AS count FROM seat_records ' +
      'WHERE start_time >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) GROUP BY DATE(start_time) ORDER BY date'
    );
    // 今日时段统计
    const [hourlyStats] = await pool.query(
      'SELECT HOUR(start_time) AS hour, COUNT(*) AS count FROM seat_records ' +
      'WHERE DATE(start_time) = CURDATE() GROUP BY HOUR(start_time) ORDER BY hour'
    );
    // 楼栋汇总
    const [buildingStats] = await pool.query(
      'SELECT b.name AS building, b.sort_order, COUNT(DISTINCT r.id) AS room_count, ' +
      'SUM(r.total_seats) AS total_seats, ' +
      'SUM((SELECT COUNT(*) FROM seats WHERE room_id = r.id AND status != 0)) AS occupied_seats ' +
      'FROM buildings b LEFT JOIN rooms r ON r.building_id = b.id AND r.status = 1 ' +
      'GROUP BY b.id, b.name, b.sort_order ORDER BY b.sort_order'
    );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = '自习室管理系统';

    // Sheet1: 自习室使用情况
    const ws1 = workbook.addWorksheet('自习室使用情况');
    ws1.columns = [
      { header: '楼栋', key: 'building', width: 14 },
      { header: '楼层', key: 'floor', width: 8 },
      { header: '自习室', key: 'room_name', width: 18 },
      { header: '总座位', key: 'total_seats', width: 10 },
      { header: '已占用', key: 'occupied_seats', width: 10 },
      { header: '空闲', key: 'available', width: 10 },
      { header: '使用率', key: 'rate', width: 10 },
      { header: '状态', key: 'status_text', width: 10 }
    ];
    // 标题行样式
    ws1.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws1.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4A90D9' } };
    ws1.getRow(1).alignment = { horizontal: 'center', vertical: 'middle' };
    ws1.getRow(1).height = 24;

    roomUsage.forEach(r => {
      const available = r.total_seats - (r.occupied_seats || 0);
      ws1.addRow({
        building: r.building,
        floor: r.floor + 'F',
        room_name: r.name,
        total_seats: r.total_seats,
        occupied_seats: r.occupied_seats || 0,
        available,
        rate: r.total_seats ? ((r.occupied_seats || 0) / r.total_seats * 100).toFixed(1) + '%' : '0%',
        status_text: r.status === 1 ? '启用' : '关闭'
      });
    });

    // Sheet2: 近7天使用趋势
    const ws2 = workbook.addWorksheet('近7天趋势');
    ws2.columns = [
      { header: '日期', key: 'date', width: 14 },
      { header: '使用次数', key: 'count', width: 12 }
    ];
    ws2.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws2.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4A90D9' } };
    ws2.getRow(1).alignment = { horizontal: 'center', vertical: 'middle' };
    ws2.getRow(1).height = 24;
    dailyStats.forEach(d => ws2.addRow(d));
    // 添加合计行
    const totalCount = dailyStats.reduce((sum, d) => sum + d.count, 0);
    const sumRow = ws2.addRow({ date: '合计', count: totalCount });
    sumRow.font = { bold: true };

    // Sheet3: 今日时段统计
    const ws3 = workbook.addWorksheet('今日时段统计');
    ws3.columns = [
      { header: '时段', key: 'hour', width: 14 },
      { header: '使用次数', key: 'count', width: 12 }
    ];
    ws3.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws3.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4A90D9' } };
    ws3.getRow(1).alignment = { horizontal: 'center', vertical: 'middle' };
    ws3.getRow(1).height = 24;
    // 补全24小时
    for (let h = 0; h < 24; h++) {
      const found = hourlyStats.find(d => d.hour === h);
      ws3.addRow({ hour: `${h}:00 - ${h + 1}:00`, count: found ? found.count : 0 });
    }

    // Sheet4: 楼栋汇总
    const ws4 = workbook.addWorksheet('楼栋汇总');
    ws4.columns = [
      { header: '楼栋', key: 'building', width: 14 },
      { header: '自习室数', key: 'room_count', width: 12 },
      { header: '总座位', key: 'total_seats', width: 10 },
      { header: '已占用', key: 'occupied_seats', width: 10 },
      { header: '空闲', key: 'available', width: 10 },
      { header: '使用率', key: 'rate', width: 10 }
    ];
    ws4.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws4.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4A90D9' } };
    ws4.getRow(1).alignment = { horizontal: 'center', vertical: 'middle' };
    ws4.getRow(1).height = 24;
    buildingStats.forEach(b => {
      const available = (b.total_seats || 0) - (b.occupied_seats || 0);
      ws4.addRow({
        building: b.building,
        room_count: b.room_count || 0,
        total_seats: b.total_seats || 0,
        occupied_seats: b.occupied_seats || 0,
        available,
        rate: b.total_seats ? ((b.occupied_seats || 0) / b.total_seats * 100).toFixed(1) + '%' : '0%'
      });
    });

    // 导出
    const filename = encodeURIComponent(`自习室数据统计_${new Date().toISOString().slice(0, 10)}.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ code: 500, msg: '导出失败' });
  }
});

// ======================== 二维码生成 ========================

router.get('/seats/:id/qrcode', async (req, res) => {
  try {
    const [seats] = await pool.query(
      'SELECT s.id AS seat_id, s.room_id, s.seat_number, r.name AS room_name, b.name AS building, r.floor ' +
      'FROM seats s JOIN rooms r ON s.room_id = r.id JOIN buildings b ON r.building_id = b.id ' +
      'WHERE s.id = ?', [req.params.id]
    );
    if (!seats.length) return res.json({ code: 404, msg: '座位不存在' });

    const seat = seats[0];
    const content = `${seat.seat_id}-${seat.room_id}`;
    const svg = await QRCode.toString(content, { type: 'svg', margin: 2 });

    res.set('Content-Type', 'image/svg+xml');
    res.send(svg);
  } catch (err) {
    res.status(500).json({ code: 500, msg: '生成失败' });
  }
});

module.exports = router;
