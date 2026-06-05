// 自习室实时空位查询系统 —— 后端服务入口
// 包含：Express REST API + WebSocket 实时推送 + 定时任务
require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const { initWebSocket, broadcast } = require('./config/ws');
const pool = require('./config/db');

const app = express();
const server = http.createServer(app);

// 中间件
app.use(cors());          // 跨域
app.use(express.json());  // JSON 请求体解析
initWebSocket(server);    // WebSocket 挂载

// 路由注册
app.use('/api/user', require('./routes/user'));          // 用户端：登录、个人信息
app.use('/api/rooms', require('./routes/room'));          // 公开：自习室层级、详情
app.use('/api/seat', require('./routes/seat'));           // 用户端：占座、暂离、释放
app.use('/api/admin', require('./routes/admin'));         // 管理端：仪表盘、CRUD、统计
app.use('/api/admin/config', require('./routes/config')); // 管理端：系统配置

// 每分钟检查超时和开放时间（加锁防并发）
let timerRunning = false;
setInterval(async () => {
  if (timerRunning) return;  // 上一轮未结束则跳过
  timerRunning = true;
  try {
    const [configs] = await pool.query(
      "SELECT config_key, config_value FROM system_config WHERE config_key IN ('max_use_hours', 'temp_leave_minutes', 'open_time', 'close_time')"
    );
    const cfg = {};
    configs.forEach(c => { cfg[c.config_key] = c.config_value; });
    const maxUseMin = (parseInt(cfg.max_use_hours) || 4) * 60;
    const tempMin = parseInt(cfg.temp_leave_minutes) || 30;

    // 暂离超时
    const [tempExpired] = await pool.query(
      'SELECT id, seat_id, room_id FROM seat_records WHERE status = 2 AND temp_leave_at IS NOT NULL AND TIMESTAMPDIFF(MINUTE, temp_leave_at, NOW()) >= ?',
      [tempMin]
    );
    for (const r of tempExpired) {
      await pool.query('UPDATE seats SET status = 0 WHERE id = ?', [r.seat_id]);
      await pool.query("UPDATE seat_records SET end_time = NOW(), status = 0, release_type = 'timeout' WHERE id = ?", [r.id]);
      broadcast({ type: 'seat_update', roomId: r.room_id, seatId: r.seat_id, status: 0, reason: 'temp_leave_timeout' });
    }

    // 使用超时
    const [useExpired] = await pool.query(
      'SELECT id, seat_id, room_id FROM seat_records WHERE status = 1 AND TIMESTAMPDIFF(MINUTE, start_time, NOW()) >= ?',
      [maxUseMin]
    );
    for (const r of useExpired) {
      await pool.query('UPDATE seats SET status = 0 WHERE id = ?', [r.seat_id]);
      await pool.query("UPDATE seat_records SET end_time = NOW(), status = 0, release_type = 'timeout' WHERE id = ?", [r.id]);
      broadcast({ type: 'seat_update', roomId: r.room_id, seatId: r.seat_id, status: 0, reason: 'use_timeout' });
    }

    // 开放时间检查：非开放时间强制释放所有座位并关闭所有自习室
    const openTime = cfg.open_time || '06:00';
    const closeTime = cfg.close_time || '23:00';
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const [openH, openM] = openTime.split(':').map(Number);
    const [closeH, closeM] = closeTime.split(':').map(Number);
    const openMinutes = openH * 60 + openM;
    const closeMinutes = closeH * 60 + closeM;
    const inOpenHours = currentMinutes >= openMinutes && currentMinutes < closeMinutes;

    if (!inOpenHours) {
      // 强制闭馆：释放所有正在使用的座位
      const [activeRecords] = await pool.query(
        'SELECT sr.id, sr.seat_id, sr.room_id FROM seat_records sr WHERE sr.status IN (1, 2)'
      );
      for (const r of activeRecords) {
        await pool.query('UPDATE seats SET status = 0 WHERE id = ?', [r.seat_id]);
        await pool.query("UPDATE seat_records SET end_time = NOW(), status = 0, release_type = 'timeout' WHERE id = ?", [r.id]);
        broadcast({ type: 'seat_update', roomId: r.room_id, seatId: r.seat_id, status: 0, reason: 'closed' });
      }
      // 关闭所有自习室
      await pool.query('UPDATE rooms SET status = 0 WHERE status = 1');
      broadcast({ type: 'all_rooms_closed' });
    }
  } catch (e) { /* silent */ }
  timerRunning = false;
}, 60000);

// 全局错误处理中间件
app.use((err, req, res, _next) => {
  console.error(err.stack);
  res.status(500).json({ code: 500, msg: '服务器内部错误' });
});

// 启动服务
const PORT = process.env.PORT || 3000;
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用，请先执行 npx kill-port ${PORT} 再重新启动`);
    process.exit(1);
  }
  throw err;
});
server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
