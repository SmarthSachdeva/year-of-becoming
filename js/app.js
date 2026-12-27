/* Application controller: render loop, modals, focus timer, voice input, drag-and-drop, and events */
'use strict';

const NAV = [
  ['today', 'sun', 'Today'],
  ['week', 'cal', 'Week'],
  ['map', 'map', 'Map'],
  ['notes', 'note', 'Notes'],
  ['year', 'target', 'Year'],
  ['me', 'user', 'Me']
];

let popMode = null; // null | 'edit' | 'timer' | 'calendar'

/* ---------- Focus Timer ---------- */
const timer = {
  running: false,
  durationSec: 25 * 60,
  remainingSec: 25 * 60,
  taskLabel: '',
  taskKey: '',
  taskId: '',
  intervalId: null
};

function playChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.6);
    });
  } catch (e) {}
}

function updateTimerUI() {
  const chip = document.getElementById('timerChip');
  if (chip) {
    const mins = Math.max(1, Math.round(timer.durationSec / 60));
    if (timer.running) {
      chip.className = 'btn timer-chip live';
      chip.innerHTML = `${ic('timer')}<span>${fmtClockMMSS(timer.remainingSec)}</span>`;
      chip.title = timer.taskLabel ? `Focusing: ${timer.taskLabel}` : 'Focus timer running — click to open';
    } else if (timer.remainingSec < timer.durationSec) {
      chip.className = 'btn timer-chip paused';
      chip.innerHTML = `${ic('timer')}<span>Paused · ${fmtClockMMSS(timer.remainingSec)}</span>`;
      chip.title = 'Focus timer paused — click to resume';
    } else {
      chip.className = 'btn timer-chip';
      chip.innerHTML = `${ic('timer')}<span>Focus ${mins}m</span>`;
      chip.title = `Start a ${mins}-minute focus session`;
    }
  }
  const face = document.getElementById('timerFace');
  if (face) face.textContent = fmtClockMMSS(timer.remainingSec);
  const toggleBtn = document.getElementById('timerToggleBtn');
  if (toggleBtn) toggleBtn.textContent = timer.running ? 'Pause' : (timer.remainingSec < timer.durationSec ? 'Resume' : 'Start');
  const ctaTitle = document.querySelector('.focus-cta.running .fcta-tx b');
  if (ctaTitle) ctaTitle.textContent = `${timer.running ? 'Focusing' : 'Paused'} · ${fmtClockMMSS(timer.remainingSec)}`;
  const pillSpan = document.querySelector('.focuspill.running span');
  if (pillSpan) pillSpan.textContent = fmtClockMMSS(timer.remainingSec);
}

function stopTimerInterval() {
  if (timer.intervalId) {
    clearInterval(timer.intervalId);
    timer.intervalId = null;
  }
  timer.running = false;
}

function startTimer() {
  if (timer.running) return;
  if (timer.remainingSec <= 0) timer.remainingSec = timer.durationSec;
  timer.running = true;
  timer.intervalId = setInterval(() => {
    timer.remainingSec = Math.max(0, timer.remainingSec - 1);
    updateTimerUI();
    if (timer.remainingSec === 0) {
      const mins = Math.max(1, Math.round(timer.durationSec / 60));
      stopTimerInterval();
      const D = day(ymd(new Date()));
      D.focusMin = (D.focusMin || 0) + mins;
      save();
      playChime();
      toast(`Focus session done! +${mins} min logged.`);
      if (popMode === 'timer') renderPop();
      render();
    }
  }, 1000);
  updateTimerUI();
}

function openTimerModal(k = '', id = '') {
  if (k && id) {
    const p = day(k).plan.find(x => x.id === id);
    if (p) {
      timer.taskLabel = p.text;
      timer.taskKey = k;
      timer.taskId = id;
    }
  }
  popMode = 'timer';
  renderPop();
}

/* ---------- Popovers / Modals ---------- */
function openEdit(k, id) {
  editing = { k, id };
  popMode = 'edit';
  renderPop();
  setTimeout(() => {
    const inp = document.querySelector('#pop [data-ed=text]');
    if (inp) inp.focus();
  }, 30);
}

function openCalendarModal() {
  popMode = 'calendar';
  renderPop();
}

function closePop() {
  editing = null;
  popMode = null;
  renderPop();
}

