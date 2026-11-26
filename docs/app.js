(() => {
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'fuel.v1';
const LEGACY_KEY = 'calorie-tracker.v1'; // the earlier single-page version

// MET values from the Compendium of Physical Activities (rounded).
const ACTIVITIES = [
  ['Walking (casual, 5 km/h)',3.5],['Walking (brisk, 6.5 km/h)',4.8],['Hiking',6],
  ['Running (8 km/h)',8.3],['Running (10 km/h)',10],['Running (12 km/h)',11.8],
  ['Cycling (leisure)',5.8],['Cycling (vigorous)',10],['Swimming (laps)',7],
  ['Weight training',5],['HIIT / circuit',8],['Yoga',2.8],['Pilates',3],
  ['Elliptical',5],['Rowing machine',7],['Stair climbing',8.8],
  ['Dancing',5],['Basketball',6.5],['Football / soccer',7],['Tennis',7.3],
  ['Housework',3.3],['Gardening',3.8]
];

// ---------- storage ----------
const DEFAULT_PROFILE = { sex:'m', age:'18', h:'170', w:'70', steps:'8000', goal:'0', protein:'' };
let db = { profile:{...DEFAULT_PROFILE}, days:{}, weights:{}, recent:[] };
try {
  const raw = localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY);
  const s = raw && JSON.parse(raw);
  if (s && typeof s === 'object' && s.days) adopt(s);
} catch {}
function adopt(s) {
  const profile = { ...DEFAULT_PROFILE };
  for (const k in profile) if (s.profile && s.profile[k] != null && s.profile[k] !== '') profile[k] = String(s.profile[k]);
  if (s.profile && s.profile.protein === '') profile.protein = '';
  db = { profile, days: s.days || {}, weights: s.weights || {}, recent: Array.isArray(s.recent) ? s.recent : [] };
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };

// ---------- helpers ----------
const iso = d => new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10);
const parse = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,6);
const r1 = n => Math.round(n*10)/10;
const sum = (a, f) => a.reduce((t,e) => t + (+e[f] || 0), 0);
let cur = iso(new Date());
const day = k => db.days[k] || (db.days[k] = { in:[], out:[] });

// ---------- calculations ----------
function currentWeight() {
  const ks = Object.keys(db.weights).sort();
  return ks.length ? +db.weights[ks[ks.length-1]] : +db.profile.w;
}
function bmr(p, w) {
  const h = +p.h, a = +p.age;
  if (!(w>0 && h>0 && a>0)) return null;
  return 10*w + 6.25*h - 5*a + (p.sex==='m' ? 5 : -161);
}
// Steps: stride ~ 0.415 x height, net walking cost ~ 0.5 kcal per kg per km.
function stepKcal(p, w) {
  const steps = Math.max(0, +p.steps || 0), h = +p.h;
  return h > 0 && w > 0 ? Math.round(steps * h * 0.415 / 100000 * 0.5 * w) : 0;
}
// Baseline = BMR x 1.2 (resting + digestion + ordinary non-walking movement); steps on top.
function budget() {
  const p = db.profile, w = currentWeight(), b = bmr(p, w);
  if (b == null) return null;
  const steps = stepKcal(p, w), maint = b*1.2 + steps;
  return { bmr:b, steps, maint, w, target: Math.max(1200, Math.round(maint + +p.goal)) };
}
const proteinGoal = () => Math.round(+db.profile.protein) || Math.round(1.6 * currentWeight());

