'use strict';
/* Staff app: punch in/out with selfie + GPS, attendance calendar, leaves, documents, payslips. */

// Admins open /?preview=<employee id> to see an employee's app read-only.
const PREVIEW_ID = new URLSearchParams(location.search).get('preview');
const EMP = PREVIEW_ID ? `/api/admin/preview/${encodeURIComponent(PREVIEW_ID)}` : '/api/employee';

// ---- "Add to Home Screen" ----
let installPrompt = null; // Android/Chrome hands us this when the app can be installed with one tap
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  refreshInstallCards();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  refreshInstallCards();
});
if ('serviceWorker' in navigator && !PREVIEW_ID) navigator.serviceWorker.register('/sw.js').catch(() => {});

function isInstalled() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function installCard() {
  if (PREVIEW_ID || isInstalled()) return h('div', { class: 'install-card hidden' });
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let body;
  if (installPrompt) {
    body = h('button', { class: 'btn btn-primary btn-block', onclick: async () => {
      const p = installPrompt;
      installPrompt = null;
      await p.prompt();
      await p.userChoice.catch(() => null);
      refreshInstallCards();
    } }, '📲 Add to Home Screen');
  } else if (ios) {
    body = h('ol', { class: 'small' },
      h('li', {}, 'Open this page in ', h('b', {}, 'Safari'), '.'),
      h('li', {}, 'Tap the ', h('b', {}, 'Share'), ' button (square with an arrow ⬆) at the bottom.'),
      h('li', {}, 'Scroll down and tap ', h('b', {}, 'Add to Home Screen'), ', then ', h('b', {}, 'Add'), '.'));
  } else {
    body = h('ol', { class: 'small' },
      h('li', {}, 'In ', h('b', {}, 'Chrome'), ', tap the ', h('b', {}, '⋮'), ' menu at the top right.'),
      h('li', {}, 'Tap ', h('b', {}, 'Add to Home screen'), ' (or ', h('b', {}, 'Install app'), '), then ', h('b', {}, 'Install'), '.'));
  }
  return h('div', { class: 'card install-card' },
    h('div', { class: 'row', style: { marginBottom: '8px' } }, h('img', { src: '/icon-192.png', alt: '', width: 36, height: 36, style: { borderRadius: '8px' } }),
      h('div', {}, h('strong', {}, 'Add Sanitech to your Home Screen'), h('div', { class: 'small muted' }, 'Open it like an app with one tap, every day.'))),
    body);
}

function refreshInstallCards() {
  document.querySelectorAll('.install-card').forEach((el) => el.replaceWith(installCard()));
}

const S = { me: null, tab: 'home', month: thisMonth(), salaryMonth: thisMonth(), clockTimer: null };
const root = document.getElementById('root');

setUnauthorizedHandler(() => {
  S.me = null;
  if (PREVIEW_ID) location.href = '/admin';
  else showLogin();
});

// ---------------------------------------------------------------- login

function showLogin() {
  clearInterval(S.clockTimer);
  const code = h('input', { id: 'code', autocomplete: 'username', autocapitalize: 'none', required: true, placeholder: 'e.g. SECPL0025' });
  const pin = h('input', { id: 'pin', type: 'password', autocomplete: 'current-password', required: true, placeholder: 'Staff: 4–6 digit PIN' });
  const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Log in');
  const form = h('form', { class: 'form card login-card' },
    h('img', { src: '/logo.svg', alt: 'Sanitech Engineers & Consultants', class: 'logo' }),
    h('h1', {}, 'Sanitech'),
    h('div', { class: 'muted', style: { marginBottom: '8px' } }, 'Staff attendance'),
    h('p', { class: 'muted' }, 'Staff: log in with the Employee ID and PIN given by your manager. Admins: use your username and password.'),
    h('div', { class: 'field' }, h('label', { for: 'code' }, 'Employee ID / admin username'), code),
    h('div', { class: 'field' }, h('label', { for: 'pin' }, 'PIN / password'), pin),
    btn,
    h('p', { class: 'small muted', style: { marginTop: '16px', textAlign: 'center' } }, 'Forgot your PIN? Ask your manager to reset it.'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await run(async () => {
      const id = code.value.trim();
      // One login box for everyone: try staff (ID + PIN) first, then admin (username + password).
      try {
        await api('POST', '/api/employee/login', { code: id, pin: pin.value });
        await boot();
        return;
      } catch (err) {
        if (err.status !== 401) throw err;
      }
      try {
        await api('POST', '/api/admin/login', { username: id, password: pin.value });
      } catch (err) {
        if (err.status === 401) throw new Error('Wrong Employee ID / username or PIN / password');
        throw err;
      }
      location.href = '/admin';
    }, btn);
  });
  root.replaceChildren(h('div', { class: 'login-wrap' }, h('div', { class: 'login-stack' }, form, installCard())));
  code.focus();
}

// ---------------------------------------------------------------- shell

async function refreshMe() {
  S.me = await api('GET', `${EMP}/me`);
}

/** Shown every time the app is opened until all details are in. */
function remindProfile() {
  const missing = S.me.profile_missing || [];
  if (!missing.length || PREVIEW_ID) return;
  const dl = S.me.profile_deadline;
  const dlg = modal(dl && dl.days_left === 0 ? '🔒 Complete your details to punch in' : 'Please complete your details', h('div', {},
    dl ? h('p', { class: 'profile-warn' }, dl.days_left === 0
      ? 'Punch In is locked until you add the details below.'
      : `You can punch in on ${dl.days_left} more day${dl.days_left === 1 ? '' : 's'} without them. After that, Punch In is locked until they are added.`) : '',
    h('p', {}, 'The company needs these to pay your salary and keep your records:'),
    h('ul', { class: 'checklist' }, Object.keys(MISSING_LABEL).map((k) => h('li', { class: missing.includes(k) ? 'todo' : 'done' }, missing.includes(k) ? '◻ ' : '✅ ', MISSING_LABEL[k]))),
    h('div', { class: 'form-actions' },
      h('button', { class: 'btn', onclick: () => dlg.close() }, 'Later'),
      h('button', { class: 'btn btn-primary', onclick: () => { dlg.close(); S.tab = 'more'; renderShell(); } }, 'Do it now'))));
}

async function boot() {
  try {
    S.me = await api('GET', `${EMP}/me`);
  } catch (err) {
    if (err.status === 401) return PREVIEW_ID ? (location.href = '/admin') : showLogin();
    root.replaceChildren(h('div', { class: 'login-wrap' }, h('div', { class: 'card' }, `Could not connect: ${err.message}`)));
    return;
  }
  renderShell();
  remindProfile();
}

const TABS = [
  ['home', '⏱', 'Today'],
  ['attendance', '📅', 'Attendance'],
  ['salary', '₹', 'Salary'],
  ['leaves', '🌴', 'Leaves'],
  ['more', '☰', 'More'],
];

