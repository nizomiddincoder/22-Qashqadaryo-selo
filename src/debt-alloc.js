/* Xaridor qarzi qaysi mahsulotlardan iborat va to'lov qaysi mahsulot uchun berilgani.
   Yangi to'lovda admin mahsulotni o'zi belgilaydi (customer_payments.parts).
   Belgilanmagan eski to'lovlar uchun eng eski qarz birinchi yopilgan deb olinadi. */

const chek = id => 'Chek #' + String(id).padStart(6, '0');
const parseParts = v => {
  if (!v) return null;
  try { const a = JSON.parse(v); return Array.isArray(a) && a.length ? a : null; } catch (e) { return null; }
};

// items: nasiya mahsulotlari [{id, sale_id, at, t, name, qty, total}] (total — qaytarishdan keyingi)
// moves: customer_payments [{id, at, t, amount, kind, note, parts}], ikkalasi ham eskisi birinchi
// debt: xaridorning hozirgi qarzi. Ochiq qoldiqlar yig'indisi doim shunga teng chiqadi.
function allocate(items, moves, debt) {
  const debts = items.map(i => ({ key: 'i' + i.id, at: i.at, t: i.t, label: i.name + ' ×' + i.qty, sub: chek(i.sale_id), total: i.total, left: i.total }));
  // Qo'lda qo'shilgan qarzlar. Dublikat birlashtirish yozuvi hisobga olinmaydi — u xaridlarni takrorlaydi
  for (const m of moves) {
    if (m.kind === 'adjust' && m.amount > 0 && !String(m.note || '').startsWith('Dublikat')) {
      debts.push({ key: 'm' + m.id, at: m.at, t: m.t, label: 'Qo\'shilgan qarz', sub: m.note || '', total: m.amount, left: m.amount });
    }
  }
  debts.sort((a, b) => a.at - b.at);
  const byKey = new Map(debts.map(d => [d.key, d]));

  const take = sum => {
    const out = [];
    for (const d of debts) {
      if (sum <= 0) break;
      const x = Math.min(d.left, sum);
      if (x <= 0) continue;
      d.left -= x; sum -= x;
      out.push({ label: d.label + (d.sub ? ' (' + d.sub + ')' : ''), amount: x });
    }
    if (sum > 0) out.push({ label: 'Oldingi qarz uchun', amount: sum });
    return out;
  };

  // Avval admin belgilagan to'lovlar o'z mahsulotiga yoziladi
  for (const m of moves) {
    if (m.kind !== 'payment' || !m.parts) continue;
    for (const p of m.parts) {
      const d = byKey.get(p.key);
      if (d) d.left -= Math.min(d.left, p.amount);
    }
  }
  const payments = new Map();
  for (const m of moves) {
    if (m.kind === 'payment') payments.set(m.id, m.parts ? m.parts.map(p => ({ label: p.label, amount: p.amount })) : take(-m.amount));
    else if (m.kind === 'adjust' && m.amount < 0) take(-m.amount); // qarzdan kechilgan summa — pul emas
  }

  // Yozuvlardan tashqari farq (masalan, tarixi yo'q eski qarz) ham ko'rinsin
  const diff = debts.reduce((a, d) => a + d.left, 0) - debt;
  if (diff > 0) take(diff);
  const open = debts.filter(d => d.left > 0).map(({ key, t, label, sub, total, left }) => ({ key, t, label, sub, total, left }));
  if (diff < 0) open.push({ key: 'other', t: '', label: 'Oldingi qarz', sub: 'cheksiz', total: -diff, left: -diff });
  return { open, payments };
}

// run: (sql, params) => { rows } — oddiy so'rov yoki tranzaksiya ichidagi client
async function loadDebts(run, customerId, debt) {
  const T = c => `to_char((${c} AT TIME ZONE 'Asia/Tashkent'), 'YYYY-MM-DD HH24:MI') AS t`;
  const items = (await run(`
    SELECT i.id, i.sale_id, i.product_name, i.qty, i.line_total_uzs, v.created_at, ${T('v.created_at')}
    FROM sale_items i JOIN sales v ON v.id = i.sale_id
    WHERE v.customer_id = $1 AND v.payment_method = 'nasiya' AND v.is_cancelled = false AND i.qty > 0
    ORDER BY v.created_at, i.id`, [customerId])).rows;
  const moves = (await run(`
    SELECT id, amount_uzs, kind, note, parts, created_at, ${T('created_at')}
    FROM customer_payments WHERE customer_id = $1 ORDER BY id`, [customerId])).rows;
  return allocate(
    items.map(i => ({ id: i.id, sale_id: i.sale_id, at: +new Date(i.created_at), t: i.t, name: i.product_name, qty: i.qty, total: Number(i.line_total_uzs) })),
    moves.map(m => ({ id: m.id, at: +new Date(m.created_at), t: m.t, amount: Number(m.amount_uzs), kind: m.kind, note: m.note, parts: parseParts(m.parts) })),
    Number(debt));
}

// Admin belgilagan qismlarni ochiq qarzlar bilan solishtiradi; saqlanadigan ro'yxatni qaytaradi
function checkParts(input, open) {
  const byKey = new Map(open.map(d => [d.key, d]));
  const seen = new Set();
  const parts = [];
  for (const p of Array.isArray(input) ? input : []) {
    const amount = Math.round(Number(p && p.amount));
    if (!(amount > 0)) continue;
    const d = byKey.get(String(p.key));
    if (!d || seen.has(d.key)) throw new Error('Qarzlar ro\'yxati o\'zgargan — oynani qayta oching');
    if (amount > d.left) throw new Error(`"${d.label}" uchun to'lov qolgan qarzdan katta (qolgan: ${d.left} so'm)`);
    seen.add(d.key);
    parts.push({ key: d.key, label: d.label + (d.sub ? ' (' + d.sub + ')' : ''), amount });
  }
  if (!parts.length) throw new Error('Pul qaysi mahsulot uchun olinganini belgilang va summasini yozing');
  return parts;
}

module.exports = { allocate, loadDebts, checkParts, parseParts };