// ---------- Today ----------
function renderToday() {
  $('date').value = cur;
  const d = day(cur), eaten = sum(d.in,'kcal'), burned = sum(d.out,'kcal'), prot = sum(d.in,'protein');
  $('sIn').textContent = eaten; $('sOut').textContent = burned;

  const b = budget(), bar = $('bar');
  if (b) {
    const left = b.target - eaten + burned, allowance = b.target + burned;
    $('sLeft').textContent = Math.abs(left);
    $('sLeftLbl').textContent = left >= 0 ? 'left' : 'over';
    $('budgetLine').textContent = `Budget ${b.target} (incl. ${b.steps} from steps) + ${burned} exercise = ${allowance} kcal`;
    bar.classList.toggle('over', left < 0);
    bar.firstElementChild.style.width = Math.min(100, eaten/allowance*100) + '%';
  } else {
    $('sLeft').textContent = '–'; $('sLeftLbl').textContent = 'left';
    $('budgetLine').textContent = `Net ${eaten - burned} kcal · complete your profile for a daily budget.`;
    bar.classList.remove('over'); bar.firstElementChild.style.width = '0';
  }

  const pg = proteinGoal();
  $('pLine').textContent = `${r1(prot)} / ${pg} g`;
  $('pBar').firstElementChild.style.width = Math.min(100, prot/pg*100) + '%';

  fill('listIn', d.in, 'in', 'Nothing logged yet.',
    e => `${esc(e.name||'Food')}<small>${esc(e.meal)}${e.protein ? ' · ' + r1(e.protein) + ' g protein' : ''}</small>`);
  fill('listOut', d.out, 'out', 'No exercise logged.',
    e => `${esc(e.name)}<small>${e.min ? e.min+' min' : 'manual'}</small>`);
}
function fill(id, arr, kind, empty, label) {
  const ul = $(id);
  if (!arr.length) { ul.innerHTML = `<li class="empty">${empty}</li>`; return; }
  ul.innerHTML = arr.map(e =>
    `<li><div class="n">${label(e)}</div><span class="k ${kind}">${kind==='in'?'+':'−'}${e.kcal}</span>` +
    `<button class="x" data-k="${kind}" data-id="${e.id}" aria-label="Delete">×</button></li>`).join('');
}

// ---------- Progress ----------
function last7(valueOf) {
  const rows = [];
  for (let i = 6; i >= 0; i--) {
    const dt = parse(cur); dt.setDate(dt.getDate() - i);
    const k = iso(dt), d = db.days[k];
    rows.push({ k, v: d ? valueOf(d) : 0, lbl: dt.toLocaleDateString(undefined, {weekday:'narrow'}) });
  }
  return rows;
}
function bars(el, rows, floor) {
  const max = Math.max(floor || 1, ...rows.map(r => r.v));
  el.innerHTML = rows.map(r =>
    `<div class="${r.k===cur?'today':''}" title="${r.k}: ${r.v}"><span>${r.v||''}</span>` +
    `<i style="height:${Math.round(r.v/max*80)}%"></i><span>${r.lbl}</span></div>`).join('');
}

function renderProgress() {
  const b = budget();
  bars($('chartCal'), last7(d => Math.max(0, Math.round(sum(d.in,'kcal') - sum(d.out,'kcal')))), b && b.target);
  bars($('chartPro'), last7(d => Math.round(sum(d.in,'protein'))), proteinGoal());
  renderWeight();
}

function renderWeight() {
  const ks = Object.keys(db.weights).sort();
  $('wNow').textContent = ks.length ? r1(+db.weights[ks[ks.length-1]]) : '–';
  if (ks.length > 1) {
    const diff = r1(db.weights[ks[ks.length-1]] - db.weights[ks[0]]);
    $('wChange').textContent = (diff > 0 ? '+' : diff < 0 ? '−' : '') + Math.abs(diff);
    $('wChangeLbl').textContent = 'kg since ' + shortDate(ks[0]);
  } else { $('wChange').textContent = '–'; $('wChangeLbl').textContent = 'change'; }

  $('wChart').innerHTML = ks.length > 1 ? weightSvg(ks) :
    '<p class="hint">Log at least two weigh-ins to see your trend.</p>';

  $('wList').innerHTML = !ks.length ? '<li class="empty">No weigh-ins yet.</li>' :
    ks.slice(-30).reverse().map(k => {
      const i = ks.indexOf(k), prev = i > 0 ? r1(db.weights[k] - db.weights[ks[i-1]]) : null;
      const delta = prev == null ? '' : `<small>${prev > 0 ? '+' : prev < 0 ? '−' : ''}${Math.abs(prev)} kg vs previous</small>`;
      return `<li><div class="n">${shortDate(k)}${delta}</div><span class="k">${r1(db.weights[k])} kg</span>` +
        `<button class="x" data-w="${k}" aria-label="Delete">×</button></li>`;
    }).join('');
}
const shortDate = k => parse(k).toLocaleDateString(undefined, {day:'numeric', month:'short'});