function renderShell() {
  const main = h('main', { class: 'app-main' });
  const tabs = TABS;
  const bar = h('nav', { class: 'tabbar', style: { gridTemplateColumns: `repeat(${tabs.length}, 1fr)` } }, tabs.map(([key, ico, label]) =>
    h('button', { class: S.tab === key ? 'active' : '', onclick: () => { S.tab = key; renderShell(); } },
      h('span', { class: 'ico', 'aria-hidden': 'true' }, ico, key === 'leaves' && S.me.approvals_pending
        ? h('span', { class: 'tab-count', 'aria-label': `${S.me.approvals_pending} to approve` }, String(S.me.approvals_pending)) : ''), label)));
  const missing = S.me.profile_missing || [];
  root.replaceChildren(
    PREVIEW_ID ? h('div', { class: 'preview-banner' }, `👁 Preview of ${S.me.employee.name}'s app · read-only`) : '',
    missing.length ? h('button', { class: 'profile-banner', onclick: () => { S.tab = 'more'; renderShell(); } },
      `${S.me.profile_deadline?.days_left === 0 ? '🔒 Punch In locked: add' : '⚠ Please add'} your ${missing.map((m) => MISSING_LABEL[m].split(' (')[0]).join(', ')} — tap here`) : '',
    h('header', { class: 'app-header' },
      h('div', {}, h('div', { class: 'who' }, S.me.employee.name), h('div', { class: 'small muted' }, `${S.me.employee.code} · ${S.me.branch?.name || ''}`)),
      h('div', { class: 'small muted' }, S.me.company_name)),
    main, bar);
  clearInterval(S.clockTimer);
  ({ home: renderHome, attendance: renderAttendance, salary: renderSalary, leaves: renderLeaves, more: renderMore })[S.tab](main);
}

// ---------------------------------------------------------------- today / punch

async function renderHome(main) {
  const clock = h('div', { class: 'clock' }, fmtTime(Date.now()));
  S.clockTimer = setInterval(() => { clock.textContent = fmtTime(Date.now()); }, 10000);
  main.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'muted' }, fmtDate(todayIST())), clock), h('div', { class: 'empty' }, 'Loading…'));

  const t = await run(() => api('GET', `${EMP}/today`));
  if (!t) return;
  const d = t.day;
  const blocked = t.profile_block;
  const actions = h('div', { class: 'punch-actions' }, blocked
    ? h('div', { class: 'profile-block' },
      h('strong', {}, '🔒 Punch In is locked until your details are complete'),
      h('p', { class: 'small' }, 'Please add:'),
      h('ul', { class: 'checklist' }, blocked.missing.map((m) => h('li', { class: 'todo' }, '◻ ', MISSING_LABEL[m]))),
      h('button', { class: 'btn btn-primary btn-block', onclick: () => { S.tab = 'more'; renderShell(); } }, 'Add my details now'))
    : t.allowed.map((kind) =>
      h('button', { class: 'btn btn-primary punch-btn', onclick: () => punchFlow(kind, t) }, PUNCH_LABEL[kind],
        kind === 'OUT' && t.day.first_in ? h('div', { class: 'small', style: { fontWeight: 400 } }, `You punched in at ${t.day.first_in}${t.work_date !== todayIST() ? ` on ${fmtDate(t.work_date)}` : ''}`) : '')),
    S.me.approvals_pending ? h('button', { class: 'btn btn-block', style: { marginTop: '12px' }, onclick: () => { S.tab = 'leaves'; renderShell(); } },
      `📋 ${S.me.approvals_pending} leave request${S.me.approvals_pending === 1 ? '' : 's'} waiting for your review →`) : '',
    t.missed_out && !t.on_duty ? h('div', { class: 'profile-block', style: { marginTop: '12px' } },
      h('strong', {}, `⚠ You did not punch out on ${fmtDate(t.missed_out.date)}.`),
      h('p', { class: 'small' }, 'Punch Out closes at midnight, so that day is marked as a half day. Your case will be reviewed by the admin at the end of the month. Always punch out at your site before you leave.')) : '',
    t.away_in ? h('div', { class: 'profile-block', style: { marginTop: '12px' } },
      h('strong', {}, `📍 You punched in away from your site at ${fmtTime(t.away_in.at)}.`),
      h('p', { class: 'small' }, 'That only counts if the admin approves it (bank, client office…) — otherwise today is a half day. If you have now reached your site, punch in again here: your day starts from this punch.'),
      h('button', { class: 'btn btn-primary btn-block', onclick: () => punchFlow('IN', t) }, '✓ I’m at my site — Punch In here')) : '',
    t.on_duty && t.late_out_after && Date.now() > t.late_out_after - (S.me.late_out_minutes + 30) * 60000
      ? h('div', { class: 'small', style: { marginTop: '10px', fontWeight: 600 } }, `⏰ Your shift ${Date.now() > t.late_out_after - S.me.late_out_minutes * 60000 ? 'ended' : 'ends'} at ${t.shift.end}. Punch out at your site before you leave — punching out later from somewhere else, or not punching out by midnight, counts as a half day.`) : '',
    t.can_visit && t.on_duty ? h('button', { class: 'btn punch-btn visit', onclick: () => visitFlow(t) }, '📍 Field visit selfie (bank, client, office…)') : '');

  const facts = h('dl', { class: 'kv' },
    h('dt', {}, 'Shift'), h('dd', {}, `${t.shift.start} – ${t.shift.end}`),
    h('dt', {}, 'Status'), h('dd', {}, statusBadge(d.status) || '—', d.late_minutes ? [' ', badge(lateText(d, S.me.late_warnings), lateKind(d))] : ''),
    d.half_day_reasons?.length ? [h('dt', {}, 'Why half day'), h('dd', { class: 'small' }, d.half_day_reasons.map((r) => h('div', {}, r.text)))] : '',
    h('dt', {}, 'In / Out'), h('dd', {}, `${d.first_in || '—'} / ${d.last_out || '—'}`),
    h('dt', {}, 'Worked'), h('dd', {}, fmtMinutes(d.worked_minutes)),
    d.status === 'week_off' || d.flags.includes('worked_week_off') ? [h('dt', {}, 'Weekly off'), h('dd', {}, S.me.employee.salary_type === 'daily'
      ? 'If you work today, it is paid like any working day.'
      : 'Working today earns you a comp-off (a paid day off on a weekday).')] : '');

  const visitKind = { pending: ['Waiting for review', 'warn'], approved: ['Approved', 'ok'], rejected: ['Rejected', 'bad'] };
  const visitItems = (t.visits || []).map((v) => ({ at: v.at, el: h('li', {},
    h('img', { src: `${EMP}/visits/${v.id}/selfie`, alt: 'Field visit selfie', loading: 'lazy' }),
    h('div', { style: { flex: 1 } },
      h('div', {}, h('span', { class: 't' }, fmtTime(v.at)), ' 📍 ', v.note),
      v.place ? h('div', { class: 'small muted' }, v.place) : '',
      h('div', { class: 'small muted' }, mapLink(v.lat, v.lng, 'Map'), ' · ', badge(...visitKind[v.status])))) }));
  const punchItems = t.punches.map((p) => ({ at: p.at, el: h('li', {},
      h('img', { src: `${EMP}/punches/${p.id}/selfie`, alt: 'Selfie', loading: 'lazy' }),
      h('div', { style: { flex: 1 } },
        h('div', {}, h('span', { class: 't' }, fmtTime(p.at)), ' ', PUNCH_LABEL[p.kind]),
        p.note ? h('div', { class: 'small' }, '📍 ', p.note, p.place ? h('span', { class: 'muted' }, ` · ${p.place}`) : '') : '',
        h('div', { class: 'small muted' },
          p.inside_geofence ? `At ${p.branch_name || 'branch'}` : p.distance_m !== null ? `${fmtDistance(p.distance_m)} from ${p.branch_name || 'branch'}` : '',
          p.status === 'flagged' ? [' · ', badge('Under review', 'warn')] : p.status === 'rejected' ? [' · ', badge('Rejected', 'bad')] : ''))) }));
  const items = [...punchItems, ...visitItems].sort((a, b) => a.at - b.at);
  const timeline = items.length
    ? h('ul', { class: 'timeline' }, items.map((x) => x.el))
    : h('div', { class: 'empty' }, 'No punches yet today.');

  main.replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'spread' }, h('div', {}, h('div', { class: 'muted' }, fmtDate(t.work_date)), clock)),
      actions),
    h('div', { class: 'card' }, h('h2', {}, t.work_date === todayIST() ? 'Today' : `Shift of ${fmtDate(t.work_date)}`), facts),
    h('div', { class: 'card' }, h('h2', {}, 'Punches'), timeline));
}

