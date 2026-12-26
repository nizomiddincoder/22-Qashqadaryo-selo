/* ==========================================================
   AI tahlil: o'ng pastdagi doimiy tugma (admin uchun, har qaysi bo'limda)
   ========================================================== */
'use strict';
let AI_OPEN = false, AI_LOADED = false;
const AI_QUICK = ['Shu oy foyda qancha?', 'Savdo hisoboti', 'Qarzdorlar kim?', 'Dilerlarga qarzimiz qancha?', 'Qaysi mahsulot yaxshi sotilyapti?', 'Leadlar qayerdan ko\'p kelyapti?', 'Ombor holati'];

const aiFmt = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

function aiMount() {
  if ($('aiFab') && $('aiBox')) return;
  aiUnmount(); // biri yo'qolgan bo'lsa (sahifa qayta chizilgan), ikkalasi qaytadan yaratiladi
  const fab = document.createElement('button');
  fab.id = 'aiFab'; fab.className = 'ai-fab'; fab.setAttribute('aria-label', 'AI tahlil');
  fab.innerHTML = icon('ai') + '<span>AI</span>';
  fab.onclick = aiToggle;
  document.body.appendChild(fab);
  const box = document.createElement('div');
  box.id = 'aiBox'; box.className = 'ai-box'; box.hidden = true;
  box.innerHTML =
    '<div class="ai-head"><div class="ai-ttl">' + icon('ai') + '<div><b>AI tahlil</b><div class="sub" id="aiMode">Dastur tahlilchisi</div></div></div>' +
    '<button class="icon-btn sm flat" id="aiClose" aria-label="Yopish">' + icon('x', 's') + '</button></div>' +
    '<div class="ai-body" id="aiBody"></div>' +
    '<div class="ai-chips" id="aiChips">' + AI_QUICK.map(x => '<button class="ai-chip">' + esc(x) + '</button>').join('') + '</div>' +
    '<form class="ai-form" id="aiForm"><input class="inp" id="aiQ" placeholder="Savol yoki nom yozing: masalan, o\'tgan oy foyda" autocomplete="off" maxlength="300"><button class="btn" id="aiSend" type="submit">' + icon('send', 's') + '</button></form>';
  document.body.appendChild(box);
  $('aiClose').onclick = aiToggle;
  $('aiForm').onsubmit = e => { e.preventDefault(); const v = $('aiQ').value.trim(); if (v) aiAsk(v); };
  $('aiChips').onclick = e => { const b = e.target.closest('.ai-chip'); if (b) aiAsk(b.textContent); };
}

function aiUnmount() {
  ['aiFab', 'aiBox'].forEach(id => { const x = $(id); if (x) x.remove(); });
  AI_OPEN = false; AI_LOADED = false;
  document.body.classList.remove('ai-page');
}

function aiMsg(who, html) {
  const b = $('aiBody'); if (!b) return null;
  const d = document.createElement('div');
  d.className = 'ai-msg ' + who; d.innerHTML = html;
  b.appendChild(d); b.scrollTop = b.scrollHeight;
  return d;
}

async function aiToggle() {
  AI_OPEN = !AI_OPEN;
  $('aiBox').hidden = !AI_OPEN;
  $('aiFab').classList.toggle('on', AI_OPEN);
  if (AI_OPEN) {
    await aiLoad();
    setTimeout(() => $('aiQ') && $('aiQ').focus(), 50);
  }
}

// Birinchi ochilishda bugungi xulosani yuklaydi
async function aiLoad() {
  if (AI_LOADED) return;
  AI_LOADED = true;
  const w = aiMsg('bot', '<span class="muted">Ma\'lumotlar tahlil qilinmoqda…</span>');
  try {
    const d = await api('/ai/brief');
    $('aiMode').textContent = d.ai ? 'Claude AI' : 'Dastur tahlilchisi';
    w.innerHTML = '<b>Bugungi xulosa</b><br>' + d.items.map(x => '<div class="ai-li">' + aiFmt(x) + '</div>').join('') +
      '<div class="muted sm" style="margin-top:6px">Savol bering — hisobot tayyorlab beraman.</div>';
  } catch (e) { w.innerHTML = 'Tahlil yuklanmadi: ' + esc(e.message); AI_LOADED = false; }
}

// Menyudagi «AI tahlil» bo'limi: o'sha oynaning o'zi sahifaga ko'chadi, suhbat tarixi saqlanadi.
// Oyna kontent maydonining yoniga qo'yiladi (ichiga emas): oldingi bo'lim kech yuklansa ham uni o'chirib yubormaydi
function aiPage(el) {
  aiMount();
  el.innerHTML = '';
  const box = $('aiBox');
  el.after(box);
  box.classList.add('page');
  box.hidden = false;
  AI_OPEN = false; $('aiFab').classList.remove('on');
  document.body.classList.add('ai-page');
  aiLoad();
}

// Oynani yana o'ng pastdagi joyiga qaytaradi (yopiq holda)
function aiDock() {
  const box = $('aiBox');
  if (!box || !box.classList.contains('page')) return;
  box.classList.remove('page');
  box.hidden = true;
  document.body.appendChild(box);
  document.body.classList.remove('ai-page');
}

async function aiAsk(question) {
  $('aiQ').value = '';
  aiMsg('me', esc(question));
  const w = aiMsg('bot', '<span class="ai-dots"><i></i><i></i><i></i></span>');
  $('aiSend').disabled = true;
  try {
    const d = await api('/ai/ask', { method: 'POST', body: { question } });
    $('aiMode').textContent = d.ai ? 'Claude AI' : 'Dastur tahlilchisi';
    w.innerHTML = aiFmt(d.text);
  } catch (e) { w.innerHTML = 'Xato: ' + esc(e.message); }
  $('aiSend').disabled = false;
  const b = $('aiBody'); if (b) b.scrollTop = b.scrollHeight;
}

// Faqat admin kirgan bo'lsa ko'rsatamiz (sahifa qayta chizilsa ham tugma qoladi)
setInterval(() => {
  const admin = typeof ME !== 'undefined' && ME && ME.role === 'admin' && typeof TOKEN !== 'undefined' && TOKEN;
  if (admin) aiMount(); else if ($('aiFab')) aiUnmount();
}, 800);