function renderPop() {
  const pop = document.getElementById('pop');
  if (!popMode) {
    pop.classList.remove('show');
    pop.innerHTML = '';
    return;
  }

  if (popMode === 'edit' && editing) {
    const p = day(editing.k).plan.find(x => x.id === editing.id);
    if (!p) { closePop(); return; }
    pop.innerHTML = `<section class="card">
      <div class="ch"><span class="ib">${ic('clock')}</span><h4>${DOWF[fromYmd(editing.k).getDay()]} ${nice(editing.k)}</h4><span class="sub"><a data-a="popClose">close</a></span></div>
      <div class="stack">
        <input data-ed="text" value="${esc(p.text)}">
        <div class="row">
          <div style="flex:1"><label class="f">Day</label><input type="date" data-ed="date" value="${editing.k}"></div>
          <div style="flex:1"><label class="f">Time</label><input type="time" data-ed="time" value="${p.time}"></div>
          <div style="flex:1"><label class="f">Length</label><select data-ed="dur">${[15, 30, 45, 60, 90, 120, 180, 240].map(m => `<option value="${m}" ${(p.dur || 60) === m ? 'selected' : ''}>${fmtDur(m)}</option>`).join('')}</select></div>
        </div>
        <div class="row wrap">
          <button class="btn sm ${p.top ? 'pri' : ''}" data-a="popTop">${ic('star')} ${p.top ? 'Top 3' : 'Pin Top 3'}</button>
          <button class="btn sm" data-a="popFocus">${ic('timer')} Start ${Math.max(1, Math.round(timer.durationSec / 60))}m timer</button>
          <button class="btn sm" data-a="popDone">${p.done ? 'Mark undone' : 'Mark done'}</button>
          <button class="btn sm warn" data-a="popDel">${armed === 'popDel' ? 'Sure?' : 'Delete'}</button>
          <span class="sp"></span>
          <button class="btn sm pri" data-a="popClose">Done</button>
        </div>
      </div>
    </section>`;
  } else if (popMode === 'timer') {
    const taskNote = timer.taskLabel ? `<div class="chip acc" style="margin-bottom:8px">${esc(timer.taskLabel)}</div>` : '';
    pop.innerHTML = `<section class="card center">
      <div class="ch" style="width:100%"><span class="ib">${ic('timer')}</span><h4>Focus Timer</h4><span class="sub"><a data-a="popClose">close</a></span></div>
      ${taskNote}
      <div class="timer-face" id="timerFace">${fmtClockMMSS(timer.remainingSec)}</div>
      <div class="row wrap" style="justify-content:center;margin:8px 0 14px">
        ${[15, 25, 50].map(m => `<button class="btn sm ${Math.round(timer.durationSec / 60) === m ? 'pri' : ''}" data-a="timerPreset" data-n="${m}">${m} min</button>`).join('')}
      </div>
      <div class="row wrap" style="justify-content:center">
        <button class="btn pri" id="timerToggleBtn" data-a="timerToggle">${timer.running ? 'Pause' : (timer.remainingSec < timer.durationSec ? 'Resume' : 'Start')}</button>
        <button class="btn" data-a="timerReset">Reset</button>
        ${timer.taskKey && timer.taskId ? `<button class="btn" data-a="timerCompleteTask">Complete task</button>` : ''}
      </div>
      <div class="mute small" style="margin-top:12px">Completed sessions automatically add to today's focus total.</div>
    </section>`;
  } else if (popMode === 'calendar') {
    pop.innerHTML = `<section class="card">
      <div class="ch"><span class="ib">${ic('sync')}</span><h4>System Calendar (.ics)</h4><span class="sub"><a data-a="popClose">close</a></span></div>
      <div class="stack">
        <p class="mute small" style="margin:0">Export standard <code>.ics</code> files (with recurring <code>RRULE</code> weekly blocks and reminders) to open directly in Apple Calendar, Outlook, or Google Calendar.</p>
        <div>
          <label class="f">Reminder alert</label>
          <select data-ch="reminderMin">
            ${[0, 5, 10, 15, 30, 60].map(m => `<option value="${m}" ${S.reminderMin === m ? 'selected' : ''}>${m === 0 ? 'No reminder' : m + ' min before'}</option>`).join('')}
          </select>
        </div>
        <div class="row wrap">
          <button class="btn pri sm" data-a="icsExport" data-scope="week">${ic('download')} This week</button>
          <button class="btn sm" data-a="icsExport" data-scope="today">${ic('download')} Today</button>
          <button class="btn sm" data-a="icsExport" data-scope="all">${ic('download')} All scheduled</button>
        </div>
        <div style="border-top:1px solid var(--line);padding-top:12px">
          <label class="f">Pull events from your system calendar into your planner</label>
          <label class="btn sm">${ic('upload')} Choose .ics file<input type="file" accept=".ics,text/calendar" data-ch="icsImport" hidden></label>
        </div>
      </div>
    </section>`;
  }

  pop.classList.add('show');
}