/**
 * For leave approvers: requests from staff at their locations. Their decision is a recommendation;
 * the admin gives the final approval.
 */
function approvalsCard(appr, refresh) {
  const kindOf = (l) => (l.comp_off ? 'Comp-off' : l.leave_type === 'paid' ? 'Paid leave' : 'Unpaid leave');
  const when = (l) => (l.from_date === l.to_date ? fmtDate(l.from_date) : `${fmtDate(l.from_date)} → ${fmtDate(l.to_date)}`);
  const recText = (l) => `${l.rec_by_me ? 'You' : l.rec_by_name || 'Someone'} recommended ${l.rec_status === 'approved' ? 'approval' : 'rejection'}`;
  const decide = (l, status) => async (e) => {
    if (await run(() => api('POST', `${EMP}/approvals/${l.id}/decision`, { status }), e.currentTarget)) {
      toast(`${l.name}: ${status === 'approved' ? 'approval' : 'rejection'} recommended. The admin gives the final approval.`);
      refresh();
    }
  };
  const head = (l) => [
    h('div', { class: 'spread' }, h('strong', {}, l.name), h('span', { class: 'small muted' }, l.branch_name)),
    h('div', {}, `${when(l)} · ${l.days} working day${l.days === 1 ? '' : 's'} · ${kindOf(l)}`),
    l.reason ? h('div', { class: 'small muted' }, `“${l.reason}”`) : ''];
  return h('div', { class: 'card', style: { borderColor: 'var(--primary)' } },
    h('h2', {}, `📋 Leave requests to review (${appr.pending.length})`),
    h('p', { class: 'small muted' }, `For: ${appr.locations.join(', ')}. Your decision is a recommendation — the admin gives the final approval.`),
    appr.pending.length
      ? h('ul', { class: 'reason-list' }, appr.pending.map((l) => h('li', {}, ...head(l),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          h('button', { class: 'btn btn-sm btn-ok', onclick: decide(l, 'approved') }, 'Recommend approval'),
          h('button', { class: 'btn btn-sm', onclick: decide(l, 'rejected') }, 'Recommend rejection')))))
      : h('p', { class: 'muted' }, 'Nothing waiting for you. 🎉'),
    appr.recommended.length ? [
      h('h3', { style: { marginTop: '14px' } }, `Waiting for the admin's final approval (${appr.recommended.length})`),
      h('ul', { class: 'reason-list' }, appr.recommended.map((l) => h('li', {}, ...head(l),
        h('div', { style: { marginTop: '4px' } }, badge(recText(l), l.rec_status === 'approved' ? 'ok' : 'bad')),
        h('div', { class: 'row', style: { marginTop: '6px' } },
          l.rec_status !== 'approved' ? h('button', { class: 'btn btn-sm', onclick: decide(l, 'approved') }, 'Change to approval') : '',
          l.rec_status !== 'rejected' ? h('button', { class: 'btn btn-sm', onclick: decide(l, 'rejected') }, 'Change to rejection') : ''))))] : '',
    appr.recent.length ? h('details', { style: { marginTop: '8px' } }, h('summary', { class: 'small' }, `Finalized by the admin (${appr.recent.length})`),
      h('ul', { class: 'reason-list' }, appr.recent.map((l) => h('li', {},
        h('div', { class: 'spread' }, h('span', {}, h('strong', {}, l.name), ` · ${when(l)}`), badge(l.status, l.status === 'approved' ? 'ok' : 'bad')),
        h('div', { class: 'small muted' }, `${kindOf(l)}${l.decided_by_name ? ` · final decision by ${l.decided_by_name}` : ''}${l.rec_status ? ` · ${recText(l).toLowerCase().replace(/^you /, 'you ')}` : ''}`))))) : '');
}

function visitFlow(today) {
  formDialog({
    title: '📍 Field visit selfie',
    fields: [{ name: 'note', label: 'Where are you?', required: true, placeholder: 'e.g. HDFC Bank, Banjara Hills / GST office / client name' }],
    submitLabel: 'Open camera',
    async onSubmit(v) {
      setTimeout(() => punchFlow('VISIT', today, v.note), 0);
      return true;
    },
  });
}

