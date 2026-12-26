/* ==========================================================
   Ishlab chiqarish moduli (xomashyo, dilerlar, kirim, mahsulot yaratish,
   davomat, moliya) + omborchi / mijoz / diler sahifalari.
   app.js dan OLDIN yuklanadi; app.js global funksiyalari chaqiruv paytida ishlatiladi.
   ========================================================== */
'use strict';
const FTABS = {};
const UNITS = ['kg', 'gramm', 'tonna', 'dona', 'litr', 'ml', 'metr', 'm²', 'm³', 'qop', 'quti', 'kWh', 'soat', 'kun', 'km', 'so\'m'];
const PROD_UNITS = ['dona', 'kg', 'gramm', 'litr', 'ml', 'metr', 'qop', 'quti', 'paket', 'juft'];
const fq = n => String(Math.round(Number(n) * 1000) / 1000).replace('.', ',');
const fnum = v => { const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const monthNow = () => new Date().toLocaleDateString('sv-SE').slice(0, 7);
const MONTHS_UZ = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];

/* Xodimlar bo'limi: xodimlar + davomat/oylik + omborchilar bir joyda */
let F_HUB = 'emp';
async function fStaffHub(el) {
  el.innerHTML = '<div class="seg" id="hubSeg" style="margin-bottom:14px">' +
    [['emp', 'Xodimlar'], ['att', 'Davomat va oylik'], ['wh', 'Omborchi / moliyachi']].map(s => '<button data-h="' + s[0] + '" class="' + (F_HUB === s[0] ? 'on' : '') + '">' + s[1] + '</button>').join('') +
    '</div><div id="hubBody"></div>';
  hubSeg.onclick = e => { const b = e.target.closest('[data-h]'); if (b) { F_HUB = b.dataset.h; renderTab('sellers'); } };
  const body = hubBody;
  if (F_HUB === 'att') await FTABS.attendance(body);
  else if (F_HUB === 'wh') await FTABS.staff(body);
  else await renderSellersTab(body);
}

function fInit() {
  // Yangi bo'limlarni yon menyuga joylaymiz
  const at = k => ADMIN_TABS.findIndex(t => t[0] === k);
  ADMIN_TABS.splice(at('products') + 1, 0,
    ['warehouse', 'Ombor', 'database', '#0EA5E9'],
    ['materials', 'Xomashyo', 'database', '#14B8A6'],
    ['dealers', 'Dilerlar', 'store', '#6366F1'],
    ['expenses', 'Chiqimlar', 'wallet', '#F97316']);
}

const fCopy = async (text, msg) => {
  try { await navigator.clipboard.writeText(text); toast(msg || 'Nusxalandi', true); }
  catch (e) { window.prompt('Nusxalang:', text); }
};
const opt = (v, t, sel) => '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(t) + '</option>';
const statusBadge = s => s === 'pricing'
  ? '<span class="badge b-warn">Narx kutilmoqda</span>' : '<span class="badge b-ok">Narxlangan</span>';
const noBot = '<div class="muted sm">Bot ulanmagan: <code>.env</code> ga <code>BOT_TOKEN</code> (yoki <code>BOT_USERNAME</code>) yozing — havola shundan keyin chiqadi.</div>';

/* ---------- Umumiy: pul kiritish oynasi ---------- */
function fPrompt(title, fields, okText) {
  return new Promise(resolve => {
    openModal('<h3>' + esc(title) + '</h3>' +
      fields.map((f, i) => '<label class="auth-lbl" style="margin-top:10px">' + esc(f.label) +
        (f.type === 'select'
          ? '<select class="inp" id="fp' + i + '">' + f.options.map(o => opt(o[0], o[1], f.value)).join('') + '</select>'
          : '<input class="inp" id="fp' + i + '" type="' + (f.type || 'text') + '"' + (f.num ? ' inputmode="decimal"' : '') +
            ' placeholder="' + esc(f.placeholder || '') + '" value="' + esc(f.value == null ? '' : f.value) + '" autocomplete="off">') +
        '</label>').join('') +
      '<div class="modal-btns"><button class="btn ghost" id="fpNo">Bekor qilish</button><button class="btn" id="fpYes">' + esc(okText || 'Saqlash') + '</button></div>');
    const first = $('fp0'); if (first) first.focus();
    $('fpNo').onclick = () => { closeModal(); resolve(null); };
    const go = () => { const v = fields.map((f, i) => $('fp' + i).value.trim()); closeModal(); resolve(v); };
    $('fpYes').onclick = go;
    fields.forEach((f, i) => { if (f.type !== 'select') $('fp' + i).onkeydown = e => { if (e.key === 'Enter') go(); }; });
  });
}

/* ==========================================================
   MOLIYA: Boshqaruv oynasiga umumiy kirim / chiqim / sof foyda
   ========================================================== */
let F_PERIOD = 'month';
async function fDashExtra(el) {
  const holder = document.createElement('div');
  holder.id = 'finBlock';
  const head = el.firstElementChild;
  if (head && head.nextSibling) el.insertBefore(holder, head.nextSibling); else el.appendChild(holder);
  const draw = async () => {
    let d;
    try { d = await api('/finance/summary?period=' + F_PERIOD); } catch (e) { holder.innerHTML = ''; return; }
    const lbl = { today: 'Bugun', month: 'Shu oy', all: 'Hammasi' };
    const profitColor = d.profit >= 0 ? 'var(--success-strong)' : 'var(--danger-strong)';
    holder.innerHTML =
      '<div class="panel fin-panel" style="margin-bottom:14px">' +
      '<div class="fin-head"><div class="fin-ttl"><span class="ttl-ic">' + icon('wallet') + '</span><div class="p-title">Moliyaviy natija</div></div>' +
      '<div class="fin-acts"><button class="fin-act in" id="finAddInc">' + icon('plus') + '<span>Kirim</span></button><button class="fin-act out" id="finAddExp">' + icon('minus') + '<span>Chiqim</span></button></div>' +
      '<div class="seg" id="finSeg">' + Object.keys(lbl).map(k => '<button data-p="' + k + '" class="' + (k === F_PERIOD ? 'on' : '') + '">' + lbl[k] + '</button>').join('') + '</div></div>' +
      '<div class="stat-cards" style="margin-top:12px">' +
      '<div class="scard fin-card" data-kind="income" tabindex="0" role="button" aria-label="Kirim tafsilotlari"><div class="sc-l">Umumiy kirim <span class="fin-more">Batafsil ›</span></div><div class="sc-v num" style="color:var(--success-strong)">' + fmt(d.income) + '</div><div class="sc-s">so\'m · ' + d.sales_count + ' ta savdo</div></div>' +
      '<div class="scard fin-card" data-kind="expense" tabindex="0" role="button" aria-label="Chiqim tafsilotlari"><div class="sc-l">Umumiy chiqim <span class="fin-more">Batafsil ›</span></div><div class="sc-v num" style="color:var(--danger-strong)">' + fmt(d.expense) + '</div><div class="sc-s">so\'m · xomashyo ' + fmtShort(d.expense_materials) + ' + oylik ' + fmtShort(d.expense_salary) + ' + boshqa ' + fmtShort(d.expense_other) + '</div></div>' +
      '<div class="scard fin-card" data-kind="profit" tabindex="0" role="button" aria-label="Foyda tafsilotlari"><div class="sc-l">Sof foyda <span class="fin-more">Batafsil ›</span></div><div class="sc-v num" style="color:' + profitColor + '">' + fmt(d.profit) + '</div><div class="sc-s">so\'m</div></div>' +
      '</div>' +
      '<div class="muted sm" style="margin-top:10px;display:flex;gap:18px;flex-wrap:wrap">' +
      '<span>Xaridorlar qarzi: <b>' + money(d.customers_debt) + '</b></span>' +
      '<span>Dilerlarga qarz: <b>' + money(d.dealers_debt) + '</b></span>' +
      (d.pending_pricing ? '<a href="#" id="finPend" style="color:var(--warning-strong);font-weight:700">⚠ ' + d.pending_pricing + ' ta kirimga narx kiriting →</a>' : '') +
      '</div></div>';
    $('finAddExp').onclick = async () => { if (await fExpAdd()) { draw(); if (window.F_AFTER_FIN) window.F_AFTER_FIN(); } };
    $('finAddInc').onclick = async () => { if (await fIncAdd()) { draw(); if (window.F_AFTER_FIN) window.F_AFTER_FIN(); } };
    $('finSeg').onclick = e => { const b = e.target.closest('[data-p]'); if (b) { F_PERIOD = b.dataset.p; draw(); } };
    holder.querySelectorAll('.fin-card').forEach(c => {
      c.onclick = () => fFinDetail(c.dataset.kind, d);
      c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); } };
    });
    const pe = $('finPend'); if (pe) pe.onclick = ev => { ev.preventDefault(); F_MAT_SUB = 'receipts'; goTab('materials'); };
  };
  await draw();
}

/* Karta bosilganda: kirim / chiqim / foyda tafsiloti — har bo'lim alohida blok, jami summasi bilan */
async function fFinDetail(kind, sum) {
  let d;
  try { d = await api('/finance/details?period=' + F_PERIOD); } catch (e) { return toast(e.message); }
  const lbl = { today: 'Bugun', month: 'Shu oy', all: 'Hammasi' }[F_PERIOD];
  const row = (l, r, sub) => '<div class="li-row"><div>' + l + (sub ? '<div class="sub muted">' + sub + '</div>' : '') + '</div>' + r + '</div>';
  // Alohida bo'lim bloki: sarlavha + soni + jami summa
  const block = (title, count, total, color, inner) =>
    '<div style="border:1px solid var(--border);border-radius:14px;margin-top:14px;overflow:hidden">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px;background:var(--bg-secondary);border-bottom:1px solid var(--border)">' +
    '<div><div style="font-weight:700">' + title + '</div><div class="sub muted">' + count + '</div></div>' +
    '<div class="num" style="font-size:18px;font-weight:800;color:' + color + '">' + fmt(total) + ' <span class="sm muted" style="font-weight:500">so\'m</span></div></div>' +
    '<div style="padding:2px 16px 6px">' + inner + '</div></div>';
  const ok = 'var(--success-strong)', bad = 'var(--danger-strong)';
  let title, body;
  if (kind === 'income') {
    title = 'Umumiy kirim';
    body = '<div class="stat-cards"><div class="scard"><div class="sc-l">Jami kirim</div><div class="sc-v num" style="color:' + ok + '">' + fmt(d.income) + '</div><div class="sc-s">so\'m · ' + sum.sales_count + ' ta savdo</div></div>' +
      d.by_method.map(m => '<div class="scard"><div class="sc-l">' + (PAY_UZ[m.k] || m.k) + '</div><div class="sc-v num">' + fmt(m.s) + '</div><div class="sc-s">' + m.c + ' ta savdo</div></div>').join('') + '</div>' +
      block('Savdolar' + (d.sales.length >= 200 ? ' (oxirgi 200 ta)' : ''), d.sales.length + ' ta chek', d.income_sales, ok,
        d.sales.map(s => row('<b>#' + String(s.id).padStart(6, '0') + '</b> · ' + esc(s.customer), '<b class="num">' + fmt(s.total) + '</b>', s.t + ' · ' + esc(s.seller) + ' · ' + (PAY_UZ[s.method] || s.method))).join('') || '<div class="empty">Savdo yo\'q</div>') +
      block('Boshqa kirimlar', d.incomes.length + ' ta yozuv', d.income_other, ok,
        d.incomes.map(s => row('<b>' + esc(s.category) + '</b>', '<b class="num">' + fmt(s.amount) + '</b>', s.t + (s.note ? ' · ' + esc(s.note) : ''))).join('') || '<div class="empty">Kirim yozilmagan</div>');
  } else if (kind === 'expense') {
    title = 'Umumiy chiqim';
    body = '<div class="stat-cards"><div class="scard"><div class="sc-l">Jami chiqim</div><div class="sc-v num" style="color:' + bad + '">' + fmt(sum.expense) + '</div><div class="sc-s">so\'m</div></div>' +
      '<div class="scard"><div class="sc-l">Xomashyo</div><div class="sc-v num">' + fmt(sum.expense_materials) + '</div><div class="sc-s">' + d.receipts.length + ' ta kirim</div></div>' +
      '<div class="scard"><div class="sc-l">Xodim oyliklari</div><div class="sc-v num">' + fmt(sum.expense_salary) + '</div><div class="sc-s">' + d.salaries.length + ' ta yozuv</div></div>' +
      '<div class="scard"><div class="sc-l">Boshqa chiqimlar</div><div class="sc-v num">' + fmt(sum.expense_other) + '</div><div class="sc-s">' + d.others.length + ' ta yozuv</div></div></div>' +
      block('Xomashyo kirimlari', d.receipts.length + ' ta kirim', sum.expense_materials, bad,
        d.receipts.map(r => row('<b>#' + r.id + '</b> · ' + esc(r.dealer), '<b class="num">' + fmt(r.total) + '</b>',
          r.t + ' · ' + r.items.map(i => esc(i.name) + ' ' + fq(i.qty) + ' ' + esc(i.unit) + ' × ' + fmt(i.unit_price)).join(', '))).join('') || '<div class="empty">Kirim yo\'q</div>') +
      block('Xodim oyliklari', d.salaries.length + ' ta yozuv', sum.expense_salary, bad,
        d.salaries.map(s => row('<b>' + esc(s.name) + '</b>', '<b class="num">' + fmt(s.amount) + '</b>', s.t + (s.note ? ' · ' + esc(s.note) : ''))).join('') || '<div class="empty">Oylik yozilmagan</div>') +
      block('Boshqa chiqimlar', d.others.length + ' ta yozuv', sum.expense_other, bad,
        d.others.map(s => row('<b>' + esc(s.category) + '</b>', '<b class="num">' + fmt(s.amount) + '</b>', s.t + (s.note ? ' · ' + esc(s.note) : ''))).join('') || '<div class="empty">Chiqim yozilmagan</div>');
  } else {
    title = 'Sof foyda';
    const pc = sum.profit >= 0 ? ok : bad;
    const gross = d.products.reduce((a, p) => a + (p.gross || 0), 0);
    body = block('Hisob-kitob', 'kirim − chiqim', sum.profit, pc,
      row('Umumiy kirim (savdo + boshqa kirim)', '<b class="num" style="color:' + ok + '">+ ' + fmt(sum.income) + '</b>', sum.sales_count + ' ta savdo') +
      row('Xomashyo kirimlari', '<b class="num" style="color:' + bad + '">− ' + fmt(sum.expense_materials) + '</b>', d.receipts.length + ' ta kirim') +
      row('Xodimlarga hisoblangan oylik', '<b class="num" style="color:' + bad + '">− ' + fmt(sum.expense_salary) + '</b>', d.salaries.length + ' ta yozuv') +
      row('Boshqa chiqimlar (ijara, elektr...)', '<b class="num" style="color:' + bad + '">− ' + fmt(sum.expense_other) + '</b>', d.others.length + ' ta yozuv') +
      row('<b>Sof foyda</b>', '<b class="num" style="color:' + pc + '">' + fmt(sum.profit) + ' so\'m</b>', sum.income > 0 ? 'Rentabellik: ' + Math.round(sum.profit / sum.income * 1000) / 10 + '%' : '')) +
      block('Mahsulotlar bo\'yicha foyda', d.products.length + ' ta mahsulot · sotuv − to\'liq tannarx (xomashyo + chiqim ulushi)', gross, gross >= 0 ? ok : bad,
        '<table class="table"><thead><tr><th>Mahsulot</th><th class="r">Sotildi</th><th class="r">Tushum</th><th class="r">Tannarx</th><th class="r">Foyda</th></tr></thead><tbody>' +
        (d.products.map(p => '<tr><td><b>' + esc(p.name) + '</b></td><td class="r num">' + fq(p.qty) + '</td><td class="r num">' + fmt(p.revenue) + '</td>' +
          '<td class="r num">' + (p.cost == null ? '<span class="muted">retsept yo\'q</span>' : fmt(p.cost)) + '</td>' +
          '<td class="r num">' + (p.gross == null ? '—' : '<b style="color:' + (p.gross >= 0 ? ok : bad) + '">' + fmt(p.gross) + '</b>') + '</td></tr>').join('')
          || '<tr><td colspan="5"><div class="empty">Savdo yo\'q</div></td></tr>') + '</tbody></table>' +
        '<div class="muted sm" style="margin:8px 0">Mahsulot foydasi xomashyo va umumiy chiqim ulushini hisobga oladi, lekin xodim oyligisiz.</div>');
  }
  openModal('<h3>' + esc(title) + ' <span class="muted sm">· ' + lbl + '</span></h3>' + body +
    '<div class="modal-btns"><button class="btn ghost" id="finClose">Yopish</button></div>', true);
  $('finClose').onclick = closeModal;
}

