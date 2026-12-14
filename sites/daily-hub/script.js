{
/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + (Math.round(n * 100) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const dayKey = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };

// localStorage can be blocked, so every read/write is wrapped in try/catch
const store = {
  get(k, fallback) { try { const v = localStorage.getItem('hub.' + k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem('hub.' + k, JSON.stringify(v)); } catch {} }
};

const dateText = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
$('#menuDate').textContent = dateText;
$('#todayLine').textContent = dateText;


/* =========================================================
   1. THE SMART NAV
   - The hamburger toggles the drawer open and closed
   - The 3 lines morph into an X (CSS class "x")
   - Closes on: link click, dark backdrop click, Escape key,
     or when the window grows to desktop width
   - Keyboard focus moves into the menu and stays there while open
   - Header hides when you scroll down, comes back when you scroll up
   - Links highlight the current page and show live counts
   ========================================================= */
const bar = $('#bar'), burger = $('#burger'), menu = $('#menu'), scrim = $('#scrim');
const isMobile = matchMedia('(max-width: 859px)');
const isOpen = () => menu.classList.contains('open');

function openMenu() {
  menu.classList.add('anim', 'open');     // 'anim' turns on the slide only after you tap
  scrim.classList.add('show');
  burger.classList.add('x');
  burger.setAttribute('aria-expanded', 'true');
  burger.setAttribute('aria-label', 'Close menu');
  document.body.classList.add('lock');            // stop the page scrolling behind the menu
  requestAnimationFrame(() => (menu.querySelector('[aria-current]') || menu.querySelector('a')).focus());
}

function closeMenu(returnFocus = true) {
  if (!isOpen()) return;
  menu.classList.remove('open');
  scrim.classList.remove('show');
  burger.classList.remove('x');
  burger.setAttribute('aria-expanded', 'false');
  burger.setAttribute('aria-label', 'Open menu');
  document.body.classList.remove('lock');
  if (returnFocus) burger.focus();
}

// THE TOGGLE: one button, two states
burger.addEventListener('click', () => (isOpen() ? closeMenu() : openMenu()));

scrim.addEventListener('click', () => closeMenu());
menu.addEventListener('click', e => { if (e.target.closest('a')) closeMenu(false); });
$('.brand').addEventListener('click', () => closeMenu(false));
isMobile.addEventListener('change', () => { closeMenu(false); menu.classList.remove('anim'); });

document.addEventListener('keydown', e => {
  if (!isOpen()) return;
  if (e.key === 'Escape') closeMenu();
  if (e.key === 'Tab') {                           // keep Tab cycling inside the open menu
    const items = [burger, ...menu.querySelectorAll('a')];
    const i = items.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
    else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
  }
});

let lastY = scrollY;
addEventListener('scroll', () => {
  const y = scrollY;
  bar.classList.toggle('hide', y > lastY && y > 90 && !isOpen());
  bar.classList.toggle('lifted', y > 4);
  lastY = y;
}, { passive: true });

// Simple router: #tasks, #water, #focus, #habits
const views = ['tasks', 'water', 'focus', 'habits'];
function route() {
  const name = views.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'tasks';
  $$('.view').forEach(v => { v.hidden = v.dataset.view !== name; });
  $$('.menu a').forEach(a => a.dataset.view === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.body.dataset.view = name;
  bar.classList.remove('hide');
  scrollTo(0, 0);
}
addEventListener('hashchange', route);

// Live counts shown in the nav badges
function badges() {
  const left = tasks.filter(t => !t.done).length;
  $('#bTasks').textContent = tasks.length && !left ? 'All done' : left + ' left';
  $('#bWater').textContent = water.count + '/' + water.goal;
  $('#bFocus').textContent = running ? fmt(remaining) : focusStats.done + ' today';
  $('#bHabits').textContent = habits.filter(h => h.log[dayKey()]).length + '/' + habits.length;
}


/* =========================================================
   2. TASKS
   ========================================================= */
let tasks = store.get('tasks', [
  { id: 1, text: 'Pay the phone bill', done: true },
  { id: 2, text: '30-minute walk after lunch', done: true },
  { id: 3, text: 'Pick up dry cleaning before 6', done: false },
  { id: 4, text: 'Reply to Sam about Saturday', done: false },
  { id: 5, text: 'Buy oat milk, eggs and bananas', done: false },
  { id: 6, text: 'Read 20 pages', done: false }
]);
let filter = 'all';
let undo = null, toastTimer = 0;
const list = $('#taskList');

function saveTasks() { store.set('tasks', tasks); renderTasks(); }

function renderTasks() {
  const shown = tasks.filter(t => filter === 'all' || (filter === 'done') === t.done);
  list.innerHTML = shown.map(t => `
    <li class="${t.done ? 'done' : ''}" data-id="${t.id}">
      <label><input type="checkbox" ${t.done ? 'checked' : ''}><span>${esc(t.text)}</span></label>
      <button class="del" type="button" aria-label="Delete ${esc(t.text)}">×</button>
    </li>`).join('');
  const done = tasks.filter(t => t.done).length;
  $('#tDone').textContent = done;
  $('#tTotal').textContent = tasks.length;
  $('#tBar').style.width = tasks.length ? (done / tasks.length * 100) + '%' : '0';
  const empty = $('#emptyMsg');
  empty.hidden = shown.length > 0;
  empty.textContent = !tasks.length ? 'Your list is clear. Add something above.'
    : filter === 'done' ? 'Nothing finished yet. You have got this.' : 'Everything is done. Nice work.';
  badges();
}

$('#addForm').addEventListener('submit', e => {
  e.preventDefault();
  const input = $('#newTask'), text = input.value.trim();
  if (!text) return input.focus();
  tasks.push({ id: Date.now(), text, done: false });
  input.value = '';
  if (filter === 'done') setFilter('all');
  saveTasks();
});

list.addEventListener('change', e => {
  const id = +e.target.closest('li').dataset.id;
  const t = tasks.find(x => x.id === id);
  t.done = e.target.checked;
  saveTasks();
});

list.addEventListener('click', e => {
  const btn = e.target.closest('.del');
  if (!btn) return;
  const id = +btn.closest('li').dataset.id;
  const i = tasks.findIndex(x => x.id === id);
  const [removed] = tasks.splice(i, 1);
  saveTasks();
  toast(`Deleted "${removed.text}"`, () => { tasks.splice(i, 0, removed); saveTasks(); });
});

function setFilter(f) {
  filter = f;
  $$('[data-filter]').forEach(b => b.classList.toggle('on', b.dataset.filter === f));
  renderTasks();
}
$$('[data-filter]').forEach(b => b.addEventListener('click', () => setFilter(b.dataset.filter)));

$('#clearDone').addEventListener('click', () => {
  const before = tasks.slice();
  const n = tasks.filter(t => t.done).length;
  if (!n) return;
  tasks = tasks.filter(t => !t.done);
  saveTasks();
  toast(`Cleared ${n} finished task${n === 1 ? '' : 's'}`, () => { tasks = before; saveTasks(); });
});

function toast(msg, onUndo) {
  $('#toastMsg').textContent = msg;
  undo = onUndo;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').classList.remove('show'); undo = null; }, 5000);
}
$('#toastBtn').addEventListener('click', () => {
  if (undo) undo();
  undo = null;
  $('#toast').classList.remove('show');
});


/* =========================================================
   3. WATER
   ========================================================= */
let water = store.get('water', { day: dayKey(), count: 3, goal: 8 });
if (water.day !== dayKey()) water = { day: dayKey(), count: 0, goal: water.goal };

// Build the wavy water surface once
let d = 'M-60 0';
for (let x = -60; x <= 300; x += 5) d += ` L${x} ${(Math.sin(x / 60 * 2 * Math.PI) * 5).toFixed(2)}`;
$('#wave').setAttribute('d', d + ' L300 300 L-60 300 Z');

function renderWater() {
  const { count, goal } = water;
  const p = Math.min(count / goal, 1);
  $('#level').style.transform = `translateY(${30 + 232 * (1 - p)}px)`;
  $('#wCount').textContent = count;
  $('#wGoal').textContent = goal;
  $('#goal').value = goal;
  $('#goalOut').textContent = goal;
  const slots = Math.max(goal, count);
  $('#cups').innerHTML = Array.from({ length: slots }, (_, i) => `
    <button class="cup ${i < count ? 'full' : ''}" type="button" data-i="${i}" aria-label="Glass ${i + 1}${i < count ? ', filled' : ''}">
      <svg viewBox="0 0 28 34" aria-hidden="true"><path d="M3 3h22l-2.6 26.4a2.4 2.4 0 0 1-2.4 2.1H8a2.4 2.4 0 0 1-2.4-2.1z"/></svg>
    </button>`).join('');
  const left = goal - count;
  $('#wHint').textContent = left > 0
    ? `${left} more to go, about ${(left * 0.25).toFixed(2).replace(/\.?0+$/, '')} litres. Goal is ${(goal * 0.25).toFixed(2).replace(/\.?0+$/, '')} L.`
    : `Goal reached: ${(count * 0.25).toFixed(2).replace(/\.?0+$/, '')} litres today.`;
  $('#wMinus').disabled = count === 0;
  store.set('water', water);
  badges();
}

$('#wPlus').addEventListener('click', () => { water.count = Math.min(water.count + 1, 30); renderWater(); });
$('#wMinus').addEventListener('click', () => { water.count = Math.max(water.count - 1, 0); renderWater(); });
$('#wReset').addEventListener('click', () => { water.count = 0; renderWater(); });
$('#goal').addEventListener('input', e => { water.goal = +e.target.value; renderWater(); });
$('#cups').addEventListener('click', e => {
  const c = e.target.closest('.cup');
  if (!c) return;
  const i = +c.dataset.i;
  water.count = water.count === i + 1 ? i : i + 1;   // tap the last full glass to empty it
  renderWater();
});


/* =========================================================
   4. FOCUS TIMER
   ========================================================= */
const C = 2 * Math.PI * 104;                      // ring circumference
const prog = $('#prog');
prog.style.strokeDasharray = C;

$('#ticks').innerHTML = Array.from({ length: 60 }, (_, i) => {
  const a = i / 60 * 2 * Math.PI, long = i % 5 === 0, r1 = long ? 76 : 80, r2 = 86;
  return `<line class="tick ${long ? 'long' : ''}" x1="${120 + r1 * Math.sin(a)}" y1="${120 - r1 * Math.cos(a)}" x2="${120 + r2 * Math.sin(a)}" y2="${120 - r2 * Math.cos(a)}"/>`;
}).join('');

let focusStats = store.get('focus', { day: dayKey(), done: 2 });
if (focusStats.day !== dayKey()) focusStats = { day: dayKey(), done: 0 };
let mode = { name: 'Focus', min: 25 };
let total = 25 * 60000, remaining = total, endAt = 0, running = false, timer = 0, audio = null;

const fmt = ms => { const s = Math.ceil(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

function renderFocus() {
  $('#fTime').textContent = fmt(remaining);
  $('#fMode').textContent = mode.name + (running ? '' : remaining < total && remaining > 0 ? ' · paused' : '');
  prog.style.strokeDashoffset = C * (1 - remaining / total);
  $('#fStart').textContent = running ? 'Pause' : remaining < total && remaining > 0 ? 'Resume' : 'Start';
  $('#fDone').textContent = focusStats.done;
  const cycle = focusStats.done % 4;
  $('#dots').innerHTML = [0, 1, 2, 3].map(i => `<i class="${i < cycle ? 'on' : ''}"></i>`).join('');
  document.title = running ? fmt(remaining) + ' ' + mode.name + ' · Daily Hub' : 'Daily Hub';
  $$('#modes .chip').forEach(b => b.classList.toggle('on', b.dataset.mode === mode.name));
  badges();
}

function setMode(name, min) {
  clearInterval(timer);
  running = false;
  mode = { name, min };
  total = remaining = min * 60000;
  renderFocus();
}

function tick() {
  remaining = Math.max(0, endAt - Date.now());   // based on the clock, so it never drifts
  if (remaining === 0) return finish();
  renderFocus();
}

function finish() {
  clearInterval(timer);
  running = false;
  if (mode.name === 'Focus') {
    focusStats.done++;
    store.set('focus', focusStats);
    const longBreak = focusStats.done % 4 === 0;
    setMode(longBreak ? 'Long break' : 'Short break', longBreak ? 15 : 5);
    $('#fHint').textContent = longBreak ? 'Four in a row. Take a long break.' : 'Session done. Your break is ready.';
  } else {
    setMode('Focus', 25);
    $('#fHint').textContent = 'Break over. Ready for the next session?';
  }
  if ($('#fSound').checked) chime();
}

function chime() {
  try {
    const t = audio.currentTime;
    [880, 660, 990].forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.5);
      o.connect(g).connect(audio.destination);
      o.start(t + i * 0.22); o.stop(t + i * 0.22 + 0.55);
    });
  } catch {}
}

$('#fStart').addEventListener('click', () => {
  try { audio = audio || new AudioContext(); audio.resume(); } catch {}   // sound must be unlocked by a click
  if (running) { clearInterval(timer); running = false; renderFocus(); return; }
  if (remaining === 0) remaining = total;
  endAt = Date.now() + remaining;
  running = true;
  timer = setInterval(tick, 250);
  renderFocus();
});
$('#fReset').addEventListener('click', () => setMode(mode.name, mode.min));
$$('#modes .chip').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode, +b.dataset.min)));