/* ---------- Theme & Render ---------- */
function applyTheme() {
  const b = document.body;
  b.dataset.look = S.look;
  b.style.setProperty('--acc', S.accent || LOOKS[S.look][1]);
  b.style.setProperty('--r', S.radius + 'px');
  if (S.look !== 'paper') b.style.setProperty('--glass', (S.glass / 100).toFixed(3));
  else b.style.removeProperty('--glass');
}

function render() {
  applyTheme();
  gid = 0;
  const bt = document.getElementById('brandTitle');
  if (bt) bt.textContent = `${S.year} Planner`;
  document.title = `${S.year} Planner - Year of Becoming`;
  document.getElementById('nav').innerHTML = NAV.map(([v, i, l]) =>
    `<button class="${view === v ? 'on' : ''}" data-a="nav" data-v="${v}">${ic(i)}<span>${l}</span></button>`
  ).join('');
  const viewFn = { today: vToday, week: vWeek, map: vMap, notes: vNotes, year: vYear, me: vMe }[view] || vToday;
  document.getElementById('app').innerHTML = viewFn();
  if (view === 'map') mapApply();
  tick();
  updateTimerUI();
}

function tick() {
  const n = new Date();
  document.getElementById('clock').innerHTML = `<b>${fmtT(pad(n.getHours()) + ':' + pad(n.getMinutes()))}</b>${DOW[n.getDay()]} ${n.getDate()} ${MON[n.getMonth()]}`;
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

function arm(key) {
  if (armed === key) { armed = null; return true; }
  armed = key;
  if (key === 'popDel') renderPop();
  else render();
  return false;
}

function focusRenamer() {
  const inp = document.getElementById('renamer');
  if (inp) { inp.focus(); inp.select(); }
}

function copyText(txt, msg) {
  const done = () => toast(msg);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(done, () => fallbackCopy(txt, done));
  } else {
    fallbackCopy(txt, done);
  }
}

function fallbackCopy(txt, done) {
  const t = document.createElement('textarea');
  t.value = txt;
  document.body.appendChild(t);
  t.select();
  try { document.execCommand('copy'); done(); }
  catch (e) { toast('Select and copy manually.'); }
  t.remove();
}

/* ---------- Voice input ---------- */
let rec = null;
function toggleMic(btn) {
  if (!window.isSecureContext) { toast('Voice input requires HTTPS.'); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Voice input is not supported in this browser.'); return; }
  if (rec) { rec.stop(); return; }
  rec = new SR();
  rec.continuous = true;
  rec.interimResults = false;
  rec.lang = navigator.language || 'en-US';
  const box = document.getElementById('dumpbox');
  rec.onresult = ev => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      if (ev.results[i].isFinal && box) {
        box.value += (box.value && !box.value.endsWith('\n') ? '\n' : '') + ev.results[i][0].transcript.trim();
      }
    }
  };
  rec.onend = () => { rec = null; btn.classList.remove('on'); };
  rec.onerror = ev => {
    const msg = ev && (ev.error === 'not-allowed' || ev.error === 'service-not-allowed')
      ? 'Microphone permission blocked. Allow mic access in browser settings.'
      : ev && ev.error === 'no-speech'
        ? 'No speech detected. Try again.'
        : 'Mic did not start. Check browser permissions.';
    toast(msg);
  };
  btn.classList.add('on');
  try {
    rec.start();
    toast('Listening… say one item, pause, say the next.');
  } catch (err) {
    rec = null;
    btn.classList.remove('on');
    toast('Mic did not start. Check browser permissions.');
  }
}

