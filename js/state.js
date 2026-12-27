/* Application state, persistence, File System auto-save, synced goals/map, streaks, and local insights */
'use strict';

function blank() {
  return {
    v: 3,
    name: '',
    word: '',
    vision: '',
    year: defaultPlannerYear(),
    look: 'aurora',
    accent: '',
    radius: 20,
    glass: 5,
    clock24: false,
    waterGoal: 8,
    sleepGoal: 8,
    moveGoal: 30,
    reminderMin: 15,
    lastBackup: '',
    dismissedCarryoverDate: '',
    goals: [],
    habits: [],
    quits: [],
    wheel: Object.fromEntries(AREAS.map(a => [a, 5])),
    days: {},
    template: {},
    book: { title: '', pages: 0, log: {} },
    list: [],
    reviews: {},
    map: null,
    notes: []
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.v) {
      const merged = Object.assign(blank(), parsed);
      merged.v = 3;
      if (!LOOKS[merged.look]) merged.look = 'aurora';
      return merged;
    }
  } catch (e) {}
  return null;
}

let S = load();
const firstRun = !S;
if (!S) S = blank();

let view = firstRun ? 'me' : 'today';
let wk = 0;
let armed = null;
let editing = null;
let selNote = null;
let mv = null;
let selNode = null;
let renaming = null;

/* Optional File System Access API handle for local-disk/iCloud/Dropbox auto-save */
let autoSaveHandle = null;
let autoSaveTimer = null;
let autoSaveName = '';

function supportsFileAutoSave() {
  return typeof window !== 'undefined' && !!window.isSecureContext && typeof window.showSaveFilePicker === 'function';
}

async function linkAutoSaveFile() {
  if (!supportsFileAutoSave()) {
    toast('Auto-save file link needs Chrome, Edge, or Brave on desktop.');
    return false;
  }
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: `year-of-becoming-autosave-${S.year}.json`,
      types: [{ description: 'JSON Backup', accept: { 'application/json': ['.json'] } }]
    });
    autoSaveHandle = handle;
    autoSaveName = handle.name || 'linked backup.json';
    await writeAutoSaveFile();
    S.lastBackup = ymd(new Date());
    persistLocal();
    toast(`Auto-saving to ${autoSaveName}`);
    return true;
  } catch (err) {
    if (err && err.name !== 'AbortError') toast('Could not link auto-save file.');
    return false;
  }
}

function unlinkAutoSaveFile() {
  autoSaveHandle = null;
  autoSaveName = '';
  toast('Auto-save file unlinked.');
}

async function writeAutoSaveFile() {
  if (!autoSaveHandle) return;
  try {
    const writable = await autoSaveHandle.createWritable();
    await writable.write(JSON.stringify(S, null, 2));
    await writable.close();
  } catch (err) {
    console.warn('Auto-save failed:', err);
  }
}

function persistLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {
    toast('Could not save. Is browser storage full?');
  }
}

function save() {
  persistLocal();
  if (typeof scheduleServerBackup === 'function') scheduleServerBackup();
  if (autoSaveHandle) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
      S.lastBackup = ymd(new Date());
      persistLocal();
      writeAutoSaveFile();
    }, 900);
  }
}

/* ---------- Daily records ---------- */
function day(k) {
  let D = S.days[k];
  if (!D) D = S.days[k] = { plan: null, water: 0, sleep: 0, move: 0, focusMin: 0, mood: 0, energy: 0, line: '' };
  if (typeof D.focusMin !== 'number') D.focusMin = 0;
  if (D.plan == null) {
    const tpl = S.template[fromYmd(k).getDay()] || [];
    D.plan = tpl.map(x => ({
      id: uid(),
      time: x.time || '',
      dur: x.dur || 60,
      text: x.text,
      done: false,
      top: false,
      fromTemplate: true
    }));
  }
  return D;
}
const peek = k => S.days[k] || {};
const sortPlan = p => p.sort((a, b) => {
  if ((a.top ? 1 : 0) !== (b.top ? 1 : 0)) return a.top ? -1 : 1;
  const ta = a.time || '99';
  const tb = b.time || '99';
  return ta < tb ? -1 : ta > tb ? 1 : 0;
});