/* ==========================================================
   CHIQIMLAR: umumiy chiqimlar + tannarxga taqsimlash (B usuli)
   ========================================================== */
const EXP_CATS = ['Ijara', 'Elektr', 'Ishchi kuchi', 'Gaz', 'Suv', 'Transport', "Ta'mirlash", 'Reklama', 'Soliq', 'Boshqa'];
// Bular xomashyo emas — mahsulot yaratishdagi «Qo'shimcha xarajatlar»dan qo'shiladi
const NOT_MATERIAL = /(elek|электр|ishchi|ish kuchi|ish haqi|oylik|transport|ijara|soliq|gaz\b|reklama)/i;
let F_EXP_MONTH = '';

// Chiqim qo'shish oynasi (Boshqaruv va Chiqimlar bo'limidan chaqiriladi). Saqlansa true qaytaradi
async function fExpAdd() {
  const v = await fPrompt("Chiqim qo'shish", [
    { label: 'Turi', type: 'select', options: EXP_CATS.map(c => [c, c]), value: 'Ijara' },
    { label: "Summa (so'm)", num: true, placeholder: 'masalan: 1500000' },
    { label: 'Sana', type: 'date', value: todayStr() },
    { label: 'Izoh (ixtiyoriy)', placeholder: 'masalan: dekabr oyi ijarasi' },
    { label: "Tannarxga qo'shilsinmi?", type: 'select', options: [['1', "Ha — mahsulot tannarxiga taqsimlansin"], ['0', "Yo'q — faqat umumiy chiqim"]], value: '1' }
  ], 'Saqlash');
  if (!v) return false;
  try {
    await api('/expenses', { method: 'POST', body: { category: v[0], amount: fnum(v[1]), date: v[2], note: v[3], in_cost: v[4] === '1' } });
    toast("Chiqim qo'shildi", true); return true;
  } catch (e) { toast(e.message); return false; }
}

const INC_CATS = ['Qarz qaytishi', 'Investitsiya', 'Xizmat', "Ulgurji to'lov", 'Boshqa'];
async function fIncAdd() {
  const v = await fPrompt("Kirim qo'shish", [
    { label: 'Turi', type: 'select', options: INC_CATS.map(c => [c, c]), value: 'Qarz qaytishi' },
    { label: "Summa (so'm)", num: true, placeholder: 'masalan: 2000000' },
    { label: 'Sana', type: 'date', value: todayStr() },
    { label: 'Izoh (ixtiyoriy)', placeholder: 'masalan: Karimdan qarz qaytdi' }
  ], 'Saqlash');
  if (!v) return false;
  try { await api('/incomes', { method: 'POST', body: { category: v[0], amount: fnum(v[1]), date: v[2], note: v[3] } }); toast("Kirim qo'shildi", true); return true; }
  catch (e) { toast(e.message); return false; }
}

/* ==========================================================
   MOLIYACHI: faqat o'zi kiritgan kirim, chiqim va sotuvlar hisoboti
   ========================================================== */
let F_MINE = 'month';
/* Omborchi / moliyachi: ombor sahifasi (faqat kirim) */
async function fWhPage(el) {
  const [d, mats] = await Promise.all([api('/receipts'), api('/materials')]);
  el.innerHTML = pageHead('Ombor', esc(ME.name), '') + attBtnHtml() +
    '<div class="fin-acts" style="margin-bottom:14px"><button class="fin-act in" id="whNew">' + icon('plus') + '<span>Xomashyo kirimi</span></button><button class="fin-act in" id="whProd" style="background:linear-gradient(135deg,#0EA5E9,#2563EB)">' + icon('plus') + '<span>Mahsulot kirimi</span></button></div>' +
    '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('database') + '</span><div class="p-title">Ombordagi xomashyo</div></div></div>' +
    (mats.materials.map(m => '<div class="li-row"><b>' + esc(m.name) + '</b><b class="num">' + fq(m.stock) + ' ' + esc(m.unit) + '</b></div>').join('') || '<div class="empty">Hali xomashyo yo\'q</div>') + '</div>';
  bindAtt();
  $('whNew').onclick = () => fReceiptForm({ admin: false, onDone: () => renderTab('wh') });
  $('whProd').onclick = () => fProdForm(() => renderTab('wh'));
}
/* Omborchi / moliyachi: berilgan oylik/avans va davomat (hisoblangan summa ko'rsatilmaydi) */
async function fMePage(el) {
  const [s, a, f] = await Promise.all([api('/me/salary'), api('/me/attendance'), api('/me/feed')]);
  const tx = t => '<div class="li-row"><div><b>' + (t.type === 'avans' ? 'Avans berildi' : 'Oylik berildi') + '</b><div class="sub muted">' + t.t + (t.note ? ' · ' + esc(t.note) : '') + '</div></div><b class="num">' + fmt(t.amount_uzs) + '</b></div>';
  el.innerHTML = pageHead('Mening maoshim', esc(s.name) + (s.hired_at ? ' · ' + s.hired_at + ' dan' : ''), '') + attBtnHtml() +
    '<div class="emp-hero ok" style="margin-bottom:12px"><div class="eh-top">' + icon('wallet') + '<span>Sizga berilgan jami</span></div><div class="eh-val num">' + fmt(s.paid_total) + ' so\'m</div></div>' +
    '<div class="stat-cards" style="margin-bottom:14px"><div class="scard"><div class="sc-l">Oylik berilgan</div><div class="sc-v num" style="color:var(--success-strong)">' + fmt(s.paid_oylik) + '</div></div>' +
    '<div class="scard"><div class="sc-l">Avans berilgan</div><div class="sc-v num" style="color:var(--danger-strong)">' + fmt(s.paid_avans) + '</div></div>' +
    '<div class="scard"><div class="sc-l">Shu oy ishlagan</div><div class="sc-v num">' + a.worked_days + '</div><div class="sc-s">kun</div></div></div>' +
    '<div class="wh-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:14px;align-items:stretch">' +
    '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('wallet') + '</span><div class="p-title">Berilgan oylik va avans</div></div></div>' + (s.txs.map(tx).join('') || '<div class="empty">Hali yozuv yo\'q</div>') + '</div>' +
    '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('clock') + '</span><div class="p-title">Davomat — ' + MONTHS_UZ[+a.month.slice(5) - 1] + '</div></div></div>' +
    (a.today.length ? '<div class="muted sm" style="margin-bottom:6px">Bugun: ' + a.today.map(r => r.i + ' → ' + (r.o || '…')).join(', ') + '</div>' : '<div class="muted sm" style="margin-bottom:6px">Bugun hali belgilanmagan</div>') +
    (a.days.map(x => '<div class="li-row"><div><b>' + x.d.slice(8) + '.' + x.d.slice(5, 7) + '</b><div class="sub muted">' + x.rows.map(r => r.i + ' → ' + (r.o || '…')).join(', ') + '</div></div><b class="num" style="color:var(--success-strong)">' + (x.frac >= 1 ? '1 kun' : x.frac.toFixed(2) + ' kun') + '</b></div>').join('') || '<div class="empty">Bu oy hali davomat yo\'q</div>') + '</div></div>';
  bindAtt(() => fMePage(el));
  if (s.unread > 0) api('/me/seen', { method: 'POST' }).catch(() => {});
}
/* Omborchi / moliyachi: faqat o'zi qilgan amaliyotlar hisoboti */
async function fFinPage(el) {
  let d;
  try { d = await api('/finance/mine?period=' + F_MINE); } catch (e) { el.innerHTML = '<div class="panel empty">' + esc(e.message) + '</div>'; return; }
  const lbl = { today: 'Bugun', month: 'Shu oy', all: 'Hammasi' };
  const sl = s => '<div class="li-row"><div><b>#' + String(s.id).padStart(6, '0') + '</b> · ' + esc(s.customer) + '<div class="sub muted">' + s.t + ' · ' + (PAY_UZ[s.method] || s.method) + (s.cancelled ? ' · bekor qilingan' : '') + '</div></div>' +
    '<b class="num"' + (s.cancelled ? ' style="text-decoration:line-through;opacity:.6"' : '') + '>' + fmt(s.total) + '</b></div>';
  const panel = (title, right, inner) => '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('wallet') + '</span><div class="p-title">' + title + '</div></div><b class="num">' + right + '</b></div>' + inner + '</div>';
  el.innerHTML = pageHead('Mening hisobotim', 'Faqat siz qilgan amaliyotlar',
    '<div class="seg" id="mSeg">' + Object.keys(lbl).map(k => '<button data-p="' + k + '" class="' + (k === F_MINE ? 'on' : '') + '">' + lbl[k] + '</button>').join('') + '</div>') +
    '<div class="stat-cards" style="margin-bottom:14px">' +
    '<div class="scard"><div class="sc-l">Xomashyo kirimlari</div><div class="sc-v num">' + d.receipts.length + '</div><div class="sc-s">ta kirim</div></div>' +
    '<div class="scard"><div class="sc-l">Mahsulot kirimlari</div><div class="sc-v num">' + d.batches.length + '</div><div class="sc-s">ta kirim</div></div>' +
    '<div class="scard"><div class="sc-l">Yozgan sotuvlari</div><div class="sc-v num">' + fmt(d.sales_total) + '</div><div class="sc-s">' + d.sales_count + ' ta savdo</div></div></div>' +
    '<div class="wh-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:14px;align-items:stretch">' +
    panel('Xomashyo kirimlari', d.receipts.length + ' ta', d.receipts.map(r => '<div class="li-row"><div><b>#' + r.id + ' · ' + esc(r.dealer) + '</b><div class="sub muted">' + r.t + ' · ' + r.items.map(i => esc(i.name) + ' ' + fq(i.qty) + ' ' + esc(i.unit)).join(', ') + '</div></div></div>').join('') || '<div class="empty">Kirim yozilmagan</div>') +
    panel('Mahsulot kirimlari', d.batches.length + ' ta', d.batches.map(b => '<div class="li-row"><div><b>#' + b.id + ' · ' + esc(b.product) + '</b><div class="sub muted">' + b.t + '</div></div><b class="num">' + fq(b.qty) + '</b></div>').join('') || '<div class="empty">Kirim yozilmagan</div>') +
    panel('Sotuvlar', fmt(d.sales_total), d.sales.map(sl).join('') || '<div class="empty">Sotuv yozilmagan</div>') + '</div>';
  $('mSeg').onclick = e => { const b = e.target.closest('[data-p]'); if (b) { F_MINE = b.dataset.p; fFinPage(el); } };
}

FTABS.expenses = async function (el) {
  const d = await api('/expenses' + (F_EXP_MONTH ? '?month=' + F_EXP_MONTH : ''));
  F_EXP_MONTH = d.month;
  const r = d.rate;
  const pctTxt = r.pct ? '+' + String(r.pct).replace('.', ',') + '%' : '0%';
  el.innerHTML = pageHead('Chiqimlar', "Ijara, elektr, transport va boshqa umumiy chiqimlar mahsulot tannarxiga xomashyo qiymatiga mutanosib taqsimlanadi",
    '<button class="btn" id="exAdd">' + icon('plus', 's') + "Chiqim qo'shish</button>") +
    '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><input class="inp" type="month" id="exMonth" value="' + d.month + '" style="max-width:190px">' +
    '<span class="muted sm">Jami: <b>' + money(d.total) + '</b> · tannarxga kiradi: <b>' + money(d.in_cost_total) + '</b></span></div>' +
    (d.by_category.length ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">' +
      d.by_category.map(c => '<span class="badge b-info nodot">' + esc(c.k) + ': <b>' + fmt(c.v) + '</b></span>').join('') + '</div>' : '') +
    (d.prod_costs && d.prod_costs.length ? '<div class="panel" style="margin-bottom:14px"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('sparkle') + '</span><div>' +
      '<div class="p-title">Ishlab chiqarish xarajatlari</div><div class="p-sub">Mahsulot yaratishda belgilangan xarajatlar (elektr, transport...) — tayyorlangan partiyalar bo\'yicha, tannarxga allaqachon kiritilgan</div></div></div>' +
      '<b class="num">' + money(d.prod_total) + '</b></div>' +
      d.prod_costs.map(c => '<div class="li-row"><b>' + esc(c.k) + '</b><span class="muted sm">' + c.n + ' partiya</span><b class="num">' + fmt(c.v) + '</b></div>').join('') + '</div>' : '') +
    (d.items.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>Sana</th><th>Turi</th><th>Izoh</th><th class="r">Summa</th><th>Tannarxda</th><th></th></tr></thead><tbody>' +
      d.items.map(x => '<tr><td class="sm">' + esc(x.date) + '</td><td><b>' + esc(x.category) + '</b></td><td class="muted sm">' + esc(x.note) + '</td>' +
        '<td class="r num"><b>' + fmt(x.amount) + '</b></td><td>' + (x.in_cost ? '<span class="badge b-ok">Ha</span>' : '<span class="badge b-warn">Yo\'q</span>') + '</td>' +
        '<td><button class="icon-btn sm flat danger" data-xdel="' + x.id + '" aria-label="O\'chirish">' + icon('trash', 's') + '</button></td></tr>').join('') +
      '</tbody></table></div>' : '<div class="empty">' + icon('wallet') + 'Bu oy chiqim yozilmagan. «Chiqim qo\'shish» tugmasini bosing.</div>');
  $('exAdd').onclick = async () => { if (await fExpAdd()) FTABS.expenses(el); };
  $('exMonth').onchange = e => { F_EXP_MONTH = e.target.value; FTABS.expenses(el); };
  el.querySelectorAll('[data-xdel]').forEach(b => b.onclick = async () => {
    if (!(await askModal("Chiqim o'chirilsinmi?", { okText: "O'chirish" }))) return;
    try { await api('/expenses/' + b.dataset.xdel, { method: 'DELETE' }); FTABS.expenses(el); } catch (e) { toast(e.message); }
  });
};

/* ==========================================================
   OMBOR: xomashyo + tayyor mahsulot qoldig'i bir joyda
   ========================================================== */