/* ---------- Click events ---------- */
let suppressClick = false;
document.addEventListener('click', e => {
  if (suppressClick) { suppressClick = false; return; }
  if (e.target.id === 'pop') { closePop(); render(); return; }
  const b = e.target.closest('[data-a]');
  if (!b) return;

  const a = b.dataset.a;
  const id = b.dataset.id;
  const k = b.dataset.k;
  const n = +b.dataset.n;
  const f = b.dataset.f;
  const today = ymd(new Date());
  if (!/Del$|wipe|quitReset|mapRebuild/.test(a)) armed = null;
  const find = arr => arr.find(x => x.id === id);

  switch (a) {
    case 'nav': view = b.dataset.v; renaming = null; window.scrollTo(0, 0); break;
    case 'plan': { const p = find(day(k).plan); if (p) p.done = !p.done; break; }
    case 'pinTop': {
      const D = day(k), p = find(D.plan);
      if (p) {
        if (!p.top && D.plan.filter(x => x.top).length >= 3) {
          toast('Unpin one of your Top 3 priorities first.');
          return;
        }
        p.top = !p.top;
        sortPlan(D.plan);
      }
      break;
    }
    case 'focusTask': openTimerModal(k, id); return;
    case 'timerOpen': openTimerModal(); return;
    case 'timerPreset':
      stopTimerInterval();
      timer.durationSec = n * 60;
      timer.remainingSec = n * 60;
      renderPop();
      updateTimerUI();
      return;
    case 'timerToggle':
      if (timer.running) stopTimerInterval();
      else startTimer();
      updateTimerUI();
      return;
    case 'timerReset':
      stopTimerInterval();
      timer.remainingSec = timer.durationSec;
      updateTimerUI();
      return;
    case 'timerCompleteTask': {
      const p = day(timer.taskKey).plan.find(x => x.id === timer.taskId);
      if (p) p.done = true;
      stopTimerInterval();
      save();
      closePop();
      toast('Task marked done.');
      break;
    }
    case 'calModal': openCalendarModal(); return;
    case 'syncNow': if (typeof syncCalendarNow === 'function') syncCalendarNow({ silent: false }); return;
    case 'icsExport': downloadIcsCalendar({ scope: b.dataset.scope || 'week' }); return;
    case 'edit': openEdit(k, id); return;
    case 'planDel': if (!arm(a + JSON.stringify({ k, id }))) return; day(k).plan = day(k).plan.filter(p => p.id !== id); break;
    case 'carryOne': {
      const fromD = day(b.dataset.from);
      const p = fromD.plan.find(x => x.id === id);
      if (p) {
        fromD.plan = fromD.plan.filter(x => x !== p);
        p.top = false;
        day(today).plan.push(p);
        sortPlan(day(today).plan);
        toast(`Moved "${p.text}" to today.`);
      }
      break;
    }
    case 'carryAll': {
      const fromD = day(b.dataset.from);
      const moving = fromD.plan.filter(p => !p.done && !p.fromTemplate);
      fromD.plan = fromD.plan.filter(p => p.done || p.fromTemplate);
      moving.forEach(p => { p.top = false; day(today).plan.push(p); });
      sortPlan(day(today).plan);
      toast(`Moved ${moving.length} task${moving.length === 1 ? '' : 's'} to today.`);
      break;
    }
    case 'carryList': {
      const fromD = day(b.dataset.from);
      const moving = fromD.plan.filter(p => !p.done && !p.fromTemplate);
      fromD.plan = fromD.plan.filter(p => p.done || p.fromTemplate);
      moving.forEach(p => S.list.unshift({ id: uid(), text: p.text, done: false }));
      toast(`Sent ${moving.length} task${moving.length === 1 ? '' : 's'} to your list.`);
      break;
    }
    case 'carryDismiss': S.dismissedCarryoverDate = today; break;
    case 'waterAdd': { const D = day(today); D.water = clamp(D.water + n, 0, 30); if (n > 0 && D.water === S.waterGoal) toast('Water goal hit.'); break; }
    case 'sleep': { const D = day(today); D.sleep = clamp((D.sleep || 7) + n, 0, 16); break; }
    case 'move': { const D = day(today); D.move = clamp(D.move + n, 0, 600); break; }
    case 'scale': { const D = day(today); D[f] = D[f] === n ? 0 : n; break; }
    case 'read': S.book.log[today] = Math.max(0, (S.book.log[today] || 0) + n); break;
    case 'bookNew': S.book = { title: '', pages: 0, log: {} }; break;
    case 'habit': { const h = find(S.habits); if (h) { if (h.log[k]) delete h.log[k]; else h.log[k] = true; } break; }
    case 'habitDel': if (!arm(a + JSON.stringify({ id }))) return; S.habits = S.habits.filter(h => h.id !== id); break;
    case 'hday': { const h = find(S.habits); if (h) { h.days = h.days.includes(n) ? h.days.filter(d => d !== n) : [...h.days, n]; if (!h.days.length) h.days = [n]; } break; }
    case 'list': { const l = find(S.list); if (l) l.done = !l.done; break; }
    case 'listDel': if (!arm(a + JSON.stringify({ id }))) return; S.list = S.list.filter(l => l.id !== id); break;
    case 'listClear': S.list = S.list.filter(l => !l.done); break;
    case 'quitReset': if (!arm(a + id)) return; { const q = find(S.quits); if (q) q.since = today; } toast('Back to day 0. Start again.'); break;
    case 'quitDel': if (!arm(a + JSON.stringify({ id }))) return; S.quits = S.quits.filter(q => q.id !== id); break;
    case 'step': { const g = find(S.goals); if (g && g.steps[n]) { g.steps[n].done = !g.steps[n].done; syncMapWithGoals(); } break; }
    case 'stepDel': if (!arm(a + JSON.stringify({ id, n: b.dataset.n }))) return; { const g = find(S.goals); if (g) { g.steps.splice(n, 1); syncMapWithGoals(); } } break;
    case 'goalDel': if (!arm(a + JSON.stringify({ id }))) return; S.goals = S.goals.filter(g => g.id !== id); syncMapWithGoals(); break;
    case 'wk': wk = n === 0 ? 0 : wk + n; break;
    case 'look': S.look = b.dataset.v; S.accent = ''; break;
    case 'accentReset': S.accent = ''; S.glass = 5; S.radius = 20; break;
    case 'clock': S.clock24 = !!n; break;
    case 'tplClear': S.template = {}; toast('Recurring template cleared.'); break;
    case 'mic': toggleMic(b); return;
    case 'noteNew': {
      const nn = { id: uid(), title: '', body: '', t: today };
      S.notes.unshift(nn);
      selNote = nn.id;
      save();
      render();
      const inp = document.querySelector('[data-in=noteTitle]');
      if (inp) inp.focus();
      return;
    }
    case 'noteSel': selNote = id; break;
    case 'noteDel': if (!arm(a + JSON.stringify({ id }))) return; S.notes = S.notes.filter(x => x.id !== id); selNote = null; break;

    /* Synced Map actions */
    case 'mapToggleStep': {
      const node = mapNodes()[selNode];
      if (!node || !node.stepId) return;
      const { step } = getGoalAndStep(node.goalId, node.stepId);
      if (step) step.done = !step.done;
      break;
    }
    case 'mapAdd': {
      const N = mapNodes();
      const p = N[selNode];
      if (!p) return;
      p.collapsed = false;
      if (p.id === 'root') {
        const newGoal = { id: uid(), title: 'New goal', area: 'Growth', why: '', steps: [] };
        S.goals.push(newGoal);
        syncMapWithGoals();
        selNode = `g:${newGoal.id}`;
      } else if (p.goalId && !p.stepId) {
        const { goal } = getGoalAndStep(p.goalId);
        if (goal) {
          const newStep = { id: uid(), t: 'New step', done: false };
          goal.steps.push(newStep);
          syncMapWithGoals();
          selNode = `s:${goal.id}:${newStep.id}`;
        }
      } else {
        const nid = uid();
        N[nid] = { id: nid, parent: p.id, label: 'New idea', collapsed: false };
        placeKids(p.id);
        selNode = nid;
      }
      renaming = selNode;
      save();
      render();
      focusRenamer();
      return;
    }
    case 'mapRename': renaming = selNode; render(); focusRenamer(); return;
    case 'mapDone': renaming = null; break;
    case 'mapDel': {
      if (!arm('mapDel' + selNode)) return;
      const N = mapNodes();
      const target = N[selNode];
      if (!target) return;
      if (target.goalId && !target.stepId) {
        S.goals = S.goals.filter(g => g.id !== target.goalId);
      } else if (target.goalId && target.stepId) {
        const { goal } = getGoalAndStep(target.goalId);
        if (goal) goal.steps = goal.steps.filter(s => s.id !== target.stepId);
      }
      const kill = new Set([selNode]);
      let grew = true;
      while (grew) {
        grew = false;
        Object.values(N).forEach(x => { if (kill.has(x.parent) && !kill.has(x.id)) { kill.add(x.id); grew = true; } });
      }
      kill.forEach(x => delete N[x]);
      selNode = null;
      syncMapWithGoals();
      break;
    }
    case 'mapFit': mapFit(); return;
    case 'mapRebuild': if (!arm('mapRebuild')) return; buildMap(); selNode = null; toast('Map layout reset.'); break;

    /* Popover actions */
    case 'popClose': closePop(); render(); return;
    case 'popDone': { const p = day(editing.k).plan.find(x => x.id === editing.id); if (p) p.done = !p.done; save(); renderPop(); render(); return; }
    case 'popTop': {
      const D = day(editing.k), p = D.plan.find(x => x.id === editing.id);
      if (p) {
        if (!p.top && D.plan.filter(x => x.top).length >= 3) { toast('Max 3 priorities per day.'); return; }
        p.top = !p.top;
        sortPlan(D.plan);
      }
      save(); renderPop(); render(); return;
    }
    case 'popFocus': openTimerModal(editing.k, editing.id); return;
    case 'popDel':
      if (!arm('popDel')) return;
      day(editing.k).plan = day(editing.k).plan.filter(x => x.id !== editing.id);
      closePop();
      save();
      render();
      return;

    /* AI prompts & Backup */
    case 'copyPrompt': copyText(PROMPT_SETUP(), 'Setup prompt copied. Paste into Claude or ChatGPT.'); return;
    case 'copyReview': copyText(PROMPT_REVIEW(), '30-day review prompt copied.'); return;
    case 'applyCfg':
      try {
        applyCfg(document.getElementById('cfg').value);
        save();
        view = 'today';
        render();
        window.scrollTo(0, 0);
        toast('Your year is ready.');
      } catch (err) {
        toast("Couldn't read that JSON. Copy the ```json ... ``` block.");
      }
      return;
    case 'export': {
      S.lastBackup = today;
      persistLocal();
      const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
      const u = URL.createObjectURL(blob);
      const l = document.createElement('a');
      l.href = u;
      l.download = `year-of-becoming-backup-${today}.json`;
      document.body.appendChild(l);
      l.click();
      l.remove();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
      toast('Backup saved to Downloads.');
      render();
      return;
    }
    case 'linkAutoSave': linkAutoSaveFile().then(() => render()); return;
    case 'unlinkAutoSave': unlinkAutoSaveFile(); render(); return;
    case 'example': loadExample(); view = 'today'; selNode = null; mv = null; toast('Example loaded. Erase it in Me anytime.'); window.scrollTo(0, 0); break;
    case 'wipe': if (!arm('wipe')) return; S = blank(); view = 'me'; mv = null; toast('Erased. Fresh start.'); break;
    default: return;
  }

  save();
  render();
});