function getYesterdayUnfinished(todayKey) {
  if (S.dismissedCarryoverDate === todayKey) return { fromKey: '', items: [] };
  const yKey = ymd(addDays(fromYmd(todayKey), -1));
  const yDay = S.days[yKey];
  if (!yDay || !Array.isArray(yDay.plan)) return { fromKey: yKey, items: [] };
  const items = yDay.plan.filter(p => !p.done && !p.fromTemplate);
  return { fromKey: yKey, items };
}

/* ---------- Streaks & scores ---------- */
function streak(h) {
  let d = new Date();
  let n = 0;
  for (let i = 0; i < 800; i++, d = addDays(d, -1)) {
    if (!h.days.includes(d.getDay())) continue;
    if (h.log[ymd(d)]) n++;
    else if (i === 0) continue;
    else break;
  }
  return n;
}

function planCompletion(plan) {
  if (!plan || !plan.length) return { done: 0, total: 0, ratio: 0 };
  let wSum = 0;
  let wDone = 0;
  plan.forEach(p => {
    const w = p.top ? 2 : 1;
    wSum += w;
    if (p.done) wDone += w;
  });
  return {
    done: plan.filter(p => p.done).length,
    total: plan.length,
    ratio: wSum ? wDone / wSum : 0
  };
}

function score(k) {
  const d = S.days[k];
  const dt = fromYmd(k);
  let pts = 0;
  let max = 2;
  if (d && d.plan && d.plan.length) {
    max++;
    pts += planCompletion(d.plan).ratio;
  }
  const due = S.habits.filter(h => h.days.includes(dt.getDay()));
  if (due.length) {
    max++;
    pts += due.filter(h => h.log[k]).length / due.length;
  }
  if (d) {
    pts += Math.min(1, (d.water || 0) / S.waterGoal);
    if (d.line) pts += 1;
  }
  return pts / max;
}

/* ---------- Single Source of Truth: Map <-> Goals sync ---------- */
function mapNodes() {
  if (!S.map || !S.map.nodes || !S.map.nodes.root) buildMap();
  return S.map.nodes;
}

function kids(id) {
  return Object.values(mapNodes()).filter(n => n.parent === id);
}

function depth(n) {
  const N = mapNodes();
  let d = 0;
  while (n && n.parent && N[n.parent]) {
    n = N[n.parent];
    d++;
  }
  return d;
}

function placeKids(pid) {
  const N = mapNodes();
  const p = N[pid];
  const all = kids(pid);
  if (!p || !all.some(n => n.x == null)) return;
  if (pid === 'root') {
    all.forEach((n, i) => {
      if (n.x == null) {
        const a = -Math.PI / 2 + i * 2 * Math.PI / all.length;
        n.x = Math.cos(a) * 240;
        n.y = Math.sin(a) * 195;
      }
    });
    return;
  }
  const r = N.root;
  const base = Math.atan2(p.y - r.y, p.x - r.x);
  const spread = Math.min(Math.PI * 1.15, all.length * 0.44);
  const R = 148 + all.length * 6;
  all.forEach((n, i) => {
    if (n.x == null) {
      const a = base - spread / 2 + (all.length > 1 ? i * spread / (all.length - 1) : spread / 2);
      n.x = p.x + Math.cos(a) * R;
      n.y = p.y + Math.sin(a) * R;
    }
  });
}

function buildMap() {
  const nodes = {
    root: {
      id: 'root',
      parent: null,
      label: `${S.name ? S.name + "'s" : 'My'} ${S.year} focus`,
      x: 0,
      y: 0,
      collapsed: false
    }
  };
  S.map = { nodes };
  S.goals.forEach(g => {
    const gid = `g:${g.id}`;
    nodes[gid] = { id: gid, parent: 'root', label: g.title, goalId: g.id, collapsed: true };
    g.steps.forEach((s, idx) => {
      const sid = s.id ? `s:${g.id}:${s.id}` : `s:${g.id}:${idx}`;
      if (!s.id) s.id = uid();
      nodes[sid] = {
        id: `s:${g.id}:${s.id}`,
        parent: gid,
        label: s.t,
        goalId: g.id,
        stepId: s.id,
        collapsed: false
      };
    });
  });
  if (!S.goals.length) {
    ['Health', 'Work', 'Money', 'People'].forEach(label => {
      const id = uid();
      nodes[id] = { id, parent: 'root', label, collapsed: false };
    });
  }
  placeKids('root');
  mv = null;
}

