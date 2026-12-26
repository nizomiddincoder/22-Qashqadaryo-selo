/* Diler bilan oldi-berdi hisoboti (muddat bo'yicha): hisob-kitob, Excel va PDF */
const { width, esc } = require('./qrpdf');

const money = n => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const qtyStr = n => String(Math.round(Number(n) * 1000) / 1000);
const period = (from, to) => (from || 'boshidan') + ' — ' + (to || 'bugungacha');

// Dilerga to'lov turlari (eski to'lovlarda tur yozilmagan)
const PAY_METHODS = { naqd: 'Naqd', karta: 'Karta', otkazma: 'O\'tkazma' };

// receipts: [{id,t,status,items:[{name,unit,qty,unit_price,total}]}], payments: [{id,t,amount,note,method}]
// from/to: 'YYYY-MM-DD' yoki '' (cheklovsiz)
function buildStatement(receipts, payments, from, to) {
  const upto = x => !to || x.t.slice(0, 10) <= to;
  const inside = x => upto(x) && (!from || x.t.slice(0, 10) >= from);
  const byTime = (a, b) => a.t.localeCompare(b.t) || a.id - b.id;
  // Narxi to'liq kiritilmagan kirim qarzga qo'shilmaydi (diler oynasidagi jami bilan bir xil)
  const recs = receipts.filter(upto).sort(byTime).map(r => r.status === 'priced' ? r
    : { ...r, items: r.items.map(i => ({ ...i, unit_price: null, total: null })) });
  const pays = payments.filter(upto).sort(byTime);

  // Berilgan pul eng eski qarzdan boshlab yopiladi: qaysi mahsulotga qancha ketgani shundan chiqadi
  const lots = [];
  recs.forEach(r => r.items.forEach(i => { if (i.unit_price != null) lots.push({ r, i, left: i.total, paid: 0 }); }));
  const parts = new Map();
  let k = 0;
  for (const p of pays) {
    let sum = p.amount;
    const list = [];
    while (sum > 0 && k < lots.length) {
      const l = lots[k], x = Math.min(l.left, sum);
      if (x > 0) { l.left -= x; l.paid += x; sum -= x; list.push({ receipt: l.r.id, name: l.i.name, amount: x }); }
      if (l.left <= 0) k++;
    }
    if (sum > 0) list.push({ receipt: null, name: 'Oldindan to\'lov', amount: sum });
    parts.set(p.id, list);
  }

  const events = recs.map(r => ({ t: r.t, order: 0, id: r.id, r }))
    .concat(pays.map(p => ({ t: p.t, order: 1, id: p.id, p })))
    .sort((a, b) => a.t.localeCompare(b.t) || a.order - b.order || a.id - b.id);
  let balance = 0, opening = 0, taken = 0, paid = 0;
  const rows = [];
  for (const e of events) {
    const show = inside(e);
    if (e.r) {
      for (const i of e.r.items) {
        const sum = i.unit_price == null ? 0 : i.total;
        balance += sum;
        if (!show) continue;
        taken += sum;
        rows.push({ t: e.t, kind: 'Qarzga olindi', doc: 'Kirim #' + e.id, name: i.name, qty: i.qty, unit: i.unit,
          price: i.unit_price, debit: i.unit_price == null ? null : sum, credit: null, balance, by: e.r.by_name || '', note: e.r.note || '' });
      }
    } else {
      balance -= e.p.amount;
      if (show) {
        paid += e.p.amount;
        rows.push({ t: e.t, kind: 'Pul berildi', doc: PAY_METHODS[e.p.method] || 'To\'lov', method: e.p.method || '', name: e.p.note || '', qty: null, unit: '',
          price: null, debit: null, credit: e.p.amount, balance, by: e.p.by_name || '', note: '' });
      }
    }
    if (!show) opening = balance;
  }

  const goods = new Map();
  for (const r of recs.filter(inside)) {
    for (const i of r.items) {
      const key = i.name + '|' + i.unit + '|' + i.unit_price;
      const g = goods.get(key) || { name: i.name, unit: i.unit, price: i.unit_price, qty: 0, total: 0, paid: 0 };
      g.qty += i.qty;
      const lot = lots.find(l => l.i === i);
      if (lot) { g.total += i.total; g.paid += lot.paid; }
      goods.set(key, g);
    }
  }

  return {
    from, to, rows, opening, taken, paid, closing: opening + taken - paid,
    goods: [...goods.values()],
    payments: pays.filter(inside).map(p => ({ t: p.t, amount: p.amount, note: [PAY_METHODS[p.method], p.note].filter(Boolean).join(' - '), parts: parts.get(p.id) || [] }))
  };
}

