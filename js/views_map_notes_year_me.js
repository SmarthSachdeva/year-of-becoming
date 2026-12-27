/* Synced Map view, Notes view, Year view (with Insights + Life Wheel), and Me view */
'use strict';

/* ---------------- SYNCED MAP ---------------- */
function visibleNodes() {
  const N = mapNodes();
  const out = [];
  Object.values(N).forEach(n => {
    let v = true;
    let q = n;
    while (q.parent) {
      q = N[q.parent];
      if (!q || q.collapsed) { v = false; break; }
    }
    if (v && n.x != null) out.push(n);
  });
  return out;
}

function wrapLabel(label, max) {
  const words = String(label).split(/\s+/);
  const lines = [];
  let cur = '';
  words.forEach(w => {
    if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  });
  if (cur) lines.push(cur);
  if (lines.length > 3) { lines.length = 3; lines[2] = lines[2].slice(0, max - 1) + '…'; }
  return lines.length ? lines : [''];
}

function mapInner() {
  const N = mapNodes();
  const vis = visibleNodes();
  const vs = new Set(vis.map(n => n.id));
  let links = '';
  let nodes = '';

  vis.forEach(n => {
    if (n.parent && vs.has(n.parent)) {
      const p = N[n.parent];
      const mx = (p.x + n.x) / 2;
      const my = (p.y + n.y) / 2;
      const dx = n.x - p.x;
      const dy = n.y - p.y;
      links += `<path class="link" d="M${p.x} ${p.y} Q${mx - dy * 0.12} ${my + dx * 0.12} ${n.x} ${n.y}"/>`;
    }
  });

  vis.sort((a, b) => depth(b) - depth(a)).forEach(n => {
    const d = depth(n);
    const ks = kids(n.id).length;
    const sel = selNode === n.id ? 'sel' : '';

    if (d <= 1) {
      const r = d === 0 ? 72 : 54;
      const lines = wrapLabel(n.label, d === 0 ? 12 : 11);
      const lh = d === 0 ? 17 : 13;

      // Synced progress ring on goal bubbles
      let progSvg = '';
      if (n.goalId && !n.stepId) {
        const { goal } = getGoalAndStep(n.goalId);
        if (goal && goal.steps.length) {
          const done = goal.steps.filter(s => s.done).length;
          const frac = done / goal.steps.length;
          const pr = r + 5;
          const circ = 2 * Math.PI * pr;
          progSvg = `<circle r="${pr}" fill="none" stroke="var(--soft)" stroke-width="3.2"/>
            <circle r="${pr}" fill="none" stroke="var(--acc2)" stroke-width="3.2" stroke-linecap="round"
              stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${(circ * (1 - frac)).toFixed(1)}" transform="rotate(-90)"/>`;
        }
      }

      nodes += `<g class="node ${sel}" data-node="${n.id}" transform="translate(${n.x} ${n.y})">
        <circle r="${r + 18}" fill="url(#halo)" opacity="${d === 0 ? 1 : .55}"/>
        <circle r="${r}" fill="var(--bg)"/>
        ${progSvg}
        <circle class="ring1" r="${r}" fill="${d === 0 ? 'url(#core)' : 'url(#bub)'}" stroke="color-mix(in srgb,var(--acc) ${d === 0 ? 70 : 45}%,transparent)" stroke-width="1.5"/>
        ${lines.map((l, i) => `<text class="lbl${d}" text-anchor="middle" y="${(i - (lines.length - 1) / 2) * lh + 4}">${esc(l)}</text>`).join('')}
        ${ks && n.collapsed ? `<g transform="translate(${r * 0.72} ${-r * 0.72})"><circle r="11" fill="var(--acc)"/><text text-anchor="middle" y="4" style="fill:var(--on);font-size:11px;font-weight:800">${ks}</text></g>` : ''}
        ${!ks && d === 1 ? `<text text-anchor="middle" y="${r - 12}" style="fill:var(--mute);font-size:9px;letter-spacing:.06em">add a step</text>` : ''}
      </g>`;
    } else {
      const { step } = n.stepId ? getGoalAndStep(n.goalId, n.stepId) : { step: null };
      const isDone = !!(step && step.done);
      const lines = wrapLabel(n.label, 18);
      const w = Math.max(...lines.map(l => l.length)) * 7 + (step ? 44 : 30);
      const h = lines.length * 15 + 14;
      const checkDot = step
        ? `<circle cx="${-w / 2 + 15}" cy="0" r="6" fill="${isDone ? 'var(--acc2)' : 'none'}" stroke="${isDone ? 'var(--acc2)' : 'var(--mute)'}" stroke-width="1.6"/>${isDone ? `<path d="M${-w / 2 + 12} 0 l2.2 2.2 3.8 -4.2" fill="none" stroke="var(--on)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` : ''}`
        : '';
      const txOffset = step ? 8 : 0;

      nodes += `<g class="node ${sel} ${isDone ? 'step-done' : ''}" data-node="${n.id}" transform="translate(${n.x} ${n.y})">
        <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="var(--bg)"/>
        <rect class="ring1" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="url(#pill)" stroke="color-mix(in srgb,var(--acc2) ${isDone ? 80 : 45}%,transparent)" stroke-width="1.2"/>
        ${checkDot}
        ${lines.map((l, i) => `<text class="lbl2" text-anchor="middle" x="${txOffset}" y="${(i - (lines.length - 1) / 2) * 15 + 4}">${esc(l)}</text>`).join('')}
        ${ks && n.collapsed ? `<g transform="translate(${w / 2} ${-h / 2})"><circle r="9" fill="var(--acc2)"/><text text-anchor="middle" y="3.5" style="fill:var(--on);font-size:10px;font-weight:800">${ks}</text></g>` : ''}
      </g>`;
    }
  });
  return links + nodes;
}