let F_WH_Q = '', F_WH_SUB = 'all';
FTABS.warehouse = async function (el) {
  const [m, p] = await Promise.all([api('/materials'), api('/products')]);
  const mats = m.materials;
  const prods = p.products.filter(x => x.stock !== null);   // faqat ishlab chiqariladigan (retseptli) mahsulotlar
  const LOW = 5;
  const matVal = mats.reduce((s, x) => s + (x.price_uzs == null ? 0 : x.stock * x.price_uzs), 0);
  const prodVal = prods.reduce((s, x) => s + Math.max(0, x.stock) * x.price_uzs, 0);
  const matOut = mats.filter(x => x.stock <= 0), prodOut = prods.filter(x => x.stock <= 0);
  const low = x => x.stock <= 0 ? '<span class="badge b-no nodot">Tugagan</span>' : x.stock <= LOW ? '<span class="badge b-warn nodot">Oz qolgan</span>' : '<span class="badge b-ok nodot">Yetarli</span>';
  // Kartalar tugma: bosilganda pastda o'sha ro'yxat chiqadi. [nomi, son, izoh, bo'lim, faqat tugaganlar]
  let out = false;
  const cards = [
    ['Xomashyo turi', mats.length, 'ta · qiymati ' + fmtShort(matVal) + ' so\'m', 'mat', 0],
    ['Tayyor mahsulot', prods.length, 'ta tur · qiymati ' + fmtShort(prodVal) + ' so\'m', 'prod', 0],
    ['Tugagan xomashyo', matOut.length, 'ta', 'mat', 1],
    ['Tugagan mahsulot', prodOut.length, 'ta', 'prod', 1]
  ].map(c => '<button type="button" class="scard wh-card" data-w="' + c[3] + '" data-out="' + c[4] + '"><div class="sc-l">' + c[0] + '<span class="wh-go">Ko\'rish ›</span></div><div class="sc-v num">' + c[1] + '</div><div class="sc-s">' + c[2] + '</div></button>').join('');
  el.innerHTML = pageHead('Ombor', 'Xomashyo va tayyor mahsulot qoldig\'i',
    '<button class="btn ghost" id="whProdBtn" title="Tayyor mahsulotni omborga kirim qilish — retsept bo\'yicha granula (xomashyo) ombordan ayriladi">' + icon('sparkle', 's') + 'Mahsulot kirimi</button>' +
    '<button class="btn" id="whRecBtn" title="Xomashyoni omborga kirim qilish">' + icon('download', 's') + 'Xomashyo kirimi</button>') +
    // Chapda jami summa, o'ngda u nimadan yig'ilgani
    '<div class="emp-hero ok wh-hero"><div><div class="eh-top">' + icon('wallet') + '<span>Ombordagi jami summa</span></div>' +
    '<div class="eh-val num">' + fmt(matVal + prodVal) + ' so\'m</div></div>' +
    '<div class="wh-parts"><div><span>Xomashyo</span><b class="num">' + fmt(matVal) + ' so\'m</b></div>' +
    '<div><span>Tayyor mahsulot <small>(sotuv narxida)</small></span><b class="num">' + fmt(prodVal) + ' so\'m</b></div></div></div>' +
    '<div class="stat-cards">' + cards + '</div>' +
    '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:14px 0">' +
    '<div class="seg" id="whSeg">' + [['all', 'Hammasi'], ['mat', 'Xomashyo'], ['prod', 'Tayyor mahsulot']].map(s => '<button data-s="' + s[0] + '" class="' + (F_WH_SUB === s[0] ? 'on' : '') + '">' + s[1] + '</button>').join('') + '</div>' +
    '<input class="inp" id="whQ" placeholder="Qidirish…" value="' + esc(F_WH_Q) + '" style="max-width:240px"></div>' +
    '<div id="whBody"></div>';
  const draw = () => {
    const k = F_WH_Q.trim().toLowerCase();
    const f = a => a.filter(x => (!k || x.name.toLowerCase().includes(k)) && (!out || x.stock <= 0));
    $('whSeg').querySelectorAll('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === F_WH_SUB));
    el.querySelectorAll('.wh-card').forEach(c => {
      const on = c.dataset.w === F_WH_SUB && (c.dataset.out === '1') === out;
      c.classList.toggle('on', on); c.setAttribute('aria-pressed', on);
    });
    let h = '';
    // Jadval tepasidagi jami: ko'rinib turgan qatorlar yig'indisi (qidiruvda — topilganlariniki)
    const total = v => '<div style="text-align:right"><div class="muted sm">' + (k ? 'Topilganlar jami' : 'Jami') + '</div><b class="num" style="font-size:17px;white-space:nowrap">' + fmt(v) + ' so\'m</b></div>';
    if (F_WH_SUB !== 'prod') {
      const a = f(mats);
      h += '<div class="panel" style="min-width:0"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('database') + '</span><div class="p-title">' + (out ? 'Tugagan xomashyo' : 'Xomashyo') + '</div></div>' + (out ? '' : total(a.reduce((s, x) => s + (x.price_uzs == null ? 0 : x.stock * x.price_uzs), 0))) + '</div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Nomi</th><th class="r">Qoldiq</th><th class="r">Narxi</th><th class="r">Qiymati</th><th>Holat</th></tr></thead><tbody>' +
        (a.map(x => '<tr><td><b>' + esc(x.name) + '</b></td><td class="r num">' + fq(x.stock) + ' ' + esc(x.unit) + '</td>' +
          '<td class="r num">' + (x.price_uzs == null ? '<span class="badge b-warn nodot">kiritilmagan</span>' : fmt(x.price_uzs)) + '</td>' +
          '<td class="r num">' + (x.price_uzs == null ? '—' : fmt(x.stock * x.price_uzs)) + '</td><td>' + low(x) + '</td></tr>').join('')
          || '<tr><td colspan="5"><div class="empty">' + (out && !k ? 'Tugagan xomashyo yo\'q' : 'Xomashyo topilmadi') + '</div></td></tr>') + '</tbody></table></div></div>';
    }
    if (F_WH_SUB !== 'mat') {
      const a = f(prods);
      h += '<div class="panel" style="min-width:0"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('cart') + '</span><div class="p-title">' + (out ? 'Tugagan mahsulot' : 'Tayyor mahsulot') + '</div></div>' + (out ? '' : total(a.reduce((s, x) => s + Math.max(0, x.stock) * x.price_uzs, 0))) + '</div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Nomi</th><th class="r">Qoldiq</th><th class="r">Sotuv narxi</th><th class="r">Qiymati</th><th>Holat</th></tr></thead><tbody>' +
        (a.map(x => '<tr><td><b>' + esc(x.name) + '</b></td><td class="r num">' + fq(x.stock) + ' ' + esc(x.unit) + '</td>' +
          '<td class="r num">' + fmt(x.price_uzs) + '</td><td class="r num">' + fmt(Math.max(0, x.stock) * x.price_uzs) + '</td><td>' + low(x) + '</td></tr>').join('')
          || '<tr><td colspan="5"><div class="empty">' + (k ? 'Mahsulot topilmadi' : out ? 'Tugagan mahsulot yo\'q' : 'Retseptli mahsulot yo\'q. «Mahsulot yaratish» bo\'limida retsept tuzing.') + '</div></td></tr>') + '</tbody></table></div></div>';
    }
    // Xomashyo va tayyor mahsulot yonma-yon (ekran tor bo'lsa — ketma-ket)
    $('whBody').innerHTML = '<div class="wh-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr));gap:14px;align-items:stretch">' + h + '</div>';
  };
  draw();
  $('whSeg').onclick = e => { const b = e.target.closest('[data-s]'); if (b) { F_WH_SUB = b.dataset.s; out = false; draw(); } };
  el.querySelectorAll('.wh-card').forEach(c => c.onclick = () => {
    if (c.classList.contains('on')) { F_WH_SUB = 'all'; out = false; return draw(); }   // ikkinchi bosishda — hammasi
    F_WH_SUB = c.dataset.w; out = c.dataset.out === '1';
    F_WH_Q = $('whQ').value = '';
    draw();
    $('whBody').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  $('whQ').oninput = e => { F_WH_Q = e.target.value; draw(); };
  $('whProdBtn').onclick = () => fProdForm(() => renderTab('warehouse'));
  $('whRecBtn').onclick = () => fReceiptForm({ admin: true, onDone: () => renderTab('warehouse') });
};

/* ==========================================================
   XOMASHYO + KIRIMLAR
   ========================================================== */
let F_MAT_SUB = 'stock';

FTABS.materials = async function (el) {
  const pend = await api('/pending').catch(() => ({ pricing: 0 }));
  el.innerHTML = pageHead('Xomashyo', 'Ombordagi xomashyo va dilerlardan kirimlar',
    '<button class="btn ghost" id="fNewMat">' + icon('plus', 's') + 'Xomashyo qo\'shish</button>' +
    '<button class="btn" id="fNewRec">' + icon('download', 's') + 'Kirim qilish</button>') +
    '<div class="seg" id="matSeg" style="margin-bottom:14px">' +
    '<button data-s="stock" class="' + (F_MAT_SUB === 'stock' ? 'on' : '') + '">Xomashyolar</button>' +
    '<button data-s="receipts" class="' + (F_MAT_SUB === 'receipts' ? 'on' : '') + '">Kirimlar' + (pend.pricing ? ' <span class="badge b-warn nodot">' + pend.pricing + '</span>' : '') + '</button>' +
    '<button data-s="prod" class="' + (F_MAT_SUB === 'prod' ? 'on' : '') + '">Ishlab chiqarish</button></div>' +
    '<div id="matBody"></div>';
  $('matSeg').onclick = e => { const b = e.target.closest('[data-s]'); if (b) { F_MAT_SUB = b.dataset.s; renderTab('materials'); } };
  $('fNewMat').onclick = async () => { if (await fCreateMaterial()) renderTab('materials'); };
  $('fNewRec').onclick = () => fReceiptForm({ admin: true, onDone: () => { F_MAT_SUB = 'receipts'; renderTab('materials'); } });
  if (F_MAT_SUB === 'stock') await fMatStock($('matBody'));
  else if (F_MAT_SUB === 'prod') await fProdList($('matBody'), true);
  else await fReceiptList($('matBody'), true);
};

/* Ishlab chiqarish: mahsulot tayyorlash (xomashyo ombordan ayriladi) */
async function fProdForm(onDone) {
  let d;
  try { d = await api('/production/products'); } catch (e) { return toast(e.message); }
  if (!d.products.length) return toast('Avval «Mahsulot yaratish» bo\'limida retseptli mahsulot yarating');
  openModal('<h3>Mahsulot kirimi (tayyorlash)</h3><div class="muted sm">Tayyor mahsulot omborga kirim bo\'ladi, retsept bo\'yicha granula (xomashyo) ombordan avtomatik ayriladi.</div>' +
    '<label class="auth-lbl" style="margin-top:10px">Mahsulot<select class="inp" id="pdP">' + d.products.map(p => '<option value="' + p.id + '">' + esc(p.name) + '</option>').join('') + '</select></label>' +
    '<div id="pdBatch" style="margin-top:8px"></div>' +
    '<label class="auth-lbl" style="margin-top:10px">Necha dona / kg tayyorlandi<input class="inp" id="pdQ" inputmode="decimal" placeholder="Masalan: 20" autocomplete="off"></label>' +
    '<div id="pdNeed" style="margin:10px 0"></div>' +
    '<label class="auth-lbl" style="margin-top:10px">Izoh (ixtiyoriy)<input class="inp" id="pdN" autocomplete="off"></label>' +
    '<div class="modal-btns"><button class="btn ghost" id="pdC">Bekor qilish</button><button class="btn" id="pdS">Tayyorlandi</button></div>', true);
  const calc = () => {
    const p = d.products.find(x => x.id === +$('pdP').value);
    const n = fnum($('pdQ').value) || 0;
    $('pdNeed').innerHTML = '<div class="muted sm" style="margin-bottom:4px">Ombordan ayriladi:</div>' + p.items.map(i => {
      const need = i.qty * n, bad = need > i.stock + 1e-9;
      return '<div class="li-row"><span>' + esc(i.name) + '</span><span class="num"' + (bad ? ' style="color:var(--danger-strong);font-weight:700"' : '') + '>' +
        fq(Math.round(need * 1000) / 1000) + ' / ' + fq(i.stock) + ' ' + esc(i.unit) + (bad ? ' — yetmaydi' : '') + '</span></div>';
    }).join('');
  };
  // Standart partiya tugmalari: 1, 2, 3 partiya = N dona
  const batchBtns = () => {
    const p = d.products.find(x => x.id === +$('pdP').value);
    $('pdBatch').innerHTML = p.output_qty > 1
      ? '<div class="muted sm" style="margin-bottom:4px">Standart partiya: <b>' + fq(p.output_qty) + ' dona</b></div><div class="acts">' + [1, 2, 3, 5].map(k => '<button type="button" class="btn ghost sm" data-bt="' + k + '">' + k + ' partiya (' + fq(p.output_qty * k) + ')</button>').join('') + '</div>' : '';
  };
  $('pdBatch').onclick = e => { const b = e.target.closest('[data-bt]'); if (!b) return; const p = d.products.find(x => x.id === +$('pdP').value); $('pdQ').value = String(p.output_qty * +b.dataset.bt).replace('.', ','); calc(); };
  $('pdP').onchange = () => { batchBtns(); calc(); }; $('pdQ').oninput = calc; batchBtns(); calc();
  $('pdC').onclick = closeModal;
  $('pdS').onclick = async () => {
    try {
      await api('/production', { method: 'POST', body: { product_id: +$('pdP').value, qty: fnum($('pdQ').value), note: $('pdN').value } });
      closeModal(); toast('Mahsulot omborga kirim bo\'ldi, xomashyo ayrildi', true); onDone();
    } catch (e) { toast(e.message); }
  };
  setTimeout(() => $('pdQ').focus(), 50);
}

async function fProdList(body, admin) {
  const d = await api('/production');
  body.innerHTML = '<div style="margin-bottom:12px"><button class="btn" id="pdNew">' + icon('plus', 's') + 'Mahsulot tayyorlash</button></div>' +
    '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('sparkle') + '</span><div class="p-title">Ishlab chiqarish tarixi</div></div></div>' +
    (d.batches.map(b => '<div class="li-row"><div><b>#' + b.id + ' · ' + esc(b.product) + ' × ' + fq(b.qty) + '</b>' +
      '<div class="sub muted">' + b.t + ' · ' + esc(b.by) + ' · ' + b.items.map(i => esc(i.name) + ' ' + fq(i.qty) + ' ' + esc(i.unit)).join(', ') + (b.note ? ' · ' + esc(b.note) : '') + '</div></div>' +
      '<div style="text-align:right">' + (admin ? '<b class="num">' + fmt(b.cost) + '</b> ' : '') +
      (admin ? '<button class="icon-btn sm flat danger" data-undo="' + b.id + '" title="Bekor qilish (xomashyo omborga qaytadi)">' + icon('trash', 's') + '</button>' : '') + '</div></div>').join('')
      || '<div class="empty">Hali ishlab chiqarish yozilmagan</div>') + '</div>' +
    (d.writeoffs.length ? '<div class="panel" style="margin-top:12px"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('trash') + '</span><div class="p-title">Hisobdan chiqarilgan (brak)</div></div></div>' +
      d.writeoffs.map(w => '<div class="li-row"><div><b>' + esc(w.name) + '</b><div class="sub muted">' + w.t + ' · ' + esc(w.by) + ' · ' + esc(w.note) + '</div></div><b class="num">− ' + fq(w.qty) + ' ' + esc(w.unit) + '</b></div>').join('') + '</div>' : '');
  $('pdNew').onclick = () => fProdForm(() => renderTab('materials'));
  body.onclick = async e => {
    const u = e.target.closest('[data-undo]');
    if (!u) return;
    if (await askModal('Ishlab chiqarish #' + u.dataset.undo + ' bekor qilinsinmi? Xomashyo omborga qaytadi.', { okText: 'Bekor qilish', danger: true })) {
      try { await api('/production/' + u.dataset.undo, { method: 'DELETE' }); toast('Bekor qilindi', true); renderTab('materials'); } catch (err) { toast(err.message); }
    }
  };
}

async function fWriteoff(m, onDone) {
  const v = await fPrompt(m.name + ' — hisobdan chiqarish (omborda ' + fq(m.stock) + ' ' + m.unit + ')', [
    { label: 'Miqdor (' + m.unit + ')', num: true }, { label: 'Sababi', placeholder: 'Buzildi, to\'kildi, muddati o\'tdi...' }]);
  if (!v) return;
  try { await api('/materials/' + m.id + '/writeoff', { method: 'POST', body: { qty: fnum(v[0]), note: v[1] } }); toast('Hisobdan chiqarildi', true); onDone(); }
  catch (e) { toast(e.message); }
}

async function fCreateMaterial() {
  const v = await fPrompt('Yangi xomashyo', [
    { label: 'Nomi', placeholder: 'Masalan: Un' },
    { label: 'O\'lchov birligi', type: 'select', options: UNITS.map(u => [u, u]), value: 'kg' }]);
  if (!v) return null;
  if (NOT_MATERIAL.test(v[0])) { toast('Bu xomashyo emas. Elektr, ishchi kuchi, transport kabilarni mahsulot yaratishda «Qo\'shimcha xarajatlar»dan qo\'shing', false); return null; }
  try { return (await api('/materials', { method: 'POST', body: { name: v[0], unit: v[1] } })).id; }
  catch (e) { toast(e.message); return null; }
}

async function fMatStock(body) {
  const d = await api('/materials');
  body.innerHTML = '<div class="table-wrap"><table class="table"><thead><tr><th>Xomashyo</th><th class="r">Omborda</th><th class="r">Joriy narx</th><th class="r">Qiymati</th><th></th></tr></thead><tbody>' +
    (d.materials.map(m =>
      '<tr><td><b>' + esc(m.name) + '</b></td>' +
      '<td class="r num">' + fq(m.stock) + ' ' + esc(m.unit) + '</td>' +
      '<td class="r num">' + (m.price_uzs == null ? '<span class="badge b-warn nodot">kiritilmagan</span>' : fmt(m.price_uzs) + ' <span class="muted">/ ' + esc(m.unit) + '</span>') + '</td>' +
      '<td class="r num">' + (m.price_uzs == null ? '—' : '<b>' + fmt(m.stock * m.price_uzs) + '</b>') + '</td>' +
      '<td><div class="acts"><button class="icon-btn sm flat" data-price="' + m.id + '" title="Narxni o\'zgartirish">' + icon('edit', 's') + '</button>' +
      '<button class="icon-btn sm flat" data-wo="' + m.id + '" title="Hisobdan chiqarish (brak)">' + icon('minus', 's') + '</button>' +
      '<button class="icon-btn sm flat danger" data-del="' + m.id + '" title="O\'chirish">' + icon('trash', 's') + '</button></div></td></tr>'
    ).join('') || '<tr><td colspan="5"><div class="empty">' + icon('database') + 'Xomashyo yo\'q. «Xomashyo qo\'shish» yoki «Kirim qilish» tugmasini bosing.</div></td></tr>') +
    '</tbody></table></div>';
  body.onclick = async e => {
    const p = e.target.closest('[data-price]');
    if (p) {
      const m = d.materials.find(x => x.id === +p.dataset.price);
      const uOpts = (UNITS.includes(m.unit) ? UNITS : [m.unit].concat(UNITS)).map(u => [u, u]);
      const v = await fPrompt(m.name + ' — narx va o\'lchov birligi', [{ label: 'Narx (so\'m / birlik)', num: true, value: m.price_uzs == null ? '' : m.price_uzs },
        { label: 'O\'lchov birligi (masalan: elektr — kWh, ishchi kuchi — soat)', type: 'select', options: uOpts, value: m.unit }]);
      if (!v) return;
      try { await api('/materials/' + m.id, { method: 'PATCH', body: { price_uzs: fnum(v[0]), unit: v[1] } }); toast('Saqlandi', true); renderTab('materials'); } catch (err) { toast(err.message); }
    }
    const wo = e.target.closest('[data-wo]');
    if (wo) return fWriteoff(d.materials.find(x => x.id === +wo.dataset.wo), () => renderTab('materials'));
    const dl = e.target.closest('[data-del]');
    if (dl) {
      const m = d.materials.find(x => x.id === +dl.dataset.del);
      if (await askModal('"' + m.name + '" o\'chirilsinmi?', { okText: 'O\'chirish', danger: true })) {
        try { await api('/materials/' + m.id, { method: 'DELETE' }); toast('O\'chirildi', true); renderTab('materials'); } catch (err) { toast(err.message); }
      }
    }
  };
}

function fReceiptCard(r, admin) {
  const pending = r.status === 'pricing';
  return '<div class="panel" style="margin-bottom:12px" data-rec="' + r.id + '">' +
    '<div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('download') + '</span><div><div class="p-title">Kirim #' + r.id + ' · ' + esc(r.dealer_name) + '</div>' +
    '<div class="p-sub">' + r.t + ' · kiritdi: ' + esc(r.by_name) + (r.note ? ' · ' + esc(r.note) : '') + '</div></div></div>' +
    (admin ? statusBadge(r.status) : (pending ? '<span class="badge b-warn">Narx kutilmoqda</span>' : '<span class="badge b-ok">Qabul qilindi</span>')) + '</div>' +
    '<table class="table"><thead><tr><th>Xomashyo</th><th class="r">Miqdor</th>' + (admin ? '<th class="r">Narxi (so\'m)</th><th class="r">Summa</th>' : '') + '</tr></thead><tbody>' +
    r.items.map(i => '<tr><td>' + esc(i.name) + '</td><td class="r num">' + fq(i.qty) + ' ' + esc(i.unit) + '</td>' +
      (admin ? '<td class="r"><input class="inp price-inp" style="width:130px;text-align:right" inputmode="numeric" data-item="' + i.id + '" data-qty="' + i.qty + '" value="' + (i.unit_price == null ? '' : i.unit_price) + '" placeholder="narx"></td>' +
        '<td class="r num" data-line="' + i.id + '">' + (i.total == null ? '—' : fmt(i.total)) + '</td>' : '') + '</tr>').join('') +
    '</tbody></table>' +
    (admin ? '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:10px;flex-wrap:wrap">' +
      '<b>Jami: <span class="num" data-total="' + r.id + '">' + fmt(r.total || 0) + '</span> so\'m</b>' +
      '<div class="acts"><button class="btn sm" data-save="' + r.id + '">' + icon('check', 's') + (pending ? 'Narxlarni saqlash' : 'Narxni yangilash') + '</button>' +
      '<button class="icon-btn sm flat danger" data-delrec="' + r.id + '" title="Kirimni o\'chirish">' + icon('trash', 's') + '</button></div></div>' : '') +
    '</div>';
}

async function fReceiptList(body, admin, filter) {
  const d = await api('/receipts' + (filter ? '?status=' + filter : ''));
  body.innerHTML = d.receipts.length ? d.receipts.map(r => fReceiptCard(r, admin)).join('')
    : '<div class="empty">' + icon('download') + 'Hali kirim yo\'q</div>';
  if (!admin) return;
  const recalc = card => {
    let tot = 0;
    card.querySelectorAll('[data-item]').forEach(inp => {
      const line = Math.round(fnum(inp.dataset.qty) * fnum(inp.value));
      const c = card.querySelector('[data-line="' + inp.dataset.item + '"]');
      if (c) c.textContent = inp.value === '' ? '—' : fmt(line);
      tot += line;
    });
    const t = card.querySelector('[data-total]'); if (t) t.textContent = fmt(tot);
  };
  body.oninput = e => { const c = e.target.closest('[data-rec]'); if (c && e.target.dataset.item) recalc(c); };
  body.onclick = async e => {
    const sv = e.target.closest('[data-save]');
    if (sv) {
      const card = sv.closest('[data-rec]');
      const items = [...card.querySelectorAll('[data-item]')].map(i => ({ id: +i.dataset.item, unit_price: i.value === '' ? null : fnum(i.value) }));
      if (items.some(i => i.unit_price === null)) return toast('Hamma xomashyo narxini kiriting');
      try { await api('/receipts/' + sv.dataset.save + '/prices', { method: 'PUT', body: { items } }); toast('Narxlar saqlandi, diler xabardor qilindi', true); renderTab('materials'); }
      catch (err) { toast(err.message); }
    }
    const dr = e.target.closest('[data-delrec]');
    if (dr && await askModal('Kirim #' + dr.dataset.delrec + ' o\'chirilsinmi?', { text: 'Ombor qoldig\'i va diler hisobi ham o\'zgaradi.', okText: 'O\'chirish', danger: true })) {
      try { await api('/receipts/' + dr.dataset.delrec, { method: 'DELETE' }); toast('O\'chirildi', true); renderTab('materials'); } catch (err) { toast(err.message); }
    }
  };
}

/* Kirim formasi (admin ham, omborchi ham). Omborchi narx maydonini ko'rmaydi. */
async function fReceiptForm(st) {
  if (!st.mats) {
    try {
      st.mats = (await api('/materials')).materials;
      st.dealers = (await api('/dealers/options')).dealers;
    } catch (e) { return toast(e.message); }
    st.rows = [{ material_id: '', qty: '', unit: '', price: '' }];
    st.dealer_id = st.dealers.length === 1 ? st.dealers[0].id : '';
    st.note = '';
  }
  // Oyna bir marta chiziladi; faqat qatorlar qayta chiziladi (yozayotgan narsa yo'qolmaydi)
  const mat = id => st.mats.find(x => x.id === +id);
  const unitSel = (r, i) => {
    const m = mat(r.material_id);
    if (!m) return '<select class="inp" disabled style="width:86px"><option>—</option></select>';
    const opts = fUnitOpts(m.unit);
    if (!opts.includes(r.unit)) r.unit = m.unit;
    return '<select class="inp" data-u="' + i + '" style="width:86px">' + opts.map(u => opt(u, u, r.unit)).join('') + '</select>';
  };
  const rowsHtml = () => st.rows.map((r, i) =>
    '<div style="display:flex;gap:6px;align-items:center">' +
    '<select class="inp" data-m="' + i + '" style="flex:2;min-width:0"><option value="">Xomashyo…</option>' + st.mats.map(x => opt(x.id, x.name, r.material_id)).join('') + '<option value="new">➕ Yangi xomashyo…</option></select>' +
    '<input class="inp" data-q="' + i + '" inputmode="decimal" placeholder="Miqdor" value="' + esc(r.qty) + '" style="flex:1;min-width:0">' +
    unitSel(r, i) +
    (st.admin ? '<input class="inp" data-p="' + i + '" inputmode="numeric" placeholder="' + (r.unit ? 'Narxi / ' + esc(r.unit) : 'Narxi') + '" value="' + esc(r.price) + '" style="flex:1;min-width:0">' : '') +
    (st.rows.length > 1 ? '<button class="icon-btn sm flat danger" data-rm="' + i + '" aria-label="Olib tashlash">' + icon('x', 's') + '</button>' : '<span style="width:34px"></span>') + '</div>').join('');
  const drawRows = () => { $('rcRows').innerHTML = rowsHtml(); };

  openModal('<h3>' + icon('download') + 'Xomashyo kirimi</h3>' +
    (st.dealers.length ? '' : '<div class="err">Avval «Dilerlar» bo\'limida diler yarating</div>') +
    '<label class="auth-lbl">Diler<select class="inp" id="rcDealer"><option value="">— tanlang —</option>' + st.dealers.map(d => opt(d.id, d.name, st.dealer_id)).join('') + '</select></label>' +
    '<div id="rcRows" style="margin-top:12px;display:flex;flex-direction:column;gap:8px"></div>' +
    '<button class="btn ghost sm" id="rcAdd" style="margin-top:8px">' + icon('plus', 's') + 'Yana xomashyo</button>' +
    '<label class="auth-lbl" style="margin-top:12px">Izoh (ixtiyoriy)<input class="inp" id="rcNote" value="' + esc(st.note) + '"></label>' +
    (st.admin ? '<div class="muted sm" style="margin-top:6px">Narxni hozir kiritmasangiz — «Narx kutilmoqda» holatida saqlanadi.</div>'
      : '<div class="muted sm" style="margin-top:6px">Narxni rahbar kiritadi — sizga narx ko\'rinmaydi.</div>') +
    '<div class="modal-btns"><button class="btn ghost" id="rcNo">Bekor qilish</button><button class="btn" id="rcYes">Kirim qilish</button></div>', true);
  drawRows();
  $('rcNo').onclick = closeModal;
  $('rcAdd').onclick = () => { st.rows.push({ material_id: '', qty: '', unit: '', price: '' }); drawRows(); const q = $('rcRows').querySelector('[data-m="' + (st.rows.length - 1) + '"]'); if (q) q.focus(); };
  $('rcRows').onchange = async e => {
    const t = e.target;
    if (t.dataset.m !== undefined) {
      const r = st.rows[+t.dataset.m];
      if (t.value === 'new') {
        const id = await fCreateMaterial();
        if (id) { st.mats = (await api('/materials')).materials; r.material_id = String(id); } else r.material_id = '';
      } else r.material_id = t.value;
      const m = mat(r.material_id); r.unit = m ? m.unit : '';
      drawRows();
    } else if (t.dataset.u !== undefined) { st.rows[+t.dataset.u].unit = t.value; drawRows(); }
  };
  $('rcRows').oninput = e => {
    const t = e.target;
    if (t.dataset.q !== undefined) st.rows[+t.dataset.q].qty = t.value;
    else if (t.dataset.p !== undefined) st.rows[+t.dataset.p].price = t.value;
  };
  $('rcRows').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { st.rows.splice(+b.dataset.rm, 1); drawRows(); } };
  $('rcYes').onclick = async () => {
    const dealer = $('rcDealer').value, note = $('rcNote').value;
    // Server asosiy birlikda saqlaydi: miqdor va narx tanlangan birlikdan asosiyga o'tkaziladi
    const items = st.rows.filter(r => r.material_id || r.qty).map(r => {
      const m = mat(r.material_id), f = m ? fUnitFactor(m.unit, r.unit) : 1;
      return { material_id: +r.material_id, qty: fnum(r.qty) * f, unit_price: st.admin && r.price !== '' ? fnum(r.price) / f : undefined };
    });
    if (!dealer) return toast('Dilerni tanlang');
    if (!items.length || items.some(i => !i.material_id || !(i.qty > 0))) return toast('Xomashyo va miqdorni to\'g\'ri kiriting');
    try {
      const r = await api('/receipts', { method: 'POST', body: { dealer_id: +dealer, note, items } });
      closeModal();
      toast(r.status === 'pricing' ? 'Kirim saqlandi. Rahbarga xabar yuborildi' : 'Kirim saqlandi', true);
      if (st.onDone) st.onDone();
    } catch (e) { toast(e.message); }
  };
}

/* ==========================================================
   DILERLAR
   ========================================================== */
FTABS.dealers = async function (el) {
  const [d, bi] = await Promise.all([api('/dealers'), api('/bot/info')]);
  el.innerHTML = pageHead('Dilerlar', 'Xomashyo yetkazib beruvchilar. Har bir diler botga maxsus havola orqali ulanadi',
    '<button class="btn" id="fNewDealer">' + icon('plus', 's') + 'Diler qo\'shish</button>') +
    (bi.username ? '' : '<div class="panel" style="margin-bottom:12px">' + noBot + '</div>') +
    '<div class="table-wrap"><table class="table"><thead><tr><th>Diler</th><th>Bot</th><th class="r">Jami kirim</th><th class="r">To\'langan</th><th class="r">Qoldiq (qarz)</th><th></th></tr></thead><tbody>' +
    (d.dealers.map(x => '<tr class="row-open" data-open="' + x.id + '" tabindex="0" title="Ochish uchun bosing"><td><b>' + esc(x.name) + '</b>' + (x.source === 'bot' ? ' <span class="badge b-neu nodot">' + icon('send', 's') + ' Botdan</span>' : '') + (x.is_new && x.source === 'bot' ? ' <span class="badge b-ok nodot">Yangi</span>' : '') + '<div class="sub muted">' + esc(x.phone) + (x.pending ? ' · <span style="color:var(--warning-strong)">' + x.pending + ' ta narx kutilmoqda</span>' : '') + '</div></td>' +
      '<td>' + (x.linked ? '<span class="badge b-ok">Ulangan</span>' : '<span class="badge b-neu">Ulanmagan</span>') + '</td>' +
      '<td class="r num">' + fmt(x.bought) + '</td><td class="r num">' + fmt(x.paid) + '</td>' +
      '<td class="r num">' + fDealerBal(x.balance) + '</td>' +
      '<td><div class="acts">' + (x.link ? '<button class="btn sm btn-link" data-link="' + x.id + '">' + icon('send', 's') + 'Havola</button>' : '') +
      '<button class="icon-btn sm flat danger" data-del="' + x.id + '" aria-label="O\'chirish">' + icon('trash', 's') + '</button></div></td></tr>'
    ).join('') || '<tr><td colspan="6"><div class="empty">' + icon('store') + 'Hali diler yo\'q</div></td></tr>') + '</tbody></table></div>';
  $('fNewDealer').onclick = async () => {
    const v = await fPrompt('Yangi diler', [{ label: 'Nomi / ismi' }, { label: 'Telefon', num: true, placeholder: '901234567' }], 'Yaratish');
    if (!v) return;
    try {
      const r = await api('/dealers', { method: 'POST', body: { name: v[0], phone: v[1] } });
      if (r.link) { await fCopy(r.link, 'Havola nusxalandi — dilerga yuboring'); }
      renderTab('dealers');
    } catch (e) { toast(e.message); }
  };
  el.onclick = async e => {
    const l = e.target.closest('[data-link]');
    if (l) return fCopy(d.dealers.find(x => x.id === +l.dataset.link).link, 'Havola nusxalandi — dilerga yuboring');
    const dl = e.target.closest('[data-del]');
    if (dl) {
      if (!(await askModal('Diler o\'chirilsinmi?', { text: 'Kirim tarixi saqlanadi.', okText: 'O\'chirish', danger: true }))) return;
      try { await api('/dealers/' + dl.dataset.del, { method: 'DELETE' }); renderTab('dealers'); } catch (err) { toast(err.message); }
      return;
    }
    // Qatorning istalgan joyi bosilsa — diler oynasi
    const o = e.target.closest('[data-open]');
    if (o) fDealerDetail(+o.dataset.open);
  };
  el.querySelectorAll('[data-open]').forEach(r => r.onkeydown = e => { if (e.key === 'Enter' && e.target === r) fDealerDetail(+r.dataset.open); });
};
// Qoldiq: musbat — biz qarzmiz, manfiy — ortiqcha to'langan (minus o'rniga so'z bilan)
function fDealerBal(b) {
  return '<b style="color:' + (b > 0 ? 'var(--danger-strong)' : b < 0 ? 'var(--success-strong)' : 'inherit') + '">' + fmt(Math.abs(b)) + '</b>' +
    (b < 0 ? '<div class="sub muted">ortiqcha to\'langan</div>' : '');
}

/* Kirimdagi har bir mahsulot: nomi, miqdori, birligi, narxi va summasi (diler ham, admin ham ko'radi) */
function fItemRow(name, qty, unit, price, total) {
  return '<div class="li-row"><div><b>' + esc(name) + '</b><div class="sub muted num">' + fq(qty) + ' ' + esc(unit) +
    (price == null ? '' : ' × ' + fmt(price) + ' so\'m') + '</div></div>' +
    (price == null ? '<span class="badge b-warn nodot">narx kutilmoqda</span>' : '<b class="num">' + fmt(total) + ' so\'m</b>') + '</div>';
}
function fReceiptBlock(r) {
  return '<div style="padding:10px 0;border-bottom:1px solid var(--border)"><div style="display:flex;justify-content:space-between;gap:10px">' +
    '<span><b>Kirim #' + r.id + '</b> · ' + r.t + '</span>' +
    (r.status === 'pricing' ? '<span class="badge b-warn nodot">narx kutilmoqda</span>' : '<b class="num">' + fmt(r.total) + ' so\'m</b>') + '</div>' +
    '<div style="padding-left:12px">' + r.items.map(i => fItemRow(i.name, i.qty, i.unit, i.unit_price, i.total)).join('') + '</div></div>';
}

/* PDF va Excel tugmalari uchun fayl belgilari */
const REP_ICON = {
  pdf: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#E5252A" d="M5 1h10l6 6v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z"/><path fill="#fff" opacity=".45" d="M15 1l6 6h-4a2 2 0 0 1-2-2z"/><text x="12" y="17.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="7.6" font-weight="700" fill="#fff">PDF</text></svg>',
  xlsx: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2" width="16" height="20" rx="2" fill="#21A366"/><path fill="#33C481" d="M15 2h6a2 2 0 0 1 2 2v5h-8z"/><path fill="#185C37" d="M7 15h16v5a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/><rect x="1" y="6" width="12" height="12" rx="1.5" fill="#107C41"/><path d="M4.5 9l5 6M9.5 9l-5 6" stroke="#fff" stroke-width="1.8"/></svg>'
};
const fqs = n => fq(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
// Jami miqdor: har xil birlik (kg, dona...) alohida qo'shiladi
function fQtySum(goods) {
  const m = {};
  goods.forEach(g => { m[g.unit] = (m[g.unit] || 0) + g.qty; });
  return Object.keys(m).map(k => fqs(m[k]) + ' ' + esc(k)).join(' + ');
}
function fDealerRanges() {
  const iso = d => d.toLocaleDateString('sv-SE');
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  return [['Hammasi', '', ''], ['Bugun', iso(now), iso(now)], ['Shu oy', iso(new Date(y, m, 1)), iso(now)],
    ['O\'tgan oy', iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))]];
}

// from/to: 'YYYY-MM-DD' yoki '' — oynadagi hamma raqam, PDF va Excel ham shu oraliq bo'yicha
async function fDealerDetail(id, from = '', to = '') {
  let d;
  try { d = await api('/dealers/' + id + '?from=' + from + '&to=' + to); } catch (e) { return toast(e.message); }
  const wait = '<span class="badge b-warn nodot">narx kutilmoqda</span>';
  const red = v => '<b style="color:var(--danger-strong)">' + v + '</b>', green = v => '<b style="color:var(--success-strong)">' + v + '</b>';
  const qty = fQtySum(d.goods), ranges = fDealerRanges();
  const goods = '<div class="table-wrap"><table class="table"><thead><tr><th>Mahsulot</th><th class="r">Jami miqdor</th><th class="r">Narxi</th><th class="r">Summasi</th><th class="r">To\'langan</th><th class="r">Qolgan qarz</th></tr></thead><tbody>' +
    (d.goods.map(g => '<tr><td><b>' + esc(g.name) + '</b></td><td class="r">' + fqs(g.qty) + ' ' + esc(g.unit) + '</td>' +
      (g.price == null ? '<td class="r" colspan="4">' + wait + '</td>'
        : '<td class="r">' + fmt(g.price) + '</td><td class="r"><b>' + fmt(g.total) + '</b></td><td class="r">' + green(fmt(g.paid)) + '</td><td class="r">' + (g.total > g.paid ? red(fmt(g.total - g.paid)) : '0') + '</td>') + '</tr>').join('')
      || '<tr><td colspan="6"><div class="empty">Kirim yo\'q</div></td></tr>') + '</tbody></table></div>';
  // Barcha amaliyotlar bitta jadvalda: yangisi tepada, har qatordan keyingi qoldiq bilan
  const ops = '<div class="table-wrap"><table class="table"><thead><tr><th>Sana</th><th>Amaliyot</th><th>Mahsulot / izoh</th><th class="r">Miqdor</th><th class="r">Narxi</th><th class="r">Olingan mahsulot</th><th class="r">Berilgan pul</th><th class="r">Qoldiq (qarz)</th></tr></thead><tbody>' +
    (d.rows.slice().reverse().map(r => {
      const pay = r.credit != null;
      return '<tr><td style="white-space:nowrap">' + r.t + '</td><td>' + (pay ? '<span class="badge b-ok nodot">Pul berildi</span>' + (PAY_UZ[r.method] ? '<div class="sub"><b>' + PAY_UZ[r.method] + '</b></div>' : '') : '<span class="badge b-info nodot">' + esc(r.doc) + '</span>') +
        (r.by ? '<div class="sub muted">' + esc(r.by) + '</div>' : '') + '</td>' +
        '<td>' + (pay ? esc(r.name || '—') : '<b>' + esc(r.name) + '</b>') + (r.note ? '<div class="sub muted">' + esc(r.note) + '</div>' : '') + '</td>' +
        '<td class="r">' + (pay ? '—' : fqs(r.qty) + ' ' + esc(r.unit)) + '</td><td class="r">' + (pay ? '—' : r.price == null ? wait : fmt(r.price)) + '</td>' +
        '<td class="r">' + (r.debit == null ? '—' : red('+ ' + fmt(r.debit))) + '</td><td class="r">' + (pay ? green('− ' + fmt(r.credit)) : '—') + '</td>' +
        '<td class="r">' + fDealerBal(r.balance) + '</td></tr>';
    }).join('') || '<tr><td colspan="8"><div class="empty">' + (from || to ? 'Bu sanalarda amaliyot yo\'q' : 'Hali amaliyot yo\'q') + '</div></td></tr>') +
    (d.opening ? '<tr><td colspan="7"><b>' + from + ' dan oldingi qoldiq</b></td><td class="r">' + fDealerBal(d.opening) + '</td></tr>' : '') + '</tbody>' +
    (d.rows.length ? '<tfoot><tr><td colspan="3">Jami</td><td class="r">' + (qty || '—') + '</td><td></td><td class="r">' + fmt(d.bought) + '</td><td class="r">' + fmt(d.paid) + '</td><td class="r">' + fDealerBal(d.balance) + '</td></tr></tfoot>' : '') + '</table></div>';
  openModal('<h3>' + icon('store') + esc(d.dealer.name) + '</h3>' +
    '<div class="dl-bar"><div class="dl-grp"><button class="btn" id="dPay">' + icon('cash', 's') + 'To\'lov qilish</button>' +
    (d.dealer.link ? '<button class="btn btn-link" id="dLink">' + icon('send', 's') + 'Bot havolasi</button>' : '') + '</div>' +
    '<div class="dl-grp"><span class="muted sm">Oldi-berdi hisoboti:</span>' +
    ['pdf', 'xlsx'].map(f => '<button class="btn ghost" data-rep="' + f + '">' + REP_ICON[f] + (f === 'pdf' ? 'PDF' : 'Excel') + '</button>').join('') + '</div></div>' +
    '<div class="dl-bar dl-filter"><div class="dl-grp">' + ranges.map((r, i) => '<button class="btn sm ' + (r[1] === from && r[2] === to ? '' : 'ghost') + '" data-range="' + i + '">' + esc(r[0]) + '</button>').join('') + '</div>' +
    '<div class="dl-grp"><input class="inp" type="date" id="dFrom" aria-label="Qaysi sanadan" value="' + from + '"><span class="muted">—</span>' +
    '<input class="inp" type="date" id="dTo" aria-label="Qaysi sanagacha" value="' + to + '"><button class="btn soft" id="dShow">Ko\'rsatish</button></div></div>' +
    '<div class="stat-cards"><div class="scard"><div class="sc-l">Jami kirim</div><div class="sc-v num">' + fmt(d.bought) + '</div><div class="sub muted num">Miqdori: <b>' + (qty || '0') + '</b></div></div>' +
    '<div class="scard"><div class="sc-l">To\'langan</div><div class="sc-v num" style="color:var(--success-strong)">' + fmt(d.paid) + '</div></div>' +
    '<div class="scard"><div class="sc-l">' + (d.balance < 0 ? 'Ortiqcha to\'langan' : 'Qoldiq (qarz)') + '</div><div class="sc-v num" style="color:' + (d.balance > 0 ? 'var(--danger-strong)' : d.balance < 0 ? 'var(--success-strong)' : 'inherit') + '">' + fmt(Math.abs(d.balance)) + '</div>' +
    (to ? '<div class="sub muted">' + to + ' holatiga</div>' : '') + '</div></div>' +
    '<div class="p-title" style="margin:14px 0 8px">Mahsulotlar bo\'yicha</div>' + goods +
    '<div class="p-title" style="margin:18px 0 8px">Barcha oldi-berdilar</div>' + ops +
    '<div class="modal-btns"><button class="btn ghost" id="dClose">Yopish</button></div>', true);
  document.querySelector('#modalRoot .modal').classList.add('pf-modal'); // keng oyna — jadval sig'ishi uchun
  document.querySelectorAll('[data-range]').forEach(b => b.onclick = () => { const r = ranges[+b.dataset.range]; fDealerDetail(id, r[1], r[2]); });
  // Qo'lda kiritilgan sanalar; noto'g'ri oraliq bo'lsa null
  const picked = () => {
    const a = $('dFrom').value, b = $('dTo').value;
    if (a && b && a > b) { toast('Boshlanish sanasi tugash sanasidan keyin bo\'lib qoldi'); return null; }
    return [a, b];
  };
  $('dShow').onclick = () => { const r = picked(); if (r) fDealerDetail(id, r[0], r[1]); };
  document.querySelectorAll('[data-rep]').forEach(b => b.onclick = () => {
    const r = picked(), ext = b.dataset.rep;
    if (!r) return;
    const file = 'diler-' + d.dealer.name.trim().replace(/\s+/g, '-') + '_' + (r[0] || 'boshidan') + '_' + (r[1] || fDealerRanges()[1][1]) + '.' + ext;
    downloadFile('/dealers/' + id + '/report.' + ext + '?from=' + r[0] + '&to=' + r[1], file);
  });
  $('dClose').onclick = () => { closeModal(); if (ADMIN_TAB === 'dealers') renderTab('dealers'); };
  if ($('dLink')) $('dLink').onclick = () => fCopy(d.dealer.link, 'Havola nusxalandi');
  $('dPay').onclick = async () => {
    const v = await fPrompt('Dilerga to\'lov', [{ label: 'Summa (so\'m)', num: true },
      { label: 'To\'lov turi', type: 'select', value: 'naqd', options: [['naqd', 'Naqd'], ['karta', 'Karta'], ['otkazma', 'Pul o\'tkazma (perechisleniye)']] }, { label: 'Izoh (ixtiyoriy)' }], 'To\'lash');
    if (!v) return fDealerDetail(id, from, to);
    try {
      const r = await api('/dealers/' + id + '/payments', { method: 'POST', body: { amount: fnum(v[0]), method: v[1], note: v[2] } });
      toast(r.notified ? 'To\'lov yozildi, dilerga xabar yuborildi' : 'To\'lov yozildi. Diler botga ulanmagan — xabar bormadi', true);
    }
    catch (e) { toast(e.message); }
    fDealerDetail(id, from, to);
  };
}

/* ==========================================================
   MAHSULOT YARATISH (retsept + tannarx)
   ========================================================== */
FTABS.make = async function (el) {
  const d = await api('/make');
  el.innerHTML = pageHead('Mahsulot yaratish', 'Xomashyodan mahsulot tarkibini tuzing — tannarx xomashyo narxidan avtomatik chiqadi',
    '<button class="btn" id="fNewProd">' + icon('plus', 's') + 'Mahsulot yaratish</button>') +
    (d.products.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>Mahsulot</th><th>Tarkibi</th><th class="r">Tannarx</th><th class="r">Sotuv narxi</th><th class="r">Foyda</th><th></th></tr></thead><tbody>' +
      d.products.map(p => '<tr><td><b>' + esc(p.name) + '</b></td>' +
        '<td class="muted sm">' + (p.has_recipe ? p.items.map(i => esc(i.name) + ' ' + fq(i.qty) + ' ' + esc(i.unit)).join(', ') : '<span class="badge b-warn nodot">retsept yo\'q</span>') + '</td>' +
        '<td class="r num">' + (p.has_recipe ? '<b>' + fmt(p.full_cost) + '</b>' + '<div class="sub muted">xomashyo ' + fmt(p.cost) + (p.extra_cost ? ' + xarajat ' + fmt(p.extra_cost) : '') + ' + chiqim ' + fmt(p.overhead) + '</div>' + (p.missing_price ? ' <span title="Ba\'zi xomashyo narxi kiritilmagan" style="color:var(--warning-strong)">⚠</span>' : '') : '—') + '</td>' +
        '<td class="r num">' + fmt(p.sell_uzs) + '</td>' +
        '<td class="r num">' + (p.has_recipe ? '<b style="color:' + (p.profit >= 0 ? 'var(--success-strong)' : 'var(--danger-strong)') + '">' + fmt(p.profit) + '</b><div class="sub muted">' + p.margin + '%</div>' : '—') + '</td>' +
        '<td><button class="icon-btn sm flat" data-edit="' + p.id + '" aria-label="Tahrirlash">' + icon('edit', 's') + '</button></td></tr>').join('') +
      '</tbody></table></div>' : '<div class="empty">' + icon('sparkle') + 'Hali mahsulot yo\'q. «Mahsulot yaratish» tugmasini bosing.</div>');
  $('fNewProd').onclick = () => fProductForm(null);
  el.onclick = e => { const b = e.target.closest('[data-edit]'); if (b) fProductForm(d.products.find(p => p.id === +b.dataset.edit)); };
};

// Xomashyo asosiy birligi -> retseptda tanlash mumkin birliklar (serverdagi UNIT_FACTOR bilan bir xil)
const UNIT_OPTS = { kg: [['kg', 1], ['gramm', 0.001]], gramm: [['gramm', 1], ['kg', 1000]], litr: [['litr', 1], ['ml', 0.001]], ml: [['ml', 1], ['litr', 1000]] };
const fUnitOpts = base => (UNIT_OPTS[base] || [[base, 1]]).map(u => u[0]);
const fUnitFactor = (base, u) => { const f = (UNIT_OPTS[base] || [[base, 1]]).find(x => x[0] === u); return f ? f[1] : 1; };

// Mahsulotlar bo'limidan: yangi (id yo'q) yoki mavjudini retsepti bilan ochadi
async function fProductOpen(id) {
  if (!id) return fProductForm(null);
  try { const d = await api('/make'); fProductForm(d.products.find(x => x.id === +id) || null); } catch (e) { toast(e.message); }
}

async function fProductForm(p) {
  let mats;
  try { mats = (await api('/materials')).materials; } catch (e) { return toast(e.message); }
  let ohPct = 0;
  try { ohPct = (await api('/expenses')).rate.pct || 0; } catch (e) { /* chiqim ulushi yo'q */ }
  const st = { id: p ? p.id : null, image: null, unit: p && p.unit ? p.unit : 'dona', currency: p && p.currency ? p.currency : 'UZS',
    rows: p && p.items.length ? p.items.map(i => ({ material_id: String(i.material_id), qty: String(i.qty_input), unit: i.unit_input, loss: i.loss_pct ? String(i.loss_pct) : '' })) : [{ material_id: '', qty: '', unit: '', loss: '' }],
    // Qo'shimcha xarajatlar (elektr, transport...): bir partiya uchun summa
    ex: p && p.extras ? p.extras.map(x => ({ category: x.category, amount: String(x.amount) })) : [] };
  const exSum = () => st.ex.reduce((a, x) => a + fnum(x.amount), 0);
  const mat = id => mats.find(x => x.id === +id);
  // Qator narxi: butun partiya uchun, poterya hisobga olingan holda
  const lineCost = r => { const m = mat(r.material_id); return m && m.price_uzs != null ? fnum(r.qty) * fUnitFactor(m.unit, r.unit) * (1 + fnum(r.loss) / 100) * m.price_uzs : 0; };
  const batchCost = () => st.rows.reduce((a, r) => a + lineCost(r), 0);
  const missing = () => st.rows.some(r => { const m = mat(r.material_id); return m && m.price_uzs == null; });
  const outQty = () => Math.max(fnum($('pfOut').value), 0) || 1;

  // Faqat summalarni yangilaydi — oyna qayta chizilmaydi
  const sellUzs = () => st.currency === 'USD' ? fnum($('pfPrice').value) * (USD_RATE || 0) : fnum($('pfPrice').value);
  const calc = () => {
    const out = outQty(), b = Math.round(batchCost()), one = Math.round(b / out), s = Math.round(sellUzs());
    $('pfBatch').textContent = fmt(b);
    const oh = Math.round(one * ohPct / 100), ex = Math.round(exSum() / out), full = one + ex + oh;
    $('pfCost').textContent = fmt(full);
    const ln = (a, b) => '<div class="pf-ln"><span>' + a + '</span><span class="num">' + b + '</span></div>';
    const un0 = st.unit;
    // Partiya xomashyosi: qaysi xomashyodan qancha
    const matLines = st.rows.map(r => { const m = mat(r.material_id); return m && fnum(r.qty) > 0 ? ln(esc(m.name) + ' ' + fq(fnum(r.qty)) + ' ' + esc(r.unit || m.unit) + (fnum(r.loss) ? ' (+' + fnum(r.loss) + '%)' : ''), m.price_uzs == null ? 'narx yo\'q' : fmt(Math.round(lineCost(r)))) : ''; }).join('');
    $('pfOutTxt').innerHTML = matLines || '<div class="pf-ln"><span>xomashyo tanlanmagan</span></div>';
    // Tannarx: xomashyo + xarajat + chiqim ulushi (1 dona uchun)
    const exLines = st.ex.filter(x => fnum(x.amount) > 0).map(x => ln(esc(x.category) + ' ' + fmt(fnum(x.amount)) + ' ÷ ' + fq(out), fmt(Math.round(fnum(x.amount) / out)))).join('');
    $('pfCostSub').innerHTML = ln('xomashyo ' + fmt(b) + ' ÷ ' + fq(out) + ' ' + esc(un0), fmt(one)) + exLines + (ohPct ? ln('chiqim ulushi ' + String(ohPct).replace('.', ',') + '%', fmt(oh)) : '');
    $('pfProfitSub').innerHTML = ln('sotuv narxi', fmt(s)) + ln('− tannarx', fmt(full));
    $('pfProfit').textContent = fmt(s - full);
    $('pfProfit').style.color = s - full >= 0 ? 'var(--success-strong)' : 'var(--danger-strong)';
    $('pfWarn').hidden = !missing();
    const un = st.unit;
    $('pfLblPrice').textContent = 'Sotuv narxi (1 ' + un + ')'; $('pfLblCost').textContent = 'Tannarx (1 ' + un + ')'; $('pfLblProfit').textContent = 'Foyda (1 ' + un + ')';
    st.rows.forEach((r, i) => {
      const m = mat(r.material_id), el = $('pfLine' + i); if (!el) return;
      el.innerHTML = m ? (m.price_uzs == null ? '<span style="color:var(--warning-strong)">narx yo\'q</span>' : fmt(Math.round(lineCost(r)))) : '';
    });
  };
  const unitSel = (r, i) => {
    const m = mat(r.material_id);
    if (!m) return '<select class="inp" disabled style="width:80px"><option>—</option></select>';
    const opts = fUnitOpts(m.unit);
    if (!opts.includes(r.unit)) r.unit = m.unit;
    return '<select class="inp" data-u="' + i + '" style="width:80px">' + opts.map(u => opt(u, u, r.unit)).join('') + '</select>';
  };
  const rowsHtml = () => st.rows.map((r, i) =>
    '<div class="pf-row"><select class="inp" data-m="' + i + '" style="flex:1 1 140px;min-width:0"><option value="">Xomashyo…</option>' +
    mats.map(x => opt(x.id, x.name, r.material_id)).join('') + '</select>' +
    '<input class="inp" data-q="' + i + '" inputmode="decimal" placeholder="Miqdor" value="' + esc(r.qty) + '" style="flex:0 0 84px;min-width:0">' +
    unitSel(r, i) +
    '<input class="inp" data-l="' + i + '" inputmode="decimal" placeholder="Poterya %" title="Poterya — xomashyoning shuncha foizi yo\'qoladi (to\'kiladi, kuyadi); shuncha ko\'proq sarflanadi" value="' + esc(r.loss) + '" style="flex:0 0 104px;min-width:0">' +
    '<span class="num sm" id="pfLine' + i + '" style="width:76px;text-align:right"></span>' +
    (st.rows.length > 1 ? '<button class="icon-btn sm flat danger" data-rm="' + i + '" aria-label="Olib tashlash">' + icon('x', 's') + '</button>' : '<span style="width:34px"></span>') + '</div>').join('');
  const drawRows = () => { $('pfRows').innerHTML = rowsHtml(); calc(); };
  const exHtml = () => st.ex.map((x, i) =>
    '<div class="pf-row"><select class="inp" data-xc="' + i + '" style="flex:1 1 120px;min-width:0">' + EXP_CATS.map(c => opt(c, c, x.category)).join('') + '</select>' +
    '<input class="inp" data-xa="' + i + '" inputmode="numeric" placeholder="Summa, so\'m" value="' + esc(x.amount) + '" style="flex:1 1 120px;min-width:0">' +
    '<button class="icon-btn sm flat danger" data-xrm="' + i + '" aria-label="Olib tashlash">' + icon('x', 's') + '</button></div>').join('');
  const drawEx = () => { $('pfEx').innerHTML = exHtml(); calc(); };

  openModal('<h3 style="margin-bottom:10px">' + icon('sparkle') + (st.id ? 'Mahsulotni tahrirlash' : 'Mahsulot yaratish') + '</h3>' +
    '<div style="display:flex;gap:10px;align-items:flex-end"><label class="auth-lbl" style="flex:1;margin:0">Nomi<input class="inp" id="pfName" value="' + esc(p ? p.name : '') + '" placeholder="Masalan: Pechenye"></label>' +
    '<button class="btn ghost" type="button" id="pfImgBtn" title="Rasm qo\'shish (ixtiyoriy)" style="width:44px;height:44px;margin:0;cursor:pointer;flex:none;padding:0">' + (p && p.has_image ? '<img alt="" src="/api/products/' + p.id + '/image">' : icon('upload', 's')) + '</button>' +
    '<input type="file" id="pfImgFile" accept="image/png,image/jpeg,image/webp" hidden></div>' +
    '<div class="pf-cols"><div class="pf-col">' +
    '<div class="p-title" style="margin:12px 0 6px;font-size:14px">Xomashyo <span class="muted sm" style="font-weight:400">(1 partiya)</span></div>' +
    '<div id="pfRows" style="display:flex;flex-direction:column;gap:6px"></div>' +
    '<button class="btn ghost sm" id="pfAdd" style="margin-top:6px">' + icon('plus', 's') + 'Xomashyo</button>' +
    '</div><div class="pf-col">' +
    '<div class="p-title" style="margin:12px 0 6px;font-size:14px">Xarajatlar <span class="muted sm" style="font-weight:400">(elektr, ishchi kuchi, transport...)</span></div>' +
    '<div id="pfEx" style="display:flex;flex-direction:column;gap:6px"></div>' +
    '<button class="btn ghost sm" id="pfExAdd" style="margin-top:6px">' + icon('plus', 's') + 'Xarajat</button>' +
    '</div></div>' +
    '<div id="pfWarn" class="muted sm" style="color:var(--warning-strong);margin-top:6px" hidden>⚠ Ba\'zi xomashyo narxi yo\'q — tannarx to\'liq emas</div>' +
    '<div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap">' +
    '<label class="auth-lbl" style="flex:1;min-width:180px;margin:0">Partiyadan chiqadi<span style="display:flex;gap:6px"><input class="inp" id="pfOut" inputmode="decimal" value="' + esc(p ? p.output_qty : 1) + '" placeholder="40" style="flex:1;min-width:0">' +
    '<select class="inp" id="pfUnit" style="width:90px">' + PROD_UNITS.map(u => opt(u, u, st.unit)).join('') + '</select></span></label>' +
    '<label class="auth-lbl" style="flex:1;min-width:180px;margin:0"><span id="pfLblPrice">Sotuv narxi (1 dona)</span><span style="display:flex;gap:6px"><input class="inp" id="pfPrice" inputmode="decimal" value="' + esc(p ? p.price : '') + '" placeholder="30000" style="flex:1;min-width:0">' +
    '<select class="inp" id="pfCur" style="width:78px"><option value="UZS"' + (st.currency === 'UZS' ? ' selected' : '') + '>so\'m</option><option value="USD"' + (st.currency === 'USD' ? ' selected' : '') + '>USD</option></select></span></label></div>' +
    '<div class="pf-sum" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px;align-items:start">' +
    '<div class="scard" style="padding:10px 12px"><div class="sc-l">Partiya xomashyosi</div><div class="sc-v num" id="pfBatch" style="font-size:18px">0</div><div class="sc-s" id="pfOutTxt"></div></div>' +
    '<div class="scard" style="padding:10px 12px"><div class="sc-l" id="pfLblCost">Tannarx (1 dona)</div><div class="sc-v num" id="pfCost" style="font-size:18px">0</div><div class="sc-s" id="pfCostSub"></div></div>' +
    '<div class="scard" style="padding:10px 12px"><div class="sc-l" id="pfLblProfit">Foyda (1 dona)</div><div class="sc-v num" id="pfProfit" style="font-size:18px">0</div><div class="sc-s" id="pfProfitSub"></div></div></div>' +
    '<div class="modal-btns"><button class="btn ghost" id="pfNo">Bekor qilish</button><button class="btn" id="pfYes">Saqlash</button></div>', true);
  { const md = document.querySelector('#modalRoot .modal'); if (md) md.classList.add('pf-modal'); }
  drawRows(); drawEx();

  $('pfNo').onclick = closeModal;
  $('pfExAdd').onclick = () => { st.ex.push({ category: 'Elektr', amount: '' }); drawEx(); };
  $('pfEx').onchange = e => { if (e.target.dataset.xc !== undefined) st.ex[+e.target.dataset.xc].category = e.target.value; };
  $('pfEx').oninput = e => { if (e.target.dataset.xa !== undefined) { st.ex[+e.target.dataset.xa].amount = e.target.value; calc(); } };
  $('pfEx').onclick = e => { const b = e.target.closest('[data-xrm]'); if (b) { st.ex.splice(+b.dataset.xrm, 1); drawEx(); } };
  $('pfAdd').onclick = () => { st.rows.push({ material_id: '', qty: '', unit: '', loss: '' }); drawRows(); const q = $('pfRows').querySelector('[data-m="' + (st.rows.length - 1) + '"]'); if (q) q.focus(); };
  $('pfPrice').oninput = calc; $('pfOut').oninput = calc;
  $('pfUnit').onchange = () => { st.unit = $('pfUnit').value; calc(); };
  $('pfCur').onchange = () => { st.currency = $('pfCur').value; calc(); };
  $('pfImgBtn').onclick = () => $('pfImgFile').click();
  $('pfImgFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { st.image = await imageToDataUrl(f, { max: 600, jpeg: true }); $('pfImgBtn').innerHTML = '<img alt="" src="' + st.image + '">'; } catch (err) { toast(err.message); }
  };
  $('pfRows').onchange = e => {
    const t = e.target;
    if (t.dataset.m !== undefined) { const r = st.rows[+t.dataset.m]; r.material_id = t.value; const m = mat(t.value); r.unit = m ? m.unit : ''; drawRows(); }
    else if (t.dataset.u !== undefined) { st.rows[+t.dataset.u].unit = t.value; calc(); }
  };
  $('pfRows').oninput = e => {
    const t = e.target;
    if (t.dataset.q !== undefined) { st.rows[+t.dataset.q].qty = t.value; calc(); }
    else if (t.dataset.l !== undefined) { st.rows[+t.dataset.l].loss = t.value; calc(); }
  };
  $('pfRows').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { st.rows.splice(+b.dataset.rm, 1); drawRows(); } };
  $('pfYes').onclick = async () => {
    const items = st.rows.filter(r => r.material_id).map(r => ({ material_id: +r.material_id, qty: fnum(r.qty), unit: r.unit, loss_pct: fnum(r.loss) }));
    try {
      await api('/make', { method: 'POST', body: { id: st.id, name: $('pfName').value, price: fnum($('pfPrice').value), currency: st.currency, unit: st.unit, output_qty: outQty(), items, extras: st.ex.map(x => ({ category: x.category, amount: fnum(x.amount) })), image: st.image || undefined, image_mime: st.image ? 'image/jpeg' : undefined } });
      closeModal(); toast('Mahsulot saqlandi', true); renderTab(ADMIN_TAB);
    } catch (e) { toast(e.message); }
  };
  setTimeout(() => { const n = $('pfName'); if (n && !n.value) n.focus(); }, 50);
}

