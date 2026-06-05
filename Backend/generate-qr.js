const QRCode = require('qrcode');
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

async function generateAll() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'study_room',
    charset: 'utf8mb4'
  });

  const [seats] = await pool.query(
    'SELECT s.id AS seat_id, s.seat_number, s.room_id, r.name AS room_name, b.name AS building, r.floor ' +
    'FROM seats s JOIN rooms r ON s.room_id = r.id JOIN buildings b ON r.building_id = b.id ' +
    'ORDER BY b.name, r.floor, r.name, s.seat_number'
  );

  const outDir = path.join(__dirname, 'qrcodes');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  // 按楼栋-楼层-自习室分组
  const groups = {};
  for (const s of seats) {
    const key = `${s.building}_${s.floor}F_${s.room_name}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(s);
  }

  let total = 0;
  for (const [groupName, groupSeats] of Object.entries(groups)) {
    const groupDir = path.join(outDir, groupName);
    if (!fs.existsSync(groupDir)) fs.mkdirSync(groupDir, { recursive: true });

    for (const s of groupSeats) {
      // QR码内容：座位ID-自习室ID
      const content = `${s.seat_id}-${s.room_id}`;
      const fileName = `${s.seat_number}.png`;
      const filePath = path.join(groupDir, fileName);

      await QRCode.toFile(filePath, content, {
        width: 300,
        margin: 2,
        color: { dark: '#000000', light: '#ffffff' }
      });

      total++;
    }
  }

  console.log(`已生成 ${total} 个二维码，保存在 ${outDir}`);
  console.log('目录结构：楼栋_楼层_自习室/座位号.png');

  // 生成索引文件
  let indexContent = '# 座位二维码索引\n\n';
  for (const [groupName, groupSeats] of Object.entries(groups)) {
    indexContent += `\n## ${groupName}\n`;
    for (const s of groupSeats) {
      indexContent += `- ${s.seat_number}: 内容=\`${s.seat_id}-${s.room_id}\`\n`;
    }
  }
  fs.writeFileSync(path.join(outDir, 'README.md'), indexContent);

  await pool.end();
}

generateAll().catch(console.error);