function vMap() {
  syncMapWithGoals();
  const N = mapNodes();
  const sn = selNode && N[selNode];
  const stepInfo = sn && sn.stepId ? getGoalAndStep(sn.goalId, sn.stepId) : null;
  const tools = `<div class="maptools">
    ${sn ? (renaming === sn.id
      ? `<input id="renamer" data-in="mapLabel" value="${esc(sn.label)}"><button class="btn sm pri" data-a="mapDone">Done</button>`
      : `<span class="chip acc" style="padding:6px 12px;font-size:12px;max-width:250px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(sn.label)}</span>
         ${stepInfo && stepInfo.step ? `<button class="btn sm pri" data-a="mapToggleStep">${stepInfo.step.done ? 'Mark undone' : 'Mark done'}</button>` : ''}
         <button class="btn sm" data-a="mapAdd">${ic('plus')} ${sn.id === 'root' ? 'Add goal' : (sn.goalId && !sn.stepId ? 'Add step' : 'Add idea')}</button>
         <button class="btn sm" data-a="mapRename">${ic('pen')} Rename</button>
         ${sn.id !== 'root' ? `<button class="btn sm warn" data-a="mapDel">${armed === 'mapDel' + sn.id ? 'Delete?' : 'Delete'}</button>` : ''}`
    ) : `<span class="chip" style="padding:6px 12px;font-size:12px">Synced live with Goals — click any bubble</span>`}
    <span class="sp"></span>
    <button class="btn sm" data-a="mapFit">${ic('fit')} Fit</button>
    <button class="btn sm" data-a="mapRebuild">${armed === 'mapRebuild' ? 'Reset layout?' : 'Auto-layout'}</button>
  </div>`;

  return `<section class="card mapcard">${tools}
    <svg id="mapsvg">
      <defs>
        <radialGradient id="core" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="color-mix(in srgb,var(--acc) 70%,white)"/><stop offset=".55" stop-color="var(--acc)" stop-opacity=".8"/><stop offset="1" stop-color="var(--acc2)" stop-opacity=".5"/></radialGradient>
        <radialGradient id="bub" cx="35%" cy="30%" r="85%"><stop offset="0" stop-color="rgba(255,255,255,.18)"/><stop offset="1" stop-color="color-mix(in srgb,var(--acc) 14%,rgba(0,0,0,.25))"/></radialGradient>
        <radialGradient id="halo"><stop offset=".6" stop-color="var(--acc)" stop-opacity=".22"/><stop offset="1" stop-color="var(--acc)" stop-opacity="0"/></radialGradient>
        <linearGradient id="pill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(255,255,255,.14)"/><stop offset="1" stop-color="color-mix(in srgb,var(--acc2) 18%,rgba(0,0,0,.3))"/></linearGradient>
      </defs>
      <g id="mapg">${mapInner()}</g>
    </svg>
    <div class="maphint">Synced with Goals · click a goal to expand/collapse · double click to rename · drag to move · scroll to zoom</div>
  </section>`;
}