/* ==========================================================
   OMBORCHILAR
   ========================================================== */
FTABS.staff = async function (el) {
  const d = await api('/staff');
  el.innerHTML = pageHead('Omborchi va moliyachilar', 'Omborchi va moliyachi xomashyo kirimini yozadi va mahsulot tayyorlaydi (narxni ko\'rmaydi). Ikkalasi ham oylik oladi',
    '<button class="btn" id="fNewStaff">' + icon('plus', 's') + 'Xodim qo\'shish</button>') +
    '<div class="table-wrap"><table class="table"><thead><tr><th>Ism</th><th>Roli</th><th>Login</th><th>Holati</th><th></th></tr></thead><tbody>' +
    (d.staff.map(s => '<tr><td><b>' + esc(s.name) + '</b></td><td>' + (s.role === 'finance' ? '<span class="badge b-info nodot">Moliyachi</span>' : '<span class="badge b-neu nodot">Omborchi</span>') + '</td><td>' + esc(s.username) + '</td>' +
      '<td>' + (s.is_active ? '<span class="badge b-ok">Faol</span>' : '<span class="badge b-neu">O\'chirilgan</span>') + '</td>' +
      '<td><div class="acts">' + (s.seller_id ? '<button class="btn sm" data-emp="' + s.seller_id + '">' + icon('wallet', 's') + 'Maosh / havola</button>' : '') + '<button class="btn ghost sm" data-pw="' + s.id + '">' + icon('key', 's') + 'Parol</button>' +
      '<button class="btn ghost sm" data-tg="' + s.id + '" data-on="' + (s.is_active ? 1 : 0) + '">' + (s.is_active ? 'O\'chirish' : 'Yoqish') + '</button>' +
      '<button class="icon-btn sm flat danger" data-del="' + s.id + '" aria-label="O\'chirish">' + icon('trash', 's') + '</button></div></td></tr>').join('')
      || '<tr><td colspan="5"><div class="empty">' + icon('key') + 'Xodim yo\'q</div></td></tr>') + '</tbody></table></div>';
  $('fNewStaff').onclick = async () => {
    const v = await fPrompt('Yangi xodim', [{ label: 'Roli', type: 'select', options: [['finance', 'Moliyachi — xomashyo/mahsulot kirimi'], ['warehouse', 'Omborchi — xomashyo kirimi']], value: 'finance' }, { label: 'Ism' }, { label: 'Login (lotin harflarda)', placeholder: 'moliya1' }, { label: 'Parol (kamida 6 belgi)', type: 'text' }, { label: 'Oylik maosh, so\'m (ixtiyoriy)', placeholder: '0' }], 'Yaratish');
    if (!v) return;
    try { await api('/staff', { method: 'POST', body: { role: v[0], name: v[1], username: v[2], password: v[3], salary_amount: parseFloat(String(v[4] || '').replace(/\s/g, '')) || 0 } }); toast('Xodim yaratildi', true); renderTab('sellers'); }
    catch (e) { toast(e.message); }
  };
  el.onclick = async e => {
    const em = e.target.closest('[data-emp]');
    if (em) return openEmployeeLedger(+em.dataset.emp, () => {});
    const pw = e.target.closest('[data-pw]');
    if (pw) {
      const v = await fPrompt('Yangi parol', [{ label: 'Parol (kamida 6 belgi)' }]);
      if (!v) return;
      try { await api('/staff/' + pw.dataset.pw, { method: 'PATCH', body: { password: v[0] } }); toast('Parol o\'zgartirildi', true); } catch (err) { toast(err.message); }
    }
    const tg = e.target.closest('[data-tg]');
    if (tg) { try { await api('/staff/' + tg.dataset.tg, { method: 'PATCH', body: { is_active: tg.dataset.on !== '1' } }); renderTab('sellers'); } catch (err) { toast(err.message); } }
    const dl = e.target.closest('[data-del]');
    if (dl && await askModal('Xodim o\'chirilsinmi?', { okText: 'O\'chirish', danger: true })) {
      try { await api('/staff/' + dl.dataset.del, { method: 'DELETE' }); renderTab('sellers'); } catch (err) { toast(err.message); }
    }
  };
};

