const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getSettings } = require('./db');

async function secret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const s = await getSettings();
  return s.jwt_secret;
}

async function sign(payload) {
  return jwt.sign(payload, await secret(), { expiresIn: '30d' });
}

// Bloklangan/o'chirilgan xodimning eski tokeni ishlamasligi uchun (20 soniya keshlanadi)
const activeCache = new Map();
async function stillActive(d) {
  const table = d.role === 'seller' ? 'sellers' : (d.role === 'warehouse' || d.role === 'finance') ? 'staff_users' : null;
  if (!table || !d.id) return true;
  const k = d.role + ':' + d.id, c = activeCache.get(k);
  if (c && Date.now() - c.t < 20000) return c.v;
  const { q } = require('./db');
  const r = (await q('SELECT is_active FROM ' + table + ' WHERE id = $1', [d.id])).rows[0];
  const v = !!(r && r.is_active);
  activeCache.set(k, { v, t: Date.now() });
  return v;
}

function middleware(role) {
  return async (req, res, next) => {
    try {
      const h = req.headers.authorization || '';
      const token = h.startsWith('Bearer ') ? h.slice(7) : null;
      if (!token) return res.status(401).json({ error: 'Kirilmagan' });
      const d = await jwt.verify(token, await secret());
      // Rol berilmasa — faqat admin va xodim (eski yo'llar); '*' — istalgan kirgan foydalanuvchi
      const allowed = role === '*' ? null : (role ? (Array.isArray(role) ? role : [role]) : ['admin', 'seller']);
      if (allowed && !allowed.includes(d.role)) return res.status(403).json({ error: 'Ruxsat yo\'q' });
      if (!(await stillActive(d))) return res.status(401).json({ error: 'Hisob bloklangan yoki o\'chirilgan' });
      req.user = d;
      next();
    } catch (e) {
      res.status(401).json({ error: 'Sessiya tugagan, qaytadan kiring' });
    }
  };
}

const hashPin = p => bcrypt.hashSync(String(p), 8);
const checkPin = (p, h) => h ? bcrypt.compareSync(String(p), h) : false;

/* ---- Telegram Web App initData tekshiruvi (HMAC) va egasi (ADMIN_TG_ID) ro'yxati ---- */
function adminTgIds() { return String(process.env.ADMIN_TG_ID || '').split(/[\s,;]+/).filter(x => /^\d{5,15}$/.test(x)); }
const isAdminTg = id => !!id && adminTgIds().includes(String(id));
function verifyInitData(initData) {
  const crypto = require('crypto');
  const token = process.env.BOT_TOKEN;
  if (!token) throw new Error('Bot ulanmagan');
  const p = new URLSearchParams(String(initData));
  const hash = p.get('hash');
  if (!hash) throw new Error('Telegram ma\'lumoti noto\'g\'ri');
  p.delete('hash');
  const str = [...p.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => k + '=' + v).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const calc = crypto.createHmac('sha256', secretKey).update(str).digest('hex');
  if (calc.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) throw new Error('Telegram ma\'lumoti noto\'g\'ri');
  if (Date.now() / 1000 - Number(p.get('auth_date') || 0) > 24 * 3600) throw new Error('Telegram sessiyasi eskirgan, botdan qayta oching');
  try { return JSON.parse(p.get('user') || '{}'); } catch (e) { throw new Error('Telegram ma\'lumoti noto\'g\'ri'); }
}

module.exports = { sign, middleware, hashPin, checkPin, verifyInitData, isAdminTg, adminTgIds };
