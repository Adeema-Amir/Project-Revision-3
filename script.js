'use strict';
const KEY = 'prepMasterData_v1', AUTH = 'prepMasterAdmin';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const COLORS = ['#065F46', '#2563EB', '#F59E0B', '#8B5CF6', '#EF4444', '#0891B2', '#DB2777', '#65A30D'];
const iso = d => d.toLocaleDateString('en-CA');
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const todayISO = () => iso(new Date());
const daysLeft = d => Math.ceil((new Date(d + 'T09:00') - new Date()) / 864e5);
const fmtDate = d => new Date(d + 'T00:00').toLocaleDateString('en-GB', {day:'numeric', month:'short'});

/* ========== Default data (exam dates are relative to today) ========== */
const PRESET_OFFSETS = {Physics: 6, Mathematics: 9, Chemistry: 11, 'Computer Science': 14, English: 17};
function defaults() {
  const S = (name, diff, color) => ({id: uid(), name, examDate: addDays(PRESET_OFFSETS[name]), difficulty: diff, color, remaining: 5});
  const subjects = [S('Physics', 'High', COLORS[1]), S('Mathematics', 'High', COLORS[2]), S('Chemistry', 'Medium', COLORS[3]), S('Computer Science', 'Medium', COLORS[0]), S('English', 'Low', COLORS[4])];
  const T = {
    Physics: [['Simple Harmonic Motion & Waves', 'R'], ['Sound', 'R'], ['Geometrical Optics', 'P'], ['Electrostatics', 'P'], ['Current Electricity', 'N'], ['Electromagnetism', 'N'], ['Basic Electronics', 'N']],
    Mathematics: [['Quadratic Equations', 'R'], ['Theory of Quadratic Equations', 'R'], ['Variations', 'R'], ['Partial Fractions', 'P'], ['Sets & Functions', 'N'], ['Basic Statistics', 'N']],
    Chemistry: [['Chemical Equilibrium', 'R'], ['Acids, Bases & Salts', 'R'], ['Organic Chemistry', 'P'], ['Hydrocarbons', 'N'], ['Biochemistry', 'N'], ['Environmental Chemistry', 'N']],
    'Computer Science': [['Problem Solving & Algorithms', 'R'], ['Basics of C Programming', 'R'], ['Web Development: HTML & CSS', 'R'], ['JavaScript Basics', 'P'], ['Databases & SQL', 'N'], ['Networks & Security', 'N']],
    English: [['Reading Comprehension', 'R'], ['Grammar & Tenses', 'R'], ['Essay Writing', 'P'], ['Letters & Applications', 'N'], ['Poetry (Prescribed)', 'N']]
  };
  const ST = {R: 'Revised', P: 'In Progress', N: 'Not Started'}, chapters = [];
  subjects.forEach(s => T[s.name].forEach(([t, st], i) => chapters.push({id: uid(), sid: s.id, no: i + 1, title: t, status: ST[st], must: false, prev: null})));
  const y = new Date(); y.setDate(y.getDate() - 1);
  return {subjects, chapters, schedule: {}, settings: {hours: 4, points: 120, sessions: 12, streak: 4, lastActive: iso(y)}};
}
let db = load();
function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.subjects && d.chapters) return d; } catch (e) {} const d = defaults(); generate(d); localStorage.setItem(KEY, JSON.stringify(d)); return d; }
function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); }
const subj = id => db.subjects.find(s => s.id === id);
const chaps = sid => db.chapters.filter(c => c.sid === sid);
const pct = sid => { const c = chaps(sid); return c.length ? Math.round(c.filter(x => x.status === 'Revised').length / c.length * 100) : 0; };
const overall = () => db.chapters.length ? Math.round(db.chapters.filter(x => x.status === 'Revised').length / db.chapters.length * 100) : 0;
const isAdmin = () => sessionStorage.getItem(AUTH) === '1';