/* ---------- Input, Change, Keydown, Submit ---------- */
document.addEventListener('input', e => {
  const el = e.target;
  const f = el.dataset.in;
  if (!f) return;

  if (f === 'line') day(el.dataset.k).line = el.value;
  else if (f === 'review') { const w = el.dataset.w; (S.reviews[w] = S.reviews[w] || {})[el.dataset.f] = el.value; }
  else if (['name', 'word', 'vision'].includes(f)) { S[f] = el.value; if (f === 'name' && S.map) syncMapWithGoals(); }
  else if (f === 'noteTitle' || f === 'noteBody') {
    const n = S.notes.find(x => x.id === selNote);
    if (n) { n[f === 'noteTitle' ? 'title' : 'body'] = el.value; n.t = ymd(new Date()); }
  } else if (f === 'mapLabel') {
    const n = mapNodes()[renaming];
    if (n) {
      n.label = el.value;
      if (n.goalId && !n.stepId) {
        const { goal } = getGoalAndStep(n.goalId);
        if (goal) goal.title = el.value;
      } else if (n.goalId && n.stepId) {
        const { step } = getGoalAndStep(n.goalId, n.stepId);
        if (step) step.t = el.value;
      }
      redrawMap();
    }
  } else if (f === 'wheel') {
    S.wheel[el.dataset.f] = +el.value;
    document.getElementById('radar').innerHTML = radar();
    document.getElementById('wv-' + el.dataset.f).textContent = el.value;
    const low = [...AREAS].sort((a, b) => S.wheel[a] - S.wheel[b])[0];
    document.getElementById('wlow').innerHTML = `Lowest right now: <b style="color:var(--acc)">${low}</b>. Start there.`;
  }
  save();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'renamer') { renaming = null; save(); render(); }
  if (e.key === 'Escape' && popMode) { closePop(); render(); }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.ed === 'text' && editing) {
    const p = day(editing.k).plan.find(x => x.id === editing.id);
    if (p && e.target.value.trim()) p.text = e.target.value.trim();
    closePop();
    save();
    render();
  }
});