function mapApply() {
  const svg = document.getElementById('mapsvg');
  if (!svg) return;
  const r = svg.getBoundingClientRect();
  if (!mv) { mapFit(); return; }
  document.getElementById('mapg').setAttribute('transform', `translate(${r.width / 2 + mv.x} ${r.height / 2 + mv.y}) scale(${mv.k})`);
}

function mapFit() {
  const svg = document.getElementById('mapsvg');
  if (!svg) return;
  const r = svg.getBoundingClientRect();
  const vis = visibleNodes();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  vis.forEach(n => { x0 = Math.min(x0, n.x - 85); x1 = Math.max(x1, n.x + 85); y0 = Math.min(y0, n.y - 65); y1 = Math.max(y1, n.y + 65); });
  const spanX = Math.max(120, x1 - x0);
  const spanY = Math.max(120, y1 - y0);
  const k = clamp(Math.min(r.width / spanX, (r.height - 70) / spanY), 0.35, 1.45);
  mv = { k, x: -((x0 + x1) / 2) * k, y: -((y0 + y1) / 2) * k + 18 };
  mapApply();
}

function redrawMap() {
  const g = document.getElementById('mapg');
  if (g) g.innerHTML = mapInner();
}

/* ---------------- NOTES ---------------- */
function vNotes() {
  if (!selNote || !S.notes.find(n => n.id === selNote)) selNote = S.notes[0] && S.notes[0].id;
  const n = S.notes.find(x => x.id === selNote);
  const list = card('c4', 'note', 'Notes',
    `<button class="btn pri sm" data-a="noteNew" style="margin-bottom:10px">${ic('plus')} New note</button><div class="notelist">${S.notes.length ? S.notes.map(x => `<button class="${x.id === selNote ? 'on' : ''}" data-a="noteSel" data-id="${x.id}"><b>${esc(x.title || 'Untitled')}</b><small>${esc((x.body || '').slice(0, 60)) || 'Empty'}</small></button>`).join('') : '<div class="empty">Ideas, lists, anything. Saved as you type.</div>'}</div>`,
    `${S.notes.length}`
  );
  const ed = n
    ? `<section class="card c8"><div class="row"><input class="notetitle disp" data-in="noteTitle" value="${esc(n.title)}" placeholder="Title"><span class="mute small" style="white-space:nowrap">${nice(n.t)}</span>${delBtn('noteDel', { id: n.id })}</div><textarea class="notebody" data-in="noteBody" placeholder="Start writing…">${esc(n.body)}</textarea></section>`
    : `<section class="card c8 center" style="min-height:300px"><div class="mute">No note open. Make one on the left.</div></section>`;
  return `<div class="grid">${list}${ed}</div>`;
}