const OPS_HEAD = ['Sana', 'Amaliyot', 'Hujjat', 'Mahsulot / izoh', 'Miqdor', 'Birlik', 'Narxi', 'Qarzga olindi', 'Pul berildi', 'Qoldiq'];
const GOODS_HEAD = ['Mahsulot', 'Miqdor', 'Birlik', 'Narxi', 'Summasi', 'To\'langan', 'Qolgan'];
const PAY_HEAD = ['Sana', 'Berilgan summa', 'Izoh', 'Qaysi mahsulot uchun', 'Kirim', 'Shundan'];

const goodsRow = g => [g.name, g.qty, g.unit, g.price == null ? 'narx kutilmoqda' : g.price, g.total, g.paid, g.total - g.paid];
const summary = s => [['Davr boshidagi qoldiq', s.opening], ['Davrda qarzga olindi', s.taken], ['Davrda pul berildi', s.paid],
  [s.closing < 0 ? 'Davr oxirida ortiqcha to\'langan' : 'Davr oxiridagi qoldiq (qarz)', Math.abs(s.closing)]];

function fillWorkbook(wb, dealer, s) {
  const sheet = (name, widths, head) => {
    const ws = wb.addWorksheet(name);
    ws.columns = widths.map(width => ({ width }));
    ws.addRow(['Diler: ' + dealer]).font = { bold: true, size: 14 };
    ws.addRow(['Davr: ' + period(s.from, s.to)]);
    ws.addRow([]);
    ws.addRow(head).font = { bold: true };
    return ws;
  };
  const num = (row, cols) => { cols.forEach(c => { row.getCell(c).numFmt = '#,##0'; }); return row; };

  const ops = sheet('Oldi-berdi', [18, 16, 12, 30, 12, 8, 12, 17, 17, 17], OPS_HEAD);
  s.rows.forEach(r => num(ops.addRow([r.t, r.kind, r.doc, r.name, r.qty, r.unit,
    r.kind === 'Qarzga olindi' && r.price == null ? 'narx kutilmoqda' : r.price, r.debit, r.credit, r.balance]), [7, 8, 9, 10]));
  ops.addRow([]);
  summary(s).forEach(([label, v]) => { num(ops.addRow([null, null, null, label, null, null, null, null, null, v]), [10]).font = { bold: true }; });

  const goods = sheet('Mahsulotlar', [30, 12, 8, 16, 17, 17, 17], GOODS_HEAD);
  s.goods.forEach(g => num(goods.addRow(goodsRow(g)), [4, 5, 6, 7]));

  const pay = sheet('To\'lovlar', [18, 17, 26, 30, 10, 17], PAY_HEAD);
  s.payments.forEach(p => p.parts.forEach((x, i) =>
    num(pay.addRow([i ? null : p.t, i ? null : p.amount, i ? null : p.note, x.name, x.receipt ? '#' + x.receipt : '', x.amount]), [2, 6])));
}

/* ----- PDF (A4 yotiq, qo'shimcha kutubxonasiz) ----- */
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '\'', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o\'', қ: 'q', ғ: 'g\'', ҳ: 'h' };
const latin = v => String(v == null ? '' : v).replace(/[—–]/g, '-').replace(/[Ѐ-ӿ]/g, ch => {
  const t = CYR[ch.toLowerCase()];
  if (t === undefined) return ch;
  return ch === ch.toLowerCase() ? t : t.charAt(0).toUpperCase() + t.slice(1);
});