/* ==========================================================
   DAVOMAT VA OYLIK
   ========================================================== */
let F_ATT_DATE = '';
let F_ATT_MONTH = '';
FTABS.attendance = async function (el) {
  F_ATT_DATE = F_ATT_DATE || todayStr();
  F_ATT_MONTH = F_ATT_MONTH || monthNow();
  const [qr, day, mon, ps] = await Promise.all([
    api('/attendance/qr'), api('/attendance/day?date=' + F_ATT_DATE), api('/attendance/month?month=' + F_ATT_MONTH), api('/payroll-settings')]);
  const stTxt = { in: '<span class="badge b-ok">Ishda</span>', left: '<span class="badge b-neu">Ketdi</span>', absent: '<span class="badge b-warn">Kelmadi</span>' };
  el.innerHTML = pageHead('Davomat va oylik', 'Xodimlar ish joyidagi QR kodni botda skanerlab keldi-ketdisini belgilaydi') +
    '<div class="panel" style="margin-bottom:14px"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('clock') + '</span><div><div class="p-title">Davomat QR kodlari</div>' +
    '<div class="p-sub">Ikkita alohida QR: «Kirish» va «Chiqish». PDF qilib yuklab oling, chop etib ish joyiga yopishtiring. Xodim telefon kamerasi bilan skanerlaydi, PIN kodini kiritadi — davomat belgilanadi</div></div></div>' +
    (qr.url ? '<button class="btn ghost" id="qrRot">' + icon('refresh', 's') + 'QR larni yangilash</button>' : '') + '</div>' +
    (qr.url ? '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">' +
      [['in', 'KIRISH', 'Ishga keldim', '#16A34A'], ['out', 'CHIQISH', 'Ishdan ketdim', '#DC2626']].map(k =>
        '<div style="border:2px solid ' + k[3] + ';border-radius:14px;padding:14px;text-align:center">' +
        '<div style="background:' + k[3] + ';color:#fff;border-radius:10px;padding:8px;margin-bottom:10px"><b style="font-size:20px;letter-spacing:.04em">' + k[1] + '</b><div class="sm" style="opacity:.9">' + k[2] + '</div></div>' +
        '<div class="qr-box" style="width:190px;height:190px;margin:0 auto;background:#fff;border-radius:12px;padding:6px">' + qr[k[0]].svg + '</div>' +
        '<div class="acts" style="justify-content:center;margin-top:12px"><button class="btn" data-qrpdf="' + k[0] + '">' + icon('file', 's') + 'PDF yuklab olish</button>' +
        '<button class="btn ghost" data-qrcopy="' + k[0] + '">' + icon('send', 's') + 'Havola</button></div></div>').join('') +
      '</div>' + (qr.local ? '<div class="ld-alert" style="margin:12px 0 0">' + icon('alert', 's') + '<span><b>Diqqat:</b> QR hozir kompyuter manziliga (localhost) bog\'langan — telefon ochmaydi. Sayt internetga joylangach (<code>APP_URL</code> yozilgach) PDF ni qayta yuklab oling.</span></div>' : '') + '<div class="muted sm" style="margin-top:10px">Xodim QR ni telefon kamerasi bilan skanerlab PIN kodini kiritadi (Telegram shart emas). Telegram botdagi «Davomat» tugmasi orqali ham skanerlash mumkin. «Yangilash» eski QR larni o\'chiradi — yangilarini qayta chop etishingiz kerak.</div>' : noBot) + '</div>' +
    '<div class="panel" style="margin-bottom:14px"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('users') + '</span><div class="p-title">Kunlik davomat</div></div>' +
    '<input type="date" class="inp" id="attDate" value="' + day.date + '" style="width:auto"></div>' +
    '<table class="table"><thead><tr><th>Xodim</th><th>Bot</th><th>Holati</th><th>Keldi → Ketdi</th><th class="r">Soat</th><th></th></tr></thead><tbody>' +
    (day.employees.map(e => '<tr><td><b>' + esc(e.name) + '</b></td>' +
      '<td>' + (e.linked ? '<span class="badge b-ok nodot">Ulangan</span>' : (e.link ? '<button class="btn ghost sm" data-elink="' + e.id + '">' + icon('send', 's') + 'Havola</button>' : '<span class="badge b-neu nodot">Ulanmagan</span>')) + '</td>' +
      '<td>' + stTxt[e.status] + '</td>' +
      '<td class="num">' + (e.records.map(r => r.i + ' → ' + (r.o || '…') + ' <button class="icon-btn sm flat danger" data-delatt="' + r.id + '" aria-label="O\'chirish">' + icon('x', 's') + '</button>').join('<br>') || '—') + '</td>' +
      '<td class="r num">' + (e.hours ? e.hours.toFixed(1) : '—') + '</td>' +
      '<td><button class="btn ghost sm" data-manual="' + e.id + '">' + icon('plus', 's') + 'Qo\'lda</button></td></tr>').join('')
      || '<tr><td colspan="6"><div class="empty">' + icon('user') + 'Xodim yo\'q. «Xodimlar» bo\'limida xodim yarating.</div></td></tr>') + '</tbody></table></div>' +

    '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('wallet') + '</span><div><div class="p-title">Oylik hisobi (davomatdan)</div>' +
    '<div class="p-sub">Oylik ÷ ' + mon.days_per_month + ' kun × ishlangan kun ulushi (kuniga ' + mon.hours_per_day + ' soat = 1 kun)</div></div></div>' +
    '<div class="acts"><input type="month" class="inp" id="attMonth" value="' + mon.month + '" style="width:auto"><button class="btn ghost sm" id="payCfg">' + icon('settings', 's') + 'Ish vaqti</button></div></div>' +
    '<table class="table"><thead><tr><th>Xodim</th><th class="r">Oylik maosh</th><th class="r">Ishlagan kun</th><th class="r">Hisoblandi</th><th class="r">Yozilgan</th><th></th></tr></thead><tbody>' +
    (mon.employees.map(e => '<tr><td><b>' + esc(e.name) + '</b></td><td class="r num">' + fmt(e.monthly_uzs) + '</td>' +
      '<td class="r num">' + e.worked_days + ' <span class="muted">(' + e.units + ')</span></td>' +
      '<td class="r num"><b>' + fmt(e.accrued_uzs) + '</b></td><td class="r num">' + fmt(e.written_uzs) + '</td>' +
      '<td><div class="acts"><button class="btn ghost sm" data-detail="' + e.id + '">Kunlar</button>' +
      '<button class="btn sm" data-accrue="' + e.id + '"' + (e.diff_uzs === 0 ? ' disabled' : '') + '>' + (e.diff_uzs === 0 ? 'Yozilgan' : 'Oylikka yozish') + '</button></div></td></tr>').join('')
      || '<tr><td colspan="6"><div class="empty">Xodim yo\'q</div></td></tr>') + '</tbody></table></div>';

  if (qr.url) {
    document.querySelectorAll('[data-qrpdf]').forEach(b => b.onclick = () =>
      downloadFile('/attendance/qr.pdf?type=' + b.dataset.qrpdf, 'davomat-qr-' + (b.dataset.qrpdf === 'in' ? 'kirish' : 'chiqish') + '.pdf'));
    document.querySelectorAll('[data-qrcopy]').forEach(b => b.onclick = () => fCopy(qr[b.dataset.qrcopy].url, 'Havola nusxalandi'));    $('qrRot').onclick = async () => {
      if (!await askModal('QR kod yangilansinmi?', { text: 'Eski QR ishlamay qoladi — yangisini qayta chop etishingiz kerak.', okText: 'Yangilash' })) return;
      await api('/attendance/qr/rotate', { method: 'POST' }); renderTab('sellers');
    };
  }
  $('attDate').onchange = e => { F_ATT_DATE = e.target.value || todayStr(); renderTab('sellers'); };
  $('attMonth').onchange = e => { F_ATT_MONTH = e.target.value || monthNow(); renderTab('sellers'); };
  $('payCfg').onclick = async () => {
    const v = await fPrompt('Ish vaqti sozlamasi', [{ label: 'Kuniga necha soat = 1 ish kuni', num: true, value: ps.work_hours_per_day }, { label: 'Oyiga necha ish kuni', num: true, value: ps.work_days_per_month }]);
    if (!v) return;
    try { await api('/payroll-settings', { method: 'PUT', body: { work_hours_per_day: fnum(v[0]), work_days_per_month: fnum(v[1]) } }); toast('Saqlandi', true); renderTab('sellers'); } catch (e) { toast(e.message); }
  };
  el.onclick = async e => {
    const el1 = e.target.closest('[data-elink]');
    if (el1) return fCopy(day.employees.find(x => x.id === +el1.dataset.elink).link, 'Xodim havolasi nusxalandi — xodimga yuboring');
    const da = e.target.closest('[data-delatt]');
    if (da && await askModal('Davomat yozuvi o\'chirilsinmi?', { okText: 'O\'chirish', danger: true })) { await api('/attendance/' + da.dataset.delatt, { method: 'DELETE' }); return renderTab('sellers'); }
    const mn = e.target.closest('[data-manual]');
    if (mn) {
      const v = await fPrompt('Davomatni qo\'lda kiritish (' + day.date + ')', [{ label: 'Keldi (SS:DD)', placeholder: '09:00', value: '09:00' }, { label: 'Ketdi (SS:DD, ixtiyoriy)', placeholder: '18:00' }]);
      if (!v) return;
      try { await api('/attendance/manual', { method: 'POST', body: { seller_id: +mn.dataset.manual, date: day.date, check_in: v[0], check_out: v[1] } }); renderTab('sellers'); } catch (err) { toast(err.message); }
    }
    const ac = e.target.closest('[data-accrue]');
    if (ac) {
      try { const r = await api('/attendance/accrue', { method: 'POST', body: { seller_id: +ac.dataset.accrue, month: mon.month } }); toast(fmt(r.added) + ' so\'m oylik yozildi', true); renderTab('sellers'); } catch (err) { toast(err.message); }
    }
    const dt = e.target.closest('[data-detail]');
    if (dt) {
      const a = await api('/attendance/employee/' + dt.dataset.detail + '?month=' + mon.month);
      const emp = mon.employees.find(x => x.id === +dt.dataset.detail);
      openModal('<h3>' + esc(emp.name) + ' — ' + MONTHS_UZ[+mon.month.slice(5) - 1] + ' ' + mon.month.slice(0, 4) + '</h3>' +
        (a.days.map(d => '<div class="li-row"><div><b>' + d.d + '</b><div class="sub muted">' + d.rows.map(r => r.i + ' → ' + (r.o || '— (chiqish belgilanmagan)')).join(', ') + '</div></div>' +
          '<b class="num">' + (d.frac >= 1 ? '1 kun' : d.frac.toFixed(2) + ' kun') + (d.open ? ' ⚠' : '') + '</b></div>').join('') || '<div class="empty">Bu oyda davomat yo\'q</div>') +
        '<div style="margin-top:10px"><b>Jami: ' + a.units + ' kun → ' + fmt(a.accrued_uzs) + ' so\'m</b></div>' +
        '<div class="modal-btns"><button class="btn ghost" id="dtClose">Yopish</button></div>', true);
      $('dtClose').onclick = closeModal;
    }
  };
};

