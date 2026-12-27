/* Optional local companion server integration (auto-backup + two-way macOS Calendar sync) */
'use strict';

const localSync = {
  connected: false,
  macosCalendar: false,
  calendarName: 'Yearline',
  backupFile: '',
  lastSyncAt: '',
  lastBackupAt: '',
  lastError: '',
  pushTimer: null,
  pullIntervalId: null,
  syncing: false
};

function _isLocalHttp() {
  return /^https?:$/.test(location.protocol) && /^(localhost|127\.0\.0\.1)$/i.test(location.hostname);
}

async function initLocalSync() {
  if (!_isLocalHttp()) return;
  try {
    const resp = await fetch('/api/status', { cache: 'no-store' });
    if (!resp.ok) return;
    const info = await resp.json();
    if (!info || !info.ok) return;
    localSync.connected = true;
    localSync.macosCalendar = !!info.macos_calendar;
    localSync.calendarName = info.calendar_name || 'Yearline';
    localSync.backupFile = info.backup_file || 'backup/yearline-autosave.json';

    // If localStorage is fresh/empty but a disk backup exists, offer or restore seamlessly
    if (firstRun && info.backup_exists) {
      const bResp = await fetch('/api/backup', { cache: 'no-store' });
      if (bResp.ok) {
        const bJson = await bResp.json();
        if (bJson && bJson.ok && bJson.data && bJson.data.v) {
          S = Object.assign(blank(), bJson.data, { v: 3 });
          persistLocal();
          view = 'today';
          toast('Restored your local auto-backup.');
        }
      }
    }

    render();

    if (localSync.macosCalendar) {
      await syncCalendarNow({ silent: true });
      if (!localSync.pullIntervalId) {
        localSync.pullIntervalId = setInterval(() => {
          syncCalendarNow({ silent: true });
        }, 5 * 60 * 1000);
      }
    }
  } catch (err) {
    // Plain static server (e.g. python -m http.server) — silently stay browser-only
    localSync.connected = false;
  }
}

function scheduleServerBackup() {
  if (!localSync.connected) return;
  clearTimeout(localSync.pushTimer);
  localSync.pushTimer = setTimeout(async () => {
    try {
      const resp = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(S)
      });
      if (resp.ok) {
        const res = await resp.json();
        S.lastBackup = ymd(new Date());
        localSync.lastBackupAt = (res.saved_at || '').slice(11, 16) || 'just now';
        persistLocal();
      }
    } catch (e) {}
    if (localSync.macosCalendar) {
      pushCalendarWeek({ silent: true });
    }
  }, 1500);
}

async function pullCalendarWeek({ silent = false } = {}) {
  if (!localSync.connected || !localSync.macosCalendar) return { added: 0 };
  const start = ymd(addDays(new Date(), -1));
  const end = ymd(addDays(new Date(), 14));
  const resp = await fetch(`/api/calendar/events?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`, {
    cache: 'no-store'
  });
  const payload = await resp.json();
  if (!resp.ok || !payload.ok) throw new Error(payload.error || 'Calendar read failed');

  let added = 0;
  (payload.events || []).forEach(ev => {
    if (!ev.summary || !ev.startDate) return;
    const D = day(ev.startDate);
    const exists = D.plan.some(p =>
      (ev.uid && p.icsUid === ev.uid) ||
      (p.time === (ev.startTime || '') && p.text.toLowerCase() === ev.summary.toLowerCase())
    );
    if (exists) return;

    let dur = 60;
    if (ev.startTime && ev.endTime && ev.startDate === ev.endDate) {
      const diff = toMin(ev.endTime) - toMin(ev.startTime);
      if (diff >= 5 && diff <= 720) dur = diff;
    }
    D.plan.push({
      id: uid(),
      icsUid: ev.uid || undefined,
      sourceCal: ev.calendar || 'System Calendar',
      time: ev.startTime || '',
      dur,
      text: ev.summary,
      done: false,
      top: false
    });
    sortPlan(D.plan);
    added++;
  });

  if (added > 0) {
    persistLocal();
    if (!silent) toast(`Pulled ${added} new event${added === 1 ? '' : 's'} from macOS Calendar.`);
  }
  return { added };
}

async function pushCalendarWeek({ silent = false } = {}) {
  if (!localSync.connected || !localSync.macosCalendar) return { created: 0, updated: 0 };
  const events = [];
  const start = addDays(new Date(), -1);
  for (let i = 0; i < 15; i++) {
    const k = ymd(addDays(start, i));
    const entry = S.days[k];
    if (!entry || !Array.isArray(entry.plan)) continue;
    entry.plan.forEach(p => {
      // Only push Yearline-native timed items (never bounce imported external events back)
      if (!p.time || p.icsUid) return;
      events.push({ id: p.id, date: k, time: p.time, dur: p.dur || 60, text: p.text });
    });
  }
  const resp = await fetch('/api/calendar/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events })
  });
  const payload = await resp.json();
  if (!resp.ok || !payload.ok) throw new Error(payload.error || 'Calendar push failed');
  if (!silent && (payload.created || payload.updated)) {
    toast(`Synced to "${localSync.calendarName}" calendar (${payload.created} new, ${payload.updated} updated).`);
  }
  return payload;
}

async function syncCalendarNow({ silent = false } = {}) {
  if (!localSync.connected || !localSync.macosCalendar || localSync.syncing) return;
  localSync.syncing = true;
  localSync.lastError = '';
  try {
    const pulled = await pullCalendarWeek({ silent: true });
    const pushed = await pushCalendarWeek({ silent: true });
    const now = new Date();
    localSync.lastSyncAt = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    if (!silent) {
      toast(`Synced: ${pulled.added} pulled, ${pushed.created} added, ${pushed.updated} updated.`);
    }
    render();
  } catch (err) {
    localSync.lastError = err.message || 'Calendar sync failed';
    if (!silent) toast(`Sync error: ${localSync.lastError}`);
  } finally {
    localSync.syncing = false;
  }
}
