// 数据库连接池配置（MySQL）
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'study_room',
  waitForConnections: true,   // 连接池满时排队等待
  connectionLimit: 10,        // 最大连接数
  queueLimit: 0,              // 排队上限（0=无限制）
  charset: 'utf8mb4'          // 支持 emoji 和中文
});

module.exports = pool;