/* ==========================================================
   OMBORCHI SAHIFASI (login bilan kirgan)
   ========================================================== */
async function fWarehouse() {
  document.onkeydown = null;
  let d;
  try { d = await api('/receipts'); } catch (e) { return; }
  const mats = (await api('/materials')).materials;
  app.innerHTML =
    '<header class="topbar"><div><div class="shop-name">Ombor</div><div class="muted sm">' + esc(ME.name) + '</div></div>' +
    '<div class="tb-right"><button class="icon-btn" id="btnRefresh" aria-label="Yangilash">' + icon('refresh') + '</button>' + scriptBtnHtml() + themeBtnHtml() +
    '<button class="icon-btn danger" id="btnLogout" aria-label="Chiqish">' + icon('logout') + '</button></div></header>' +
    '<div class="wrap" id="whWrap">' +
    attBtnHtml() +
    '<button class="btn big" id="whNew" style="width:100%;margin-bottom:10px">' + icon('plus', 's') + 'Xomashyo kirim qilish</button>' +
    '<button class="btn big ghost" id="whProd" style="width:100%;margin-bottom:14px">' + icon('sparkle', 's') + 'Mahsulot kirim qilish</button>' +
    '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('database') + '</span><div class="p-title">Ombordagi xomashyo</div></div></div>' +
    (mats.map(m => '<div class="li-row"><b>' + esc(m.name) + '</b><b class="num">' + fq(m.stock) + ' ' + esc(m.unit) + '</b></div>').join('') || '<div class="empty">Hali xomashyo yo\'q</div>') + '</div>' +
    '<div class="panel" style="margin-top:12px"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('history') + '</span><div class="p-title">So\'nggi kirimlar</div></div></div>' +
    (d.receipts.map(r => '<div class="li-row"><div><b>#' + r.id + ' · ' + esc(r.dealer_name) + '</b><div class="sub muted">' + r.t + ' · ' +
      r.items.map(i => esc(i.name) + ' ' + fq(i.qty) + ' ' + esc(i.unit)).join(', ') + '</div></div>' +
      (r.status === 'pricing' ? '<span class="badge b-warn nodot">kutilmoqda</span>' : '<span class="badge b-ok nodot">qabul</span>') + '</div>').join('') || '<div class="empty">Kirim yo\'q</div>') + '</div></div>';
  $('btnRefresh').onclick = fWarehouse;
  $('btnLogout').onclick = confirmLogout;
  bindAtt();
  $('whNew').onclick = () => fReceiptForm({ admin: false, onDone: fWarehouse });
  $('whProd').onclick = () => fProdForm(fWarehouse);
}

