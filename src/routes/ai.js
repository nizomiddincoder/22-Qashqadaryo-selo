/* AI tahlil: dastur ma'lumotlaridan qisqa yangiliklar/analitika va savolga hisobot.
   Avval dasturning o'z tahlilchisi savolni tushunib (davr, mavzu, ism/nom) bazadan javob tayyorlaydi.
   ANTHROPIC_API_KEY bo'lsa, shu ma'lumotlar asosida javobni Claude yozadi (ma'lumotlar xulosasi unga yuboriladi). */
const router = require('express').Router();
const { q, getSettings } = require('../db');
const { middleware } = require('../auth');
const { overheadRate } = require('../overhead');

const adminOnly = middleware('admin');
const TZ = 'Asia/Tashkent';
const num = v => Number(v) || 0;
const group = t => t.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const fm = n => group(Math.round(num(n)).toString());
const fq = n => { const p = String(+num(n).toFixed(2)).split('.'); return group(p[0]) + (p[1] ? ',' + p[1] : ''); };
const short = n => { const a = Math.abs(num(n)); const s = num(n) < 0 ? '−' : ''; return a >= 1e9 ? s + (a / 1e9).toFixed(1).replace('.', ',') + ' mlrd' : a >= 1e6 ? s + (a / 1e6).toFixed(1).replace('.', ',') + ' mln' : s + fm(a); };
const pct = (a, b) => b > 0 ? Math.round((a - b) / b * 100) : null;
const trend = p => p == null ? '' : (p >= 0 ? ' (▲ ' + p + '%)' : ' (▼ ' + Math.abs(p) + '%)');
const total = (l, f) => l.reduce((x, r) => x + f(r), 0);
const L = (...a) => a.filter(Boolean).join('\n');
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const more = (list, n) => list.length > n ? ` va yana ${list.length - n} ta` : '';
const METHODS = { naqd: 'naqd', karta: 'karta', otkazma: 'o\'tkazma', nasiya: 'nasiya' };