function weightSvg(ks) {
  const W = 320, H = 150, L = 34, R = 10, T = 10, B = 24;
  const pts = ks.slice(-30).map(k => ({ t: parse(k).getTime(), v: +db.weights[k], k }));
  const vals = pts.map(p => p.v);
  let lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
  if (hi - lo < 2) { hi += 1; lo -= 1; }
  const t0 = pts[0].t, t1 = pts[pts.length-1].t || 1;
  const x = t => L + (t1 === t0 ? 0.5 : (t - t0)/(t1 - t0)) * (W - L - R);
  const y = v => T + (1 - (v - lo)/(hi - lo)) * (H - T - B);
  const line = pts.map(p => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight over time">` +
    [lo, (lo+hi)/2, hi].map(v => `<line class="grid" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/>` +
      `<text x="${L-5}" y="${y(v)+3}" text-anchor="end">${r1(v)}</text>`).join('') +
    `<polyline class="ln" points="${line}"/>` +
    pts.map(p => `<circle class="dot" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3"><title>${p.k}: ${p.v} kg</title></circle>`).join('') +
    `<text x="${L}" y="${H-6}">${shortDate(pts[0].k)}</text>` +
    `<text x="${W-R}" y="${H-6}" text-anchor="end">${shortDate(pts[pts.length-1].k)}</text></svg>`;
}

// ---------- Profile ----------
function renderProfile() {
  const b = budget(), w = currentWeight();
  $('pProt').placeholder = `auto: ${Math.round(1.6*w)} (1.6 g per kg)`;
  $('calcOut').textContent = b
    ? `At ${r1(w)} kg: resting burn (BMR) ≈ ${Math.round(b.bmr)} kcal/day · ${(+db.profile.steps||0).toLocaleString()} steps ≈ ${b.steps} kcal · maintenance ≈ ${Math.round(b.maint)} · daily budget ≈ ${b.target} kcal (before exercise).`
    : 'Fill in age, height and weight to see your calories-per-day estimate.';
}

function render() { renderToday(); renderProgress(); renderProfile(); autoBurn(); }

// ---------- navigation ----------
function show(v) {
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== 'v-' + v;
  for (const b of document.querySelectorAll('#tabbar button')) b.classList.toggle('on', b.dataset.v === v);
  window.scrollTo(0, 0);
}
$('tabbar').onclick = e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); };

$('date').onchange = e => { if (e.target.value) { cur = e.target.value; render(); } };
$('prev').onclick = () => { const d = parse(cur); d.setDate(d.getDate()-1); cur = iso(d); render(); };
$('next').onclick = () => { const d = parse(cur); d.setDate(d.getDate()+1); cur = iso(d); render(); };

function tab(food) {
  $('formIn').hidden = !food; $('formOut').hidden = food;
  $('tabIn').classList.toggle('on', food); $('tabOut').classList.toggle('on', !food);
}
$('tabIn').onclick = () => tab(true); $('tabOut').onclick = () => tab(false);

// ---------- food ----------
$('formIn').onsubmit = e => {
  e.preventDefault();
  const kcal = Math.round(+$('fKcal').value);
  const protein = r1(Math.max(0, +$('fProt').value || 0));
  if (!(kcal >= 0) || (kcal === 0 && !protein)) return;
  const name = $('fName').value.trim();
  day(cur).in.push({ id:uid(), name, kcal, protein, meal:$('fMeal').value });
  if (name) db.recent = [{name, kcal, protein}, ...db.recent.filter(r => r.name.toLowerCase() !== name.toLowerCase())].slice(0,8);
  $('fName').value = ''; $('fKcal').value = ''; $('fProt').value = '';
  save(); chips(); render();
};
function chips() {
  $('foodChips').innerHTML = db.recent.map((r,i) =>
    `<button type="button" data-i="${i}">${esc(r.name)} · ${r.kcal}${r.protein ? ' · ' + r1(r.protein) + 'g' : ''}</button>`).join('');
}
$('foodChips').onclick = e => {
  const r = db.recent[e.target.dataset.i]; if (!r) return;
  $('fName').value = r.name; $('fKcal').value = r.kcal; $('fProt').value = r.protein || '';
};