/* =========================================================
   5. HABITS
   ========================================================= */
const dk = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
const lastDays = n => Array.from({ length: n }, (_, i) => {
  const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (n - 1 - i)); return d;
});

function sampleHabits() {
  const names = ['Gym or a run', 'Read 15 minutes', 'Study for an hour', 'Phone down by midnight'];
  const pattern = [[1, 1, 0, 1, 1, 1, 1], [1, 0, 1, 1, 0, 1, 0], [0, 1, 1, 1, 1, 1, 0], [1, 1, 1, 0, 1, 0, 0]];
  const days = lastDays(7);
  return names.map((name, i) => ({ id: i + 1, name, log: Object.fromEntries(days.filter((_, j) => pattern[i][j]).map(d => [dk(d), 1])) }));
}
let habits = store.get('habits', null) || sampleHabits();

// Days in a row, counting back from today (or yesterday if today isn't ticked yet)
function streak(h) {
  const d = new Date(); d.setHours(12, 0, 0, 0);
  if (!h.log[dk(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (h.log[dk(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function renderHabits() {
  const days = lastDays(7), today = dayKey();
  $('#habitList').innerHTML = habits.map(h => {
    const s = streak(h);
    return `<div class="habit" data-id="${h.id}">
      <div class="h-top">
        <span class="h-name">${esc(h.name)}</span>
        <span class="streak${s ? '' : ' none'}">${s ? s + '-day streak' : 'No streak yet'}</span>
        <button class="del" type="button" aria-label="Delete ${esc(h.name)}">×</button>
      </div>
      <div class="days">${days.map(d => {
        const k = dk(d), on = !!h.log[k];
        return `<button class="day${on ? ' on' : ''}${k === today ? ' today' : ''}" type="button" data-k="${k}" aria-pressed="${on}"
          aria-label="${esc(h.name)}, ${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}">
          <small>${d.toLocaleDateString(undefined, { weekday: 'short' })}</small>${d.getDate()}</button>`;
      }).join('')}</div>
    </div>`;
  }).join('');
  $('#hDone').textContent = habits.filter(h => h.log[today]).length;
  $('#hTotal').textContent = habits.length;
  $('#habitEmpty').hidden = habits.length > 0;
  store.set('habits', habits);
  badges();
}

$('#habitList').addEventListener('click', e => {
  const card = e.target.closest('.habit');
  if (!card) return;
  const h = habits.find(x => x.id === +card.dataset.id);
  const day = e.target.closest('.day');
  if (day) {
    const k = day.dataset.k;
    if (h.log[k]) delete h.log[k]; else h.log[k] = 1;
    renderHabits();
    $(`.habit[data-id="${h.id}"] .day[data-k="${k}"]`).focus();   // keep keyboard focus in place
    return;
  }
  if (e.target.closest('.del')) {
    const i = habits.indexOf(h);
    habits.splice(i, 1);
    renderHabits();
    toast(`Deleted "${h.name}"`, () => { habits.splice(i, 0, h); renderHabits(); });
  }
});

$('#habitForm').addEventListener('submit', e => {
  e.preventDefault();
  const input = $('#newHabit'), name = input.value.trim();
  if (!name) return input.focus();
  habits.push({ id: Date.now(), name, log: {} });
  input.value = '';
  renderHabits();
});


/* ---------- Start up ---------- */
renderTasks();
renderWater();
renderFocus();
renderHabits();
route();
}