/* ---------------- YEAR ---------------- */
function radar() {
  const n = AREAS.length, c = 120, R = 92;
  const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v]; };
  let g = '';
  [0.25, 0.5, 0.75, 1].forEach(r => g += `<polygon points="${AREAS.map((_, i) => pt(i, r).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`);
  AREAS.forEach((a, i) => {
    const [x, y] = pt(i, 1);
    g += `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="var(--line)"/>`;
    const [lx, ly] = pt(i, 1.2);
    g += `<text x="${lx}" y="${ly}" fill="var(--mute)" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="middle" letter-spacing=".06em">${a.toUpperCase()} ${S.wheel[a]}</text>`;
  });
  g += `<polygon points="${AREAS.map((a, i) => pt(i, S.wheel[a] / 10).join(',')).join(' ')}" fill="var(--acc)" fill-opacity=".22" stroke="var(--acc)" stroke-width="2" stroke-linejoin="round" style="filter:drop-shadow(0 0 10px var(--acc))"/>`;
  AREAS.forEach((a, i) => { const [x, y] = pt(i, S.wheel[a] / 10); g += `<circle cx="${x}" cy="${y}" r="3.5" fill="var(--acc)"/>`; });
  return `<svg viewBox="-20 -10 280 260" width="100%" style="max-width:320px;display:block;margin:0 auto">${g}</svg>`;
}

function vYear() {
  const Y = S.year;
  const tk = ymd(new Date());
  const early = new Date() < new Date(Y, 0, 1);
  const GY = early ? new Date().getFullYear() : Y;

  const vis = card('c12', 'spark', 'The year in one paragraph',
    `<div class="grid" style="gap:12px"><div class="c8"><label class="f">Vision</label><textarea data-in="vision" rows="3" placeholder="By the end of ${Y} I want...">${esc(S.vision)}</textarea></div><div class="c4"><label class="f">Word of the year</label><input data-in="word" value="${esc(S.word)}" placeholder="Steady"></div></div>`
  );

  const goals = card('c7', 'target', `Goals for ${Y}`,
    S.goals.map(g => {
      const d = g.steps.filter(s => s.done).length, t = g.steps.length;
      return `<div class="goal"><div class="row"><h5>${esc(g.title)}</h5><span class="chip">${esc(g.area)}</span><span class="sp"></span><span class="pct num">${t ? Math.round(d / t * 100) : 0}%</span>${delBtn('goalDel', { id: g.id })}</div>${g.why ? `<div class="mute small" style="margin-top:4px">Why: ${esc(g.why)}</div>` : ''}<div class="bar" style="margin:12px 0 6px"><i style="width:${t ? d / t * 100 : 0}%"></i></div>
        <ul class="items">${g.steps.map((s, i) => `<li class="${s.done ? 'done' : ''}"><button class="chk ${s.done ? 'on' : ''}" data-a="step" data-id="${g.id}" data-n="${i}"></button><span class="tx">${esc(s.t)}</span>${delBtn('stepDel', { id: g.id, n: i })}</li>`).join('')}</ul>
        <form data-form="step" data-id="${g.id}" class="add"><input name="q" placeholder="Add a step (syncs to Map)" autocomplete="off"></form></div>`;
    }).join('') +
    `<form data-form="goal" class="row wrap" style="margin-top:6px"><input name="title" placeholder="New goal for ${Y}" style="flex:2;min-width:180px"><select name="area" style="flex:1;min-width:110px">${AREAS.map(a => `<option>${a}</option>`).join('')}</select><button class="btn pri">Add goal</button></form>`,
    `<a data-a="nav" data-v="map">view on map</a> · ${S.goals.length} goals`
  );

  const low = [...AREAS].sort((a, b) => S.wheel[a] - S.wheel[b])[0];
  const wheel = `<section class="card c5" style="align-self:start">
    <div class="ch"><span class="ib">${ic('wheel')}</span><h4>Life wheel</h4><span class="sub">drag to rate</span></div>
    <div id="radar">${radar()}</div>
    <div style="margin-top:6px">${AREAS.map(a => `<div class="wheelrow"><span>${a}</span><input type="range" min="1" max="10" value="${S.wheel[a]}" data-in="wheel" data-f="${a}"><b id="wv-${a}">${S.wheel[a]}</b></div>`).join('')}</div>
    <div class="mute small" style="margin-top:10px" id="wlow">Lowest right now: <b style="color:var(--acc)">${low}</b>. Start there.</div>
  </section>`;

  const ins = computeInsights(30);
  const insightsCard = card('c12', 'chart', 'Local Insights (Last 30 days)',
    ins.length
      ? ins.map(it => `<div class="insight"><span class="ib">${ic(it.icon)}</span><div><b>${esc(it.label)}</b><span>${esc(it.text)}</span></div></div>`).join('')
      : `<div class="empty">Log a few days of sleep, mood, habits, and plans to unlock private in-browser insights.</div>`,
    '100% computed locally'
  );

  let yg = '';
  for (let mo = 0; mo < 12; mo++) {
    yg += `<span>${MON[mo]}</span>`;
    const dim = new Date(GY, mo + 1, 0).getDate();
    for (let d = 1; d <= 31; d++) {
      if (d > dim) { yg += `<i class="none"></i>`; continue; }
      const k = `${GY}-${pad(mo + 1)}-${pad(d)}`;
      const s = k <= tk ? score(k) : 0;
      yg += `<i class="${s ? 'lit' : ''} ${k === tk ? 'now' : ''}" style="${s ? `opacity:${(0.18 + 0.82 * s).toFixed(2)}` : ''}" title="${nice(k)}: ${Math.round(s * 100)}%"></i>`;
    }
  }
  const year = card('c12', 'cal', 'Your year in days', `<div class="yeargrid">${yg}</div><div class="mute small" style="margin-top:12px">${early ? `Showing ${GY} until ${Y} begins. ` : ''}Each square glows brighter as you finish plans, keep habits, drink water, and write your daily line.</div>`);

  return `<div class="grid">${vis}${goals}${wheel}${insightsCard}${year}</div>`;
}