document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.ed && editing) {
    const D = day(editing.k);
    const p = D.plan.find(x => x.id === editing.id);
    if (!p) return;
    const f = el.dataset.ed;
    if (f === 'text' && el.value.trim()) p.text = el.value.trim();
    if (f === 'time') p.time = el.value;
    if (f === 'dur') p.dur = +el.value;
    if (f === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(el.value) && el.value !== editing.k) {
      D.plan = D.plan.filter(x => x !== p);
      day(el.value).plan.push(p);
      editing.k = el.value;
    }
    sortPlan(day(editing.k).plan);
    save();
    render();
    renderPop();
    return;
  }

  const f = el.dataset.ch;
  if (!f) return;

  if (f === 'import') {
    const file = el.files[0];
    if (!file) return;
    file.text().then(t => {
      const s = JSON.parse(t);
      if (!s || !s.v) throw 0;
      S = Object.assign(blank(), s, { v: 3 });
      mv = null;
      syncMapWithGoals();
      save();
      view = 'today';
      render();
      toast('Backup loaded.');
    }).catch(() => toast('That file is not a valid planner backup.'));
    return;
  }

  if (f === 'icsImport') {
    const file = el.files[0];
    if (!file) return;
    file.text().then(t => {
      const res = importIcsText(t);
      save();
      closePop();
      render();
      toast(`Imported ${res.added} event${res.added === 1 ? '' : 's'}${res.skipped ? ` (${res.skipped} duplicate${res.skipped === 1 ? '' : 's'} skipped)` : ''}.`);
    }).catch(() => toast('Could not parse that .ics calendar file.'));
    return;
  }

  if (f === 'accent') S.accent = el.value;
  else if (f === 'radius') S.radius = +el.value;
  else if (f === 'glass') S.glass = +el.value;
  else if (f === 'reminderMin') S.reminderMin = Math.max(0, +el.value || 0);
  else if (f === 'year') { S.year = clamp(Math.round(+el.value) || defaultPlannerYear(), 2000, 2100); syncMapWithGoals(); }
  else if (['waterGoal', 'sleepGoal', 'moveGoal'].includes(f) && +el.value > 0) S[f] = +el.value;
  save();
  render();
});