function buildPdf(dealer, shop, s) {
  const PW = 842, PH = 595, L = 30, BOT = 36;
  const pages = [];
  let o, y;
  const text = (v, x, yy, size, bold) => o.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${esc(latin(v))}) Tj ET`);
  const line = yy => o.push(`0.75 G 0.5 w ${L} ${yy.toFixed(1)} m ${PW - L} ${yy.toFixed(1)} l S`);
  const newPage = () => { o = []; pages.push(o); y = PH - 40; };
  const fit = (v, w, size, bold) => {
    let t = latin(v);
    if (width(t, size, bold) <= w) return t;
    while (t && width(t + '..', size, bold) > w) t = t.slice(0, -1);
    return t + '..';
  };
  const row = (cells, cols, bold) => {
    let x = L;
    cols.forEach(([w, right], i) => {
      const t = fit(cells[i], w - 6, 8.5, bold);
      text(t, right ? x + w - 6 - width(t, 8.5, bold) : x, y, 8.5, bold);
      x += w;
    });
    line(y - 5);
    y -= 16;
  };
  const table = (title, head, cols, rows) => {
    if (y < BOT + 70) newPage();
    text(title, L, y, 11, true); y -= 18;
    row(head, cols, true);
    if (!rows.length) { row(['Yozuv yo\'q'], [[300]], false); }
    rows.forEach(r => {
      if (y < BOT) { newPage(); row(head, cols, true); }
      row(r, cols, false);
    });
    y -= 14;
  };
  const m = v => v == null ? '' : typeof v === 'number' ? money(v) : v;

  newPage();
  text((shop || 'Savdo') + ' - diler bilan oldi-berdi', L, y, 15, true); y -= 18;
  text('Diler: ' + dealer + '     Davr: ' + period(s.from, s.to), L, y, 10, false); y -= 20;
  summary(s).forEach(([label, v]) => { text(label + ':', L, y, 10, false); text(money(v) + ' so\'m', L + 210, y, 10, true); y -= 14; });
  y -= 12;

  table('Barcha amaliyotlar', OPS_HEAD,
    [[82], [72], [52], [150], [52, true], [34], [58, true], [94, true], [94, true], [94, true]],
    s.rows.map(r => [r.t, r.kind, r.doc, r.name, r.qty == null ? '' : qtyStr(r.qty), r.unit,
      r.kind === 'Qarzga olindi' && r.price == null ? 'kutilmoqda' : m(r.price), m(r.debit), m(r.credit), m(r.balance)]));
  table('Mahsulotlar bo\'yicha', GOODS_HEAD,
    [[232], [70, true], [50], [90, true], [115, true], [115, true], [110, true]],
    s.goods.map(g => { const c = goodsRow(g); return [c[0], qtyStr(c[1]), c[2], m(c[3]), m(c[4]), m(c[5]), m(c[6])]; }));
  const payRows = [];
  s.payments.forEach(p => p.parts.forEach((x, i) =>
    payRows.push([i ? '' : p.t, i ? '' : money(p.amount), i ? '' : p.note, x.name, x.receipt ? '#' + x.receipt : '', money(x.amount)])));
  table('Berilgan pullar qaysi mahsulot uchun', PAY_HEAD, [[100], [110, true], [190], [200], [60], [122, true]], payRows);
  if (y < BOT) newPage();
  text('Berilgan pul eng eski qarzdan boshlab yopilgan deb hisoblangan.', L, y, 8, false);

  const objs = ['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + pages.map((_, i) => (5 + i * 2) + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  pages.forEach((p, i) => {
    const st = p.concat(`BT /F1 8 Tf ${PW - 80} 18 Td (${i + 1} / ${pages.length}) Tj ET`).join('\n');
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${Buffer.byteLength(st, 'latin1')} >>\nstream\n${st}\nendstream`);
  });
  let pdf = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((b, i) => { offs.push(Buffer.byteLength(pdf, 'latin1')); pdf += `${i + 1} 0 obj\n${b}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(x => String(x).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

module.exports = { PAY_METHODS, buildStatement, fillWorkbook, buildPdf };
