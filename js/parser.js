/* Natural-language quick parser, fenced-JSON-safe AI config importer, and AI prompts */
'use strict';

function parseQuick(rawInput, base = new Date()) {
  let t = ' ' + String(rawInput || '').trim() + ' ';
  let date = null;
  let time = '';
  let dur = 0;
  let repeatDays = null;

  // 1. Recurrence ("every weekday", "daily", "every mon wed fri")
  if (/\s(every\s+weekday(s)?|weekdays?)(?=\W)/i.test(t)) {
    repeatDays = [1, 2, 3, 4, 5];
    t = t.replace(/\s(every\s+weekday(s)?|weekdays?)(?=\W)/i, ' ');
  } else if (/\s(every\s+day|daily)(?=\W)/i.test(t)) {
    repeatDays = [0, 1, 2, 3, 4, 5, 6];
    t = t.replace(/\s(every\s+day|daily)(?=\W)/i, ' ');
  } else {
    const rep = t.match(/\severy\s+((?:(?:sun|mon|tues|tue|weds|wed|thurs|thur|thu|fri|sat|sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:\s*(?:,|and|\/)?\s*))+)(?=\W)/i);
    if (rep) {
      const tokens = rep[1].toLowerCase().split(/[\s,/]+/).filter(x => x && x !== 'and');
      const days = [...new Set(tokens.map(tok => DAYWORDS[tok]).filter(d => d >= 0 && d <= 6))];
      if (days.length) {
        repeatDays = days;
        t = t.replace(rep[0], ' ');
      }
    }
  }

  // 2. Duration ("for 45 min", "1.5h", "2 hrs")
  const du = t.match(/\s(?:for\s+)?(\d+(?:\.\d+)?)\s?(h|hr|hrs|hours?|min|mins|minutes?)(?=\W)/i);
  if (du) {
    const v = parseFloat(du[1]);
    dur = /^h/i.test(du[2]) ? Math.round(v * 60) : Math.round(v);
    if (dur >= 5 && dur <= 720) t = t.replace(du[0], ' ');
    else dur = 0;
  }

  // 3. Time ("4pm", "at 4:30 pm", "16:30")
  const tm = t.match(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s?(am|pm)(?=\W)/i)
    || t.match(/\s(?:at\s+)?(\d{1,2}):(\d{2})(?=\W)/);
  if (tm) {
    let h = +tm[1];
    const m = tm[2] || '00';
    const ap = (tm[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (h < 24 && +m < 60) {
      time = pad(h) + ':' + m;
      t = t.replace(tm[0], ' ');
    }
  }

  // 4. Explicit ISO date ("2027-01-15")
  const iso = t.match(/\s(?:on\s+)?(\d{4}-\d{2}-\d{2})(?=\W)/);
  if (iso) {
    const candidate = fromYmd(iso[1]);
    if (!Number.isNaN(candidate.getTime())) {
      date = candidate;
      t = t.replace(iso[0], ' ');
    }
  }

  // 5. Relative ("in 3 days", "in 2 weeks")
  if (!date) {
    const rel = t.match(/\sin\s+(\d+)\s+(day|days|week|weeks)(?=\W)/i);
    if (rel) {
      const amount = +rel[1];
      const mult = /^week/i.test(rel[2]) ? 7 : 1;
      date = addDays(base, amount * mult);
      t = t.replace(rel[0], ' ');
    }
  }

  // 6. Calendar date ("Jan 15", "15 January", "on mar 4")
  if (!date) {
    const monthNames = Object.keys(MON_MAP).join('|');
    const mFirst = t.match(new RegExp(`\\s(?:on\\s+)?(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=\\W)`, 'i'));
    const dFirst = !mFirst && t.match(new RegExp(`\\s(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})(?=\\W)`, 'i'));
    if (mFirst || dFirst) {
      const mo = MON_MAP[(mFirst ? mFirst[1] : dFirst[2]).toLowerCase()];
      const dayNum = +(mFirst ? mFirst[2] : dFirst[1]);
      if (dayNum >= 1 && dayNum <= 31) {
        let yr = base.getFullYear();
        let candidate = new Date(yr, mo, dayNum);
        if (candidate < addDays(base, -1)) candidate = new Date(yr + 1, mo, dayNum);
        if (candidate.getMonth() === mo) {
          date = candidate;
          t = t.replace((mFirst || dFirst)[0], ' ');
        }
      }
    }
  }

  // 7. Day words ("today", "tomorrow", "next tue", "fri")
  if (!date) {
    const dm = t.match(/\s(?:on\s+)?(next\s+)?(today|tonight|tomorrow|tmrw|tmr|sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues|tue|weds|wed|thurs|thur|thu|fri|sat)(?=\W)/i);
    if (dm) {
      const w = dm[2].toLowerCase();
      if (w === 'today' || w === 'tonight') date = addDays(base, 0);
      else if (w.startsWith('tom') || w.startsWith('tm')) date = addDays(base, 1);
      else {
        let diff = (DAYWORDS[w] - base.getDay() + 7) % 7;
        if (dm[1] && diff === 0) diff = 7;
        date = addDays(base, diff);
      }
      t = t.replace(dm[0], ' ');
    }
  }

  const text = t.replace(/\s+/g, ' ').replace(/\s+(at|on|by|for|every)\s*$/i, '').trim();
  return { text: text || String(rawInput || '').trim(), date, time, dur, repeatDays };
}

/* ---------- Fenced-JSON-safe config parser ---------- */
function extractJsonObject(raw) {
  const text = String(raw || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : (() => {
    const a = text.indexOf('{');
    const b = text.lastIndexOf('}');
    if (a < 0 || b < a) throw new Error('No { } JSON block found.');
    return text.slice(a, b + 1);
  })();
  return JSON.parse(candidate.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'"));
}

function applyCfg(raw) {
  const c = extractJsonObject(raw);
  const str = v => (typeof v === 'string' ? v.trim() : '');
  const dayNum = d => (typeof d === 'number' ? d : DAYWORDS[String(d).toLowerCase()]);

  if (str(c.name)) S.name = str(c.name);
  if (str(c.word)) S.word = str(c.word);
  if (str(c.vision)) S.vision = str(c.vision);

  if (Array.isArray(c.goals)) {
    S.goals = c.goals
      .filter(g => g && str(g.title))
      .slice(0, 8)
      .map(g => ({
        id: uid(),
        title: str(g.title),
        area: AREAS.includes(g.area) ? g.area : 'Growth',
        why: str(g.why),
        steps: (Array.isArray(g.steps) ? g.steps : [])
          .map(s => ({ id: uid(), t: str(typeof s === 'string' ? s : s && s.t), done: false }))
          .filter(s => s.t)
      }));
  }

  if (Array.isArray(c.habits)) {
    S.habits = c.habits
      .map(h => (typeof h === 'string' ? { name: h } : h))
      .filter(h => h && str(h.name))
      .slice(0, 10)
      .map(h => {
        const ds = (Array.isArray(h.days) ? h.days : []).map(dayNum).filter(d => d >= 0 && d <= 6);
        return { id: uid(), name: str(h.name), days: ds.length ? [...new Set(ds)] : [0, 1, 2, 3, 4, 5, 6], log: {} };
      });
  }

  if (Array.isArray(c.quits)) {
    S.quits = c.quits
      .filter(q => q && str(q.name))
      .map(q => ({ id: uid(), name: str(q.name), since: /^\d{4}-\d\d-\d\d$/.test(q.since) ? q.since : ymd(new Date()) }));
  }

  if (c.wheel && typeof c.wheel === 'object') {
    AREAS.forEach(x => {
      if (Number.isFinite(+c.wheel[x])) S.wheel[x] = clamp(Math.round(+c.wheel[x]), 1, 10);
    });
  }

  if (c.week && typeof c.week === 'object') {
    S.template = {};
    Object.entries(c.week).forEach(([d, v]) => {
      const n = dayNum(d);
      if (n >= 0 && n <= 6 && Array.isArray(v)) {
        S.template[n] = v
          .filter(x => x && str(x.text))
          .map(x => ({
            time: /^\d\d:\d\d$/.test(x.time) ? x.time : '',
            dur: clamp(+x.minutes || +x.dur || 60, 5, 720),
            text: str(x.text)
          }));
      }
    });
    const tk = ymd(new Date());
    Object.keys(S.days).forEach(k => {
      const D = S.days[k];
      if (k >= tk && D.plan && !D.plan.some(p => p.done)) D.plan = null;
    });
  }

  if (c.book && str(c.book.title)) {
    S.book = { title: str(c.book.title), pages: Math.max(0, +c.book.pages || 0), log: {} };
  }

  if (c.targets) {
    const t = c.targets;
    if (+t.water) S.waterGoal = clamp(+t.water, 1, 20);
    if (+t.sleep) S.sleepGoal = clamp(+t.sleep, 4, 12);
    if (+t.move) S.moveGoal = clamp(+t.move, 5, 300);
  }

  buildMap();
}

/* ---------- AI Prompts ---------- */
const PROMPT_SETUP = () => `You are helping me set up my planner for ${S.year}. It is called ${S.year} Planner - Year of Becoming.

Step 1. Ask me one question and wait for my answer:
"Forget your to-do list. What do you want ${S.year} to look like, the whole year?"

Step 2. Ask up to 4 short follow-up questions, one at a time. Find out:
- the 3 to 5 things that matter most this year
- what my normal week looks like (work hours, gym, fixed plans)
- one or two things I want to quit or cut down
- what I am reading, if anything

Step 3. Then reply with ONLY one JSON code block, no other text, in exactly this shape:

\`\`\`json
{
  "name": "my first name",
  "word": "one word theme for the year",
  "vision": "2 or 3 sentences in my own words, first person",
  "goals": [
    {"title": "short goal", "area": "Health|Mind|Work|Money|Love|Friends|Fun|Growth", "why": "one line", "steps": ["step 1", "step 2", "step 3", "step 4"]}
  ],
  "habits": [
    {"name": "small daily action", "days": ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]}
  ],
  "quits": [{"name": "thing I quit", "since": "YYYY-MM-DD"}],
  "wheel": {"Health": 5, "Mind": 5, "Work": 5, "Money": 5, "Love": 5, "Friends": 5, "Fun": 5, "Growth": 5},
  "week": {"Mon": [{"time": "07:00", "minutes": 45, "text": "Gym"}]},
  "book": {"title": "book title", "pages": 250},
  "targets": {"water": 8, "sleep": 8, "move": 30}
}
\`\`\`

Rules:
- At most 5 goals. Each goal has 3 to 6 concrete steps, in order.
- At most 6 habits. Each one is small enough to do on a bad day, and helps a goal.
- "week" holds only repeating weekly blocks in 24-hour time.
- Wheel scores are 1 to 10 based on what I told you today.
- Leave out any field you know nothing about.`;

function PROMPT_REVIEW() {
  const now = new Date();
  let sleepSum = 0, sleepN = 0, moodSum = 0, moodN = 0, focusSum = 0, waterHits = 0, tracked = 0;
  for (let i = 0; i < 30; i++) {
    const p = peek(ymd(addDays(now, -i)));
    if (!p || (!p.plan && !p.sleep && !p.mood && !p.water && !p.focusMin)) continue;
    tracked++;
    if (p.sleep) { sleepSum += p.sleep; sleepN++; }
    if (p.mood) { moodSum += p.mood; moodN++; }
    if ((p.water || 0) >= S.waterGoal) waterHits++;
    focusSum += p.focusMin || 0;
  }
  const goalSummary = S.goals.map(g => {
    const done = g.steps.filter(s => s.done).length;
    return `- ${g.title} (${g.area}): ${done}/${g.steps.length} steps`;
  }).join('\n') || '- none yet';
  const ins = computeInsights(30).map(x => `- ${x.label}: ${x.text}`).join('\n') || '- not enough data yet';

  return `Act as a calm, practical personal coach reviewing my last 30 days in ${S.year} Planner - Year of Becoming.

Word of the year: ${S.word || 'unset'}
Tracked days: ${tracked}/30
Average sleep: ${sleepN ? (sleepSum / sleepN).toFixed(1) + 'h' : 'n/a'} (goal ${S.sleepGoal}h)
Average mood: ${moodN ? (moodSum / moodN).toFixed(1) + '/5' : 'n/a'}
Water goal hit: ${waterHits}/${tracked || 0} days
Deep focus logged: ${fmtDur(focusSum)}

Goals:
${goalSummary}

Local patterns detected:
${ins}

Life wheel: ${AREAS.map(a => `${a} ${S.wheel[a]}`).join(', ')}

Please give me:
1. Two honest observations about what is working and what is slipping.
2. One habit to shrink or drop so I stay consistent.
3. Three concrete steps for the next 30 days focusing on my lowest Life Wheel area.`;
}