function punchFlow(kind, today, note = '') {
  if (PREVIEW_ID) {
    toast(`Preview: ${S.me.employee.name} would now take a selfie and confirm "${PUNCH_LABEL[kind]}" on their phone.`);
    return;
  }
  let stream = null;
  let watchId = null;
  let position = null;
  let captured = null;
  let done = false;

  const video = h('video', { autoplay: true, playsinline: true, muted: true });
  const preview = h('img', { class: 'hidden', alt: 'Selfie preview' });
  const geo = h('div', { class: 'camera-geo wait' }, 'Getting your location…');
  const shutter = h('button', { class: 'shutter', 'aria-label': 'Take selfie', disabled: true });
  const retake = h('button', { class: 'btn hidden' }, 'Retake');
  const confirm = h('button', { class: 'btn btn-primary hidden', style: { minWidth: '160px' } }, `Confirm ${PUNCH_LABEL[kind]}`);
  // Punching from a bank, GST office, client office…: show the detected address and ask where they are.
  const placeLine = h('div', { class: 'small' }, '📍 Finding the address…');
  // Punching out away from the site well after the shift ended counts as a half day.
  const awayInWarn = h('div', { class: 'small hidden', style: { fontWeight: 700 } },
    '⚠ A Punch In away from your site only counts if the admin approves it (bank, GST office, client…). Otherwise today counts as a HALF DAY. On your way to the site? Punch in when you get there.');
  const lateOutWarn = h('div', { class: 'small hidden', style: { fontWeight: 700 } },
    `⚠ Your shift ended at ${today.shift.end} and you are not at your site, so this punch-out counts as a HALF DAY (same as forgetting to punch out). Always punch out at your site before you leave.`);
  const offsiteNote = h('input', { type: 'text', maxlength: 200, placeholder: 'e.g. HDFC Bank Ameerpet – depositing cheques', 'aria-label': 'Where are you punching from?' });
  const offsite = h('div', { class: 'camera-offsite hidden' },
    h('strong', {}, 'You are not at your branch. Where are you punching from?'), placeLine, offsiteNote, awayInWarn, lateOutWarn,
    h('div', { class: 'small' }, 'Your selfie, exact location and this note go to the admin for approval.'));
  const overlay = h('div', { class: 'camera' },
    h('div', { class: 'camera-view' }, video, preview,
      h('div', { class: 'camera-top' }, h('strong', {}, PUNCH_LABEL[kind]), h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => close() }, '✕')),
      geo, offsite),
    h('div', { class: 'camera-bar' }, shutter, retake, confirm));
  document.body.append(overlay);

  function close() {
    if (done) return;
    done = true;
    if (stream) stream.getTracks().forEach((tr) => tr.stop());
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    overlay.remove();
  }

  /** Inside one of their own sites if possible, else the closest company site of any kind. */
  function nearestBranch(lat, lng) {
    const all = today.branches.map((b) => ({ b, dist: distanceM(lat, lng, b.lat, b.lng) })).sort((x, y) => x.dist - y.dist);
    const at = all.find((m) => m.b.mine !== false && m.dist <= m.b.radius_m);
    return at ? { ...at, inside: true } : all[0] ? { ...all[0], inside: false } : null;
  }

  const maxAcc = today.max_accuracy_m || 100;
  const home = today.branches.find((b) => b.id === today.home_branch_id);
  const opened = Date.now();
  // Phones often report a rough network location first and a precise GPS fix a few seconds later.
  // Wait for a good fix (or 25 seconds) so the punch isn't measured from a wrong spot.
  const gpsReady = () => position && (position.coords.accuracy <= maxAcc || Date.now() - opened > 25000);

  function updateGeo() {
    if (!position) return;
    const { latitude, longitude, accuracy } = position.coords;
    const n = nearestBranch(latitude, longitude);
    const rough = accuracy > maxAcc;
    geo.className = `camera-geo ${rough ? 'wait' : n?.inside ? 'ok' : 'bad'}`;
    geo.replaceChildren(
      rough
        ? h('div', {}, h('strong', {}, '⏳ Finding your exact location…'), h('div', { class: 'small' }, 'Stay still for a few seconds, ideally near a window or outdoors.'))
        : h('div', {}, h('strong', {}, n?.inside ? `✓ At ${n.b.name}` : n ? `${fmtDistance(n.dist)} from ${n.b.name}` : 'No branch set up'),
          n && !n.inside ? h('span', {}, n.b.mine === false ? ' — not one of your locations' : ' — outside branch area') : ''),
      !rough && n && !n.inside && n.b.id !== today.home_branch_id && home
        ? h('div', { class: 'small' }, `Your branch ${home.name}: ${fmtDistance(distanceM(latitude, longitude, home.lat, home.lng))}`) : '',
      h('div', { class: 'small' }, `GPS accuracy ±${Math.round(accuracy)} m`));
    updateOffsite(n, rough);
    if (captured) confirm.disabled = !gpsReady();
  }

  let lookedUpAt = null;
  const needsNote = () => !offsite.classList.contains('hidden');
  function updateOffsite(n, rough) {
    const show = kind !== 'VISIT' && !rough && n && !n.inside;
    offsite.classList.toggle('hidden', !show);
    if (!show) return;
    awayInWarn.classList.toggle('hidden', kind !== 'IN');
    lateOutWarn.classList.toggle('hidden', !(kind === 'OUT' && today.late_out_after && Date.now() > today.late_out_after));
    if (!today.offsite_allowed) {
      offsite.replaceChildren(h('strong', {}, 'You are not at your site.'), h('div', { class: 'small' }, 'Punching from other places is not allowed for you. Go to your site, or ask the admin.'));
      return;
    }
    const { latitude, longitude } = position.coords;
    // Look the address up once, and again only if they move more than 100 m.
    if (lookedUpAt && distanceM(latitude, longitude, lookedUpAt.lat, lookedUpAt.lng) < 100) return;
    lookedUpAt = { lat: latitude, lng: longitude };
    api('GET', `${EMP}/place?lat=${latitude}&lng=${longitude}`)
      .then((r) => { placeLine.textContent = r.place ? `📍 ${r.place}` : `📍 ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`; })
      .catch(() => { placeLine.textContent = `📍 ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`; });
  }
  const readyTimer = setInterval(() => { if (done) clearInterval(readyTimer); else updateGeo(); }, 1000);

  if (!navigator.geolocation) {
    geo.className = 'camera-geo bad';
    geo.textContent = 'This phone/browser cannot share location.';
  } else {
    watchId = navigator.geolocation.watchPosition(
      (pos) => { position = pos; updateGeo(); },
      (err) => {
        geo.className = 'camera-geo bad';
        geo.textContent = err.code === 1
          ? 'Location permission is blocked. Allow location for this site in your browser settings, then try again.'
          : 'Could not get your location. Turn on GPS / Location and step near a window.';
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
    );
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    toast('Camera is not available. Open this app over https:// in Chrome or Safari.', 'error');
  } else {
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } }, audio: false })
      .then((s) => {
        if (done) return s.getTracks().forEach((tr) => tr.stop());
        stream = s;
        video.srcObject = s;
        video.onloadedmetadata = () => { shutter.disabled = false; };
      })
      .catch((err) => {
        toast(err.name === 'NotAllowedError'
          ? 'Camera permission is blocked. Allow camera for this site in browser settings.'
          : `Camera error: ${err.message}`, 'error');
      });
  }

  shutter.addEventListener('click', () => {
    const w = video.videoWidth;
    const hgt = video.videoHeight;
    if (!w || !hgt) return;
    const scale = Math.min(1, 720 / Math.max(w, hgt));
    const canvas = h('canvas', { width: Math.round(w * scale), height: Math.round(hgt * scale) });
    const c = canvas.getContext('2d');
    c.drawImage(video, 0, 0, canvas.width, canvas.height);
    // Stamp name, time and location onto the photo (like a geotag camera).
    const lines = [
      `${S.me.employee.name} (${S.me.employee.code}) · ${PUNCH_LABEL[kind]}${note ? ` · ${note}` : ''}`,
      new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    ];
    if (position) {
      const n = nearestBranch(position.coords.latitude, position.coords.longitude);
      lines.push(`${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)} ±${Math.round(position.coords.accuracy)}m`);
      if (n) lines.push(n.inside ? `At ${n.b.name}` : `${fmtDistance(n.dist)} from ${n.b.name}`);
    }
    const fs = Math.max(14, Math.round(canvas.width / 34));
    c.font = `600 ${fs}px system-ui, sans-serif`;
    const boxH = lines.length * (fs + 6) + 12;
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.fillRect(0, canvas.height - boxH, canvas.width, boxH);
    c.fillStyle = '#fff';
    lines.forEach((line, i) => c.fillText(line, 10, canvas.height - boxH + 8 + fs + i * (fs + 6)));
    captured = canvas.toDataURL('image/jpeg', 0.75);
    preview.src = captured;
    preview.classList.remove('hidden');
    video.classList.add('hidden');
    shutter.classList.add('hidden');
    retake.classList.remove('hidden');
    confirm.classList.remove('hidden');
    confirm.disabled = !gpsReady();
    if (!gpsReady()) toast('Waiting for an accurate location before you can confirm…');
  });

  retake.addEventListener('click', () => {
    captured = null;
    preview.classList.add('hidden');
    video.classList.remove('hidden');
    shutter.classList.remove('hidden');
    retake.classList.add('hidden');
    confirm.classList.add('hidden');
  });

  confirm.addEventListener('click', async () => {
    if (!captured || !gpsReady()) return;
    const body = { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy, selfie: captured };
    if (kind === 'VISIT') {
      const done = await run(() => api('POST', `${EMP}/visit`, { ...body, note }), confirm);
      if (!done) return;
      close();
      toast(`Field visit saved at ${fmtTime(done.at)}. The admin will review it.`);
      renderShell();
      return;
    }
    const where = needsNote() ? offsiteNote.value.trim() : '';
    if (needsNote() && today.offsite_allowed && where.length < 3) {
      toast('Write where you are punching from (bank, GST office, client name…)', 'error');
      offsiteNote.focus();
      return;
    }
    const res = await run(() => api('POST', `${EMP}/punch`, { kind, ...body, note: where }), confirm);
    if (!res) return;
    close();
    if (res.status === 'flagged') toast(`${PUNCH_LABEL[kind]} saved at ${fmtTime(res.at)}, but flagged for review: ${res.flag_reason}`, 'error');
    else toast(`${PUNCH_LABEL[kind]} done at ${fmtTime(res.at)}`);
    if (res.late_out) toast(`You punched out ${fmtMinutes(res.late_out.minutes)} after your shift ended (${res.late_out.shift_end}), away from your site, so today is marked as a half day. Your case will be reviewed by the admin at the end of the month. Next time punch out at your site before you leave.`, 'error');
    if (res.late) {
      toast(res.late.review
        ? `You are ${fmtMinutes(res.late.minutes)} late. Arriving more than ${fmtMinutes(S.me.late_max_minutes)} late is marked as a half day. Your case will be reviewed by the admin at the end of the month.`
        : res.late.half_day
          ? `You are late by ${fmtMinutes(res.late.minutes)}. This is late #${res.late.mark} this month — every ${res.late.every}rd late counts as a half day, so today is a half day.`
          : `You are late by ${fmtMinutes(res.late.minutes)}. This is late #${res.late.mark} this month — every ${res.late.every}rd late counts as a half day.`, 'error');
      if (res.late.month_minutes) toast(`This month: late on ${res.late.month_days} day(s), ${fmtMinutes(res.late.month_minutes)} in total.`, 'error');
    }
    renderShell();
  });
}

