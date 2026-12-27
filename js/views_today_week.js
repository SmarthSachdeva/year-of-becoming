/* Shared mini-renderers + Today and Week views */
'use strict';

let gid = 0;

function ring(p, sz = 132, sw = 11) {
  const r = (sz - sw) / 2;
  const c = 2 * Math.PI * r;
  const h = sz / 2;
  const g = 'rg' + (gid++);
  return `<svg class="ring" width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}">
    <defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--acc2)"/><stop offset="1" stop-color="var(--acc)"/></linearGradient></defs>
    <circle cx="${h}" cy="${h}" r="${r}" stroke="var(--soft)" stroke-width="${sw}" fill="none"/>
    <circle cx="${h}" cy="${h}" r="${r}" stroke="url(#${g})" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - clamp(p, 0, 1))).toFixed(1)}" transform="rotate(-90 ${h} ${h})"/>
  </svg>`;
}

const card = (cls, icon, title, body, extra = '') =>
  `<section class="card ${cls}"><div class="ch"><span class="ib">${ic(icon)}</span><h4>${title}</h4>${extra ? `<span class="sub">${extra}</span>` : ''}</div>${body}</section>`;

const delBtn = (a, attrs) => {
  const key = a + JSON.stringify(attrs);
  return `<button class="x ${armed === key ? 'armed' : ''}" title="Delete" data-a="${a}" ${Object.entries(attrs).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${armed === key ? 'delete?' : '×'}</button>`;
};

function planLi(k, p) {
  const metaParts = [];
  if (p.time) metaParts.push(fmtDur(p.dur || 60));
  if (p.fromTemplate) metaParts.push('weekly');
  if (p.icsUid) metaParts.push('calendar');
  const isTimerTask = timer.taskKey === k && timer.taskId === p.id && (timer.running || timer.remainingSec < timer.durationSec);
  const timerMins = Math.max(1, Math.round(timer.durationSec / 60));
  return `<li class="${p.done ? 'done' : ''} ${p.top ? 'top' : ''}">
    <button class="chk ${p.done ? 'on' : ''}" data-a="plan" data-k="${k}" data-id="${p.id}" title="Toggle done"></button>
    <span class="tm">${fmtT(p.time)}</span>
    <span class="tx ed" data-a="edit" data-k="${k}" data-id="${p.id}">${esc(p.text)}${metaParts.length ? `<small>${metaParts.join(' · ')}</small>` : ''}</span>
    <button class="rowact ${p.top ? 'active' : ''}" data-a="pinTop" data-k="${k}" data-id="${p.id}" title="${p.top ? 'Unpin priority' : 'Pin as Top 3'}">${ic('star')}</button>
    ${p.done ? '' : `<button class="focuspill ${isTimerTask ? 'running' : ''}" data-a="focusTask" data-k="${k}" data-id="${p.id}" title="Focus on this task (${timerMins} min timer)">${ic('timer')}<span>${isTimerTask ? fmtClockMMSS(timer.remainingSec) : timerMins + 'm'}</span></button>`}
    ${delBtn('planDel', { k, id: p.id })}
  </li>`;
}

function planGrouped(k, plan) {
  if (!plan.length) {
    return `<div class="empty">Nothing planned yet. Try typing <code>"Gym tomorrow 7am"</code> or <code>"Standup every weekday 10am"</code> below.</div>`;
  }
  const g = { 'Top 3 Priorities': [], Morning: [], Afternoon: [], Evening: [], Anytime: [] };
  plan.forEach(p => {
    if (p.top) { g['Top 3 Priorities'].push(p); return; }
    if (!p.time) g.Anytime.push(p);
    else {
      const m = toMin(p.time);
      (m < 720 ? g.Morning : m < 1020 ? g.Afternoon : g.Evening).push(p);
    }
  });
  return Object.entries(g)
    .filter(([, v]) => v.length)
    .map(([name, v]) => `<div class="grp ${name === 'Top 3 Priorities' ? 'topgrp' : ''}">${name === 'Top 3 Priorities' ? ic('star') : ''}${name}</div><ul class="items">${v.map(p => planLi(k, p)).join('')}</ul>`)
    .join('');
}