/* ---------------- ME ---------------- */
function vMe() {
  const welcome = !S.name && !S.goals.length
    ? `<section class="card c12 hero"><div class="hero-r"><div class="greet disp">This is your ${S.year}, on one screen.</div><p class="mute" style="margin:6px 0 14px">Single-device, private, and instant. Let an AI interview you to fill it out in 5 minutes, or preview with realistic example data.</p><div class="row wrap"><button class="btn pri" data-a="copyPrompt">${ic('bolt')} Copy setup prompt</button><button class="btn" data-a="example">Load example data</button><button class="btn" data-a="nav" data-v="today">Skip to Today</button></div></div></section>`
    : '';

  const claude = card('c12', 'bolt', 'AI Setup & Monthly Review', `<div class="grid" style="gap:16px">
    <div class="c6 stack">
      <div><b>1.</b> Copy this prompt into Claude/ChatGPT, answer its 5 questions, and paste the JSON block on the right.</div>
      <pre class="prompt">${esc(PROMPT_SETUP())}</pre>
      <div class="row wrap">
        <button class="btn pri" data-a="copyPrompt">Copy setup prompt</button>
        <button class="btn" data-a="copyReview">Copy 30-day review prompt</button>
      </div>
    </div>
    <div class="c6 stack">
      <div><b>2.</b> Paste the AI's JSON code block here (supports fenced <code>\`\`\`json</code> or raw <code>{ }</code>).</div>
      <textarea id="cfg" rows="10" placeholder="Paste JSON reply here"></textarea>
      <div class="row wrap"><button class="btn pri" data-a="applyCfg">Build my planner</button><span class="mute small">Updates goals, habits, streaks, weekly template &amp; synced map.</span></div>
    </div>
  </div>`);

  const prof = card('c6', 'user', 'You', `<div class="stack">
    <div><label class="f">First name</label><input data-in="name" value="${esc(S.name)}" placeholder="Your name"></div>
    <div class="row wrap">
      <div style="flex:1;min-width:85px"><label class="f">Year</label><input type="number" data-ch="year" value="${S.year}" min="2024" max="2100"></div>
      <div style="flex:1;min-width:85px"><label class="f">Water</label><input type="number" data-ch="waterGoal" value="${S.waterGoal}" min="1" max="20"></div>
      <div style="flex:1;min-width:85px"><label class="f">Sleep (h)</label><input type="number" data-ch="sleepGoal" value="${S.sleepGoal}" min="4" max="12" step="0.5"></div>
      <div style="flex:1;min-width:85px"><label class="f">Move (min)</label><input type="number" data-ch="moveGoal" value="${S.moveGoal}" min="5" max="300" step="5"></div>
    </div>
    <div class="row"><label class="f" style="margin:0">Clock</label><span class="sp"></span><div class="scale" style="width:160px"><button class="${S.clock24 ? '' : 'on'}" data-a="clock" data-n="0">4:30pm</button><button class="${S.clock24 ? 'on' : ''}" data-a="clock" data-n="1">16:30</button></div></div>
  </div>`);

  const look = card('c6', 'spark', 'Look', `<div class="swatches">${Object.entries(LOOKS).map(([n, [bg, ac, a2]]) => `<div class="sw ${S.look === n ? 'on' : ''}" data-a="look" data-v="${n}" style="background:radial-gradient(circle at 20% 0%,${a2}55,transparent 60%),radial-gradient(circle at 100% 0%,${ac}66,transparent 60%),${bg};color:${ac}">${n}</div>`).join('')}</div>
    <div class="row wrap" style="margin-top:16px;gap:14px">
      <div><label class="f">Accent</label><input type="color" data-ch="accent" value="${S.accent || LOOKS[S.look][1]}"></div>
      <div style="flex:1;min-width:90px"><label class="f">Glass</label><input type="range" data-ch="glass" min="1" max="14" value="${S.glass}"></div>
      <div style="flex:1;min-width:90px"><label class="f">Corners</label><input type="range" data-ch="radius" min="0" max="32" value="${S.radius}"></div>
      <button class="btn sm" data-a="accentReset">Reset</button>
    </div>`);

  const isLocal = typeof _isLocalHttp === 'function' && _isLocalHttp();
  const calCard = card('c6', 'sync', 'System Calendar', `
    ${typeof localSync !== 'undefined' && localSync.connected && localSync.macosCalendar
      ? `<div class="banner" style="margin-bottom:12px">
          <div class="btxt"><b>Auto-sync active</b> with macOS Calendar (pushes to <code>${esc(localSync.calendarName)}</code>, reads your other calendars every 5 min).${localSync.lastSyncAt ? ` Last sync: ${localSync.lastSyncAt}.` : ''}${localSync.lastError ? `<br><span style="color:#ff8b7b">${esc(localSync.lastError)}</span>` : ''}</div>
          <button class="btn sm pri" data-a="syncNow">${ic('sync')} Sync now</button>
        </div>`
      : `<p class="mute" style="margin-top:0">Export or import standard <code>.ics</code> files for Apple Calendar, Outlook, or Google Calendar — runs entirely in your browser.${isLocal ? ` <b>Want two-way macOS auto-sync?</b> Run <code>python3 server.py</code> inside <code>yearline-planner/</code> and open <code>http://localhost:8080</code>.` : ''}</p>`}
    <div class="row wrap" style="margin-bottom:12px">
      <div style="min-width:160px"><label class="f">Alert before timed events (.ics)</label>
        <select data-ch="reminderMin">
          ${[0, 5, 10, 15, 30, 60].map(m => `<option value="${m}" ${S.reminderMin === m ? 'selected' : ''}>${m === 0 ? 'No reminder' : m + ' min before'}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="row wrap">
      <button class="btn pri sm" data-a="icsExport" data-scope="week">${ic('download')} Export week</button>
      <button class="btn sm" data-a="icsExport" data-scope="today">${ic('download')} Export today</button>
      <button class="btn sm" data-a="icsExport" data-scope="all">${ic('download')} Export all</button>
      <label class="btn sm">${ic('upload')} Import .ics<input type="file" accept=".ics,text/calendar" data-ch="icsImport" hidden></label>
    </div>`);

  const serverBacked = typeof localSync !== 'undefined' && localSync.connected;
  const data = card('c6', 'grid', 'Single-device Backup & Safety', `<p class="mute" style="margin-top:0">${serverBacked ? `Auto-backing up to <code>${esc(localSync.backupFile)}</code> on every edit${localSync.lastBackupAt ? ` (saved ${localSync.lastBackupAt})` : ''}.` : `Stored locally in this browser (<code>${KEY}</code>). Nothing leaves your device.`}${S.lastBackup ? ` Last backup: <b>${nice(S.lastBackup)}</b>.` : ''}${autoSaveHandle ? ` Auto-saving to <code>${esc(autoSaveName)}</code>.` : ''}</p>
    <div class="row wrap">
      <button class="btn pri sm" data-a="export">${ic('download')} Save backup</button>
      <label class="btn sm">${ic('upload')} Load backup<input type="file" accept=".json,application/json" data-ch="import" hidden></label>
      ${supportsFileAutoSave()
        ? (autoSaveHandle
            ? `<button class="btn sm" data-a="unlinkAutoSave">Unlink auto-save</button>`
            : `<button class="btn sm" data-a="linkAutoSave">Link auto-save file</button>`)
        : ''}
      <button class="btn sm" data-a="example">Fill example</button>
      <button class="btn sm warn" data-a="wipe">${armed === 'wipe' ? 'Sure? Erase all' : 'Erase all'}</button>
    </div>${!serverBacked && !supportsFileAutoSave() ? `<div class="mute small" style="margin-top:10px">Manual JSON backup works in every browser. Automatic folder sync requires HTTPS on desktop Chrome, Edge, or Brave.</div>` : ''}`);

  const habits = card('c6', 'bolt', 'Habits', `${S.habits.map(h => `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="tx">${esc(h.name)}</span><div class="days7">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="${h.days.includes(d) ? 'on' : ''}" data-a="hday" data-id="${h.id}" data-n="${d}">${DOW[d][0]}</button>`).join('')}</div>${delBtn('habitDel', { id: h.id })}</div>`).join('')}
    <form data-form="habit" class="row add"><input name="q" placeholder="New habit, small enough for a bad day"><button class="btn">Add</button></form><div class="mute small" style="margin-top:8px">Tap the days a habit counts. Rest days never break a streak.</div>`);

  const quits = card('c6', 'flame', 'Streaks', `${S.quits.map(q => `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="tx">${esc(q.name)} <span class="mute">since ${nice(q.since)}</span></span><button class="btn sm ${armed === 'quitReset' + q.id ? 'warn' : ''}" data-a="quitReset" data-id="${q.id}">${armed === 'quitReset' + q.id ? 'Sure? Back to 0' : 'I slipped'}</button>${delBtn('quitDel', { id: q.id })}</div>`).join('')}
    <form data-form="quit" class="row add"><input name="q" placeholder="No sugar on weekdays" style="flex:2"><input name="since" type="date" value="${ymd(new Date())}" style="flex:1"><button class="btn">Add</button></form>`);

  const tpl = Object.entries(S.template).filter(([, v]) => v.length);
  const week = card('c12', 'cal', 'Your normal week (recurring template)',
    tpl.length
      ? tpl.sort((a, b) => ((+a[0] + 6) % 7) - ((+b[0] + 6) % 7)).map(([d, v]) => `<div style="font-size:13px;padding:4px 0"><b style="display:inline-block;width:44px">${DOW[d]}</b>${v.map(x => esc((x.time ? fmtT(x.time) + ' ' : '') + x.text)).join(' · ')}</div>`).join('') +
        `<div class="row" style="margin-top:10px"><span class="mute small">Auto-fills new days and exports as weekly <code>RRULE</code> events in <code>.ics</code>. Tip: type <code>"Gym every mon wed fri 7am"</code> in Today/Week.</span><span class="sp"></span><button class="btn sm" data-a="tplClear">Clear</button></div>`
      : `<div class="empty">Add repeating blocks via AI setup above or by typing <code>"Standup every weekday 10am"</code> in Today/Week.</div>`
  );

  return `<div class="grid">${welcome}${claude}${calCard}${data}${prof}${look}${habits}${quits}${week}</div>`;
}