function addParsedItem(parsed, fallbackDateKey, today) {
  if (parsed.repeatDays && parsed.repeatDays.length) {
    parsed.repeatDays.forEach(dow => {
      S.template[dow] = S.template[dow] || [];
      S.template[dow].push({ time: parsed.time || '', dur: parsed.dur || 60, text: parsed.text });
    });
    // Also refresh future unstarted days matching those weekdays
    for (let i = 0; i < 14; i++) {
      const d = addDays(fromYmd(today), i);
      if (!parsed.repeatDays.includes(d.getDay())) continue;
      const k = ymd(d);
      const D = day(k);
      if (!D.plan.some(p => p.text === parsed.text && p.time === (parsed.time || ''))) {
        D.plan.push({ id: uid(), time: parsed.time || '', dur: parsed.dur || 60, text: parsed.text, done: false, top: false, fromTemplate: true });
        sortPlan(D.plan);
      }
    }
    return `Added weekly (${parsed.repeatDays.map(d => DOW[d]).join(', ')})`;
  }
  const targetKey = parsed.date ? ymd(parsed.date) : fallbackDateKey;
  const D = day(targetKey);
  D.plan.push({ id: uid(), time: parsed.time || '', dur: parsed.dur || 60, text: parsed.text, done: false, top: false });
  sortPlan(D.plan);
  return `Added to ${DOWF[fromYmd(targetKey).getDay()]} ${nice(targetKey)}${parsed.time ? ' at ' + fmtT(parsed.time) : ''}`;
}

document.addEventListener('submit', e => {
  e.preventDefault();
  const fm = e.target;
  const kind = fm.dataset.form;
  const fd = new FormData(fm);
  const q = String(fd.get('q') || '').trim();
  const today = ymd(new Date());
  let refocus = null;

  switch (kind) {
    case 'plan':
    case 'quick': {
      if (!q) return;
      const base = kind === 'quick' ? (wk ? weekStart(wk) : new Date()) : fromYmd(fm.dataset.k);
      const parsed = parseQuick(q, base);
      toast(addParsedItem(parsed, fm.dataset.k || today, today));
      refocus = `[data-form="${kind}"]${fm.dataset.k ? `[data-k="${fm.dataset.k}"]` : ''} input`;
      break;
    }
    case 'dump': {
      const lines = String(fd.get('dump') || '').split(/\n+/).map(s => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
      if (!lines.length) return;
      let toPlan = 0, toList = 0;
      lines.forEach(line => {
        const p = parseQuick(line);
        if (p.date || p.time || p.repeatDays) { addParsedItem(p, today, today); toPlan++; }
        else { S.list.push({ id: uid(), text: line, done: false }); toList++; }
      });
      toast(`${toPlan} scheduled, ${toList} to your list`);
      break;
    }
    case 'list': if (!q) return; S.list.unshift({ id: uid(), text: q, done: false }); refocus = '[data-form="list"] input'; break;
    case 'book': { const t = String(fd.get('title') || '').trim(); if (!t) return; S.book = { title: t, pages: Math.max(0, +fd.get('pages') || 0), log: {} }; break; }
    case 'goal': {
      const t = String(fd.get('title') || '').trim();
      if (!t) return;
      S.goals.push({ id: uid(), title: t, area: fd.get('area'), why: '', steps: [] });
      syncMapWithGoals();
      break;
    }
    case 'step': {
      const g = S.goals.find(x => x.id === fm.dataset.id);
      if (!g || !q) return;
      g.steps.push({ id: uid(), t: q, done: false });
      syncMapWithGoals();
      refocus = `[data-form="step"][data-id="${g.id}"] input`;
      break;
    }
    case 'habit': if (!q) return; S.habits.push({ id: uid(), name: q, days: [0, 1, 2, 3, 4, 5, 6], log: {} }); break;
    case 'quit': if (!q) return; S.quits.push({ id: uid(), name: q, since: String(fd.get('since') || today) }); break;
    default: return;
  }

  save();
  render();
  if (refocus) { const el = document.querySelector(refocus); if (el) el.focus(); }
});

/* ---------- Dragging: Week blocks, Map nodes, Map pan ---------- */
let drag = null;
document.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const blk = e.target.closest('[data-blk]');
  if (blk) {
    const r = blk.getBoundingClientRect();
    drag = { type: 'blk', el: blk, id: blk.dataset.blk, k: blk.dataset.k, sx: e.clientX, sy: e.clientY, oy: e.clientY - r.top, moved: false };
    return;
  }
  const node = e.target.closest('[data-node]');
  if (node && mv) {
    const N = mapNodes();
    const root = node.dataset.node;
    const sub = [root];
    for (let i = 0; i < sub.length; i++) Object.values(N).forEach(x => { if (x.parent === sub[i]) sub.push(x.id); });
    drag = { type: 'node', id: root, sx: e.clientX, sy: e.clientY, moved: false, orig: sub.map(id => [id, N[id].x, N[id].y]) };
    return;
  }
  const svg = e.target.closest('#mapsvg');
  if (svg && mv) {
    drag = { type: 'pan', sx: e.clientX, sy: e.clientY, ox: mv.x, oy: mv.y, moved: false };
    svg.classList.add('panning');
  }
});