// ---------------------------------------------------------------- attendance

async function renderAttendance(main) {
  main.replaceChildren(h('div', { class: 'empty' }, 'Loading…'));
  const data = await run(() => api('GET', `${EMP}/attendance?month=${S.month}`));
  if (!data) return;
  const s = data.summary;
  const first = new Date(`${S.month}-01T00:00:00Z`).getUTCDay();
  const today = todayIST();
  const cal = h('div', { class: 'cal' },
    ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x) => h('div', { class: 'dow' }, x)),
    Array.from({ length: first }, () => h('div', { class: 'd blank' })),
    data.days.map((d) => h('button', {
      class: `d ${d.status} ${d.date === today ? 'today' : ''}`,
      onclick: () => dayDetails(d),
      'aria-label': `${fmtDate(d.date)}: ${STATUS_LABEL[d.status] || ''}`,
    }, String(Number(d.date.slice(8))), h('span', { class: 's' }, STATUS_SHORT[d.status] || ''))));

  main.replaceChildren(
    h('div', { class: 'spread', style: { marginBottom: '12px' } },
      monthPicker(S.month, (m) => { S.month = m; renderAttendance(main); })),
    h('div', { class: 'stats' },
      stat(s.present, 'Present'), stat(s.half_day, 'Half days'), stat(s.absent + s.not_marked, 'Absent'),
      stat(s.paid_leave, 'Paid leave'), stat(s.unpaid_leave, 'Unpaid leave'), stat(s.late_short_days, `Late ${S.me.grace_minutes ?? 15} min – ${(S.me.late_max_minutes ?? 60) / 60} hour`),
      stat(s.late_hour_days, `Late over ${(S.me.late_max_minutes ?? 60) / 60} hour`),
      stat(s.late_minutes ? fmtMinutes(s.late_minutes) : '0', 'Total late time'),
      stat(s.comp_off_earned, 'Comp-off earned (weekly offs worked)')),
    h('div', { class: 'card', style: { marginTop: '12px' } }, cal,
      h('p', { class: 'small muted' }, 'P present · HD half day · A absent · PL/UL leave · WO week off · H holiday. Tap a day for details.')),
    halfDayList(data.days),
    lateList(data.days));
}

/** Every late day this month with how late, and the running total. */
/** Every half day this month and why, so there are no surprises on payday. */
function halfDayList(days) {
  const half = days.filter((d) => !d.future && d.status === 'half_day');
  return h('div', { class: 'card', style: { marginTop: '12px' } },
    h('h2', {}, `Half days this month (${half.length})`),
    half.length
      ? h('ul', { class: 'reason-list' }, half.map((d) => h('li', {},
        h('strong', {}, fmtDate(d.date)),
        (d.half_day_reasons || []).map((r) => h('div', { class: 'small' }, `• ${r.text}`)))))
      : h('p', { class: 'muted' }, 'No half days this month.'),
    half.length ? h('p', { class: 'small muted' }, 'You don’t need to do anything — the admin reviews all half days at the end of the month.') : '');
}