/* ========== Router ========== */
const PAGES = ['dashboard', 'generator', 'tracker', 'focus', 'admin'];
function route() {
  let h = location.hash.slice(1); if (!PAGES.includes(h)) h = 'dashboard';
  PAGES.forEach(p => $('page-' + p).classList.toggle('active', p === h));
  document.querySelectorAll('#navLinks a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + h));
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

/* ========== Smart schedule algorithm ========== */
function fmtTime(m) { const h = Math.floor(m / 60), mm = m % 60; return `${(h % 12) || 12}:${String(mm).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; }
function generate(d = db) {
  d.schedule = {};
  const DIFF = {High: 3, Medium: 2, Low: 1};
  for (let i = 0; i < 7; i++) {
    const date = addDays(i), active = d.subjects.filter(s => s.examDate > date);
    if (!active.length) { d.schedule[date] = []; continue; }
    const items = active.map(s => {
      const left = Math.max(1, Math.ceil((new Date(s.examDate + 'T09:00') - new Date(date + 'T08:00')) / 864e5));
      const pend = d.chapters.filter(c => c.sid === s.id && c.status !== 'Revised');
      const rem = d.chapters.some(c => c.sid === s.id) ? pend.length : s.remaining;
      return {s, pend, w: DIFF[s.difficulty] * (1 + 10 / left) * (1 + rem / 8)};
    });
    const totalW = items.reduce((a, b) => a + b.w, 0), pool = d.settings.hours * 60 - 15 * (items.length - 1);
    let t = 16 * 60;
    d.schedule[date] = items.sort((a, b) => b.w - a.w).map((it, k) => {
      const mins = Math.max(20, Math.round(pool * it.w / totalW / 5) * 5);
      const pend = it.pend.sort((a, b) => b.must - a.must), ch = pend.length ? pend[(i + k) % pend.length] : null;
      const b = {id: uid(), sid: it.s.id, start: fmtTime(t), end: fmtTime(t + mins), mins, cid: ch ? ch.id : null, topic: ch ? ch.title : 'General revision & past papers', prio: it.w > totalW / items.length * 1.2 ? 'High Priority' : 'Regular', done: false, auto: false};
      t += mins + 15; return b;
    });
  }
}
function award(pts) {
  const s = db.settings, t = todayISO(); s.points += pts;
  if (s.lastActive !== t) { const y = new Date(); y.setDate(y.getDate() - 1); s.streak = s.lastActive === iso(y) ? s.streak + 1 : 1; s.lastActive = t; }
}
function toggleBlock(date, id) {
  const b = (db.schedule[date] || []).find(x => x.id === id); if (!b) return;
  b.done = !b.done; const c = db.chapters.find(x => x.id === b.cid);
  if (b.done) { award(Math.round(b.mins / 5)); if (c && c.status !== 'Revised') { c.prev = c.status; c.status = 'Revised'; b.auto = true; } toast(`+${Math.round(b.mins / 5)} study points! 🎉`); }
  else { db.settings.points = Math.max(0, db.settings.points - Math.round(b.mins / 5)); if (c && b.auto) { c.status = c.prev || 'In Progress'; b.auto = false; } }
  save(); renderAll();
}

/* ========== Render: strip, nav, dashboard ========== */
function nextExam() { return [...db.subjects].filter(s => daysLeft(s.examDate) >= 0).sort((a, b) => a.examDate.localeCompare(b.examDate))[0]; }
function renderTop() {
  const n = nextExam();
  $('strip').innerHTML = n ? `📅 Next Exam: <b>${esc(n.name)} Paper</b> — <b>${daysLeft(n.examDate)} Days Left</b> &nbsp;|&nbsp; Today's Study Goal: <b>${db.settings.hours} Hours</b>` : '🎉 No upcoming exams — add a subject to begin planning!';
  $('readyBadge').textContent = `Syllabus Ready: ${overall()}%`;
  $('adminBtn').textContent = isAdmin() ? '✔ Exam Setup (Active)' : '🔒 Exam Setup (Admin)';
}
function renderDash() {
  const o = overall(), done = db.chapters.filter(c => c.status === 'Revised').length;
  $('ring').style.setProperty('--p', o); $('ringPct').textContent = o + '%';
  $('ptsChip').textContent = `⭐ ${db.settings.points} points`; $('streakChip').textContent = `🔥 ${db.settings.streak}-day streak`;
  $('kpis').innerHTML = [['📚', db.subjects.length + ' Subjects', 'Total Subjects Tracked'], ['✅', `${done} / ${db.chapters.length}`, 'Chapters Completed'], ['⏱', db.settings.hours.toFixed(1) + ' Hours / Day', 'Daily Study Target'], ['🍅', db.settings.sessions + ' Pomodoros', 'Focus Sessions Completed']]
    .map(k => `<div class="card kpi"><span>${k[0]} ${k[2]}</span><b>${k[1]}</b></div>`).join('');
  const tasks = db.schedule[todayISO()] || [];
  $('todayTasks').innerHTML = tasks.map(b => { const s = subj(b.sid); return `<label class="task ${b.done ? 'done' : ''}" style="margin:0"><input type="checkbox" data-b="${b.id}" ${b.done ? 'checked' : ''}><div class="tt"><b style="color:${s.color}">${esc(s.name)}</b> — ${esc(b.topic)}<small>${b.start} – ${b.end} • ${b.mins} min</small></div><span class="badge ${b.prio === 'Regular' ? 'Low' : 'High'}">${b.prio}</span></label>`; }).join('') || '<p class="muted">No tasks for today. Open the Schedule Generator to create your plan.</p>';
  $('subjGrid').innerHTML = db.subjects.map(s => {
    const d = daysLeft(s.examDate), p = pct(s.id), lvl = {High: 'Hard', Medium: 'Medium', Low: 'Easy'}[s.difficulty];
    return `<div class="card scard" style="--c:${s.color}"><span class="badge ${lvl}">${lvl}</span><h4>${esc(s.name)}</h4>
      <div class="meta">📅 ${fmtDate(s.examDate)} • <span class="${d <= 7 ? 'urgent' : ''}">${d < 0 ? 'Exam passed' : d + ' days left'}</span></div>
      <div class="bar"><i style="width:${p}%"></i></div><div class="meta" style="margin:6px 0 0">${p}% revised</div></div>`; }).join('');
  // smart tip
  const cand = db.subjects.filter(s => daysLeft(s.examDate) >= 0).map(s => ({s, score: (100 - pct(s.id)) / (daysLeft(s.examDate) + 1) * ({High: 1.5, Medium: 1.2, Low: 1}[s.difficulty])})).sort((a, b) => b.score - a.score)[0];
  if (!cand) { $('tipBox').className = 'card tip good'; $('tipBox').innerHTML = '<h3>💡 Smart Recommendation</h3><p>Add exams in the Schedule Generator to get personalised tips.</p>'; return; }
  const pend = chaps(cand.s.id).filter(c => c.status !== 'Revised').sort((a, b) => b.must - a.must).slice(0, 2).map(c => c.title);
  const p = pct(cand.s.id), d = daysLeft(cand.s.examDate);
  $('tipBox').className = 'card tip ' + (p >= 80 ? 'good' : '');
  $('tipBox').innerHTML = `<h3>💡 Smart Recommendation</h3><p>${p >= 80 ? '✅ Great work!' : '⚠ Alert:'} <b>${esc(cand.s.name)}</b> exam is in <b>${d} day${d === 1 ? '' : 's'}</b> and only <b>${p}%</b> revised${pend.length ? ' — prioritize <b>' + pend.map(esc).join('</b> & <b>') + '</b> today!' : '. Keep revising past papers!'}</p>`;
}
$('todayTasks').addEventListener('change', e => { if (e.target.dataset.b) toggleBlock(todayISO(), e.target.dataset.b); });

/* ========== Generator page ========== */
let dayIdx = 0;
function renderGenerator() {
  $('hrs').value = db.settings.hours; $('hrsLabel').textContent = db.settings.hours;
  $('subjList').innerHTML = db.subjects.map(s => `<div class="mini-item"><div><b style="color:${s.color}">${esc(s.name)}</b><small>${fmtDate(s.examDate)} • ${s.difficulty} difficulty</small></div><div class="acts"><button class="btn ghost sm" data-e="${s.id}">Edit</button><button class="btn red sm" data-d="${s.id}">✕</button></div></div>`).join('');
  const dates = Object.keys(db.schedule);
  $('dayTabs').innerHTML = dates.map((d, i) => `<button class="${i === dayIdx ? 'active' : ''}" data-i="${i}">${i === 0 ? 'Today' : new Date(d + 'T00:00').toLocaleDateString('en', {weekday: 'short', day: 'numeric'})}</button>`).join('');
  const date = dates[dayIdx], list = db.schedule[date] || [];
  $('schedule').innerHTML = list.map(b => { const s = subj(b.sid); if (!s) return ''; return `<div class="card block ${b.done ? 'done' : ''}" style="--c:${s.color}"><span class="mins">${b.mins} min</span><div class="time">${b.start} – ${b.end}</div><h4 style="color:${s.color}">${esc(s.name)} <span class="badge ${b.prio === 'Regular' ? 'Low' : 'High'}">${b.prio}</span></h4><p>🎯 Focus: ${esc(b.topic)}</p><button class="btn ${b.done ? 'ghost' : 'green'} sm" data-b="${b.id}" data-date="${date}">${b.done ? '↺ Undo' : '✔ Mark Done'}</button></div>`; }).join('') || '<div class="card muted">No blocks for this day — add subjects with future exam dates, then generate.</div>';
}
$('hrs').oninput = e => $('hrsLabel').textContent = e.target.value;
$('genBtn').onclick = () => {
  db.settings.hours = +$('hrs').value; generate(); dayIdx = 0; save(); renderAll();
  const n = (db.schedule[todayISO()] || []).length; $('genInfo').textContent = `✅ Plan generated: ${n} subject blocks today, ${db.settings.hours} hours/day for 7 days.`; toast('Optimal plan generated ⚡');
};
$('dayTabs').onclick = e => { const b = e.target.closest('button'); if (b) { dayIdx = +b.dataset.i; renderGenerator(); } };
$('schedule').onclick = e => { const b = e.target.closest('button'); if (b) toggleBlock(b.dataset.date, b.dataset.b); };
function resetSF() { $('subjForm').reset(); $('sfId').value = ''; $('sfTitle').textContent = '➕ Add / Configure Subject'; $('sfCancel').hidden = true; }
$('subjForm').onsubmit = e => {
  e.preventDefault(); const id = $('sfId').value;
  const o = {name: $('sfName').value.trim(), examDate: $('sfDate').value, difficulty: $('sfDiff').value, remaining: +$('sfRem').value || 0};
  if (id) Object.assign(subj(id), o); else db.subjects.push({id: uid(), color: COLORS[db.subjects.length % COLORS.length], ...o});
  db.settings.hours = +$('hrs').value; generate(); save(); resetSF(); renderAll(); toast('Subject saved & plan updated');
};
$('sfCancel').onclick = resetSF;
$('subjList').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.d && confirm('Remove this subject and its chapters?')) { db.subjects = db.subjects.filter(s => s.id !== b.dataset.d); db.chapters = db.chapters.filter(c => c.sid !== b.dataset.d); generate(); save(); renderAll(); }
  if (b.dataset.e) { const s = subj(b.dataset.e); $('sfId').value = s.id; $('sfName').value = s.name; $('sfDate').value = s.examDate; $('sfDiff').value = s.difficulty; $('sfRem').value = s.remaining; $('sfTitle').textContent = '✏ Edit Subject'; $('sfCancel').hidden = false; $('sfName').focus(); }
};