/* ==========================================================
   MIJOZ SAHIFASI (bot orqali)
   ========================================================== */
const PAY_UZ = { naqd: 'Naqd', karta: 'Karta', otkazma: 'O\'tkazma', nasiya: 'Nasiya' };
function fModalList(title, html) {
  openModal('<h3>' + title + '</h3><div style="max-height:60vh;overflow-y:auto">' + html + '</div>' +
    '<div class="modal-btns"><button class="btn ghost" id="mlClose">Yopish</button></div>', true);
  $('mlClose').onclick = closeModal;
}
// Bergan pullar: qachon, qancha, izoh va qaysi qarzga ketgani
function fPaidList(d) {
  return d.paid.map(p => '<div style="padding:10px 0;border-bottom:1px solid var(--border)"><div style="display:flex;justify-content:space-between;gap:10px"><b>' + p.t + '</b>' +
    '<b class="num" style="color:var(--success-strong)">' + fmt(p.amount) + ' so\'m</b></div>' +
    (p.note ? '<div class="sub muted">Izoh: ' + esc(p.note) + '</div>' : '') +
    p.parts.map(x => '<div class="sub muted">↳ ' + esc(x.label) + ': <b class="num">' + fmt(x.amount) + '</b></div>').join('') +
    '<div class="sub muted">Shundan keyin qarz: ' + fmt(p.debt_after) + ' so\'m</div></div>').join('') || '<div class="empty">Hali pul bermagansiz</div>';
}
// Qarz nimadan yig'ilgan: nasiya xaridlar (+), to'lovlar (−), qo'lda tuzatishlar
function fDebtList(d) {
  const rows = d.debts.map(s => ({ t: s.t, title: 'Chek #' + String(s.id).padStart(6, '0'), sub: s.items || 'Mahsulot qaytarilgan', amount: s.total }))
    // Dublikat birlashtirish yozuvi ko'rsatilmaydi — u xaridlarni takrorlaydi
    .concat(d.payments.filter(p => p.kind === 'payment' || (p.kind === 'adjust' && !p.note.startsWith('Dublikat'))).map(p => ({
      t: p.t, title: p.kind === 'payment' ? 'Siz pul berdingiz' : 'Do\'kon tuzatishi', sub: p.note, amount: p.amount })))
    .sort((a, b) => b.t.localeCompare(a.t));
  // Avval: hozir qaysi mahsulot uchun qancha qarz qolgani
  const open = d.open.length ? '<div class="p-title" style="margin:4px 0">Hozir to\'lanmagan</div>' + d.open.map(o => '<div class="li-row"><div><b>' + esc(o.label) + '</b><div class="sub muted">' +
    [o.sub, o.t].filter(Boolean).map(esc).join(' · ') + (o.left < o.total ? ' · ' + fmt(o.total) + ' dan qolgani' : '') + '</div></div><b class="num" style="color:var(--danger-strong)">' + fmt(o.left) + '</b></div>').join('') +
    '<div class="p-title" style="margin:14px 0 4px">Tarix</div>' : '';
  return open + rows.map(r => '<div class="li-row"><div><b>' + esc(r.title) + '</b><div class="sub muted">' + r.t + (r.sub ? ' · ' + esc(r.sub) : '') + '</div></div>' +
    '<b class="num" style="color:' + (r.amount < 0 ? 'var(--success-strong)' : 'var(--danger-strong)') + '">' + (r.amount < 0 ? '− ' : '+ ') + fmt(Math.abs(r.amount)) + '</b></div>').join('') || '<div class="empty">Qarz bo\'lmagan</div>';
}
async function fCustomer() {
  document.onkeydown = null;
  let d;
  try { d = await api('/portal/customer'); } catch (e) { return; }
  const box = (id, label, val, color) => '<button type="button" class="scard" id="' + id + '" style="text-align:left;cursor:pointer;font:inherit;color:inherit">' +
    '<div class="sc-l">' + label + '</div><div class="sc-v num" style="color:' + color + '">' + fmt(val) + '</div><div class="sc-s">so\'m · batafsil ›</div></button>';
  app.innerHTML =
    '<header class="topbar"><div><div class="shop-name">Mening xaridlarim</div><div class="muted sm">' + esc(d.name) + '</div></div>' +
    '<div class="tb-right"><button class="icon-btn" id="btnRefresh" aria-label="Yangilash">' + icon('refresh') + '</button>' + scriptBtnHtml() + themeBtnHtml() + '</div></header>' +
    '<div class="wrap">' +
    '<div class="stat-cards">' + box('cuDebt', 'Qarzim', d.debt, d.debt > 0 ? 'var(--danger-strong)' : 'var(--success-strong)') +
    box('cuPaid', 'Bergan pullarim', d.paid_total, 'var(--success-strong)') + '</div>' +
    '<div class="panel" style="margin-bottom:12px"><div class="li-row"><span>Qarzga yozilgan</span><b class="num">' + fmt(d.debt + d.paid_total) + '</b></div>' +
    '<div class="li-row"><span>− Siz bergan pul</span><b class="num" style="color:var(--success-strong)">' + fmt(d.paid_total) + '</b></div>' +
    '<div class="li-row"><b>= Qolgan qarzingiz</b><b class="num">' + fmt(d.debt) + ' so\'m</b></div></div>' +
    '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('receipt') + '</span><div><div class="p-title">Xaridlar tarixi</div>' +
    '<div class="p-sub">' + d.sales.filter(s => !s.cancelled).length + ' ta savdo · ' + fmt(d.total_spent) + ' so\'m</div></div></div></div>' +
    (d.sales.map(s => '<div class="li-row"><div><b>Chek #' + String(s.id).padStart(6, '0') + '</b> · ' + s.t + (s.cancelled ? ' <span class="badge b-err nodot">bekor</span>' : '') +
      '<div class="sub muted">' + s.items.map(i => esc(i.name) + ' ×' + i.qty + ' (' + fmt(i.price) + ')').join(', ') + ' · ' + (PAY_UZ[s.method] || s.method) + '</div></div>' +
      '<b class="num"' + (s.cancelled ? ' style="text-decoration:line-through"' : '') + '>' + fmt(s.total) + '</b></div>').join('') || '<div class="empty">Hali xarid yo\'q</div>') + '</div></div>';
  $('btnRefresh').onclick = fCustomer;
  $('cuDebt').onclick = () => fModalList('Qarzim: ' + fmt(d.debt) + ' so\'m', fDebtList(d));
  $('cuPaid').onclick = () => fModalList('Bergan pullarim: ' + fmt(d.paid_total) + ' so\'m', fPaidList(d));
}