// ---------- exercise ----------
$('eAct').innerHTML = ACTIVITIES.map((a,i) => `<option value="${i}">${a[0]}</option>`).join('') +
  '<option value="custom">Other (enter calories)</option>';
function autoBurn() {
  const a = ACTIVITIES[$('eAct').value], min = +$('eMin').value, kg = currentWeight();
  if (!a) { $('eAuto').textContent = ''; return; }
  if (min > 0 && kg > 0) { $('eKcal').value = Math.round(a[1] * kg * min / 60); $('eAuto').textContent = '(estimated)'; }
}
$('eAct').onchange = autoBurn; $('eMin').oninput = autoBurn;
$('formOut').onsubmit = e => {
  e.preventDefault();
  const kcal = Math.round(+$('eKcal').value); if (!(kcal > 0)) return;
  const a = ACTIVITIES[$('eAct').value], min = Math.round(+$('eMin').value) || 0;
  day(cur).out.push({ id:uid(), name: a ? a[0] : 'Exercise', kcal, min });
  $('eKcal').value = ''; $('eMin').value = '';
  save(); render();
};

for (const id of ['listIn','listOut']) $(id).onclick = e => {
  const b = e.target.closest('button.x'); if (!b) return;
  const d = day(cur); d[b.dataset.k] = d[b.dataset.k].filter(x => x.id !== b.dataset.id);
  save(); render();
};

// ---------- weight ----------
$('wDate').value = iso(new Date());
$('formW').onsubmit = e => {
  e.preventDefault();
  const kg = r1(+$('wKg').value), k = $('wDate').value;
  if (!(kg >= 20 && kg <= 400) || !k) return;
  db.weights[k] = kg;
  $('wKg').value = '';
  save(); render();
};
$('wList').onclick = e => {
  const b = e.target.closest('button.x'); if (!b) return;
  delete db.weights[b.dataset.w]; save(); render();
};

// ---------- profile fields ----------
const FIELDS = { pSex:'sex', pAge:'age', pH:'h', pW:'w', pSteps:'steps', pGoal:'goal', pProt:'protein' };
for (const [id, key] of Object.entries(FIELDS)) {
  $(id).value = db.profile[key];
  $(id).oninput = () => { db.profile[key] = $(id).value; save(); render(); };
}

// ---------- data ----------
function download(name, type, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('csv').onclick = () => {
  const q = s => '"' + String(s).replace(/"/g,'""') + '"';
  const lines = ['date,type,name,detail,calories,protein_g,weight_kg'];
  for (const k of Object.keys(db.days).sort()) {
    for (const e of db.days[k].in)  lines.push([k,'intake',q(e.name||'Food'),q(e.meal),e.kcal,e.protein||0,''].join(','));
    for (const e of db.days[k].out) lines.push([k,'burn',q(e.name),e.min?e.min+' min':'',-e.kcal,'',''].join(','));
  }
  for (const k of Object.keys(db.weights).sort()) lines.push([k,'weight','','','','',db.weights[k]].join(','));
  download('fuel.csv', 'text/csv', lines.join('\n'));
};
$('bkExport').onclick = () => download(`fuel-backup-${iso(new Date())}.json`, 'application/json', JSON.stringify(db, null, 1));
$('bkImport').onclick = () => $('bkFile').click();
$('bkFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (!s || typeof s.days !== 'object') throw 0;
    if (!confirm('Replace everything in the app with this backup?')) return;
    adopt(s); save(); location.reload();
  } catch { alert("That file isn't a Fuel backup."); }
};
$('wipe').onclick = () => {
  if (!confirm('Delete every logged entry, weigh-in and your profile? This cannot be undone.')) return;
  try { localStorage.removeItem(KEY); localStorage.removeItem(LEGACY_KEY); } catch {}
  location.reload();
};

chips(); render();
})();
