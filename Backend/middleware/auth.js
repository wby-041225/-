// JWT 认证中间件（用户端 + 管理端）
const jwt = require('jsonwebtoken');

// JWT 密钥（必须通过环境变量配置）
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('FATAL: JWT_SECRET 环境变量未设置');
  process.exit(1);
}
const JWT_EXPIRES = '7d';  // Token 有效期 7 天

// 生成 JWT Token
function generateToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES });
}

// 用户端认证中间件 —— 校验 Token，将用户信息挂载到 req.user
function userAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ code: 401, msg: '请先登录' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ code: 401, msg: '登录已过期' });
  }
}

// 管理端认证中间件 —— 额外校验 isAdmin 字段
function adminAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ code: 401, msg: '请先登录' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!decoded.isAdmin) return res.status(403).json({ code: 403, msg: '无权限' });
    req.admin = decoded;
    next();
  } catch {
    res.status(401).json({ code: 401, msg: '登录已过期' });
  }
}

module.exports = { generateToken, userAuth, adminAuth };
