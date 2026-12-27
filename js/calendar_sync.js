/* RFC 5545 System Calendar (.ics) export & import — zero backend required */
'use strict';

function icsEscape(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function icsUnescape(str) {
  return String(str || '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function icsFold(line) {
  if (line.length <= 74) return line;
  const out = [];
  let i = 0;
  out.push(line.slice(0, 74));
  i = 74;
  while (i < line.length) {
    out.push(' ' + line.slice(i, i + 73));
    i += 73;
  }
  return out.join('\r\n');
}

function fmtIcsLocalDate(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

function fmtIcsLocalDateTime(d, timeStr) {
  const [hh, mm] = timeStr.split(':').map(Number);
  return `${fmtIcsLocalDate(d)}T${pad(hh)}${pad(mm)}00`;
}

function fmtIcsUtcStamp(d = new Date()) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function buildAlarm(minutesBefore, summary) {
  if (!minutesBefore || minutesBefore <= 0) return [];
  return [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(summary)}`,
    `TRIGGER:-PT${Math.round(minutesBefore)}M`,
    'END:VALARM'
  ];
}

function buildIcsCalendar({ scope = 'week', includeTemplate = true, reminderMin = S.reminderMin } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Year of Becoming//${S.year} Planner//EN`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(`${S.year} Planner - Year of Becoming`)}`
  ];

  const stamp = fmtIcsUtcStamp();
  const today = new Date();
  const dateKeys = new Set();

  if (scope === 'today') {
    dateKeys.add(ymd(today));
  } else if (scope === 'week') {
    const start = weekStart(wk);
    for (let i = 0; i < 7; i++) dateKeys.add(ymd(addDays(start, i)));
  } else {
    Object.keys(S.days).forEach(k => dateKeys.add(k));
  }

  let eventCount = 0;
  [...dateKeys].sort().forEach(k => {
    const dObj = fromYmd(k);
    const entry = S.days[k];
    if (!entry || !Array.isArray(entry.plan)) return;

    entry.plan.forEach(p => {
      if (includeTemplate && p.fromTemplate && scope === 'all') return;
      if (!p.text) return;

      const uidVal = p.icsUid || `yl-${k}-${p.id}@yearline.local`;
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${icsEscape(uidVal)}`);
      lines.push(`DTSTAMP:${stamp}`);
      lines.push(`SUMMARY:${icsEscape(p.text)}`);
      if (p.time) {
        const startMin = toMin(p.time);
        const endMin = startMin + (p.dur || 60);
        const endDate = addDays(dObj, Math.floor(endMin / 1440));
        const endTime = fromMin(endMin % 1440);
        lines.push(`DTSTART:${fmtIcsLocalDateTime(dObj, p.time)}`);
        lines.push(`DTEND:${fmtIcsLocalDateTime(endDate, endTime)}`);
        lines.push(...buildAlarm(reminderMin, p.text));
      } else {
        lines.push(`DTSTART;VALUE=DATE:${fmtIcsLocalDate(dObj)}`);
        lines.push(`DTEND;VALUE=DATE:${fmtIcsLocalDate(addDays(dObj, 1))}`);
      }
      if (p.top) lines.push('PRIORITY:1');
      if (p.done) lines.push('STATUS:COMPLETED');
      lines.push(`DESCRIPTION:Exported from ${S.year} Planner - Year of Becoming`);
      lines.push('END:VEVENT');
      eventCount++;
    });
  });

  if (includeTemplate) {
    const anchorMonday = weekStart(0);
    Object.entries(S.template).forEach(([dowStr, items]) => {
      const dow = +dowStr;
      if (!Array.isArray(items) || !items.length) return;
      const offset = (dow + 6) % 7;
      const firstDate = addDays(anchorMonday, offset);
      items.forEach((item, idx) => {
        if (!item.time || !item.text) return;
        const startMin = toMin(item.time);
        const endMin = startMin + (item.dur || 60);
        const endDate = addDays(firstDate, Math.floor(endMin / 1440));
        const endTime = fromMin(endMin % 1440);
        lines.push('BEGIN:VEVENT');
        lines.push(`UID:yl-tpl-${dow}-${idx}-${item.time.replace(':', '')}@yearline.local`);
        lines.push(`DTSTAMP:${stamp}`);
        lines.push(`SUMMARY:${icsEscape(item.text)}`);
        lines.push(`DTSTART:${fmtIcsLocalDateTime(firstDate, item.time)}`);
        lines.push(`DTEND:${fmtIcsLocalDateTime(endDate, endTime)}`);
        lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${ICS_BYDAY[dow]}`);
        lines.push(...buildAlarm(reminderMin, item.text));
        lines.push(`DESCRIPTION:Recurring weekly block from ${S.year} Planner - Year of Becoming`);
        lines.push('END:VEVENT');
        eventCount++;
      });
    });
  }

  lines.push('END:VCALENDAR');
  return { content: lines.map(icsFold).join('\r\n') + '\r\n', eventCount };
}

function downloadIcsCalendar(options) {
  const { content, eventCount } = buildIcsCalendar(options);
  if (!eventCount) {
    toast('No events to export in that range.');
    return 0;
  }
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const scope = (options && options.scope) || 'week';
  a.href = url;
  a.download = `year-of-becoming-${scope}-${ymd(new Date())}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Exported ${eventCount} event${eventCount === 1 ? '' : 's'} (.ics). Open to add to your calendar.`);
  return eventCount;
}

/* ---------- .ics Importer ---------- */
function parseIcsDateValue(rawVal, params) {
  const v = rawVal.trim();
  const isDateOnly = /VALUE=DATE/i.test(params) || /^\d{8}$/.test(v);
  if (isDateOnly) {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    return { date: new Date(+m[1], +m[2] - 1, +m[3]), time: '' };
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (!m) return null;
  if (m[7]) {
    const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)));
    return { date: new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()), time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}` };
  }
  return { date: new Date(+m[1], +m[2] - 1, +m[3]), time: `${m[4]}:${m[5]}` };
}

function parseIcsDurationMin(durStr) {
  const m = String(durStr || '').trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/i);
  if (!m) return 0;
  return (+(m[1] || 0) * 1440) + (+(m[2] || 0) * 60) + (+(m[3] || 0));
}

function importIcsText(rawText) {
  const unfolded = String(rawText || '').replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const events = [];
  let cur = null;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const keyPart = line.slice(0, colon);
    const val = line.slice(colon + 1);
    const semi = keyPart.indexOf(';');
    const key = (semi >= 0 ? keyPart.slice(0, semi) : keyPart).toUpperCase();
    const params = semi >= 0 ? keyPart.slice(semi + 1) : '';

    if (key === 'SUMMARY') cur.summary = icsUnescape(val).trim();
    else if (key === 'UID') cur.uid = val.trim();
    else if (key === 'DTSTART') cur.dtstart = parseIcsDateValue(val, params);
    else if (key === 'DTEND') cur.dtend = parseIcsDateValue(val, params);
    else if (key === 'DURATION') cur.durationMin = parseIcsDurationMin(val);
    else if (key === 'STATUS') cur.status = val.trim().toUpperCase();
  }

  let added = 0;
  let skipped = 0;
  events.forEach(ev => {
    if (!ev.summary || !ev.dtstart) return;
    const k = ymd(ev.dtstart.date);
    const D = day(k);
    const exists = D.plan.some(p =>
      (ev.uid && p.icsUid === ev.uid) ||
      (p.time === ev.dtstart.time && p.text.toLowerCase() === ev.summary.toLowerCase())
    );
    if (exists) {
      skipped++;
      return;
    }
    let dur = 60;
    if (ev.durationMin && ev.durationMin >= 5 && ev.durationMin <= 720) {
      dur = ev.durationMin;
    } else if (ev.dtstart.time && ev.dtend && ev.dtend.time) {
      const startTotal = ev.dtstart.date.getTime() + toMin(ev.dtstart.time) * 60000;
      const endTotal = ev.dtend.date.getTime() + toMin(ev.dtend.time) * 60000;
      const diffMin = Math.round((endTotal - startTotal) / 60000);
      if (diffMin >= 5 && diffMin <= 720) dur = diffMin;
    }

    D.plan.push({
      id: uid(),
      icsUid: ev.uid || undefined,
      time: ev.dtstart.time || '',
      dur,
      text: ev.summary,
      done: ev.status === 'COMPLETED',
      top: false
    });
    sortPlan(D.plan);
    added++;
  });

  return { added, skipped, total: events.length };
}