/* ========== Tracker ========== */
let trackF = 'all';
function renderTracker() {
  $('trackTabs').innerHTML = `<button data-f="all" class="${trackF === 'all' ? 'active' : ''}">All Subjects</button>` + db.subjects.map(s => `<button data-f="${s.id}" class="${trackF === s.id ? 'active' : ''}">${esc(s.name)}</button>`).join('');
  const opts = db.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  [$('cfSubj'), $('pfSubj'), $('focusSubj')].forEach(sel => { const v = sel.value; sel.innerHTML = opts; if (v && subj(v)) sel.value = v; });
  if (trackF !== 'all' && subj(trackF)) $('cfSubj').value = trackF;
  const list = db.chapters.filter(c => trackF === 'all' || c.sid === trackF);
  $('chapBody').innerHTML = list.map(c => { const s = subj(c.sid); if (!s) return ''; return `<tr><td><input type="checkbox" data-c="${c.id}" ${c.status === 'Revised' ? 'checked' : ''}></td><td>${c.no}</td><td>${c.must ? '⭐ ' : ''}${esc(c.title)}</td><td><span class="tag" style="background:${s.color}">${esc(s.name)}</span></td>
    <td><select data-s="${c.id}">${['Not Started', 'In Progress', 'Revised'].map(x => `<option ${x === c.status ? 'selected' : ''}>${x}</option>`).join('')}</select></td><td><button class="del" data-x="${c.id}" title="Delete">🗑</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted" style="text-align:center;padding:24px">No chapters yet.</td></tr>';
}
$('trackTabs').onclick = e => { const b = e.target.closest('button'); if (b) { trackF = b.dataset.f; renderTracker(); } };
$('chapBody').onchange = e => {
  const t = e.target, id = t.dataset.c || t.dataset.s; if (!id) return; const c = db.chapters.find(x => x.id === id);
  c.status = t.dataset.c ? (t.checked ? 'Revised' : 'Not Started') : t.value; save(); renderAll();
};
$('chapBody').onclick = e => { const b = e.target.closest('[data-x]'); if (b) { db.chapters = db.chapters.filter(c => c.id !== b.dataset.x); save(); renderAll(); } };
function addChapter(sid, title, must) { db.chapters.push({id: uid(), sid, no: chaps(sid).length + 1, title, status: 'Not Started', must, prev: null}); generate(); save(); renderAll(); }
$('chapForm').onsubmit = e => { e.preventDefault(); if (!db.subjects.length) return toast('Add a subject first'); addChapter($('cfSubj').value, $('cfTitle').value.trim(), false); $('cfTitle').value = ''; toast('Chapter added'); };

/* ========== Focus timer ========== */
let mode = {m: 25, brk: false}, left = 25 * 60, timer = null, endAt = 0;
function drawTimer() {
  const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');
  $('timerText').textContent = `${mm}:${ss}`; $('timerRing').style.setProperty('--p', left / (mode.m * 60) * 100);
  $('timerState').textContent = timer ? (mode.brk ? 'Break time ☕' : 'Focusing…') : (left === mode.m * 60 ? 'Ready' : 'Paused');
}
function stopT() { clearInterval(timer); timer = null; }
$('modeTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; stopT(); mode = {m: +b.dataset.m, brk: !!b.dataset.break}; left = mode.m * 60; document.querySelectorAll('#modeTabs button').forEach(x => x.classList.toggle('active', x === b)); drawTimer(); };
$('tStart').onclick = () => {
  if (timer) return; audio(); endAt = Date.now() + left * 1000;
  timer = setInterval(() => {
    left = Math.max(0, Math.round((endAt - Date.now()) / 1000)); drawTimer();
    if (left <= 0) { stopT(); chime(); if (!mode.brk) { db.settings.sessions++; award(10); save(); renderAll(); toast('Session complete! +10 points 🍅'); } else toast('Break over — back to work!'); left = mode.m * 60; drawTimer(); }
  }, 250); drawTimer();
};
$('tPause').onclick = () => { stopT(); drawTimer(); };
$('tReset').onclick = () => { stopT(); left = mode.m * 60; drawTimer(); };

function renderCountdowns() {
  $('cdGrid').innerHTML = [...db.subjects].sort((a, b) => a.examDate.localeCompare(b.examDate)).map(s => {
    const ms = new Date(s.examDate + 'T09:00') - new Date(), d = Math.floor(ms / 864e5), cls = ms < 0 ? '' : d <= 7 ? 'red' : d <= 14 ? 'amber' : '';
    const t = ms < 0 ? 'Exam passed' : `${d}d ${Math.floor(ms / 36e5) % 24}h ${Math.floor(ms / 6e4) % 60}m`;
    return `<div class="card cd ${cls}"><span class="tag" style="background:${s.color}">${esc(s.name)}</span><b>${t}</b><span class="muted">📅 ${fmtDate(s.examDate)} • ${s.difficulty} difficulty</span></div>`; }).join('');
}

/* ========== Admin ========== */
$('lBtn').onclick = () => {
  if ($('lUser').value.trim() === 'admin' && $('lPass').value === 'prep123') { sessionStorage.setItem(AUTH, '1'); $('lErr').textContent = ''; $('lPass').value = ''; renderAll(); toast('Admin unlocked'); }
  else $('lErr').textContent = '❌ Wrong username or password.';
};
$('lPass').addEventListener('keydown', e => e.key === 'Enter' && $('lBtn').click());
$('logout').onclick = () => { sessionStorage.removeItem(AUTH); renderAll(); toast('Logged out'); };
function renderAdmin() {
  $('loginView').hidden = isAdmin(); $('adminView').hidden = !isAdmin();
  $('datesheet').innerHTML = db.subjects.map(s => `<div class="ds-row"><b style="color:${s.color}">${esc(s.name)}</b><input type="date" data-ds="${s.id}" value="${s.examDate}"></div>`).join('');
}
$('pubDates').onclick = () => { document.querySelectorAll('[data-ds]').forEach(i => { if (i.value) subj(i.dataset.ds).examDate = i.value; }); generate(); save(); renderAll(); toast('Official datesheet published 📅'); };
$('presetDates').onclick = () => { db.subjects.forEach(s => { if (PRESET_OFFSETS[s.name] !== undefined) s.examDate = addDays(PRESET_OFFSETS[s.name]); }); generate(); save(); renderAll(); toast('Preset FBISE dates loaded'); };
$('pushForm').onsubmit = e => { e.preventDefault(); addChapter($('pfSubj').value, $('pfTitle').value.trim(), $('pfMust').checked); $('pfTitle').value = ''; toast('Pushed to student tracker ⭐'); };
$('resetBtn').onclick = () => { if (confirm('Restore all demo data?')) { db = defaults(); generate(); save(); dayIdx = 0; trackF = 'all'; renderAll(); toast('Demo data restored'); } };

/* ========== Init ========== */
function renderAll() { renderTop(); renderDash(); renderGenerator(); renderTracker(); renderCountdowns(); renderAdmin(); drawTimer(); route(); }
// refresh the schedule if the stored plan has no blocks for today (e.g. opened on a new day)
if (!(todayISO() in db.schedule)) { generate(); save(); }
$('yr').textContent = new Date().getFullYear();
renderAll();
setInterval(() => { renderCountdowns(); renderTop(); }, 30000);

/* ========== Dark mode ========== */
function setTheme(t) { document.documentElement.dataset.theme = t; $('themeBtn').textContent = t === 'dark' ? '☀️' : '🌙'; try { localStorage.setItem('prepTheme', t); } catch (e) {} }
$('themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
setTheme((() => { try { return localStorage.getItem('prepTheme') || 'light'; } catch (e) { return 'light'; } })());

/* ========== Timer sound ========== */
let ac = null, soundOn = localStorage.getItem('prepSound') !== 'off';
const drawSound = () => $('soundBtn').textContent = soundOn ? '🔔 Sound: On' : '🔕 Sound: Off';
function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) {} }
function chime() {
  if (!soundOn) return; audio(); if (!ac) return;
  [660, 880, 1100].forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.28;
    o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.28);
  });
}
$('soundBtn').onclick = () => { soundOn = !soundOn; localStorage.setItem('prepSound', soundOn ? 'on' : 'off'); drawSound(); if (soundOn) chime(); };
drawSound();

/* ========== Printable weekly plan ========== */
$('printBtn').onclick = () => {
  const dates = Object.keys(db.schedule);
  if (!dates.length || dates.every(d => !db.schedule[d].length)) return toast('Generate a plan first');
  const n = nextExam();
  $('printArea').innerHTML = `<h1>🎯 PrepMaster — Weekly Revision Plan</h1><p>${db.settings.hours} study hours/day • Overall readiness: ${overall()}%${n ? ' • Next exam: ' + esc(n.name) + ' (' + fmtDate(n.examDate) + ')' : ''}</p>` +
    dates.map(d => {
      const rows = db.schedule[d].map(b => { const s = subj(b.sid); return s ? `<tr><td>${b.start} – ${b.end}</td><td><b>${esc(s.name)}</b></td><td>${b.mins} min</td><td>${esc(b.topic)}</td><td>${b.prio}</td><td>${b.done ? '☑' : '☐'}</td></tr>` : ''; }).join('');
      return `<div class="day"><h2>${new Date(d + 'T00:00').toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'})}</h2>${rows ? `<table><thead><tr><th>Time</th><th>Subject</th><th>Duration</th><th>Focus Topic</th><th>Priority</th><th>Done</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No study blocks.</p>'}</div>`;
    }).join('');
  window.print();
};


/* ========== Responsive menu ========== */
const navbar = document.querySelector('.navbar');
function setMenu(open) { navbar.classList.toggle('open', open); $('menuBtn').setAttribute('aria-expanded', open); }
$('menuBtn').onclick = () => setMenu(!navbar.classList.contains('open'));
navbar.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
window.addEventListener('hashchange', () => setMenu(false));
window.addEventListener('resize', () => { if (window.innerWidth > 1000) setMenu(false); });