function lateList(days) {
  const late = days.filter((d) => !d.future && d.late_minutes > 0);
  let running = 0;
  return h('div', { class: 'card', style: { marginTop: '12px' } },
    h('h2', {}, 'Late arrivals'),
    late.length
      ? [h('table', { class: 'late-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'In at'), h('th', { class: 'num' }, 'Late by'), h('th', { class: 'num' }, 'Total so far'))),
        h('tbody', {}, late.map((d) => h('tr', {},
          h('td', {}, fmtDate(d.date)), h('td', {}, d.first_in),
          h('td', { class: 'num', style: d.late_over_max ? { color: 'var(--bad)', fontWeight: 600 } : null }, fmtMinutes(d.late_minutes)),
          h('td', { class: 'num' }, fmtMinutes((running += d.late_minutes))))))),
      h('p', { class: 'small' }, h('strong', {}, `${late.length} late day(s) · ${fmtMinutes(running)} in total this month.`))]
      : h('p', { class: 'muted' }, `No late arrivals this month (late = more than ${S.me.grace_minutes ?? 15} minutes after your shift starts).`));
}

function stat(v, label) {
  return h('div', { class: 'stat' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, label));
}

function dayDetails(d) {
  modal(fmtDate(d.date), h('dl', { class: 'kv' },
    h('dt', {}, 'Status'), h('dd', {}, statusBadge(d.status) || '—'),
    d.half_day_reasons?.length ? [h('dt', {}, 'Why half day'), h('dd', {}, d.half_day_reasons.map((r) => h('div', {}, r.text)))] : '',
    d.holiday ? [h('dt', {}, 'Holiday'), h('dd', {}, d.holiday)] : '',
    h('dt', {}, 'In / Out'), h('dd', {}, `${d.first_in || '—'} / ${d.last_out || '—'}`),
    h('dt', {}, 'Worked'), h('dd', {}, fmtMinutes(d.worked_minutes)),
    h('dt', {}, 'Late'), h('dd', {}, d.late_minutes ? lateText(d, S.me.late_warnings) : 'No'),
    d.comp_off_earned ? [h('dt', {}, 'Comp-off'), h('dd', {}, `Worked on a weekly off: ${d.comp_off_earned} day earned`)] : '',
    d.override ? [h('dt', {}, 'Corrected by admin'), h('dd', {}, d.override.note || 'Yes')] : '',
    d.flags.length ? [h('dt', {}, 'Notes'), h('dd', {}, d.flags.map((f) => FLAG_LABEL[f] || f).join(', '))] : ''));
}

// ---------------------------------------------------------------- leaves

async function renderLeaves(main) {
  const approver = (S.me.approver_locations || []).length > 0;
  const [list, sum, appr] = await Promise.all([run(() => api('GET', `${EMP}/leaves`)), run(() => api('GET', `${EMP}/leave-summary`)),
    approver ? run(() => api('GET', `${EMP}/approvals`)) : null]);
  if (!list || !sum) return;
  const kind = { pending: 'warn', approved: 'ok', rejected: 'bad', cancelled: 'neutral' };
  if (appr) {
    // Keep the count on the Leaves tab in step with what is actually waiting.
    S.me.approvals_pending = appr.pending.length;
    const ico = document.querySelector('.tabbar button.active .ico');
    ico?.querySelector('.tab-count')?.remove();
    if (ico && appr.pending.length) ico.append(h('span', { class: 'tab-count' }, String(appr.pending.length)));
  }
  main.replaceChildren(
    h('div', { class: 'spread', style: { marginBottom: '12px' } }, h('h1', {}, 'Leaves'),
      h('button', { class: 'btn btn-primary', onclick: () => requestLeave(sum.comp_off.balance) }, '+ Request leave')),
    appr ? approvalsCard(appr, () => renderShell()) : '',
    h('div', { class: 'card' }, h('h2', {}, 'Comp-off'),
      h('div', { class: 'stats' }, stat(sum.comp_off.earned, 'Earned'), stat(sum.comp_off.used, 'Used / requested'), stat(sum.comp_off.balance, 'Left to take')),
      h('p', { class: 'small muted' }, 'Each full day you work on your weekly off earns 1 paid day off (½ for a half day). Take it on a working day: Request leave → Comp-off.'),
      sum.comp_off.earned_days.length ? h('p', { class: 'small' }, 'Earned on: ', sum.comp_off.earned_days.map((x) => `${fmtDate(x.date)}${x.earned < 1 ? ' (½)' : ''}`).join(', ')) : ''),
    h('div', { class: 'card' }, h('h2', {}, 'Leaves taken'),
      h('div', { class: 'stats' },
        stat(sum.month_paid, `Paid · ${fmtMonth(sum.month)}`), stat(sum.month_unpaid, `Unpaid · ${fmtMonth(sum.month)}`),
        stat(sum.paid, `Paid · ${sum.year} so far`), stat(sum.unpaid, `Unpaid · ${sum.year} so far`)),
      h('p', { class: 'small muted' }, sum.since
        ? `Days of approved leave since you started using the app (${fmtDate(sum.since)}), as counted in your attendance and salary.`
        : 'Counted from your first day on the app.')),
    ...(list.length
      ? list.map((l) => h('div', { class: 'card' },
        h('div', { class: 'spread' },
          h('strong', {}, l.from_date === l.to_date ? fmtDate(l.from_date) : `${fmtDate(l.from_date)} → ${fmtDate(l.to_date)}`),
          badge(l.status, kind[l.status])),
        h('div', { class: 'small muted' }, `${l.comp_off ? 'Comp-off' : l.leave_type === 'paid' ? 'Paid leave' : 'Unpaid leave'}${l.reason ? ` · ${l.reason}` : ''}`),
        l.status === 'pending' && l.rec_status ? h('div', { class: 'small', style: { marginTop: '4px' } },
          `${l.rec_by_name || 'Your leave approver'} recommended ${l.rec_status === 'approved' ? 'approval' : 'rejection'} · waiting for final approval by the admin`) : '',
        l.status === 'pending' ? h('button', {
          class: 'btn btn-sm', style: { marginTop: '8px' },
          onclick: async (e) => { if (await run(() => api('POST', `${EMP}/leaves/${l.id}/cancel`), e.target)) renderShell(); },
        }, 'Cancel request') : ''))
      : [h('div', { class: 'empty' }, 'No leave requests yet.')]));
}

function requestLeave(compOffLeft = 0) {
  formDialog({
    title: 'Request leave',
    fields: [
      { name: 'from_date', label: 'From', type: 'date', required: true, value: todayIST() },
      { name: 'to_date', label: 'To', type: 'date', required: true, value: todayIST() },
      { name: 'leave_type', label: 'Type', type: 'select', options: [
        { value: 'paid', label: 'Paid leave' }, { value: 'unpaid', label: 'Unpaid leave' },
        ...(compOffLeft > 0 ? [{ value: 'comp_off', label: `Comp-off (${compOffLeft} day${compOffLeft === 1 ? '' : 's'} left)` }] : []),
      ], hint: compOffLeft > 0 ? 'Comp-off is for working days only (not your weekly off).' : 'Working on your weekly off earns a comp-off you can take here.' },
      { name: 'reason', label: 'Reason', type: 'textarea' },
    ],
    submitLabel: 'Send request',
    async onSubmit(v) {
      await api('POST', `${EMP}/leaves`, v);
      toast('Leave request sent');
      renderShell();
      return true;
    },
  });
}

// ---------------------------------------------------------------- more: documents, payslips, PIN

async function renderMore(main) {
  const docs = await run(() => api('GET', `${EMP}/documents`));
  if (!docs) return;
  const e = S.me.employee;
  const docKind = { pending: 'warn', verified: 'ok', rejected: 'bad' };
  main.replaceChildren(
    h('div', { class: 'card' }, h('h2', {}, 'My details'),
      h('dl', { class: 'kv' },
        h('dt', {}, 'Employee ID'), h('dd', {}, e.code),
        h('dt', {}, 'Designation'), h('dd', {}, e.designation || '—'),
        h('dt', {}, 'Branch'), h('dd', {}, S.me.branch?.name || '—'),
        h('dt', {}, 'Shift'), h('dd', {}, `${e.shift_start} – ${e.shift_end}`),
        h('dt', {}, 'Joined'), h('dd', {}, e.joined_on ? fmtDate(e.joined_on) : '—'))),
    S.me.payroll_access ? h('div', { class: 'card', style: { borderColor: 'var(--primary)' } },
      h('h2', {}, '💼 Payroll access'),
      h('p', { class: 'small' }, 'The admin has given you access to salaries, payroll and attendance corrections, and to recommend on leave requests.'),
      h('button', { class: 'btn btn-primary btn-block', onclick: async (ev) => {
        if (await run(() => api('POST', `${EMP}/payroll-session`), ev.currentTarget)) location.href = '/admin';
      } }, 'Open payroll')) : '',
    paymentCard(e),
    h('div', { class: 'card' },
      h('div', { class: 'spread' }, h('h2', {}, 'My documents'), h('button', { class: 'btn btn-primary btn-sm', onclick: uploadDocument }, '+ Upload')),
      h('p', { class: 'small muted' }, 'Upload Aadhaar, PAN and other KYC documents. Files are encrypted and only visible to your employer’s admins.'),
      docs.length
        ? h('ul', { class: 'timeline' }, docs.map((d) => h('li', {},
          h('div', { style: { flex: 1 } },
            h('div', {}, h('strong', {}, DOC_LABEL[d.doc_type]), d.label ? ` · ${d.label}` : ''),
            h('div', { class: 'small muted' }, d.doc_number || '', d.review_note ? ` · ${d.review_note}` : '')),
          badge(d.status, docKind[d.status]),
          h('button', { class: 'btn btn-sm', onclick: () => openDocument(`${EMP}/documents/${d.id}/file`, d.mime, DOC_LABEL[d.doc_type]) }, 'View'))))
        : h('div', { class: 'empty' }, 'No documents uploaded yet.')),
    installCard(),
    h('div', { class: 'card row' },
      h('button', { class: 'btn', onclick: changePin }, 'Change PIN'),
      PREVIEW_ID ? '' : h('button', { class: 'btn', onclick: async () => { await run(() => api('POST', `${EMP}/logout`)); showLogin(); } }, 'Log out')));
}

// ---------------------------------------------------------------- team (managers)


// ---------------------------------------------------------------- salary (live + finalized)

async function renderSalary(main) {
  const picker = h('div', { class: 'spread', style: { marginBottom: '12px' } },
    monthPicker(S.salaryMonth, (m) => { S.salaryMonth = m; renderSalary(main); }));
  main.replaceChildren(picker, h('div', { class: 'empty' }, 'Loading…'));
  const [d, slips] = await Promise.all([
    api('GET', `${EMP}/salary?month=${S.salaryMonth}`).catch((err) => ({ error: err.message })),
    api('GET', `${EMP}/payslips`).catch(() => []),
  ]);
  const past = slips.length
    ? h('div', { class: 'card' }, h('h2', {}, 'Final payslips'),
      h('ul', { class: 'timeline' }, slips.map((p) => h('li', {},
        h('div', { style: { flex: 1 } }, h('strong', {}, fmtMonth(p.month)), h('div', { class: 'small muted' }, `Net pay ${money(p.net_paise)}`)),
        h('button', { class: 'btn btn-sm', onclick: () => { S.salaryMonth = p.month; renderSalary(main); } }, 'View')))))
    : '';
  if (d.error) {
    main.replaceChildren(picker, h('div', { class: 'card' }, h('p', { class: 'muted' }, d.error)), past);
    return;
  }
  const r = d.row;
  const a = r.attendance;
  const line = (label, value, opts = {}) => h('div', { class: `pay-line${opts.total ? ' total' : ''}` },
    h('div', {}, label, opts.note ? h('div', { class: 'small muted' }, opts.note) : ''), h('div', { class: 'num' }, value));
  const sum = (xs) => xs.reduce((t, x) => t + x.amount_paise, 0);
  const rateNote = r.salary_type === 'daily'
    ? `${money(r.salary_paise)}/day × ${r.paid_days} days worked`
    : `${money(r.salary_paise)}/month ÷ ${r.days_in_month} days = ${money(r.per_day_paise)}/day × ${r.paid_days} paid days`;
  const status = d.status === 'final'
    ? badge('Final payslip', 'ok')
    : d.status === 'live' ? badge(`Live · updated ${fmtTime(d.as_of)}`, 'info') : badge('Not finalized yet', 'warn');
  const deductions = [...r.deductions, ...r.advances.map((x) => ({ label: `Advance (${fmtDate(x.given_on)})${x.note ? ` · ${x.note}` : ''}`, amount_paise: x.amount_paise }))];

  main.replaceChildren(
    picker,
    h('div', { class: 'card' },
      h('div', { class: 'spread' }, h('div', { class: 'muted' }, d.status === 'final' ? 'Net pay' : 'Net pay so far'), status),
      h('div', { class: 'clock' }, money(r.net_paise)),
      d.status === 'live'
        ? h('p', { class: 'small muted' }, `Calculated from your attendance up to today (${fmtDate(d.counted_until)}). Today counts once you punch out. It updates every time you open this page.`,
          r.total_deductions_paise ? ' Allowances and deductions such as room rent or PF grow with the days you are paid, like your salary. Advances are taken in full, so early in the month this figure can be low.' : '')
        : d.status === 'pending' ? h('p', { class: 'small muted' }, 'Your employer has not finalized this month yet, so these figures can still change.') : '',
      h('button', { class: 'btn btn-block', style: { marginTop: '8px' }, onclick: () => openPayslip(d.company_name, d.month, r, { provisional: d.status !== 'final', asOf: d.as_of }) },
        d.status === 'final' ? 'Download / print payslip' : 'Download / print statement')),
    h('div', { class: 'card' }, h('h2', {}, 'Attendance'),
      h('dl', { class: 'kv' },
        h('dt', {}, 'Days in month'), h('dd', {}, String(r.days_in_month)),
        h('dt', {}, 'Paid days'), h('dd', {}, String(r.paid_days)),
        h('dt', {}, 'Present'), h('dd', {}, String(a.present)),
        h('dt', {}, 'Half days'), h('dd', {}, String(a.half_day), a.half_day ? h('span', { class: 'muted' }, ' (reasons: Attendance tab)') : ''),
        h('dt', {}, 'Absent'), h('dd', {}, String(a.absent + a.not_marked)),
        h('dt', {}, 'Paid / unpaid leave'), h('dd', {}, `${a.paid_leave} / ${a.unpaid_leave}`),
        h('dt', {}, 'Week offs / holidays'), h('dd', {}, `${a.week_off} / ${a.holiday}`),
        h('dt', {}, 'Late marks'), h('dd', {}, `${a.late_days}`, h('span', { class: 'muted' }, ` (every ${S.me.late_warnings + 1}rd late is a half day)`)),
        a.late_pending ? [h('dt', {}, 'Over 1 hour late'), h('dd', {}, `${a.late_pending} day(s) — marked half days; the admin reviews them at the end of the month`)] : '',
        a.late_out_days ? [h('dt', {}, 'Punched out late, away from site'), h('dd', {}, `${a.late_out_days} day(s) — counted as half days`)] : '',
        a.offsite_in_days ? [h('dt', {}, 'Punched in away from site (not approved)'), h('dd', {}, `${a.offsite_in_days} day(s) — counted as half days`)] : '',
        h('dt', {}, 'Total late time'), h('dd', {}, r.late_minutes ? fmtMinutes(r.late_minutes) : '—'),
        a.comp_off_earned ? [h('dt', {}, 'Comp-off earned'), h('dd', {}, `${a.comp_off_earned} day(s) — worked on weekly offs`)] : '')),
    h('div', { class: 'card' }, h('h2', {}, 'Earnings'),
      line('Basic pay', money(r.base_paise), { note: rateNote }),
      r.ot_paise ? line('Overtime', money(r.ot_paise)) : '', // only on payslips finalized before overtime was removed
      r.additions.map((x) => line(x.label, money(x.amount_paise))),
      line('Gross earnings', money(r.gross_paise), { total: true })),
    h('div', { class: 'card' }, h('h2', {}, 'Deductions'),
      deductions.length ? deductions.map((x) => line(x.label, `− ${money(x.amount_paise)}`)) : h('p', { class: 'muted' }, 'No deductions.'),
      line('Total deductions', `− ${money(r.total_deductions_paise)}`, { total: true })),
    h('div', { class: 'card' }, line('Net pay', money(r.net_paise), { total: true })),
    past);
}

/** Phone + where salary should be paid, with a checklist of what is still missing. */
function paymentCard(e) {
  const missing = S.me.profile_missing || [];
  return h('div', { class: 'card' },
    h('div', { class: 'spread' }, h('h2', {}, 'Payment & contact details'),
      h('button', { class: `btn btn-sm${missing.includes('phone') || missing.includes('payment') ? ' btn-primary' : ''}`, onclick: () => editPayment(e) }, 'Edit')),
    missing.length
      ? h('ul', { class: 'checklist' }, Object.keys(MISSING_LABEL).map((k) => h('li', { class: missing.includes(k) ? 'todo' : 'done' }, missing.includes(k) ? '◻ ' : '✅ ', MISSING_LABEL[k])))
      : h('p', { class: 'small ok-text' }, '✅ All details received. Thank you!'),
    h('dl', { class: 'kv' },
      h('dt', {}, 'Mobile'), h('dd', {}, e.phone || '—'),
      h('dt', {}, 'UPI ID'), h('dd', {}, e.upi_id || '—'),
      h('dt', {}, 'Bank account'), h('dd', {}, e.bank_account ? `${e.bank_account} · ${e.bank_ifsc}` : '—')),
    missing.includes('aadhaar') || missing.includes('pan')
      ? h('p', { class: 'small muted' }, 'Upload Aadhaar and PAN under “My documents” below.') : '');
}

function editPayment(e) {
  formDialog({
    title: 'Payment & contact details',
    fields: [
      { name: 'phone', label: 'Mobile number', type: 'tel', inputmode: 'numeric', value: e.phone, required: true, maxlength: 20, placeholder: '98xxxxxxxx' },
      { type: 'heading', label: 'Where should we pay your salary? (UPI or bank — either is fine)' },
      { name: 'upi_id', label: 'UPI ID', value: e.upi_id, placeholder: 'e.g. 98xxxxxxxx@ybl', hint: 'Find it in PhonePe / GPay / Paytm under your profile.' },
      { name: 'bank_account', label: 'Bank account number', inputmode: 'numeric', value: e.bank_account, maxlength: 20 },
      { name: 'bank_ifsc', label: 'IFSC code', value: e.bank_ifsc, placeholder: 'e.g. SBIN0001234', maxlength: 11, hint: 'Printed on your passbook or cheque book.' },
    ],
    async onSubmit(v) {
      if (!v.upi_id.trim() && !v.bank_account.trim()) throw new Error('Enter a UPI ID or bank account so we can pay you');
      await api('POST', `${EMP}/profile`, v);
      await refreshMe();
      toast('Details saved');
      renderShell();
      return true;
    },
  });
}

function uploadDocument() {
  formDialog({
    title: 'Upload document',
    fields: [
      { name: 'doc_type', label: 'Document', type: 'select', options: Object.entries(DOC_LABEL).map(([value, label]) => ({ value, label })) },
      { name: 'doc_number', label: 'Document number', hint: 'Aadhaar: only the last 4 digits are kept. PAN: e.g. ABCDE1234F.' },
      { name: 'label', label: 'Note (optional)', placeholder: 'e.g. front side' },
      { name: 'file', label: 'Photo or PDF', type: 'file', accept: 'image/jpeg,image/png,application/pdf', required: true },
    ],
    submitLabel: 'Upload',
    async onSubmit(v) {
      const file = await prepareUpload(v.file);
      await api('POST', `${EMP}/documents`, { doc_type: v.doc_type, doc_number: v.doc_number, label: v.label, file });
      toast('Document uploaded');
      await refreshMe();
      renderShell();
      return true;
    },
  });
}

function changePin() {
  formDialog({
    title: 'Change PIN',
    fields: [
      { name: 'current_pin', label: 'Current PIN', type: 'password', inputmode: 'numeric', required: true, maxlength: 6 },
      { name: 'new_pin', label: 'New PIN (4–6 digits)', type: 'password', inputmode: 'numeric', required: true, maxlength: 6 },
      { name: 'confirm', label: 'Repeat new PIN', type: 'password', inputmode: 'numeric', required: true, maxlength: 6 },
    ],
    async onSubmit(v) {
      if (v.new_pin !== v.confirm) throw new Error('New PINs do not match');
      await api('POST', `${EMP}/pin`, { current_pin: v.current_pin, new_pin: v.new_pin });
      toast('PIN changed');
      return true;
    },
  });
}

boot();
