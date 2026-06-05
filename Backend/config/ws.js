// WebSocket 服务（用于实时推送座位状态变更）
const WebSocket = require('ws');

let wss = null;

// 初始化 WebSocket，挂载到 HTTP 服务器上
function initWebSocket(server) {
  wss = new WebSocket.Server({ server });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => console.log('WebSocket client disconnected'));
  });

  // 每30秒检测心跳，清理死连接
  const heartbeat = setInterval(() => {
    if (!wss) return clearInterval(heartbeat);
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  return wss;
}

// 向所有连接的客户端广播消息
function broadcast(data) {
  if (!wss) return;
  const msg = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

module.exports = { initWebSocket, broadcast };