/* ===== Matnni tushunish: kirill/lotin, apostrof va h/x farqi ahamiyatsiz ===== */
const CYR = { 'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'ғ': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'j', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'қ': 'q', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ў': 'o', 'ф': 'f', 'х': 'x', 'ҳ': 'x', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sh', 'ъ': '', 'ь': '', 'ы': 'i', 'э': 'e', 'ю': 'yu', 'я': 'ya' };
function norm(v) {
  let s = '';
  for (const c of String(v == null ? '' : v).toLowerCase()) s += CYR[c] === undefined ? c : CYR[c];
  return s.replace(/['`’‘ʻʼ]/g, '').replace(/([sc]?)h/g, (m, p) => p ? m : 'x').replace(/[^a-z0-9]+/g, ' ').trim();
}
// So'z o'zagi + o'zbekcha qo'shimcha: «anvarga», «plasmassadan»
const SUFFIX = /^(lar)?(im|imiz|ing|i|si)?(ga|ka|qa|ning|ni|dan|da|dagi|niki|cha|gacha)?(mi|chi)?$/;
const isWord = (w, base) => w === base || (w.startsWith(base) && SUFFIX.test(w.slice(base.length)));

/* ===== Davr: bugun, kecha, hafta, oy, o'tgan oy, oy nomi, N kun, yil, butun davr ===== */
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const todayUz = () => new Date().toLocaleDateString('sv-SE', { timeZone: TZ });
const monthEnd = (y, m) => iso(new Date(Date.UTC(y, m, 0)));
const p2 = n => String(n).padStart(2, '0');
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];

function parsePeriod(text, today) {
  const t = ' ' + text + ' ', w = text.split(' ');
  const ymd = today.split('-').map(Number), y = ymd[0], m = ymd[1];
  const past = /(otgan|oldingi|avvalgi)/.test(t);
  const mk = (key, label, from, to) => ({ key, label, from, to, explicit: true });
  const month = (yy, mm, label) => mk('month', label, `${yy}-${p2(mm)}-01`, monthEnd(yy, mm));
  const thisMonth = mk('this', 'shu oy', `${y}-${p2(m)}-01`, today);
  if (w.some(x => x.startsWith('bugun'))) return mk('today', 'bugun', today, today);
  if (w.some(x => /^kecha(gi)?$/.test(x))) return mk('day', 'kecha', addDays(today, -1), addDays(today, -1));
  const nd = t.match(/ (\d{1,3}) ?kun/);
  if (nd && num(nd[1]) > 0) return mk('days', `oxirgi ${num(nd[1])} kun`, addDays(today, 1 - num(nd[1])), today);
  if (/ xafta/.test(t)) return mk('days', 'oxirgi 7 kun', addDays(today, -6), today);
  if (past && / oy/.test(t)) return m === 1 ? month(y - 1, 12, 'o\'tgan oy') : month(y, m - 1, 'o\'tgan oy');
  if (/ (shu|bu) oy/.test(t)) return thisMonth;
  for (let i = 0; i < 12; i++) if (w.some(x => isWord(x, MONTHS[i]))) {
    if (i + 1 === m) return thisMonth;
    const yy = i + 1 > m ? y - 1 : y;
    return month(yy, i + 1, `${MONTHS[i]} ${yy}`);
  }
  if (/ yil/.test(t)) return past ? mk('year', 'o\'tgan yil', `${y - 1}-01-01`, `${y - 1}-12-31`) : mk('year', 'shu yil', `${y}-01-01`, today);
  if (/ (jami|umumiy|xamma|barcha|butun)/.test(t)) return mk('all', 'butun davr', '2000-01-01', today);
  return { ...thisMonth, explicit: false };
}

// Solishtirish uchun oldingi teng davr
function prevPeriod(p) {
  if (p.key === 'all' || p.key === 'year') return null;
  if (p.key === 'this' || p.key === 'month') {
    const a = p.to.split('-').map(Number), py = a[1] === 1 ? a[0] - 1 : a[0], pm = a[1] === 1 ? 12 : a[1] - 1;
    const end = num(monthEnd(py, pm).slice(8)), last = p.key === 'month' ? end : Math.min(a[2], end);
    return { from: `${py}-${p2(pm)}-01`, to: `${py}-${p2(pm)}-${p2(last)}`, label: p.key === 'this' ? 'o\'tgan oyning shu davri' : 'undan oldingi oy' };
  }
  const n = Math.round((Date.parse(p.to) - Date.parse(p.from)) / 864e5) + 1;
  return { from: addDays(p.from, -n), to: addDays(p.from, -1), label: p.key === 'today' ? 'kecha' : n === 1 ? 'undan oldingi kun' : `oldingi ${n} kun` };
}

/* ===== Bazadan yig'ish ===== */
const ACTIVE = 'v.is_cancelled = false';
const dayIn = c => `(${c} AT TIME ZONE '${TZ}')::date BETWEEN $1::date AND $2::date`;
const RTOTAL = 'coalesce((SELECT sum(i.qty * i.unit_price_uzs) FROM material_receipt_items i WHERE i.receipt_id = r.id), 0)';
const fmtD = c => `to_char((${c} AT TIME ZONE '${TZ}'), 'DD.MM.YYYY')`;
const rowsOf = async (sql, p) => (await q(sql, p || [])).rows;
const one = async (sql, p) => (await rowsOf(sql, p))[0] || {};
// Bitta bo'limdagi xato butun javobni to'xtatmaydi (qaysi biri yuklanmagani javobda aytiladi)
async function safe(s, name, fn, empty) {
  try { return await fn(); } catch (e) { console.error('AI tahlil (' + name + '):', e.message); s.failed.push(name); return empty; }
}
async function salesSum(p) {
  const r = await one(`SELECT coalesce(sum(v.total_uzs), 0) AS s, count(*) AS c FROM sales v WHERE ${ACTIVE} AND ${dayIn('v.created_at')}`, [p.from, p.to]);
  return { sum: num(r.s), count: num(r.c) };
}

// Moliya raqamlari Boshqaruvdagi (/finance/summary) bilan bir xil formulada
async function periodData(p, s) {
  const a = [p.from, p.to], d = { label: p.label, from: p.from, to: p.to }, zero = { sum: 0, count: 0 };
  d.sales = await safe(s, 'savdo', () => salesSum(p), zero);
  const pp = prevPeriod(p);
  if (pp) d.prev = { label: pp.label, ...(await safe(s, 'savdo', () => salesSum(pp), zero)) };
  const grp = async (col, join) => (await rowsOf(`SELECT ${col} AS n, count(*) AS c, coalesce(sum(v.total_uzs), 0) AS s FROM sales v ${join || ''}
      WHERE ${ACTIVE} AND ${dayIn('v.created_at')} GROUP BY 1 ORDER BY 3 DESC LIMIT 10`, a)).map(r => ({ n: r.n, c: num(r.c), s: num(r.s) }));
  d.by_method = await safe(s, 'to\'lov turlari', () => grp('v.payment_method'), []);
  d.customers = await safe(s, 'xaridorlar', () => grp('v.customer_name'), []);
  d.sellers = await safe(s, 'sotuvchilar', () => grp('se.name', 'JOIN sellers se ON se.id = v.seller_id'), []);
  d.products = await safe(s, 'mahsulotlar', async () => (await rowsOf(`SELECT si.product_name AS n, sum(si.qty) AS qty, sum(si.line_total_uzs) AS s
      FROM sale_items si JOIN sales v ON v.id = si.sale_id WHERE ${ACTIVE} AND ${dayIn('v.created_at')} GROUP BY 1 ORDER BY 3 DESC LIMIT 10`, a)).map(r => ({ n: r.n, qty: num(r.qty), s: num(r.s) })), []);
  d.finance = await safe(s, 'moliya', async () => {
    const sum = async sql => num((await one(sql, a)).s);
    const inc = await sum('SELECT coalesce(sum(amount_uzs), 0) AS s FROM incomes WHERE received_on BETWEEN $1::date AND $2::date');
    const materials = await sum(`SELECT coalesce(sum(${RTOTAL}), 0) AS s FROM material_receipts r WHERE r.status = 'priced' AND ${dayIn('r.created_at')}`);
    const salary = await sum(`SELECT coalesce(sum(amount_uzs), 0) AS s FROM employee_tx WHERE type = 'oylik' AND ${dayIn('created_at')}`);
    const exp = await sum('SELECT coalesce(sum(amount_uzs), 0) AS s FROM expenses WHERE spent_on BETWEEN $1::date AND $2::date');
    const batch = await sum(`SELECT coalesce(sum(c.amount_uzs), 0) AS s FROM batch_costs c JOIN production_batches b ON b.id = c.batch_id WHERE ${dayIn('b.created_at')}`);
    const income = d.sales.sum + inc, expense = materials + salary + exp + batch;
    return { income, income_sales: d.sales.sum, income_other: inc, expense, materials, salary, other: exp + batch, profit: income - expense };
  }, null);
  d.expense_types = await safe(s, 'chiqim turlari', async () => (await rowsOf(`SELECT t.k, sum(t.a) AS s FROM (
        SELECT category AS k, amount_uzs AS a FROM expenses WHERE spent_on BETWEEN $1::date AND $2::date
        UNION ALL
        SELECT c.category AS k, c.amount_uzs AS a FROM batch_costs c JOIN production_batches b ON b.id = c.batch_id WHERE ${dayIn('b.created_at')}
      ) t GROUP BY t.k ORDER BY 2 DESC LIMIT 10`, a)).map(r => ({ k: r.k, s: num(r.s) })), []);
  d.made = await safe(s, 'ishlab chiqarish', async () => (await rowsOf(`SELECT p.name AS n, p.unit AS u, sum(b.qty) AS qty
      FROM production_batches b JOIN products p ON p.id = b.product_id WHERE ${dayIn('b.created_at')} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 10`, a)).map(r => ({ n: r.n, u: r.u || 'dona', qty: num(r.qty) })), []);
  d.leads = await safe(s, 'leadlar', async () => {
    const rs = (await rowsOf(`SELECT source AS k, count(*) AS c, count(*) FILTER (WHERE stage = 'won') AS w, count(*) FILTER (WHERE stage = 'lost') AS l
      FROM leads WHERE is_deleted = false AND ${dayIn('created_at')} GROUP BY 1 ORDER BY 2 DESC`, a)).map(r => ({ k: r.k, c: num(r.c), w: num(r.w), l: num(r.l) }));
    return { count: total(rs, r => r.c), won: total(rs, r => r.w), lost: total(rs, r => r.l), sources: rs };
  }, { count: 0, won: 0, lost: 0, sources: [] });
  return d;
}

// Davrga bog'liq bo'lmagan hozirgi holat: ombor, qarzlar, dilerlar, xodimlar
async function currentState(s) {
  const st = (await safe(s, 'dollar kursi', () => getSettings(), {})) || {}, rate = num(st.usd_rate);
  s.materials = await safe(s, 'xomashyo', async () => (await rowsOf(`SELECT m.id, m.name AS n, m.unit AS u, m.price_uzs AS p,
        coalesce((SELECT sum(i.qty) FROM material_receipt_items i WHERE i.material_id = m.id), 0)
        - coalesce((SELECT sum(x.qty) FROM material_usage x WHERE x.material_id = m.id), 0) AS st
      FROM materials m WHERE m.is_deleted = false ORDER BY lower(m.name)`))
    .map(r => ({ id: r.id, n: r.n, u: r.u, price: r.p == null ? null : num(r.p), st: num(r.st) })), []);
  s.products = await safe(s, 'mahsulotlar', async () => (await rowsOf(`SELECT p.id, p.name AS n, p.unit AS u, p.price AS p, p.currency AS cur,
        EXISTS (SELECT 1 FROM product_materials pm WHERE pm.product_id = p.id) AS tracked,
        coalesce((SELECT sum(b.qty) FROM production_batches b WHERE b.product_id = p.id), 0)
        - coalesce((SELECT sum(si.qty) FROM sale_items si JOIN sales v ON v.id = si.sale_id WHERE si.product_id = p.id AND ${ACTIVE}), 0) AS st
      FROM products p WHERE p.is_deleted = false ORDER BY lower(p.name)`))
    .map(r => ({ id: r.id, n: r.n, u: r.u || 'dona', price: Math.round(num(r.p) * (r.cur === 'USD' ? rate : 1)), st: r.tracked ? num(r.st) : null })), []);
  s.debtors = await safe(s, 'qarzlar', async () => (await rowsOf('SELECT name AS n, debt_uzs AS d FROM customers WHERE debt_uzs > 0 ORDER BY debt_uzs DESC'))
    .map(r => ({ n: r.n, d: num(r.d) })), []);
  s.dealers = await safe(s, 'dilerlar', async () => (await rowsOf(`SELECT d.id, d.name AS n,
        coalesce((SELECT sum(${RTOTAL}) FROM material_receipts r WHERE r.dealer_id = d.id AND r.status = 'priced'), 0) AS b,
        coalesce((SELECT sum(x.amount_uzs) FROM dealer_payments x WHERE x.dealer_id = d.id), 0) AS p
      FROM dealers d WHERE d.is_deleted = false ORDER BY lower(d.name)`))
    .map(r => ({ id: r.id, n: r.n, bought: num(r.b), paid: num(r.p), balance: num(r.b) - num(r.p) })), []);
  s.staff = await safe(s, 'xodimlar', async () => (await rowsOf(`SELECT s.id, s.name AS n,
        EXISTS (SELECT 1 FROM attendance a WHERE a.seller_id = s.id AND a.work_date = (now() AT TIME ZONE '${TZ}')::date) AS here,
        coalesce((SELECT sum(CASE WHEN t.type = 'oylik' THEN t.amount_uzs ELSE -t.amount_uzs END) FROM employee_tx t WHERE t.seller_id = s.id), 0) AS bal
      FROM sellers s WHERE s.is_system = false AND s.is_active = true ORDER BY lower(s.name)`))
    .map(r => ({ id: r.id, n: r.n, here: !!r.here, balance: num(r.bal) })), []);
  s.idle_customers = await safe(s, 'xaridorlar', async () => num((await one(`SELECT count(*) AS c FROM customers c
      WHERE (SELECT max(v.created_at) FROM sales v WHERE v.customer_id = c.id AND ${ACTIVE}) < now() - interval '7 days'`)).c), 0);
  s.pending_pricing = await safe(s, 'kirimlar', async () => num((await one(`SELECT count(*) AS c FROM material_receipts WHERE status = 'pricing'`)).c), 0);
  s.overhead_pct = await safe(s, 'umumiy chiqim ulushi', async () => num((await overheadRate()).pct), 0);
}

async function snapshot(period) {
  const s = { failed: [] };
  s.period = await periodData(period, s);
  await currentState(s);
  return s;
}

/* ===== Hisobotlar ===== */
const LOW = 5;
const lowMat = s => s.materials.filter(m => m.st <= LOW).sort((a, b) => a.st - b.st);
const lowProd = s => s.products.filter(p => p.st != null && p.st <= LOW).sort((a, b) => a.st - b.st);
const matValue = s => total(s.materials, m => Math.max(m.st, 0) * num(m.price));
const prodValue = s => total(s.products, p => Math.max(num(p.st), 0) * p.price);
const debtTotal = s => total(s.debtors, d => d.d);
const dealerBal = b => b > 0 ? `Bizning qarzimiz: **${fm(b)} so'm**` : b < 0 ? `Ortiqcha to'laganmiz: **${fm(-b)} so'm**` : 'Hisob-kitob teng, qarz yo\'q';

function repSales(s) {
  const p = s.period;
  return L(`📈 **Sotuv (${p.label})**`,
    p.sales.count ? `• ${p.sales.count} ta savdo, **${fm(p.sales.sum)} so'm**, o'rtacha chek ${fm(p.sales.sum / p.sales.count)}` : '• Bu davrda dasturga savdo kiritilmagan',
    p.prev && (p.prev.sum || p.sales.sum) ? `• Solishtirish — ${p.prev.label}: ${fm(p.prev.sum)} so'm${trend(pct(p.sales.sum, p.prev.sum))}` : '',
    p.by_method.length ? '• To\'lov turlari: ' + p.by_method.map(m => `${METHODS[m.n] || m.n} ${short(m.s)}`).join(', ') : '',
    p.products.length ? '• Eng ko\'p sotilgan: ' + p.products.slice(0, 3).map(x => `${x.n} (${short(x.s)})`).join(', ') : '',
    p.sellers.length ? '• Sotuvchilar: ' + p.sellers.slice(0, 5).map(x => `${x.n} — ${x.c} ta, ${short(x.s)}`).join('; ') : '');
}
function repProfit(s) {
  const f = s.period.finance;
  if (!f) return '';
  return L(`💰 **Foyda va moliya (${s.period.label})**`,
    `• Kirim: ${fm(f.income)} so'm (savdo ${short(f.income_sales)}, boshqa kirim ${short(f.income_other)})`,
    `• Chiqim: ${fm(f.expense)} so'm (xomashyo ${short(f.materials)}, oylik ${short(f.salary)}, boshqa ${short(f.other)})`,
    `• Sof foyda: **${f.profit < 0 ? '−' : ''}${fm(Math.abs(f.profit))} so'm**${f.income > 0 && f.profit > 0 ? ' — rentabellik ' + String(Math.round(f.profit / f.income * 1000) / 10).replace('.', ',') + '%' : ''}`,
    f.profit < 0 ? '⚠ Chiqim kirimdan ko\'p.' + (f.materials > 0 ? ` Shundan ${short(f.materials)} — xomashyo xaridi; hozir omborda ${short(matValue(s))} so'mlik xomashyo turibdi.` : '') : '',
    s.overhead_pct ? `• Umumiy chiqimlar mahsulot tannarxiga +${String(s.overhead_pct).replace('.', ',')}% qo'shilmoqda` : '');
}
function repExpense(s) {
  const f = s.period.finance;
  if (!f) return '';
  return L(`🧾 **Chiqimlar (${s.period.label})**`, `• Jami: **${fm(f.expense)} so'm**`,
    `• Xomashyo xaridi: ${fm(f.materials)}`, `• Xodim oyliklari: ${fm(f.salary)}`, `• Boshqa chiqimlar: ${fm(f.other)}`,
    s.period.expense_types.length ? '• Boshqa chiqim turlari: ' + s.period.expense_types.map(e => `${e.k} ${short(e.s)}`).join(', ') : '');
}
function repDebt(s) {
  return L('📝 **Xaridorlar qarzi**', s.debtors.length ? `• Jami: **${fm(debtTotal(s))} so'm** (${s.debtors.length} ta qarzdor)` : '• Hozir qarzdor xaridor yo\'q',
    ...s.debtors.slice(0, 10).map((d, i) => `${i + 1}. ${d.n} — ${fm(d.d)} so'm`), s.debtors.length > 10 ? `… yana ${s.debtors.length - 10} ta` : '');
}
function repDealers(s) {
  const owe = s.dealers.filter(d => d.balance > 0).sort((a, b) => b.balance - a.balance), over = s.dealers.filter(d => d.balance < 0);
  return L('🚚 **Dilerlar bilan hisob-kitob**',
    `• ${s.dealers.length} ta diler. Jami olingan: ${fm(total(s.dealers, d => d.bought))} so'm, to'langan: ${fm(total(s.dealers, d => d.paid))} so'm`,
    `• Dilerlarga qarzimiz: **${fm(total(owe, d => d.balance))} so'm**`,
    ...owe.slice(0, 10).map((d, i) => `${i + 1}. ${d.n} — ${fm(d.balance)} so'm`), owe.length > 10 ? `… yana ${owe.length - 10} ta` : '',
    over.length ? '• Ortiqcha to\'langan: ' + over.map(d => `${d.n} — ${fm(-d.balance)} so'm`).join('; ') : '',
    s.pending_pricing ? `⚠ ${s.pending_pricing} ta kirimga narx kiritilmagan, ular hisobga kirmagan` : '');
}
function repProducts(s) {
  const l = s.period.products;
  return L(`📦 **Sotilgan mahsulotlar (${s.period.label})**`,
    ...(l.length ? l.map((p, i) => `${i + 1}. ${p.n} — ${fq(p.qty)} birlik, ${fm(p.s)} so'm`) : ['• Bu davrda dasturga savdo kiritilmagan']));
}
function repMade(s) {
  const l = s.period.made;
  return L(`⚙️ **Ishlab chiqarish (${s.period.label})**`,
    ...(l.length ? l.map((p, i) => `${i + 1}. ${p.n} — ${fq(p.qty)} ${p.u}`) : ['• Bu davrda ishlab chiqarish kiritilmagan']));
}
function repCustomers(s) {
  const l = s.period.customers;
  return L(`👥 **Xaridorlar (${s.period.label})**`,
    ...(l.length ? l.map((c, i) => `${i + 1}. ${c.n} — ${c.c} ta, ${fm(c.s)} so'm`) : ['• Bu davrda xarid kiritilmagan']),
    s.idle_customers ? `• 7 kundan beri xarid qilmaganlar: **${s.idle_customers} ta** — ularga qo'ng'iroq qilib eslatish tavsiya etiladi` : '');
}
function repLeads(s) {
  const l = s.period.leads, t = `🎯 **Leadlar (${s.period.label})**`;
  if (!l.count) return t + '\n• Bu davrda lead kelmagan';
  return L(t, `• Kelgan: ${l.count} ta, zakaz: ${l.won}, otkaz: ${l.lost} — konversiya ${String(Math.round(l.won / l.count * 1000) / 10).replace('.', ',')}%`,
    '• Manbalar: ' + l.sources.map(x => `${x.k} ${x.c} ta (${x.w} zakaz)`).join(', '));
}
function repStaff(s) {
  const here = s.staff.filter(x => x.here), owe = s.staff.filter(x => x.balance > 0), over = s.staff.filter(x => x.balance < 0), f = s.period.finance;
  return L('🧑‍🏭 **Xodimlar**', `• Bugun ishda: ${here.length} / ${s.staff.length}${here.length ? ' — ' + here.map(x => x.n).join(', ') : ''}`,
    f ? `• Hisoblangan oylik (${s.period.label}): ${fm(f.salary)} so'm` : '',
    owe.length ? `• Berilishi kerak: **${fm(total(owe, x => x.balance))} so'm** — ` + owe.map(x => `${x.n} ${short(x.balance)}`).join('; ') : '',
    over.length ? '• Avansi oyligidan ko\'p: ' + over.map(x => `${x.n} ${short(-x.balance)}`).join('; ') : '');
}
function repStock(s) {
  const mats = s.materials.filter(m => m.st > 0).sort((a, b) => b.st * num(b.price) - a.st * num(a.price));
  const prods = s.products.filter(p => p.st > 0).sort((a, b) => b.st * b.price - a.st * a.price);
  const lm = lowMat(s), lp = lowProd(s), noPrice = mats.filter(m => m.price == null);
  return L('🏭 **Ombor holati**', `• Jami: **${fm(matValue(s) + prodValue(s))} so'm**`,
    `• Xomashyo: ${fm(matValue(s))} so'm`, ...mats.slice(0, 10).map(m => `– ${m.n}: ${fq(m.st)} ${m.u}${m.price == null ? '' : ' — ' + short(m.st * m.price)}`), mats.length > 10 ? `… yana ${mats.length - 10} ta` : '',
    `• Tayyor mahsulot: ${fm(prodValue(s))} so'm`, ...prods.slice(0, 10).map(p => `– ${p.n}: ${fq(p.st)} ${p.u} — ${short(p.st * p.price)}`), prods.length > 10 ? `… yana ${prods.length - 10} ta` : '',
    lm.length ? '⚠ Xomashyo tugagan yoki kam: ' + lm.slice(0, 15).map(m => `${m.n} (${fq(m.st)} ${m.u})`).join(', ') + more(lm, 15) : '',
    lp.length ? '⚠ Mahsulot tugagan yoki kam: ' + lp.slice(0, 15).map(p => `${p.n} (${fq(p.st)} ${p.u})`).join(', ') + more(lp, 15) : '',
    noPrice.length ? `⚠ Narxi yo'q, summaga kirmagan: ${noPrice.map(m => m.n).join(', ')}` : '');
}

function brief(s, today) {
  const m = s.period, f = m.finance, items = [];
  items.push(`📈 Bugun ${today.count} ta savdo — ${short(today.sum)} so'm. Shu oy jami ${short(m.sales.sum)}${trend(m.prev ? pct(m.sales.sum, m.prev.sum) : null)}.`);
  if (f) items.push(`💰 Shu oy sof foyda: ${short(f.profit)} so'm (kirim ${short(f.income)}, chiqim ${short(f.expense)}).`);
  items.push(`🏭 Omborda ${short(matValue(s) + prodValue(s))} so'mlik mol bor: xomashyo ${short(matValue(s))}, mahsulot ${short(prodValue(s))}.`);
  if (m.products[0]) items.push(`🏆 Oyning yetakchi mahsuloti: ${m.products[0].n} (${short(m.products[0].s)}).`);
  if (m.leads.count) items.push(`🎯 Leadlar: ${m.leads.count} ta kelgan, konversiya ${Math.round(m.leads.won / m.leads.count * 1000) / 10}% · eng ko'p: ${m.leads.sources[0].k}.`);
  const warn = [], lm = lowMat(s), lp = lowProd(s), owe = total(s.dealers.filter(d => d.balance > 0), d => d.balance);
  if (s.debtors.length) warn.push(`xaridorlar qarzi ${short(debtTotal(s))} so'm`);
  if (owe) warn.push(`dilerlarga qarzimiz ${short(owe)} so'm`);
  if (s.idle_customers) warn.push(`${s.idle_customers} ta xaridor 7+ kun xarid qilmagan`);
  if (lm.length) warn.push(`xomashyo kam: ${lm.slice(0, 3).map(x => x.n).join(', ')}${more(lm, 3)}`);
  if (lp.length) warn.push(`mahsulot kam: ${lp.slice(0, 3).map(x => x.n).join(', ')}${more(lp, 3)}`);
  if (s.pending_pricing) warn.push(`${s.pending_pricing} ta kirimga narx kerak`);
  if (f && f.profit < 0) warn.push('chiqim kirimdan oshgan');
  if (warn.length) items.push('⚠ E\'tibor: ' + warn.join('; ') + '.');
  return items;
}

/* ===== Savolda aytilgan xaridor / diler / mahsulot / xomashyo / xodim ===== */
// O'zaklar norm() ko'rinishida (apostrofsiz, h o'rniga x)
const TOPIC = {
  profit: ['foyda', 'daromad', 'rentab', 'moliya', 'pul', 'kirim', 'zarar'],
  expense: ['chiqim', 'xarajat', 'rasxod', 'sarf'],
  dealer: ['diler', 'taminotchi', 'postavshik'],
  debt: ['qarz', 'nasiya'],
  leads: ['lead', 'lid', 'manba', 'instagram', 'telegram', 'reklama', 'voronka', 'konversiya', 'zakaz'],
  staff: ['xodim', 'davomat', 'oylik', 'ishchi', 'maosh', 'avans', 'sotuvchi'],
  stock: ['ombor', 'xomashyo', 'qoldi', 'qolgan', 'tuga', 'kam', 'sklad', 'zaxira'],
  made: ['ishlab', 'partiya'],
  products: ['maxsulot', 'tovar', 'sotil'],
  customers: ['mijoz', 'xaridor', 'klient', 'xarid'],
  sales: ['sotuv', 'savdo', 'tushum', 'chek', 'tolov']
};
const COMMON = new Set(('qancha qanday qaysi kim kimlar nima necha nega bor yoq bugun kecha xafta oy yil kun shu bu otgan eng kop koproq yaxshi yomon jami umumiy xamma barcha butun xisobot xisoboti xolat xolati '
  + 'ber korsat ayt bilan uchun aka opa uka narx narxi summa som dona metr litr gramm gram olgan oldi berdi berilgan bergan tolagan tolandi kelgan ketgan oxirgi yangi top ' + MONTHS.join(' ')).split(' '));
const topicWord = w => Object.values(TOPIC).some(l => l.some(k => w.startsWith(k)));

function scoreName(name, text, words) {
  const n = norm(name);
  if (!n) return 0;
  if (n.length >= 3 && !COMMON.has(n) && !topicWord(n) && (' ' + text + ' ').includes(' ' + n + ' ')) return 100 + n.length;
  let strong = 0, hits = 0;
  for (const t of new Set(n.split(' '))) {
    const digits = /^\d+$/.test(t);
    if (!digits && (t.length < 3 || COMMON.has(t) || topicWord(t))) continue;
    if (words.some(w => digits ? w === t : isWord(w, t))) { hits++; if (!digits) strong++; }
  }
  return strong ? hits * 10 + strong : 0;
}
async function findEntities(text, s) {
  const words = text.split(' ').filter(Boolean), all = [];
  const customers = await safe(s, 'xaridorlar', () => rowsOf('SELECT id, name AS n, debt_uzs AS d FROM customers'), []);
  // Savolda turi ham aytilgan bo'lsa («diler Anvar»), o'sha tur ustun
  const said = k => words.some(w => TOPIC[k].some(x => w.startsWith(x))) ? 5 : 0;
  const add = (kind, list, topic) => list.forEach(x => { const sc = scoreName(x.n, text, words); if (sc) all.push({ kind, x, sc: sc + said(topic) }); });
  add('customer', customers, 'customers'); add('dealer', s.dealers, 'dealer'); add('product', s.products, 'products');
  add('material', s.materials, 'stock'); add('staff', s.staff, 'staff');
  const best = Math.max(0, ...all.map(e => e.sc));
  return all.filter(e => e.sc === best).slice(0, 5);
}

async function entityReport(e, s) {
  const p = s.period, a = [p.from, p.to, e.x.id], x = e.x, P = cap(p.label);
  if (e.kind === 'material') {
    const got = await one(`SELECT coalesce(sum(i.qty), 0) AS s FROM material_receipt_items i JOIN material_receipts r ON r.id = i.receipt_id WHERE i.material_id = $3 AND ${dayIn('r.created_at')}`, a);
    const used = await one(`SELECT coalesce(sum(u.qty), 0) AS s FROM material_usage u WHERE u.material_id = $3 AND ${dayIn('u.created_at')}`, a);
    return L(`🏭 **${x.n}** (xomashyo)`, `• Omborda: **${fq(x.st)} ${x.u}**${x.price != null ? ` — ${fm(Math.max(x.st, 0) * x.price)} so'mlik` : ''}`,
      x.price != null ? `• Narxi: ${fm(x.price)} so'm / ${x.u}` : '• Narxi kiritilmagan', `• ${P}: kirim ${fq(got.s)} ${x.u}, sarf ${fq(used.s)} ${x.u}`);
  }
  if (e.kind === 'product') {
    const r = await one(`SELECT coalesce(sum(si.qty), 0) AS qty, coalesce(sum(si.line_total_uzs), 0) AS s FROM sale_items si JOIN sales v ON v.id = si.sale_id
      WHERE si.product_id = $3 AND ${ACTIVE} AND ${dayIn('v.created_at')}`, a);
    const m = await one(`SELECT coalesce(sum(b.qty), 0) AS s FROM production_batches b WHERE b.product_id = $3 AND ${dayIn('b.created_at')}`, a);
    return L(`📦 **${x.n}** (mahsulot)`, `• Narxi: ${fm(x.price)} so'm / ${x.u}`,
      x.st == null ? '• Qoldiq hisoblanmaydi (retsepti yo\'q)' : `• Omborda: **${fq(x.st)} ${x.u}** — ${fm(Math.max(x.st, 0) * x.price)} so'mlik`,
      `• ${P}: ishlab chiqarildi ${fq(m.s)} ${x.u}, sotildi ${fq(r.qty)} ${x.u} — ${fm(r.s)} so'm`);
  }
  if (e.kind === 'dealer') {
    const got = await one(`SELECT coalesce(sum(${RTOTAL}), 0) AS s FROM material_receipts r WHERE r.dealer_id = $3 AND r.status = 'priced' AND ${dayIn('r.created_at')}`, a);
    const paid = await one(`SELECT coalesce(sum(t.amount_uzs), 0) AS s FROM dealer_payments t WHERE t.dealer_id = $3 AND ${dayIn('t.created_at')}`, a);
    const lr = await one(`SELECT ${fmtD('max(r.created_at)')} AS t, count(*) FILTER (WHERE r.status = 'pricing') AS pend FROM material_receipts r WHERE r.dealer_id = $1`, [x.id]);
    const lp = await one(`SELECT ${fmtD('max(t.created_at)')} AS t FROM dealer_payments t WHERE t.dealer_id = $1`, [x.id]);
    return L(`🚚 **${x.n}** (diler)`, `• Jami olingan: ${fm(x.bought)} so'm, to'langan: ${fm(x.paid)} so'm`, `• ${dealerBal(x.balance)}`,
      `• ${P}: olindi ${fm(got.s)}, to'landi ${fm(paid.s)} so'm`,
      `• Oxirgi kirim: ${lr.t || 'yo\'q'}, oxirgi to'lov: ${lp.t || 'yo\'q'}`, num(lr.pend) ? `⚠ ${num(lr.pend)} ta kirimga narx kiritilmagan` : '');
  }
  if (e.kind === 'staff') {
    const r = await one(`SELECT count(*) AS c, coalesce(sum(v.total_uzs), 0) AS s FROM sales v WHERE v.seller_id = $3 AND ${ACTIVE} AND ${dayIn('v.created_at')}`, a);
    const d = await one('SELECT count(DISTINCT work_date) AS c FROM attendance WHERE seller_id = $3 AND work_date BETWEEN $1::date AND $2::date', a);
    return L(`🧑‍🏭 **${x.n}** (xodim)`, `• Bugun: ${x.here ? 'ishda' : 'davomat belgilanmagan'}`, `• ${P}: ${num(d.c)} kun ishga kelgan, ${num(r.c)} ta savdo — ${fm(r.s)} so'm`,
      x.balance >= 0 ? `• Xodimga berilishi kerak: **${fm(x.balance)} so'm**` : `• Oyligidan ortiq olgan avansi: **${fm(-x.balance)} so'm**`);
  }
  const t = await one(`SELECT count(*) AS c, coalesce(sum(v.total_uzs), 0) AS s, ${fmtD('max(v.created_at)')} AS t FROM sales v WHERE v.customer_id = $1 AND ${ACTIVE}`, [x.id]);
  const r = await one(`SELECT count(*) AS c, coalesce(sum(v.total_uzs), 0) AS s FROM sales v WHERE v.customer_id = $3 AND ${ACTIVE} AND ${dayIn('v.created_at')}`, a);
  return L(`👤 **${x.n}** (xaridor)`, `• Qarzi: **${fm(x.d)} so'm**`, `• Jami xaridi: ${num(t.c)} ta, ${fm(t.s)} so'm`,
    p.label === 'butun davr' ? '' : `• ${P}: ${num(r.c)} ta, ${fm(r.s)} so'm`, `• Oxirgi xaridi: ${t.t || 'yo\'q'}`);
}

/* ===== Dasturning o'z tahlilchisi ===== */
async function localAnswer(text, period, s) {
  const parts = [], add = f => { const r = f(s); if (r && !parts.includes(r)) parts.push(r); };
  for (const e of await findEntities(text, s)) { const r = await safe(s, e.x.n, () => entityReport(e, s), ''); if (r) parts.push(r); }
  if (!parts.length) {
    const words = text.split(' '), has = k => words.some(w => TOPIC[k].some(x => w.startsWith(x)));
    const made = has('made'), stock = has('stock'), dealer = has('dealer'), buyers = has('customers'), seller = words.some(w => w.startsWith('sotuvchi'));
    if (has('profit') && !stock && !dealer) add(repProfit);
    if (has('expense')) add(repExpense);
    if (dealer) add(repDealers);
    if (has('debt') && (!dealer || buyers)) add(repDebt);
    if (/qarz(lar)?imiz/.test(text)) add(repDealers);
    if (has('leads')) add(repLeads);
    if (has('staff') && !seller) add(repStaff);
    if (stock) add(repStock);
    if (made) add(repMade);
    if (has('products') && !made && !stock) add(repProducts);
    if (buyers && !has('debt')) add(repCustomers);
    if (has('sales') || seller) add(repSales);
    if (!parts.length && period.explicit) { add(repSales); add(repProfit); }
  }
  if (!parts.length) {
    const today = todayUz(), t = await safe(s, 'savdo', () => salesSum({ from: today, to: today }), { sum: 0, count: 0 });
    parts.push(L('Savolni to\'liq tushunmadim. Hozirgi umumiy holat:', ...brief(s, t)),
      'Shunday so\'rashingiz mumkin: «o\'tgan oy foyda qancha?», «oxirgi 7 kun savdo», «kim qarzdor?», «dilerlarga qarzimiz qancha?», «ombor holati» — yoki xaridor, diler, xodim, mahsulot, xomashyo nomini yozing.');
  }
  if (s.failed.length) parts.push('⚠ Bu ma\'lumotlar yuklanmadi, javob to\'liq bo\'lmasligi mumkin: ' + [...new Set(s.failed)].join(', '));
  return parts.join('\n\n');
}

/* ===== Claude (ixtiyoriy) ===== */
async function claudeAnswer(question, s, report) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const sys = 'Siz savdo va ishlab chiqarish CRM dasturining tahlilchisisiz. Faqat berilgan ma\'lumotlarga tayanib, o\'zbek tilida (lotin), qisqa va aniq javob bering. ' +
    'Raqamlarni so\'mda, mingliklar orasida bo\'sh joy bilan yozing. Foydali bo\'lsa 2-4 ta amaliy tavsiya qo\'shing. Ma\'lumotda yo\'q narsani to\'qimang, yo\'qligini ayting. Markdown jadval ishlatmang; ro\'yxat uchun "• " belgisi, qalin uchun **matn**.';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    // max_tokens ichiga modelning o'ylashi ham kiradi: kichik bo'lsa javob bo'sh qaytadi
    body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-sonnet-5-5', max_tokens: 8000, output_config: { effort: 'low' }, system: sys,
      messages: [{ role: 'user', content: 'Ma\'lumotlar (JSON):\n' + JSON.stringify(s) + '\n\nDastur hisoblagan hisobot:\n' + report + '\n\nSavol: ' + question }] }),
    signal: AbortSignal.timeout(60000)
  });
  const d = await r.json();
  if (!r.ok) throw new Error((d.error && d.error.message) || 'AI xatosi');
  if (d.stop_reason === 'refusal') return null;
  return (d.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim() || null;
}

router.get('/ai/brief', adminOnly, async (req, res, next) => {
  try {
    const today = todayUz(), s = await snapshot(parsePeriod('', today));
    const items = brief(s, await safe(s, 'savdo', () => salesSum({ from: today, to: today }), { sum: 0, count: 0 }));
    if (s.failed.length) items.push('⚠ Yuklanmadi: ' + [...new Set(s.failed)].join(', '));
    res.json({ items, ai: !!process.env.ANTHROPIC_API_KEY });
  } catch (e) { next(e); }
});

router.post('/ai/ask', adminOnly, async (req, res, next) => {
  try {
    const question = String(req.body.question || '').trim().slice(0, 500);
    if (!question) throw new Error('Savolni yozing');
    const text = norm(question), period = parsePeriod(text, todayUz()), s = await snapshot(period);
    const report = await localAnswer(text, period, s);
    let answer = null;
    try { answer = await claudeAnswer(question, s, report); } catch (e) { console.error('AI:', e.message); }
    res.json({ text: answer || report, ai: !!answer });
  } catch (e) { next(e); }
});

module.exports = router;
Object.assign(module.exports, { parsePeriod, prevPeriod, norm }); // sinov uchun