/* Reconcile map nodes with S.goals while keeping positions & custom freeform nodes */
function syncMapWithGoals() {
  if (!S.map || !S.map.nodes || !S.map.nodes.root) {
    buildMap();
    return;
  }
  const N = S.map.nodes;
  N.root.label = `${S.name ? S.name + "'s" : 'My'} ${S.year} focus`;

  const validGoalNodes = new Set();
  const validStepNodes = new Set();
  let needsRootPlace = false;

  S.goals.forEach(g => {
    const gid = `g:${g.id}`;
    validGoalNodes.add(gid);
    if (!N[gid]) {
      N[gid] = { id: gid, parent: 'root', label: g.title, goalId: g.id, collapsed: true };
      needsRootPlace = true;
    } else {
      N[gid].label = g.title;
      N[gid].goalId = g.id;
    }
    let needsChildPlace = false;
    g.steps.forEach(s => {
      if (!s.id) s.id = uid();
      const sid = `s:${g.id}:${s.id}`;
      validStepNodes.add(sid);
      if (!N[sid]) {
        N[sid] = { id: sid, parent: gid, label: s.t, goalId: g.id, stepId: s.id, collapsed: false };
        needsChildPlace = true;
      } else {
        N[sid].label = s.t;
        N[sid].parent = gid;
        N[sid].goalId = g.id;
        N[sid].stepId = s.id;
      }
    });
    if (needsChildPlace && N[gid].x != null) placeKids(gid);
  });

  Object.keys(N).forEach(id => {
    const n = N[id];
    if (n.goalId && !n.stepId && !validGoalNodes.has(id)) delete N[id];
    if (n.stepId && !validStepNodes.has(id)) delete N[id];
  });

  if (needsRootPlace) placeKids('root');
}

function getGoalAndStep(goalId, stepId) {
  const g = S.goals.find(x => x.id === goalId);
  if (!g) return { goal: null, step: null, stepIdx: -1 };
  if (!stepId) return { goal: g, step: null, stepIdx: -1 };
  const idx = g.steps.findIndex(s => s.id === stepId);
  return { goal: g, step: idx >= 0 ? g.steps[idx] : null, stepIdx: idx };
}

/* ---------- In-browser Insights (100% private, zero API) ---------- */
function computeInsights(daysBack = 30) {
  const now = new Date();
  const insights = [];
  const sleepHigh = [];
  const sleepLow = [];
  const dowStats = Array.from({ length: 7 }, () => ({ sum: 0, count: 0 }));
  let focusTotal = 0;
  let loggedDays = 0;
  let waterHits = 0;

  for (let i = 0; i < daysBack; i++) {
    const d = addDays(now, -i);
    const k = ymd(d);
    const p = peek(k);
    if (!p || (!p.plan && !p.water && !p.sleep && !p.mood && !p.focusMin)) continue;
    loggedDays++;
    focusTotal += p.focusMin || 0;
    if ((p.water || 0) >= S.waterGoal) waterHits++;
    if (p.sleep && p.mood) {
      if (p.sleep >= S.sleepGoal - 0.5) sleepHigh.push(p.mood);
      else sleepLow.push(p.mood);
    }
    const sc = score(k);
    if (sc > 0) {
      dowStats[d.getDay()].sum += sc;
      dowStats[d.getDay()].count++;
    }
  }

  const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
  if (sleepHigh.length >= 2 && sleepLow.length >= 2) {
    const hi = avg(sleepHigh);
    const lo = avg(sleepLow);
    if (Math.abs(hi - lo) >= 0.25) {
      insights.push({
        icon: 'moon',
        label: 'Sleep & mood',
        text: `On nights with ≥${S.sleepGoal - 0.5}h sleep, mood averages ${hi.toFixed(1)}/5 vs ${lo.toFixed(1)}/5 on shorter nights.`
      });
    }
  }

  const ratedDays = dowStats
    .map((x, idx) => ({ dow: DOWF[idx], avg: x.count ? x.sum / x.count : 0, count: x.count }))
    .filter(x => x.count >= 1);
  if (ratedDays.length >= 3) {
    ratedDays.sort((a, b) => b.avg - a.avg);
    const best = ratedDays[0];
    const hardest = ratedDays[ratedDays.length - 1];
    insights.push({
      icon: 'chart',
      label: 'Weekly rhythm',
      text: `Strongest day: ${best.dow} (${Math.round(best.avg * 100)}%). Toughest day: ${hardest.dow} (${Math.round(hardest.avg * 100)}%).`
    });
  }

  if (S.habits.length) {
    const rates = S.habits.map(h => {
      let due = 0;
      let hit = 0;
      for (let i = 0; i < daysBack; i++) {
        const d = addDays(now, -i);
        const k = ymd(d);
        if (h.days.includes(d.getDay())) {
          due++;
          if (h.log[k]) hit++;
        }
      }
      return { name: h.name, rate: due ? hit / due : 0, due };
    }).filter(x => x.due >= 3);
    if (rates.length) {
      rates.sort((a, b) => b.rate - a.rate);
      insights.push({
        icon: 'bolt',
        label: 'Most consistent habit',
        text: `${rates[0].name} at ${Math.round(rates[0].rate * 100)}% over the last ${daysBack} days.`
      });
    }
  }

  if (focusTotal > 0) {
    insights.push({
      icon: 'clock',
      label: 'Deep focus logged',
      text: `${fmtDur(focusTotal)} across the last ${daysBack} days.`
    });
  } else if (loggedDays > 0) {
    insights.push({
      icon: 'drop',
      label: 'Water consistency',
      text: `Hit your water goal on ${waterHits} of ${loggedDays} tracked day${loggedDays === 1 ? '' : 's'}.`
    });
  }

  return insights;
}