function weekDots(h, end) {
  let out = '';
  for (let i = 6; i >= 0; i--) {
    const d = addDays(end, -i);
    const k = ymd(d);
    out += `<i class="${!h.days.includes(d.getDay()) ? '' : h.log[k] ? 'd' : (i ? 'm' : '')}" title="${DOW[d.getDay()]}"></i>`;
  }
  return `<div class="dots">${out}</div>`;
}

function glassSVG(p) {
  const H = 112, W = 84, lvl = 14 + (H - 22) * (1 - clamp(p, 0, 1));
  const g = 'wg' + (gid++), c = 'wc' + (gid++);
  return `<svg width="${W}" height="${H + 6}" viewBox="0 0 ${W} ${H + 6}">
    <defs>
      <linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--acc2)" stop-opacity=".95"/><stop offset="1" stop-color="var(--acc2)" stop-opacity=".55"/></linearGradient>
      <clipPath id="${c}"><path d="M8 8 L76 8 L68 ${H} Q67 ${H + 4} 63 ${H + 4} L21 ${H + 4} Q17 ${H + 4} 16 ${H} Z"/></clipPath>
    </defs>
    <g clip-path="url(#${c})"><rect x="0" y="0" width="${W}" height="${H + 6}" fill="rgba(255,255,255,.04)"/>${p > 0 ? `<g class="wv"><path d="M-60 ${lvl} q15 -6 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 V${H + 10} H-60 Z" fill="url(#${g})"/></g>` : ''}</g>
    <path d="M8 8 L76 8 L68 ${H} Q67 ${H + 4} 63 ${H + 4} L21 ${H + 4} Q17 ${H + 4} 16 ${H} Z" fill="none" stroke="color-mix(in srgb,var(--ink) 55%,transparent)" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M14 18 L19 ${H - 8}" stroke="rgba(255,255,255,.25)" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
}

/* ---------------- TODAY ---------------- */
function vToday() {
  const now = new Date();
  const k = ymd(now);
  const D = day(k);
  const Y = S.year;
  const start = new Date(Y, 0, 1);
  const end = new Date(Y + 1, 0, 1);
  let cd, pct;
  if (now < start) { cd = `<b>${Math.ceil((start - now) / 864e5)}</b> days until ${Y}`; pct = 0; }
  else if (now < end) { cd = `<b>${Math.ceil((end - now) / 864e5)}</b> days left in ${Y}`; pct = Math.round((now - start) / (end - start) * 100); }
  else { cd = `${Y} is complete`; pct = 100; }

  const hr = now.getHours();
  const greet = hr < 5 ? 'Still up' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const nm = now.getHours() * 60 + now.getMinutes();
  const nxt = D.plan.find(p => !p.done && p.top)
    || D.plan.find(p => !p.done && p.time && toMin(p.time) + (p.dur || 60) > nm)
    || D.plan.find(p => !p.done);

  // Banners: yesterday carry-over + backup reminder
  const banners = [];
  const carry = getYesterdayUnfinished(k);
  if (carry.items.length) {
    banners.push(`<div class="c12 banner">
      <span class="ib" style="color:var(--acc)">${ic('arrowR')}</span>
      <div class="btxt">
        <b>${carry.items.length} unfinished</b> from yesterday (${nice(carry.fromKey)}).
        <div class="carry-chips">
          ${carry.items.map(it => `<span class="carry-chip">${esc(it.text)} <a data-a="carryOne" data-from="${carry.fromKey}" data-id="${it.id}" title="Move to today">+today</a></span>`).join('')}
        </div>
      </div>
      <div class="row wrap">
        <button class="btn sm pri" data-a="carryAll" data-from="${carry.fromKey}">Move all to today</button>
        <button class="btn sm" data-a="carryList" data-from="${carry.fromKey}">Send to list</button>
        <button class="btn sm" data-a="carryDismiss">Dismiss</button>
      </div>
    </div>`);
  }

  const backupAge = daysSince(S.lastBackup);
  const hasMeaningfulData = S.goals.length || S.habits.length || Object.keys(S.days).length > 2;
  if (!autoSaveHandle && hasMeaningfulData && (backupAge === null || backupAge >= 7)) {
    banners.push(`<div class="c12 banner subtle">
      <span class="mute">${ic('download')}</span>
      <div class="btxt">${backupAge === null ? 'Single-device storage — save a quick backup so your year is safe.' : `Last backup was <b>${backupAge} days ago</b>.`}</div>
      <div class="row wrap">
        <button class="btn sm" data-a="export">Save backup</button>
        ${supportsFileAutoSave() ? `<button class="btn sm" data-a="linkAutoSave">Link auto-save file</button>` : ''}
      </div>
    </div>`);
  }

  const hero = `<section class="card c8 hero">
    <div class="hero-l"><div class="mon">${MON[now.getMonth()]}</div><div class="dnum disp">${now.getDate()}</div><div class="dow">${DOWF[now.getDay()]}</div></div>
    <div class="hero-r">
      <div class="greet disp">${greet}${S.name ? ', ' + esc(S.name) : ''}.</div>
      <div class="next">${nxt ? `Next up: <b>${esc(nxt.text)}</b>${nxt.time ? ' at ' + fmtT(nxt.time) : ''}` : D.plan.length ? 'Everything on today\'s plan is done.' : 'A clear day. Add a plan below.'}</div>
      <div class="cdrow"><span>${cd}</span><span>${pct ? pct + '% of ' + Y + ' gone' : MONF[now.getMonth()] + ' ' + now.getFullYear()}</span></div>
      <div class="bar"><i style="width:${Math.max(pct, 1)}%"></i></div>
      <div class="row wrap" style="margin-top:12px">
        ${S.word ? `<div class="word" style="margin:0">${ic('spark')} Word of the year <b>${esc(S.word)}</b></div>` : ''}
        ${D.focusMin ? `<span class="chip acc">${ic('clock')} ${fmtDur(D.focusMin)} focused today</span>` : ''}
        <button class="btn sm" data-a="calModal">${ic('sync')} Calendar (.ics)</button>
      </div>
      ${S.vision ? `<p class="vision">"${esc(S.vision)}"</p>` : `<p class="mute" style="margin:12px 0 0">Your year has no vision yet. <a data-a="nav" data-v="me">Set it up</a>, with or without AI.</p>`}
    </div>
  </section>`;

  const due = S.habits.filter(h => h.days.includes(now.getDay()));
  const pc = planCompletion(D.plan);
  const hDone = due.filter(h => h.log[k]).length;
  const weightTotal = (D.plan.length ? 1 : 0) + (due.length ? 1 : 0);
  const rp = weightTotal
    ? ((D.plan.length ? pc.ratio : 0) + (due.length ? hDone / due.length : 0)) / weightTotal
    : 0;
  const timerMins = Math.max(1, Math.round(timer.durationSec / 60));
  const timerActive = timer.running || timer.remainingSec < timer.durationSec;
  const ringCard = card('c4', 'check', 'Today', `<div class="center">
    <div class="ringwrap">${ring(rp, 162, 14)}<div class="in"><div class="big">${Math.round(rp * 100)}<small>%</small></div><div class="mute small">${pc.done + hDone} of ${pc.total + due.length} done</div></div></div>
    <div class="mute small" style="margin-top:10px">${rp >= 1 && weightTotal ? 'Full ring. Good day.' : 'Top 3 priorities count 2× in your ring'}</div>
    <button class="focus-cta ${timerActive ? 'running' : ''}" data-a="timerOpen">
      <span class="fcta-ic">${ic('timer')}</span>
      <span class="fcta-tx">
        <b>${timerActive ? (timer.running ? `Focusing · ${fmtClockMMSS(timer.remainingSec)}` : `Paused · ${fmtClockMMSS(timer.remainingSec)}`) : `Start ${timerMins}m focus session`}</b>
        <small>${timerActive ? (timer.taskLabel ? esc(timer.taskLabel) : 'Tap to open timer') : (D.focusMin ? `${fmtDur(D.focusMin)} focused today` : 'Timed Pomodoro session with chime')}</small>
      </span>
    </button>
  </div>`);

  const plan = card('c5', 'list', "Today's plan",
    planGrouped(k, D.plan) + `<form class="add" data-form="plan" data-k="${k}"><input name="q" placeholder='Add: "Deep work 9am 90 min" or "Review Jan 15"' autocomplete="off"></form>`,
    `${pc.done} of ${pc.total}`
  );

  const hasMic = !!(window.SpeechRecognition || window.webkitSpeechRecognition) && !!window.isSecureContext;
  const dump = card('c4', 'spark', 'Clear your head', `<form data-form="dump">
    <textarea id="dumpbox" name="dump" rows="5" placeholder="Type or speak, one per line:
dentist tue 4pm
gym every mon wed fri 7am
tax prep Jan 15
buy flowers"></textarea>
    <div class="row" style="margin-top:10px">
      ${hasMic ? `<button type="button" class="btn ico mic" data-a="mic" title="Speak">${ic('mic')}</button>` : ''}
      <span class="mute small" style="flex:1">Dates, times &amp; "every..." rules land in your schedule.${hasMic ? '' : ' Voice input needs HTTPS in a supported browser.'}</span>
      <button class="btn pri sm">Sort it</button>
    </div>
  </form>`);

  const moods = ['Low', 'Meh', 'Okay', 'Good', 'Great'];
  const scaleRow = f => `<div class="scale">${moods.map((m, i) => `<button class="${D[f] === i + 1 ? 'on' : ''}" data-a="scale" data-f="${f}" data-n="${i + 1}">${f === 'mood' ? m : i + 1}</button>`).join('')}</div>`;
  let ms = 0, mc = 0;
  for (let i = 0; i < 7; i++) { const p = peek(ymd(addDays(now, -i))); if (p.mood) { ms += p.mood; mc++; } }
  const check = card('c3', 'smile', 'Check-in', `<label class="f">Mood</label>${scaleRow('mood')}<label class="f" style="margin-top:12px">Energy</label>${scaleRow('energy')}<div class="mute small" style="margin-top:12px">${mc ? `Your week has felt <b style="color:var(--ink)">${moods[Math.round(ms / mc) - 1].toLowerCase()}</b>` : 'Ten seconds. Once a day.'}</div>`);

  const wp = D.water / S.waterGoal;
  const water = card('c3', 'drop', 'Water', `<div class="water"><button class="glassbtn" data-a="waterAdd" data-n="1" title="Add a glass">${glassSVG(wp)}</button><div><div class="big">${D.water}<small>/ ${S.waterGoal}</small></div><div class="pips">${Array.from({ length: S.waterGoal }, (_, i) => `<i class="${i < D.water ? 'on' : ''}"></i>`).join('')}</div><div class="row"><button class="btn ico sm" data-a="waterAdd" data-n="-1">−</button><button class="btn ico sm pri" data-a="waterAdd" data-n="1">${ic('plus')}</button></div></div></div>`, wp >= 1 ? 'goal hit' : 'tap the glass');

  let sb = '', ss = 0, sc = 0;
  for (let i = 6; i >= 0; i--) {
    const d = addDays(now, -i), v = peek(ymd(d)).sleep || 0;
    if (v) { ss += v; sc++; }
    sb += `<div class="${i ? '' : 'today'}"><i style="height:${clamp(v / 11, 0, 1) * 100}%"></i><span>${DOW[d.getDay()][0]}</span></div>`;
  }
  const sleep = card('c3', 'moon', 'Sleep', `<div class="row"><div class="big">${D.sleep || '·'}<small>h</small></div><span class="sp"></span><button class="btn ico sm" data-a="sleep" data-n="-0.5">−</button><button class="btn ico sm" data-a="sleep" data-n="0.5">${ic('plus')}</button></div><div class="bars">${sb}</div>`, sc ? `7 night avg ${(ss / sc).toFixed(1)}h` : `goal ${S.sleepGoal}h`);

  const move = card('c3', 'move', 'Move', `<div class="row" style="gap:16px"><div class="ringwrap">${ring(D.move / S.moveGoal, 104, 10)}<div class="in"><b style="font-size:22px">${D.move}</b><span class="mute" style="font-size:10px">of ${S.moveGoal} min</span></div></div><div class="stack" style="flex:1"><div class="row wrap"><button class="btn sm" data-a="move" data-n="10">+10</button><button class="btn sm" data-a="move" data-n="30">+30</button><button class="btn sm" data-a="move" data-n="-10">−10</button></div><div class="mute small">${D.move >= S.moveGoal ? 'Ring closed.' : `${S.moveGoal - D.move} min to close it`}</div></div></div>`);

  const B = S.book;
  const read = Object.values(B.log).reduce((a, b) => a + b, 0);
  const tdy = B.log[k] || 0;
  let wkRead = 0;
  for (let i = 0; i < 7; i++) wkRead += B.log[ymd(addDays(now, -i))] || 0;
  const reading = card('c3', 'book', 'Reading',
    B.title
      ? `<div style="font-weight:700;margin-bottom:8px">${esc(B.title)}</div><div class="big">${tdy}<small>pages today</small></div><div class="row wrap" style="margin:12px 0"><button class="btn sm" data-a="read" data-n="1">+1</button><button class="btn sm" data-a="read" data-n="5">+5</button><button class="btn sm" data-a="read" data-n="10">+10</button><button class="btn sm" data-a="read" data-n="-1">−1</button></div><div class="bar"><i style="width:${B.pages ? clamp(read / B.pages, 0, 1) * 100 : 0}%"></i></div><div class="mute small" style="margin-top:6px">${read} of ${B.pages || '?'} · ${B.pages && read >= B.pages ? 'finished' : `${Math.max(0, B.pages - read)} to go`} · <a data-a="bookNew">new book</a></div>`
      : `<form data-form="book" class="stack"><input name="title" placeholder="What are you reading?"><input name="pages" type="number" min="1" placeholder="Total pages"><button class="btn sm pri">Start</button></form>`,
    B.title ? `${wkRead} this week` : ''
  );

  const habits = card('c6', 'bolt', 'Habits',
    S.habits.length
      ? `<ul class="items">${[...S.habits].sort((a, b) => b.days.includes(now.getDay()) - a.days.includes(now.getDay())).map(h => {
        const isDue = h.days.includes(now.getDay()), st = streak(h);
        return `<li class="${isDue ? '' : 'rest'} ${h.log[k] ? 'done' : ''}"><button class="chk ${h.log[k] ? 'on' : ''}" data-a="habit" data-id="${h.id}" data-k="${k}"></button><span class="tx">${esc(h.name)}${isDue ? '' : ' <span class="chip">rest day</span>'}</span>${weekDots(h, now)}<span class="streak">${st ? ic('flame') + st : ''}</span></li>`;
      }).join('')}</ul>`
      : `<div class="empty">No habits yet. Add them in <a data-a="nav" data-v="me">Me</a>.</div>`,
    `${hDone} of ${due.length} today`
  );

  const quits = card('c3', 'flame', 'Streaks',
    S.quits.length
      ? S.quits.map(q => {
        const n = Math.max(0, Math.floor((fromYmd(k) - fromYmd(q.since)) / 864e5));
        const nx = MILES.find(m => m > n) || n + 1;
        const pv = [...MILES].reverse().find(m => m <= n) || 0;
        return `<div class="quit"><div class="row"><span class="n">${n}</span><span class="tx"><b>${esc(q.name)}</b><br><span class="mute small">days · next milestone ${nx}</span></span></div><div class="bar" style="margin-top:8px"><i style="width:${(n - pv) / (nx - pv) * 100}%"></i></div></div>`;
      }).join('')
      : `<div class="empty">Count days since you quit something. Add one in <a data-a="nav" data-v="me">Me</a>.</div>`,
    'days since'
  );

  const past = Object.keys(S.days).filter(x => x < k && S.days[x].line).sort().slice(-3).reverse();
  const line = card('c3', 'pen', 'One line a day', `<textarea data-in="line" data-k="${k}" rows="3" placeholder="What is worth remembering about today?">${esc(D.line)}</textarea><div class="lines">${past.map(x => `<p><b>${nice(x)}</b>${esc(S.days[x].line)}</p>`).join('')}</div>`);

  const list = card('c5', 'grid', 'The list',
    `<form data-form="list"><input name="q" placeholder="Add a thing with no time on it" autocomplete="off"></form>` +
    (S.list.length ? `<ul class="items" style="margin-top:8px">${S.list.map(l => `<li class="${l.done ? 'done' : ''}"><button class="chk ${l.done ? 'on' : ''}" data-a="list" data-id="${l.id}"></button><span class="tx">${esc(l.text)}</span>${delBtn('listDel', { id: l.id })}</li>`).join('')}</ul>` : `<div class="empty" style="margin-top:8px">Things to do some day.</div>`) +
    (S.list.some(l => l.done) ? `<div style="margin-top:8px"><a class="small" data-a="listClear">Clear done</a></div>` : ''),
    `${S.list.filter(l => !l.done).length} open`
  );

  const goals = card('c7', 'target', `Goals for ${Y}`,
    S.goals.length
      ? S.goals.map(g => {
        const d = g.steps.filter(s => s.done).length, t = g.steps.length, nx = g.steps.find(s => !s.done);
        return `<div style="margin-bottom:14px"><div class="row"><span style="font-weight:700">${esc(g.title)}</span><span class="chip">${esc(g.area)}</span><span class="sp"></span><span class="mute small">${d}/${t}</span></div><div class="bar" style="margin-top:7px"><i style="width:${t ? d / t * 100 : 0}%"></i></div>${nx ? `<div class="mute small" style="margin-top:5px">Next step: ${esc(nx.t)}</div>` : ''}</div>`;
      }).join('')
      : `<div class="empty">No goals yet. <a data-a="nav" data-v="year">Add your first one</a>.</div>`,
    `<a data-a="nav" data-v="map">map</a> · <a data-a="nav" data-v="year">open</a>`
  );

  return `<div class="grid">${banners.join('')}${hero}${ringCard}${plan}${dump}${check}${water}${sleep}${move}${reading}${habits}${quits}${line}${list}${goals}</div>`;
}

/* ---------------- WEEK ---------------- */
function blocks(k, plan) {
  const timed = plan
    .filter(p => p.time)
    .map(p => { const s = toMin(p.time); return { p, s, e: s + (p.dur || 60) }; })
    .sort((a, b) => a.s - b.s);
  const lanes = [];
  timed.forEach(b => {
    let i = lanes.findIndex(e => e <= b.s);
    if (i < 0) { i = lanes.length; lanes.push(0); }
    lanes[i] = b.e;
    b.lane = i;
  });
  const n = Math.max(1, lanes.length);
  return timed.map(b => {
    const top = (clamp(b.s, H0 * 60, H1 * 60 - 15) - H0 * 60) / 60 * HPX;
    const h = Math.max(20, (Math.min(b.e, H1 * 60) - Math.max(b.s, H0 * 60)) / 60 * HPX - 3);
    return `<div class="blk ${b.p.done ? 'done' : ''} ${b.p.top ? 'top' : ''}" data-blk="${b.p.id}" data-k="${k}" style="top:${top}px;height:${h}px;left:calc(${b.lane * 100 / n}% + 3px);width:calc(${100 / n}% - 6px)"><b>${b.p.top ? '★ ' : ''}${esc(b.p.text)}</b>${h > 30 ? `<span>${fmtT(b.p.time)} · ${fmtDur(b.p.dur || 60)}</span>` : ''}</div>`;
  }).join('');
}

function vWeek() {
  const m = weekStart(wk);
  const days = [...Array(7)].map((_, i) => addDays(m, i));
  const tk = ymd(new Date());
  const wkey = ymd(m);
  const e = days[6];
  const now = new Date();
  const nm = now.getHours() * 60 + now.getMinutes();

  const head = `<div class="wtop">
    <div class="wtitle disp">${m.getDate()} ${MON[m.getMonth()]} to ${e.getDate()} ${MON[e.getMonth()]}</div>
    <span class="sp"></span>
    <button class="btn sm" data-a="calModal">${ic('sync')} System Calendar (.ics)</button>
    <button class="btn sm" data-a="wk" data-n="-1">‹</button>
    <button class="btn sm" data-a="wk" data-n="0">This week</button>
    <button class="btn sm" data-a="wk" data-n="1">›</button>
  </div>
  <form data-form="quick" style="margin-bottom:16px">
    <input name="q" placeholder='Try: "Dentist Tue 4pm", "Gym every mon wed fri 7am 1h", "Demo Jan 15 2pm", "Pay rent in 3 days"' autocomplete="off" style="padding:13px 16px;font-size:15px">
  </form>`;

  let g = `<div></div>` + days.map(d => `<div class="wh ${ymd(d) === tk ? 'today' : ''}"><div class="d">${DOW[d.getDay()]}</div><div class="n">${d.getDate()}</div></div>`).join('');
  g += `<div class="wlab">anytime</div>` + days.map(d => {
    const k = ymd(d), D = day(k);
    return `<div class="wany" data-any="${k}">${D.plan.filter(p => !p.time).map(p => `<div class="chipblk ${p.done ? 'done' : ''}" data-blk="${p.id}" data-k="${k}">${p.top ? '★ ' : ''}${esc(p.text)}</div>`).join('')}</div>`;
  }).join('');
  g += `<div class="gut" style="height:${(H1 - H0) * HPX}px">${[...Array(H1 - H0)].map((_, i) => i ? `<span style="top:${i * HPX}px">${fmtT(pad(H0 + i) + ':00')}</span>` : '').join('')}</div>`;
  g += days.map(d => {
    const k = ymd(d);
    return `<div class="wbody ${k === tk ? 'today' : ''}" data-body="${k}" style="height:${(H1 - H0) * HPX}px">${blocks(k, day(k).plan)}${k === tk && nm >= H0 * 60 ? `<div class="nowline" style="top:${(nm - H0 * 60) / 60 * HPX}px"></div>` : ''}</div>`;
  }).join('');

  const cal = `<section class="card c12" style="padding:14px 16px 16px">${head}<div class="wgrid">${g}</div><div class="mute small" style="margin-top:10px">Drag a block to move (15-min snap). Click to edit time, priority, or start a focus timer. Drag into "anytime" to unschedule.</div></section>`;

  const hg = S.habits.length
    ? `<table class="hg"><tr><th></th>${days.map(d => `<th>${DOW[d.getDay()]}</th>`).join('')}<th></th></tr>${S.habits.map(h => `<tr><td>${esc(h.name)}</td>${days.map(d => {
      const k = ymd(d), on = h.days.includes(d.getDay());
      return `<td><button class="cell ${h.log[k] ? 'on' : ''} ${on ? '' : 'off'}" ${on ? `data-a="habit" data-id="${h.id}" data-k="${k}"` : 'disabled'}></button></td>`;
    }).join('')}<td class="streak">${ic('flame')}${streak(h)}</td></tr>`).join('')}</table>`
    : `<div class="empty">No habits yet.</div>`;

  let sl = 0, sn = 0, wa = 0, foc = 0, hd = 0, ht = 0, pd = 0, pt = 0;
  days.forEach(d => {
    const k = ymd(d), p = peek(k);
    if (p.sleep) { sl += p.sleep; sn++; }
    wa += p.water || 0;
    foc += p.focusMin || 0;
    if (p.plan) { pt += p.plan.length; pd += p.plan.filter(x => x.done).length; }
    if (k <= tk) S.habits.forEach(h => { if (h.days.includes(d.getDay())) { ht++; if (h.log[k]) hd++; } });
  });
  const R = S.reviews[wkey] || {};
  const stat = (l, v) => `<div class="row" style="padding:7px 0;border-bottom:1px solid var(--line)"><span class="mute">${l}</span><span class="sp"></span><b class="num">${v}</b></div>`;
  const stats = card('c4', 'grid', 'The week in numbers',
    stat('Plans done', pt ? `${pd} of ${pt}` : '·') +
    stat('Habits kept', ht ? Math.round(hd / ht * 100) + '%' : '·') +
    stat('Focus time', foc ? fmtDur(foc) : '·') +
    stat('Average sleep', sn ? (sl / sn).toFixed(1) + 'h' : '·') +
    stat('Glasses of water', wa)
  );
  const review = card('c12', 'pen', 'Weekly review', `<div class="grid" style="gap:12px">${[['wins', 'What went well'], ['lessons', 'What I learned'], ['focus', 'Next week, one focus']].map(([f, l]) => `<div class="c4"><label class="f">${l}</label><textarea data-in="review" data-w="${wkey}" data-f="${f}" rows="4">${esc(R[f])}</textarea></div>`).join('')}</div>`);

  return `<div class="grid">${cal}${card('c8', 'bolt', 'Habits this week', hg)}${stats}${review}</div>`;
}