document.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.sx;
  const dy = e.clientY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  drag.moved = true;
  if (drag.type === 'blk') {
    drag.el.classList.add('dragging');
    drag.el.style.transform = `translate(${dx}px,${dy}px)`;
    drag.el.style.pointerEvents = 'none';
  } else if (drag.type === 'node') {
    const N = mapNodes();
    drag.orig.forEach(([id, x, y]) => {
      if (N[id] && x != null) { N[id].x = x + dx / mv.k; N[id].y = y + dy / mv.k; }
    });
    redrawMap();
  } else if (drag.type === 'pan') {
    mv.x = drag.ox + dx;
    mv.y = drag.oy + dy;
    mapApply();
  }
});

document.addEventListener('pointerup', e => {
  if (!drag) return;
  const d = drag;
  drag = null;
  const svg = document.getElementById('mapsvg');
  if (svg) svg.classList.remove('panning');

  if (d.type === 'blk') {
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    if (!d.moved) { openEdit(d.k, d.id); return; }
    const src = day(d.k);
    const p = src.plan.find(x => x.id === d.id);
    if (!p) return render();
    const hit = sel => [...document.querySelectorAll(sel)].find(el => {
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    const body = hit('[data-body]');
    const any = hit('[data-any]');
    if (body) {
      const r = body.getBoundingClientRect();
      const top = e.clientY - r.top - (d.el.classList.contains('blk') ? d.oy : 8);
      p.time = fromMin(clamp(H0 * 60 + Math.round(top / HPX * 4) * 15, H0 * 60, H1 * 60 - 15));
      moveTo(d.k, body.dataset.body, p);
    } else if (any) {
      p.time = '';
      moveTo(d.k, any.dataset.any, p);
    }
    save();
    render();
    return;
  }

  if (d.type === 'node') {
    if (!d.moved) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      const n = mapNodes()[d.id];
      if (n && kids(d.id).length && (selNode === d.id || n.collapsed)) {
        n.collapsed = !n.collapsed;
        if (!n.collapsed) placeKids(d.id);
      }
      selNode = d.id;
      renaming = null;
      save();
      render();
      return;
    }
    save();
    return;
  }

  if (d.type === 'pan' && !d.moved && (selNode || renaming)) {
    selNode = null;
    renaming = null;
    render();
  }
});

function moveTo(from, to, p) {
  if (from !== to) {
    day(from).plan = day(from).plan.filter(x => x !== p);
    day(to).plan.push(p);
  }
  sortPlan(day(to).plan);
}

document.addEventListener('dblclick', e => {
  const node = e.target.closest('[data-node]');
  if (!node) return;
  selNode = node.dataset.node;
  renaming = selNode;
  render();
  focusRenamer();
});

document.addEventListener('wheel', e => {
  const svg = e.target.closest && e.target.closest('#mapsvg');
  if (!svg || !mv) return;
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  const px = e.clientX - r.left - r.width / 2;
  const py = e.clientY - r.top - r.height / 2;
  const k2 = clamp(mv.k * Math.exp(-e.deltaY * 0.0015), 0.25, 2.5);
  const f = k2 / mv.k;
  mv.x = px - (px - mv.x) * f;
  mv.y = py - (py - mv.y) * f;
  mv.k = k2;
  mapApply();
}, { passive: false });

window.addEventListener('resize', () => { if (view === 'map') mapApply(); });

/* Register service worker when served over HTTP(S) */
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

let lastDay = ymd(new Date());
setInterval(() => {
  tick();
  const d = ymd(new Date());
  if (d !== lastDay) {
    lastDay = d;
    if (!document.activeElement || !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) render();
  }
}, 30000);

render();
if (typeof initLocalSync === 'function') initLocalSync();