/* ==========================================================
   DILER SAHIFASI (bot orqali)
   ========================================================== */
// Bir xil mahsulot bir xil narxda olingan bo'lsa — bitta qatorga jamlanadi
function fDealerGoods(receipts) {
  const m = new Map();
  receipts.forEach(r => r.items.forEach(i => {
    const price = i.unit_price == null ? null : i.unit_price;
    const k = i.material_id + '|' + price;
    const x = m.get(k) || { name: i.name, unit: i.unit, price, qty: 0, total: 0 };
    x.qty += i.qty; x.total += i.total || 0;
    m.set(k, x);
  }));
  return [...m.values()];
}
async function fDealer() {
  document.onkeydown = null;
  let d;
  try { d = await api('/portal/dealer'); } catch (e) { return; }
  const goods = fDealerGoods(d.receipts);
  app.innerHTML =
    '<header class="topbar"><div><div class="shop-name">Hisob-kitob</div><div class="muted sm">' + esc(d.name) + '</div></div>' +
    '<div class="tb-right"><button class="icon-btn" id="btnRefresh" aria-label="Yangilash">' + icon('refresh') + '</button>' + scriptBtnHtml() + themeBtnHtml() + '</div></header>' +
    '<div class="wrap">' +
    '<div class="panel" style="margin-bottom:12px"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('download') + '</span><div><div class="p-title">Siz yetkazgan mahsulotlar</div>' +
    '<div class="p-sub">Miqdori, narxi va summasi</div></div></div></div>' +
    (goods.map(g => fItemRow(g.name, g.qty, g.unit, g.price, g.total)).join('') || '<div class="empty">Kirim yo\'q</div>') +
    '<div class="li-row"><b>Jami summa</b><b class="num">' + fmt(d.bought) + ' so\'m</b></div></div>' +
    '<div class="emp-hero ' + (d.balance > 0 ? 'ok' : 'debt') + '"><div class="eh-top">' + icon('wallet') + '<span>' + (d.balance > 0 ? 'Sizga to\'lanishi kerak' : d.balance < 0 ? 'Oldindan to\'langan' : 'Hisob-kitob yopilgan') + '</span></div>' +
    '<div class="eh-val num">' + fmt(Math.abs(d.balance)) + ' so\'m</div></div>' +
    '<div class="stat-cards"><div class="scard"><div class="sc-l">Jami yetkazilgan</div><div class="sc-v num">' + fmt(d.bought) + '</div></div>' +
    '<div class="scard"><div class="sc-l">To\'langan</div><div class="sc-v num" style="color:var(--success-strong)">' + fmt(d.paid) + '</div></div></div>' +
    '<div class="panel"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('history') + '</span><div class="p-title">Kirimlar tarixi</div></div></div>' +
    (d.receipts.map(fReceiptBlock).join('') || '<div class="empty">Kirim yo\'q</div>') + '</div>' +
    '<div class="panel" style="margin-top:12px"><div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('cash') + '</span><div class="p-title">Sizga berilgan pullar</div></div></div>' +
    (d.payments.map(p => '<div class="li-row"><div>' + p.t + '<div class="sub muted">' + [PAY_UZ[p.method], esc(p.note)].filter(Boolean).join(' · ') + '</div></div><b class="num" style="color:var(--success-strong)">' + fmt(p.amount) + ' so\'m</b></div>').join('') || '<div class="empty">To\'lov yo\'q</div>') + '</div></div>';
  $('btnRefresh').onclick = fDealer;
}
/* ==========================================================
   XODIM SAHIFASIGA DAVOMAT BLOKI (renderEmployee dan keyin)
   ========================================================== */
/* «Davomat» tugmasi: QR skaner shu sahifaning o'zida ochiladi */
const attBtnHtml = () => '<button class="btn big" data-att style="width:100%;margin-bottom:12px;padding:18px;font-size:19px;background:#16A34A;border-color:#16A34A;color:#fff">' +
  icon('camera') + 'Davomat — QR kodni skanerlash</button>';
function bindAtt(onDone) { document.querySelectorAll('[data-att]').forEach(b => b.onclick = () => fAttScan(onDone)); }

function fAttResult(good, title, time, text, onDone) {
  const c = good ? '#16A34A' : '#D97706';
  openModal('<div style="text-align:center"><div style="width:84px;height:84px;border-radius:50%;margin:6px auto 12px;background:' + c + ';color:#fff;display:flex;align-items:center;justify-content:center;font-size:44px">' + (good ? '✓' : '!') + '</div>' +
    '<div style="font-size:22px;font-weight:800">' + esc(title) + '</div>' + (time ? '<div class="num" style="font-size:38px;font-weight:800">' + esc(time) + '</div>' : '') +
    '<div class="muted" style="margin:6px 0 16px">' + esc(text) + '</div>' +
    (good ? '' : '<button class="btn big" id="atAgain" style="width:100%;margin-bottom:8px">' + icon('camera', 's') + 'Qayta skanerlash</button>') +
    '<button class="btn big ghost" id="atOk" style="width:100%">Yopish</button></div>');
  $('atOk').onclick = closeModal;
  if ($('atAgain')) $('atAgain').onclick = () => fAttScan(onDone);
}

async function fAttScan(onDone) {
  let busy = false;
  // QR ichidagi havola: .../davomat?t=<token>&a=in|out. Boshqa QR bo'lsa null
  const parse = text => { try { const p = new URL(text).searchParams, t = p.get('t'), a = p.get('a'); return t && a ? { token: t, action: a } : null; } catch (e) { return null; } };
  const send = async data => {
    try {
      const r = await api('/me/attendance/scan', { method: 'POST', body: data });
      if (r.ok && onDone) await onDone();
      fAttResult(r.ok, r.ok ? (r.action === 'out' ? 'Ishdan ketdingiz' : 'Ishga keldingiz') : r.name, r.time, r.text, onDone);
    } catch (e) { fAttResult(false, 'Belgilanmadi', '', e.message, onDone); }
  };

  // Telefondagi Telegram ichida — Telegramning o'z skaneri
  const wa = window.Telegram && window.Telegram.WebApp;
  if (wa && wa.initData && wa.showScanQrPopup && /^(android|ios)/.test(wa.platform || '') && wa.isVersionAtLeast('6.4')) {
    closeModal();
    return wa.showScanQrPopup({ text: 'Devordagi KIRISH yoki CHIQISH QR kodiga qarating' }, text => {
      const d = parse(text);
      if (!d || busy) return false;
      busy = true; send(d);
      return true;   // skaner yopiladi
    });
  }

  // Oddiy brauzer — kamera shu oynada ochiladi
  const manual = 'Bu telefonda skaner sahifa ichida ochilmaydi. Telefonning oddiy kamerasini devordagi QR kodga qarating va chiqqan havolani bosing.';
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices) return fAttResult(false, 'Telefon kamerasidan foydalaning', '', manual, onDone);
  let stream;
  try {
    if (!(await BarcodeDetector.getSupportedFormats()).includes('qr_code')) return fAttResult(false, 'Telefon kamerasidan foydalaning', '', manual, onDone);
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (e) { return fAttResult(false, 'Kameraga ruxsat yo\'q', '', 'Brauzer so\'raganda kameraga ruxsat bering va qayta urinib ko\'ring.', onDone); }
  openModal('<h3 style="justify-content:center">QR kodga qarating</h3><video id="atVid" playsinline muted style="width:100%;max-height:55vh;object-fit:cover;border-radius:14px;background:#000"></video>' +
    '<div class="muted sm" id="atHint" style="text-align:center;margin:10px 0">Devordagi KIRISH yoki CHIQISH QR kodi</div><button class="btn big ghost" id="atStop" style="width:100%">Bekor qilish</button>');
  const v = $('atVid'), det = new BarcodeDetector({ formats: ['qr_code'] });
  $('atStop').onclick = closeModal;
  v.srcObject = stream;
  v.play().catch(() => {});
  // Oyna yopilsa (tugma yoki chetini bosish) kamera ham o'chadi
  const tick = async () => {
    if (!v.isConnected) return stream.getTracks().forEach(t => t.stop());
    try {
      const codes = v.readyState >= 2 ? await det.detect(v) : [];
      const d = codes.map(c => parse(c.rawValue)).find(Boolean);
      if (d && v.isConnected) { stream.getTracks().forEach(t => t.stop()); closeModal(); return send(d); }
      if (codes.length && $('atHint')) $('atHint').textContent = 'Bu davomat QR kodi emas';
    } catch (e) { /* keyingi kadrda qayta urinadi */ }
    setTimeout(tick, 200);
  };
  tick();
}

async function fEmpExtra() {
  let d, feed;
  try { d = await api('/me/attendance'); feed = (await api('/me/feed')).items; } catch (e) { return; }
  const w = document.querySelector('.wrap'); if (!w) return;
  const oldTx = $('empTxs'); if (oldTx && oldTx.closest('.panel')) oldTx.closest('.panel').remove();
  const box = document.createElement('div');
  box.className = 'panel';
  box.style.marginBottom = '12px';
  box.innerHTML = '<div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('clock') + '</span><div><div class="p-title">Bugungi davomat</div>' +
    '<div class="p-sub">Ish joyidagi QR kodni skanerlab keldi/ketdi belgilang</div></div></div></div>' +
    (d.today.length ? d.today.map(r => '<div class="li-row"><span>Keldi <b class="num">' + r.i + '</b></span><span>Ketdi <b class="num">' + (r.o || '…') + '</b></span></div>').join('') : '<div class="muted sm">Bugun hali belgilanmagan</div>') +
    '<div class="muted sm" style="margin-top:8px">Shu oy: <b>' + d.worked_days + '</b> kun ishlangan</div>';
  w.insertBefore(box, w.children[1] || null);

  // Kelgan kunlari (shu oy)
  const days = document.createElement('div');
  days.className = 'panel'; days.style.marginBottom = '12px';
  days.innerHTML = '<div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('calendar') + '</span><div><div class="p-title">Kelgan kunlarim</div><div class="p-sub">' + MONTHS_UZ[+d.month.slice(5) - 1] + ' · ' + d.worked_days + ' kun</div></div></div></div>' +
    (d.days.length ? d.days.map(x => '<div class="li-row"><div><b>' + x.d.slice(8) + '.' + x.d.slice(5, 7) + '</b><div class="sub muted">' + x.rows.map(r => r.i + ' → ' + (r.o || '…')).join(', ') + '</div></div>' +
      '<b class="num" style="color:var(--success-strong)">' + (x.frac >= 1 ? '1 kun' : x.frac.toFixed(2) + ' kun') + '</b></div>').join('') : '<div class="muted sm">Bu oy hali davomat yo\'q</div>');
  box.after(days);

  // Barcha amaliyotlar — xabarlar ko'rinishida
  const msg = e => {
    const mk = (cls, ic, title, sub) => '<div style="display:flex;gap:10px;margin:8px 0"><div class="m-icon" style="margin:0;width:34px;height:34px;flex:none">' + icon(ic, 's') + '</div>' +
      '<div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:14px;padding:8px 12px;flex:1"><div style="font-weight:600">' + title + '</div>' +
      (sub ? '<div class="sub muted">' + sub + '</div>' : '') + '<div class="sub muted" style="text-align:right">' + e.t + '</div></div></div>';
    if (e.k === 'in') return mk('', 'check', 'Ishga keldingiz', '');
    if (e.k === 'out') { const h = Math.floor(e.hours), m = Math.round((e.hours - h) * 60); return mk('', 'clock', 'Ishdan ketdingiz', 'Ishlagan vaqt: ' + h + ' soat ' + m + ' daqiqa'); }
    if (e.k === 'avans') return mk('', 'wallet', 'Avans berildi: <b>' + fmt(e.amount) + ' so\'m</b>', (e.note ? esc(e.note) + ' · ' : '') + (e.by ? esc(e.by) : ''));
    return mk('', 'wallet', 'Oylik berildi: <b>' + fmt(e.amount) + ' so\'m</b>', (e.note ? esc(e.note) : ''));
  };
  const fp = document.createElement('div');
  fp.className = 'panel';
  fp.innerHTML = '<div class="p-head"><div class="p-head-l"><span class="ttl-ic">' + icon('history') + '</span><div><div class="p-title">Xabarlar</div><div class="p-sub">Siz bilan bo\'lgan barcha amaliyotlar</div></div></div></div>' +
    (feed.length ? '<div style="max-height:480px;overflow-y:auto">' + feed.map(msg).join('') + '</div>' : '<div class="empty">Hali amaliyot yo\'q</div>');
  days.after(fp);
}

/* Boshqaruvdagi davomat jadvali uchun: xodimning oy bo'yicha tafsiloti */
async function fAttDetail(id, month, name, absent) {
  let a;
  try { a = await api('/attendance/employee/' + id + '?month=' + month); } catch (e) { return toast(e.message); }
  openModal('<h3>' + esc(name) + ' — ' + MONTHS_UZ[+month.slice(5) - 1] + ' ' + month.slice(0, 4) + '</h3>' +
    '<div class="stat-cards"><div class="scard"><div class="sc-l">Kelgan kun</div><div class="sc-v num" style="color:var(--success-strong)">' + fq(a.units) + '</div></div>' +
    '<div class="scard"><div class="sc-l">Kelmagan kun</div><div class="sc-v num" style="color:var(--danger-strong)">' + absent + '</div></div>' +
    '<div class="scard"><div class="sc-l">Davomatdan oylik</div><div class="sc-v num" style="font-size:16px">' + fmt(a.accrued_uzs) + '</div></div></div>' +
    '<div style="max-height:320px;overflow-y:auto;margin-top:10px">' +
    (a.days.map(d => '<div class="li-row"><div><b>' + d.d + '</b><div class="sub muted">' + d.rows.map(r => r.i + ' → ' + (r.o || '— (chiqish belgilanmagan)')).join(', ') + '</div></div>' +
      '<b class="num">' + (d.frac >= 1 ? '1 kun' : d.frac.toFixed(2) + ' kun') + (d.open ? ' ⚠' : '') + '</b></div>').join('') || '<div class="empty">Bu oyda davomat yo\'q</div>') + '</div>' +
    '<div class="modal-btns"><button class="btn ghost" id="dtClose">Yopish</button></div>', true);
  $('dtClose').onclick = closeModal;
}

window.FTABS = FTABS;

/* Bot tugmalaridan (?do=income / ?do=expense) to'g'ridan-to'g'ri kirim/chiqim oynasini ochadi */
async function quickFin(kind) {
  const ok = kind === 'income' ? await fIncAdd() : kind === 'expense' ? await fExpAdd() : false;
  if (ok && typeof renderTab === 'function') renderTab(ADMIN_TAB);
}