/* ---------- Demo data ---------- */
function loadExample() {
  const ex = {
    name: 'Alex',
    word: 'Steady',
    vision: `I want ${S.year} to feel calm and strong. Fit enough to run a half marathon, money I do not worry about, and evenings that belong to me.`,
    goals: [
      { title: 'Gym and workouts', area: 'Health', why: 'Strong at 30', steps: ['Chest', 'Back', 'Legs', 'Shoulders', 'Abs'] },
      { title: 'Run a half marathon', area: 'Health', why: 'Finish something hard', steps: ['Run 5k without stopping', 'Run 10k', 'Sign up for a race', 'Run 16k', 'Race day'] },
      { title: 'Six months of savings', area: 'Money', why: 'Sleep better', steps: ['Track spending for a month', 'Automate savings on payday', 'Hit 2 months', 'Hit 4 months', 'Hit 6 months'] },
      { title: 'Grow the business', area: 'Work', why: 'Build something of my own', steps: ['Pick one offer', 'Ten sales calls', 'First retainer', 'Hire help'] },
      { title: 'Travel goals', area: 'Fun', why: 'See more of the world', steps: ['Lisbon in spring', 'Japan in autumn'] }
    ],
    habits: [
      { name: 'Move for 30 minutes', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
      { name: 'Read before bed' },
      { name: 'Phone down by 10' },
      { name: 'Plan tomorrow', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'] }
    ],
    quits: [
      { name: 'No scrolling in bed', since: ymd(addDays(new Date(), -6)) },
      { name: 'No sugar on weekdays', since: ymd(addDays(new Date(), -13)) }
    ],
    wheel: { Health: 6, Mind: 7, Work: 8, Money: 4, Love: 8, Friends: 5, Fun: 4, Growth: 6 },
    week: {
      Mon: [{ time: '07:30', minutes: 15, text: 'Morning pages' }, { time: '09:30', minutes: 120, text: 'Deep work' }, { time: '18:00', minutes: 30, text: 'Walk' }],
      Tue: [{ time: '07:00', minutes: 60, text: 'Gym' }, { time: '10:00', minutes: 120, text: 'Deep work' }],
      Wed: [{ time: '07:30', minutes: 15, text: 'Morning pages' }, { time: '09:30', minutes: 120, text: 'Deep work' }, { time: '19:30', minutes: 120, text: 'Dinner with friends' }],
      Thu: [{ time: '07:00', minutes: 60, text: 'Gym' }, { time: '13:00', minutes: 60, text: 'Lunch with Sam' }, { time: '18:00', minutes: 30, text: 'Walk' }],
      Fri: [{ time: '07:30', minutes: 15, text: 'Morning pages' }, { time: '09:30', minutes: 90, text: 'Deep work' }, { time: '16:00', minutes: 30, text: 'Call mom' }],
      Sat: [{ time: '08:00', minutes: 90, text: 'Long run' }, { time: '11:00', minutes: 60, text: 'Farmers market' }],
      Sun: [{ time: '18:00', minutes: 30, text: 'Plan the week' }]
    },
    book: { title: 'The Psychology of Money', pages: 256 }
  };

  S = Object.assign(blank(), {
    look: S.look,
    accent: S.accent,
    radius: S.radius,
    glass: S.glass,
    clock24: S.clock24
  });
  applyCfg(JSON.stringify(ex));

  const now = new Date();
  for (let i = 75; i >= 1; i--) {
    const d = addDays(now, -i);
    const k = ymd(d);
    const D = day(k);
    D.water = 3 + ((i * 7) % 6);
    D.sleep = 6 + ((i * 3) % 5) * 0.5;
    D.move = (i % 3) * 15;
    D.focusMin = (i % 2) ? 25 + (i % 3) * 25 : 0;
    D.mood = D.sleep >= 7.5 ? 3 + (i % 3) : 2 + (i % 2);
    D.energy = 2 + ((i + 1) % 4);
    D.plan.forEach((p, j) => { p.done = (i + j) % 4 !== 0; });
    S.habits.forEach((h, j) => { if (h.days.includes(d.getDay()) && (i + j * 2) % 5 !== 0) h.log[k] = true; });
    if (i <= 24 && i % 2) S.book.log[k] = 6 + (i % 3) * 4;
  }

  // Seed one unfinished non-template task yesterday so the carry-over banner is easy to see
  day(ymd(addDays(now, -1))).plan.push({ id: uid(), time: '15:00', dur: 30, text: 'Send tax receipts', done: false, top: false });

  ['Long run in the rain. Felt great after.', 'Finally fixed the budget sheet.', 'Lunch with Maya, laughed a lot.', 'Hard day, still went for the walk.']
    .forEach((line, i) => { day(ymd(addDays(now, -(i + 1)))).line = line; });

  const t = day(ymd(now));
  if (t.plan.length < 3) {
    t.plan = [
      { id: uid(), time: '07:30', dur: 15, text: 'Morning pages', done: true, top: false },
      { id: uid(), time: '11:30', dur: 120, text: 'Deep work', done: false, top: true },
      { id: uid(), time: '18:00', dur: 30, text: 'Walk', done: false, top: false },
      { id: uid(), time: '19:30', dur: 120, text: 'Dinner with friends', done: false, top: false }
    ];
  } else {
    t.plan[0].done = true;
    if (t.plan[1]) t.plan[1].top = true;
  }
  sortPlan(t.plan);
  t.water = 3;
  t.sleep = 7.5;
  t.move = 20;
  t.focusMin = 25;
  t.mood = 4;
  t.energy = 3;
  S.habits[1].log[ymd(now)] = true;
  S.book.log[ymd(now)] = 12;

  [[0, 2], [1, 2], [2, 1], [3, 1]].forEach(([g, n]) => S.goals[g].steps.slice(0, n).forEach(s => { s.done = true; }));
  S.list = [
    { id: uid(), text: 'Book the flights', done: false },
    { id: uid(), text: 'Renew passport', done: false },
    { id: uid(), text: 'Order vitamins', done: false },
    { id: uid(), text: 'Send the invoice', done: true }
  ];
  S.notes = [
    { id: uid(), title: `Ideas for ${S.year}`, body: 'Learn to cook five dishes properly.\nA weekend with no phone every month.\nWrite to one old friend each week.', t: ymd(now) },
    { id: uid(), title: 'Gift list', body: 'Mom: the blue scarf\nSam: running watch strap', t: ymd(addDays(now, -3)) }
  ];
  syncMapWithGoals();
  const gymNode = Object.values(S.map.nodes).find(n => n.label === 'Gym and workouts');
  if (gymNode) {
    gymNode.collapsed = false;
    placeKids(gymNode.id);
  }
}
