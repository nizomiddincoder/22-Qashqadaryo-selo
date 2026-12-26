/* Ochiq davomat: QR ni telefon kamerasi bilan skanerlab (Telegramsiz, PIN bilan) yoki
   Telegram botdagi «Davomat» tugmasi (Web App skaner) orqali keldi/ketdi belgilash. */
const crypto = require('crypto');
const router = require('express').Router();
const { q, getSettings } = require('../db');
const { checkPin } = require('../auth');
const { scanAttendance } = require('../attendance');

/* ---- PIN terib topishdan himoya (IP bo'yicha + umumiy) ---- */
const WINDOW = 10 * 60 * 1000, IP_MAX = 8, ALL_MAX = 80;
const fails = new Map();
let allFails = [];
// req.ip — 'trust proxy' orqali aniqlanadi. X-Forwarded-For ning birinchi qiymatini mijoz soxtalashtira oladi.
const ipOf = req => req.ip || 'x';
function failsOf(ip) {
  const now = Date.now();
  const arr = (fails.get(ip) || []).filter(t => now - t < WINDOW);
  fails.set(ip, arr);
  return arr;
}
function guard(ip) {
  const now = Date.now();
  allFails = allFails.filter(t => now - t < WINDOW);
  if (failsOf(ip).length >= IP_MAX || allFails.length >= ALL_MAX) {
    const e = new Error('Juda ko\'p xato urinish. 10 daqiqadan keyin qayta urinib ko\'ring.');
    e.status = 429; throw e;
  }
}
function noteFail(ip) { failsOf(ip).push(Date.now()); allFails.push(Date.now()); }
setInterval(() => { const now = Date.now(); for (const [k, v] of fails) if (!v.some(t => now - t < WINDOW)) fails.delete(k); }, 30 * 60 * 1000).unref();

/* ---- Telegram Web App initData tekshiruvi ---- */
function verifyInitData(initData) {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new Error('Bot ulanmagan');
  const p = new URLSearchParams(String(initData));
  const hash = p.get('hash');
  if (!hash) throw new Error('Telegram ma\'lumoti noto\'g\'ri');
  p.delete('hash');
  const str = [...p.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => k + '=' + v).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const calc = crypto.createHmac('sha256', secret).update(str).digest('hex');
  if (calc.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) throw new Error('Telegram ma\'lumoti noto\'g\'ri');
  if (Date.now() / 1000 - Number(p.get('auth_date') || 0) > 24 * 3600) throw new Error('Telegram sessiyasi eskirgan, botdan qayta oching');
  try { return JSON.parse(p.get('user') || '{}'); } catch (e) { throw new Error('Telegram ma\'lumoti noto\'g\'ri'); }
}

router.get('/public-att/info', async (req, res, next) => {
  try {
    const st = await getSettings();
    res.json({ valid: !!req.query.t && req.query.t === st.attendance_token, shop: st.shop_name || 'Savdo' });
  } catch (e) { next(e); }
});

router.post('/public-att/scan', async (req, res, next) => {
  try {
    const { token, action, pin, initData } = req.body || {};
    const st = await getSettings();
    if (!token || token !== st.attendance_token) throw new Error('QR kod eskirgan. Rahbaringizdan yangi QR kodni so\'rang.');
    const kind = action === 'out' ? 'out' : 'in';
    const ip = ipOf(req);
    let s;
    if (initData) {
      const u = verifyInitData(initData);
      s = (await q('SELECT id, name, is_active FROM sellers WHERE tg_chat_id = $1 AND is_system = false', [String(u.id)])).rows[0];
      if (!s) throw new Error('Siz xodim sifatida ulanmagansiz. PIN kod bilan kiring yoki rahbaringizdan xodim havolasini so\'rang.');
    } else {
      guard(ip);
      const p = String(pin || '').trim();
      if (!/^\d{4}$/.test(p)) throw new Error('PIN kod 4 ta raqamdan iborat');
      const all = (await q('SELECT id, name, is_active, pin_hash FROM sellers WHERE is_system = false AND is_active = true')).rows;
      s = all.find(x => checkPin(p, x.pin_hash));
      if (!s) { noteFail(ip); throw new Error('PIN kod noto\'g\'ri'); }
      fails.delete(ip);
    }
    if (!s.is_active) throw new Error('Hisobingiz o\'chirilgan');
    res.json(await scanAttendance(s, kind));
  } catch (e) { next(e); }
});

module.exports = router;
