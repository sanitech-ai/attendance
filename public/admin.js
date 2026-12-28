'use strict';
/* Admin dashboard: attendance review, staff, branches, documents, leaves and payroll. */

const A = { me: null, branches: [], employees: [] };
const root = document.getElementById('root');
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

setUnauthorizedHandler(() => showLogin());

// ---------------------------------------------------------------- auth

async function boot() {
  try {
    A.me = await api('GET', '/api/admin/me');
  } catch (err) {
    if (err.status !== 401) {
      root.replaceChildren(h('div', { class: 'login-wrap' }, h('div', { class: 'card' }, `Could not connect: ${err.message}`)));
      return;
    }
    const { needs_setup: needsSetup } = await api('GET', '/api/admin/setup-status');
    return needsSetup ? showSetup() : showLogin();
  }
  window.addEventListener('hashchange', route);
  route();
}

function loginShell(title, subtitle, fields, submitLabel, onSubmit) {
  const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, submitLabel);
  const inputs = fields.map((f) => h('input', { id: f.name, name: f.name, type: f.type || 'text', autocomplete: f.autocomplete || 'off', required: true, placeholder: f.placeholder }));
  const form = h('form', { class: 'form card login-card' },
    h('img', { src: '/logo.svg', alt: 'Sanitech Engineers & Consultants', class: 'logo' }), h('h1', {}, title), h('p', { class: 'muted' }, subtitle),
    fields.map((f, i) => h('div', { class: 'field' }, h('label', { for: f.name }, f.label), inputs[i], f.hint ? h('div', { class: 'hint' }, f.hint) : '')),
    btn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(inputs.map((i) => [i.name, i.value]));
    await run(() => onSubmit(values), btn);
  });
  root.replaceChildren(h('div', { class: 'login-wrap' }, form));
  inputs[0].focus();
}

function showLogin() {
  loginShell('Sanitech Admin', 'Attendance & payroll dashboard', [
    { name: 'username', label: 'Username', autocomplete: 'username' },
    { name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' },
  ], 'Log in', async (v) => {
    try {
      await api('POST', '/api/admin/login', v);
      location.reload();
      return;
    } catch (err) {
      if (err.status !== 401) throw err;
    }
    // Staff who open the admin page by mistake: accept their ID + PIN and send them to the staff app.
    try {
      await api('POST', '/api/employee/login', { code: v.username.trim(), pin: v.password });
    } catch (err) {
      if (err.status === 401) throw new Error('Wrong username or password');
      throw err;
    }
    // ...unless the admin gave them payroll access: then open the payroll pages.
    const payroll = await api('POST', '/api/employee/payroll-session').catch(() => null);
    if (payroll) location.reload();
    else location.href = '/';
  });
}

function showSetup() {
  loginShell('Welcome! Set up your account', 'Create the first admin account. You can add more admins later in Settings.', [
    { name: 'company_name', label: 'Company name' },
    { name: 'name', label: 'Your name' },
    { name: 'username', label: 'Username', autocomplete: 'username' },
    { name: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters.' },
  ], 'Create account', async (v) => {
    await api('POST', '/api/admin/setup', v);
    location.hash = '#/branches';
    location.reload();
  });
}

// ---------------------------------------------------------------- layout & routing

const PAGES = [
  ['dashboard', 'Dashboard'],
  ['punches', 'Punches & selfies', 'flagged_punches'],
  ['visits', 'Field visits', 'visits'],
  ['attendance', 'Attendance register'],
  ['lateot', 'Late report'],
  ['halfdays', 'Half-day review'],
  ['leaves', 'Leave requests', 'leaves'],
  ['payroll', 'Payroll'],
  ['salaries', 'Salaries'],
  ['employees', 'Employees', 'incomplete_profiles'],
  ['labour', 'Labour', 'labour_missing'],
  ['preview', 'Staff preview'],
  ['documents', 'Documents', 'documents'],
  ['branches', 'Branches'],
  ['holidays', 'Holidays'],
  ['settings', 'Settings'],
];

// A "Payroll" login changes pay and views attendance and leaves; it sees only these pages.
const isPayrollLogin = () => A.me?.admin.role === 'salary';
const PAYROLL_PAGES = [
  ['salaries', 'Salaries'],
  ['payroll', 'Payroll'],
  ['attendance', 'Attendance register'],
  ['lateot', 'Late report'],
  ['halfdays', 'Half-day review'],
  ['leaves', 'Leave requests'],
];
const menuPages = () => (isPayrollLogin() ? PAYROLL_PAGES : PAGES);

function parseHash() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  return { page: path || 'dashboard', params: new URLSearchParams(qs || '') };
}

function go(page, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  const target = `#/${page}${qs ? `?${qs}` : ''}`;
  if (location.hash === target) route();
  else location.hash = target;
}

async function route() {
  let { page, params } = parseHash();
  if (isPayrollLogin() && !PAYROLL_PAGES.some(([k]) => k === page)) page = 'salaries';
  const content = h('main', { class: 'content' });
  const sidebar = h('aside', { class: 'sidebar' },
    h('img', { src: '/logo.svg', alt: '', class: 'brand-logo' }),
    h('div', { class: 'brand' }, A.me.settings.company_name),
    h('nav', {}, menuPages().map(([key, label, countKey]) =>
      h('a', { href: `#/${key}`, class: key === page ? 'active' : '', onclick: () => sidebar.classList.remove('open') },
        label, countKey ? h('span', { class: 'count hidden', 'data-count': countKey }) : ''))),
    h('div', { class: 'foot' },
      h('div', {}, A.me.admin.name),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('a', { href: '/', target: '_blank', class: 'small' }, 'Staff app ↗'),
        h('button', { class: 'btn btn-sm', onclick: async () => { await run(() => api('POST', '/api/admin/logout')); location.reload(); } }, 'Log out'))));
  root.replaceChildren(h('div', { class: 'admin' },
    sidebar,
    h('div', {},
      h('div', { class: 'mobile-bar' }, h('button', { class: 'icon-btn', 'aria-label': 'Menu', onclick: () => sidebar.classList.toggle('open') }, '☰'), A.me.settings.company_name),
      content)));
  if (!isPayrollLogin()) {
    refreshCounts();
    remindMissingDetails();
  }
  const fn = PAGE_FNS[page] || PAGE_FNS.dashboard;
  content.append(h('div', { class: 'empty' }, 'Loading…'));
  try {
    await fn(content, params);
  } catch (err) {
    content.replaceChildren(h('div', { class: 'card' }, `Error: ${err.message}`));
  }
}

/**
 * Every time the admin panel is opened (once per page load), remind the office about labour whose
 * details are still missing — they can't fill them in themselves.
 */
let missingReminded = false;
async function remindMissingDetails() {
  if (missingReminded) return;
  missingReminded = true;
  const rows = await api('GET', '/api/admin/missing-details').catch(() => null);
  if (!rows?.length) return;
  const byWhat = {};
  for (const r of rows) for (const m of r.missing) (byWhat[m] ||= []).push(r);
  const dlg = modal(`⚠ Details missing for ${rows.length} labourer${rows.length === 1 ? '' : 's'}`, h('div', { class: 'stack' },
    h('p', {}, 'Labourers can’t add these themselves, so the office has to. This reminder shows every time you open the admin panel until they are all filled in.'),
    Object.entries(byWhat).map(([m, list]) => h('div', {},
      h('strong', {}, `${MISSING_LABEL[m] || m} (${list.length})`),
      h('div', { class: 'small muted' }, list.map((r) => `${r.name} (${r.code})`).join(', ')))),
    h('div', { class: 'form-actions' },
      h('button', { class: 'btn', onclick: () => dlg.close() }, 'Remind me later'),
      h('button', { class: 'btn btn-primary', onclick: () => { dlg.close(); go('labour', { missing: '1' }); } }, 'Fill them in now'))), { wide: true });
}

async function refreshCounts() {
  const c = await api('GET', '/api/admin/pending').catch(() => null);
  if (!c) return;
  for (const el of document.querySelectorAll('[data-count]')) {
    const n = c[el.dataset.count];
    el.textContent = n;
    el.classList.toggle('hidden', !n);
  }
}

async function loadBranches() {
  A.branches = await api('GET', '/api/admin/branches');
  return A.branches;
}
async function loadEmployees() {
  A.employees = await api('GET', '/api/admin/employees');
  return A.employees;
}

function pageHead(title, ...right) {
  return h('div', { class: 'page-head' }, h('h1', {}, title), h('div', { class: 'row' }, right));
}

function branchSelect(value, onChange, allLabel = 'All branches') {
  return h('select', { onchange: (e) => onChange(e.target.value), 'aria-label': 'Branch' },
    h('option', { value: '' }, allLabel),
    A.branches.filter((b) => b.active).map((b) => h('option', { value: b.id, selected: String(b.id) === String(value) }, b.name)));
}

// Staff and labour are kept apart: reports can show one group or both.
function typeSelect(value, onChange) {
  return h('select', { onchange: (e) => onChange(e.target.value), 'aria-label': 'Staff or labour' },
    [['', 'Staff + labour'], ['staff', 'Staff only'], ['labour', 'Labour only']].map(([v, l]) => h('option', { value: v, selected: v === (value || '') }, l)));
}
const typeQs = (type) => (type ? `&type=${type}` : '');
const pageType = (params) => (['staff', 'labour'].includes(params.get('type')) ? params.get('type') : '');

// Pick-lists go site by site (labourers marked), so people are easy to find.
const bySite = (list) => [...list].sort((a, b) => a.branch_name.localeCompare(b.branch_name) || a.name.localeCompare(b.name));
const byName = (list) => [...list].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.code.localeCompare(b.code));
const empLabel = (e) => `${e.name} (${e.code})${e.category === 'labour' ? ' · labour' : ''}`;

function employeeSelect(value, onChange, allLabel = 'All employees') {
  const sites = new Map();
  for (const e of bySite(A.employees)) (sites.get(e.branch_name) || sites.set(e.branch_name, []).get(e.branch_name)).push(e);
  return h('select', { onchange: (e) => onChange(e.target.value), 'aria-label': 'Employee' },
    h('option', { value: '' }, allLabel),
    [...sites].map(([site, people]) => h('optgroup', { label: site },
      people.map((e) => h('option', { value: e.id, selected: String(e.id) === String(value) }, empLabel(e))))));
}

function employeeOptions() {
  return bySite(A.employees.filter((e) => e.active)).map((e) => ({ value: e.id, label: `${e.branch_name} — ${empLabel(e)}` }));
}

// ---------------------------------------------------------------- dashboard

// Dashboard filters for the "Staff on <date>" list (same groups as the tiles).
const DASH_FILTERS = {
  in: ['Present / working', (r) => ['present', 'half_day', 'working'].includes(r.day.status)],
  absent: ['Absent / not marked', (r) => ['absent', 'not_marked'].includes(r.day.status)],
  late: ['Late', (r) => r.day.late_minutes > 0],
  leave: ['On leave', (r) => ['paid_leave', 'unpaid_leave'].includes(r.day.status)],
  off: ['Week off / holiday', (r) => ['week_off', 'holiday'].includes(r.day.status)],
};

async function pageDashboard(el, params) {
  const date = params.get('date') || todayIST();
  const show = DASH_FILTERS[params.get('show')] ? params.get('show') : '';
  const type = pageType(params);
  const d = await api('GET', `/api/admin/dashboard?date=${date}${typeQs(type)}`);
  const t = d.totals;
  if (!A.branches.length) await loadBranches();
  const tile = (v, l, href, active) => h('a', { class: `stat${active ? ' active' : ''}`, href }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l));
  // Status tiles filter the list below (click again to show everyone).
  const filterTile = (key, v) => tile(v, DASH_FILTERS[key][0], `#/dashboard?date=${date}${typeQs(type)}${show === key ? '' : `&show=${key}`}`, show === key);
  const rows = show ? d.rows.filter(DASH_FILTERS[show][1]) : d.rows;
  const gettingStarted = !A.branches.length || !t.employees
    ? h('div', { class: 'card', style: { marginBottom: '16px' } }, h('h2', {}, 'Getting started'),
      h('ol', {},
        h('li', {}, h('a', { href: '#/branches' }, 'Add your branches'), ' with their GPS location and allowed radius.'),
        h('li', {}, h('a', { href: '#/employees' }, 'Add employees'), ' with salary, shift and a PIN.'),
        h('li', {}, 'Share the staff app link with employees: ', h('code', {}, location.origin + '/'), '. They log in with Employee ID + PIN and add it to their home screen.')))
    : '';
  const unlocated = A.branches.filter((b) => b.active && !b.location_set);
  const locationWarning = unlocated.length
    ? h('div', { class: 'card', style: { marginBottom: '16px', borderColor: 'var(--warn)' } },
      `⚠ ${unlocated.length} branch(es) have no GPS location yet: ${unlocated.map((b) => b.name).join(', ')}. Punches from their staff are flagged until you `,
      h('a', { href: '#/branches' }, 'set the location'), '.')
    : '';
  el.replaceChildren(
    pageHead('Dashboard',
      typeSelect(type, (v) => go('dashboard', { date, show, type: v })),
      h('input', { type: 'date', value: date, onchange: (e) => go('dashboard', { date: e.target.value, show, type }) })),
    gettingStarted,
    locationWarning,
    h('div', { class: 'stats' },
      tile(t.employees, type === 'labour' ? 'Active labour' : type === 'staff' ? 'Active staff' : 'Active staff + labour', type === 'labour' ? '#/labour' : '#/employees'), filterTile('in', t.in), filterTile('absent', t.absent),
      filterTile('late', t.late), filterTile('leave', t.on_leave), filterTile('off', t.off)),
    h('div', { class: 'stats', style: { marginTop: '10px' } },
      tile(d.pending.flagged_punches, 'Flagged punches to review', '#/punches?status=flagged'),
      tile(d.pending.leaves, 'Leave requests pending', '#/leaves?status=pending'),
      tile(d.pending.documents, 'Documents to verify', '#/documents?status=pending'),
      tile(d.half_days_month, 'Half days this month (review at month end)', '#/halfdays'),
      tile(d.pending.visits, 'Field visit selfies to review', '#/visits?status=pending'),
      tile(d.pending.incomplete_profiles, 'Staff with missing details', '#/employees?missing=1')),
    d.pending.labour_missing ? h('div', { class: 'card', style: { marginTop: '10px', borderColor: 'var(--warn)', background: 'var(--warn-bg)' } },
      h('strong', {}, `⚠ ${d.pending.labour_missing} labourer(s) still have missing details (wage, mobile, Aadhaar or bank/UPI). `),
      'The office has to add these — ', h('a', { href: '#/labour?missing=1' }, 'fill them in now →')) : '',
    h('div', { class: 'spread', id: 'staff-list', style: { margin: '20px 0 10px' } },
      h('h2', {}, show ? `${DASH_FILTERS[show][0]} on ${fmtDate(date)} (${rows.length})` : `${type === 'labour' ? 'Labour' : type === 'staff' ? 'Staff' : 'Staff + labour'} on ${fmtDate(date)}`),
      show ? h('a', { href: `#/dashboard?date=${date}${typeQs(type)}` }, 'Show everyone') : ''),
    table([
      { label: 'Employee', render: (r) => h('a', { href: `#/attendance?month=${date.slice(0, 7)}`, title: 'Open the attendance register', style: { color: 'inherit', textDecoration: 'none' } },
        h('strong', {}, r.name), h('div', { class: 'small muted' }, `${r.code} · ${r.branch_name}`)) },
      { label: 'Status', render: (r) => [statusBadge(r.day.status), r.day.late_minutes ? [' ', badge(lateText(r.day, A.me.settings.late_warnings), lateKind(r.day))] : ''] },
      { label: 'In', render: (r) => r.day.first_in || '—' },
      { label: 'Out', render: (r) => r.day.last_out || '—' },
      { label: 'Worked', class: 'num', render: (r) => fmtMinutes(r.day.worked_minutes) },
      { label: 'Last punch', render: (r) => (r.last_punch ? h('span', {}, `${PUNCH_LABEL[r.last_punch.kind]} ${fmtTime(r.last_punch.at)}`,
        r.last_punch.status === 'flagged' ? [' ', badge('flagged', 'warn')] : '') : '—') },
      { label: '', render: (r) => h('a', { href: `#/punches?date=${date}&employee_id=${r.employee_id}` }, 'Selfies') },
    ], rows, { empty: show ? 'Nobody in this group.' : 'No active employees yet.', rowClass: (r) => (r.day.flags.includes('flagged_punch') ? 'row-flag' : null) }));
  if (show) requestAnimationFrame(() => document.getElementById('staff-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

// ---------------------------------------------------------------- punches

async function pagePunches(el, params) {
  await Promise.all([loadBranches(), loadEmployees()]);
  const f = {
    date: params.has('date') ? params.get('date') : (params.get('status') === 'flagged' ? '' : todayIST()),
    branch_id: params.get('branch_id') || '',
    employee_id: params.get('employee_id') || '',
    status: params.get('status') || '',
  };
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const rows = await api('GET', `/api/admin/punches?${qs}`);
  const set = (k) => (v) => go('punches', { ...f, [k]: v });
  const statusKind = { ok: 'ok', flagged: 'warn', approved: 'info', rejected: 'bad' };

  el.replaceChildren(
    pageHead('Punches & selfies'),
    h('div', { class: 'toolbar' },
      h('input', { type: 'date', value: f.date, onchange: (e) => set('date')(e.target.value), 'aria-label': 'Date' }),
      f.date ? h('button', { class: 'btn btn-sm', onclick: () => set('date')('') }, 'All dates') : '',
      branchSelect(f.branch_id, set('branch_id')),
      employeeSelect(f.employee_id, set('employee_id')),
      h('select', { onchange: (e) => set('status')(e.target.value), 'aria-label': 'Status' },
        [['', 'All statuses'], ['flagged', 'Flagged (needs review)'], ['ok', 'OK'], ['approved', 'Approved'], ['rejected', 'Rejected']]
          .map(([v, l]) => h('option', { value: v, selected: v === f.status }, l)))),
    table([
      { label: 'Selfie', render: (p) => h('img', { class: 'thumb', src: `/api/admin/punches/${p.id}/selfie`, alt: 'Selfie', loading: 'lazy', onclick: () => punchDetail(p) }) },
      { label: 'Employee', render: (p) => h('div', {}, h('strong', {}, p.name), h('div', { class: 'small muted' }, p.code)) },
      { label: 'Punch', render: (p) => h('div', {}, PUNCH_LABEL[p.kind], h('div', { class: 'small muted' }, `${fmtDateTime(p.at)}`)) },
      { label: 'Location', render: (p) => h('div', {},
        p.note ? h('div', {}, badge('off-site', 'warn'), ' ', h('strong', {}, p.note)) : '',
        p.place ? h('div', { class: 'small' }, `📍 ${p.place}`) : '',
        h('div', { class: p.note ? 'small muted' : '' }, p.inside_geofence ? `At ${p.branch_name}` : p.branch_name ? `${fmtDistance(p.distance_m)} from ${p.branch_name}` : 'Unknown'),
        h('div', { class: 'small muted' }, p.accuracy_m !== null ? `±${Math.round(p.accuracy_m)} m · ` : '', mapLink(p.lat, p.lng))) },
      { label: 'Status', render: (p) => h('div', {}, badge(p.status, statusKind[p.status]), p.flag_reason ? h('div', { class: 'small muted' }, p.flag_reason) : '', verifBadge(p.verification)) },
      { label: '', render: (p) => reviewButtons(p) },
    ], rows, { empty: 'No punches match these filters.', rowClass: (p) => (p.status === 'flagged' ? 'row-flag' : null) }),
    rows.length === 500 ? h('p', { class: 'small muted' }, 'Showing the latest 500 punches. Use filters to narrow down.') : '');
}

/** Delete one punch or field visit (with its selfie) after confirming. */
async function deleteEntry(kind, row, after) {
  const what = kind === 'punch' ? `${PUNCH_LABEL[row.kind]} of ${row.name} at ${fmtDateTime(row.at)}` : `field visit of ${row.name} at ${fmtDateTime(row.at)} (${row.note})`;
  const extra = kind === 'punch' ? ' Attendance for that day is worked out again without it.' : '';
  if (!(await confirmDialog('Delete this entry?', `The ${what} and its selfie will be deleted permanently.${extra}`, 'Delete', true))) return;
  if (await run(() => api('DELETE', `/api/admin/${kind === 'punch' ? 'punches' : 'visits'}/${row.id}`))) {
    toast('Entry deleted');
    if (after) after();
    route();
  }
}

const deleteButton = (kind, row, after) => (A.me.admin.can_edit_attendance
  ? h('button', { class: 'btn btn-sm btn-danger-text', title: 'Delete this entry and its selfie', onclick: () => deleteEntry(kind, row, after) }, '🗑 Delete')
  : '');

function reviewButtons(p, after) {
  const act = (status) => async (e) => {
    if (await run(() => api('POST', `/api/admin/punches/${p.id}/review`, { status }), e.currentTarget)) {
      toast(status === 'approved' ? 'Punch approved' : 'Punch rejected — it no longer counts for attendance');
      if (after) after();
      route();
    }
  };
  return h('div', { class: 'row' },
    p.status !== 'approved' && p.status !== 'ok' ? h('button', { class: 'btn btn-sm btn-ok', onclick: act('approved') }, 'Approve') : '',
    p.status !== 'rejected' ? h('button', { class: 'btn btn-sm', onclick: act('rejected') }, 'Reject') : '',
    deleteButton('punch', p, after));
}

function punchDetail(p) {
  const dlg = modal(`${p.name} · ${PUNCH_LABEL[p.kind]}`, h('div', { class: 'stack' },
    h('img', { class: 'selfie-big', src: `/api/admin/punches/${p.id}/selfie`, alt: 'Selfie' }),
    h('dl', { class: 'kv' },
      h('dt', {}, 'Time'), h('dd', {}, fmtDateTime(p.at)),
      h('dt', {}, 'Work date'), h('dd', {}, fmtDate(p.work_date)),
      h('dt', {}, 'Home branch'), h('dd', {}, p.home_branch_name),
      p.note ? [h('dt', {}, 'Employee says'), h('dd', {}, p.note)] : '',
      p.place ? [h('dt', {}, 'Address (from GPS)'), h('dd', {}, p.place)] : '',
      h('dt', {}, 'Nearest branch'), h('dd', {}, p.branch_name ? `${p.branch_name} (${fmtDistance(p.distance_m)}, ${p.inside_geofence ? 'inside' : 'outside'} geofence)` : '—'),
      h('dt', {}, 'GPS'), h('dd', {}, `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)} `, p.accuracy_m !== null ? `±${Math.round(p.accuracy_m)} m ` : '', mapLink(p.lat, p.lng, 'Open map')),
      h('dt', {}, 'Status'), h('dd', {}, p.status, p.flag_reason ? ` — ${p.flag_reason}` : '')),
    reviewButtons(p, () => dlg.close())), { wide: true });
}

// ---------------------------------------------------------------- field visits

async function pageVisits(el, params) {
  await Promise.all([loadBranches(), loadEmployees()]);
  const f = {
    date: params.has('date') ? params.get('date') : (params.get('status') === 'pending' ? '' : todayIST()),
    employee_id: params.get('employee_id') || '',
    status: params.get('status') || '',
  };
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const rows = await api('GET', `/api/admin/visits?${qs}`);
  const set = (k) => (v) => go('visits', { ...f, [k]: v });
  const statusKind = { pending: 'warn', approved: 'ok', rejected: 'bad' };
  const visitBranches = A.branches.filter((b) => b.field_visits).map((b) => b.name);
  el.replaceChildren(
    pageHead('Field visits'),
    h('p', { class: 'muted small' }, 'Staff of ',
      visitBranches.length ? visitBranches.join(', ') : h('a', { href: '#/branches' }, 'branches with “field visit selfies” turned on'),
      ' take a selfie at every place they visit during the day (bank, GST office, client office…). Check each one and approve or reject it.'),
    h('div', { class: 'toolbar' },
      h('input', { type: 'date', value: f.date, onchange: (e) => set('date')(e.target.value), 'aria-label': 'Date' }),
      f.date ? h('button', { class: 'btn btn-sm', onclick: () => set('date')('') }, 'All dates') : '',
      employeeSelect(f.employee_id, set('employee_id')),
      h('select', { onchange: (e) => set('status')(e.target.value), 'aria-label': 'Status' },
        [['', 'All statuses'], ['pending', 'Pending review'], ['approved', 'Approved'], ['rejected', 'Rejected']]
          .map(([v, l]) => h('option', { value: v, selected: v === f.status }, l)))),
    table([
      { label: 'Selfie', render: (v) => h('img', { class: 'thumb', src: `/api/admin/visits/${v.id}/selfie`, alt: 'Selfie', loading: 'lazy', onclick: () => visitDetail(v) }) },
      { label: 'Employee', render: (v) => h('div', {}, h('strong', {}, v.name), h('div', { class: 'small muted' }, `${v.code} · ${v.branch_name}`)) },
      { label: 'Place / purpose', render: (v) => h('div', {}, v.note, h('div', { class: 'small muted' }, fmtDateTime(v.at))) },
      { label: 'Location', render: (v) => h('div', {}, v.place ? h('div', { class: 'small' }, `📍 ${v.place}`) : '', nearestSite(v), ' ', mapLink(v.lat, v.lng, 'Open map'),
        h('div', { class: 'small muted' }, v.accuracy_m !== null ? `±${Math.round(v.accuracy_m)} m` : '')) },
      { label: 'Status', render: (v) => badge(v.status, statusKind[v.status]) },
      { label: '', render: (v) => visitButtons(v) },
    ], rows, { empty: 'No field visit selfies match these filters.', rowClass: (v) => (v.status === 'pending' ? 'row-flag' : null) }));
}

/** Closest company site to a visit — handy to spot a selfie that was really taken at the office. */
function nearestSite(v) {
  const near = A.branches.filter((b) => b.location_set).map((b) => ({ b, d: distanceM(v.lat, v.lng, b.lat, b.lng) })).sort((x, y) => x.d - y.d)[0];
  if (!near) return '';
  return near.d <= near.b.radius_m ? `At ${near.b.name}` : `${fmtDistance(near.d)} from ${near.b.name}`;
}

function visitButtons(v, after) {
  const act = (status) => async (e) => {
    if (await run(() => api('POST', `/api/admin/visits/${v.id}/review`, { status }), e.currentTarget)) {
      toast(status === 'approved' ? 'Visit approved' : 'Visit rejected');
      if (after) after();
      route();
    }
  };
  return h('div', { class: 'row' },
    v.status !== 'approved' ? h('button', { class: 'btn btn-sm btn-ok', onclick: act('approved') }, 'Approve') : '',
    v.status !== 'rejected' ? h('button', { class: 'btn btn-sm', onclick: act('rejected') }, 'Reject') : '',
    deleteButton('visit', v, after));
}

function visitDetail(v) {
  const dlg = modal(`${v.name} · visit`, h('div', { class: 'stack' },
    h('img', { class: 'selfie-big', src: `/api/admin/visits/${v.id}/selfie`, alt: 'Selfie' }),
    h('dl', { class: 'kv' },
      h('dt', {}, 'Time'), h('dd', {}, fmtDateTime(v.at)),
      h('dt', {}, 'Place / purpose'), h('dd', {}, v.note),
      h('dt', {}, 'GPS'), h('dd', {}, `${v.lat.toFixed(6)}, ${v.lng.toFixed(6)} `, v.accuracy_m !== null ? `±${Math.round(v.accuracy_m)} m ` : '', mapLink(v.lat, v.lng, 'Open map')),
      h('dt', {}, 'Status'), h('dd', {}, v.status)),
    visitButtons(v, () => dlg.close())), { wide: true });
}

// ---------------------------------------------------------------- attendance register

async function pageAttendance(el, params) {
  await loadBranches();
  const month = params.get('month') || thisMonth();
  const branchId = params.get('branch_id') || '';
  const type = pageType(params);
  const data = await api('GET', `/api/admin/attendance?month=${month}${branchId ? `&branch_id=${branchId}` : ''}${typeQs(type)}`);
  const dates = data.rows[0]?.days.map((d) => d.date) || [];
  const today = todayIST();

  const grid = data.rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'register' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Employee'),
      dates.map((d) => h('th', { title: fmtDate(d), style: d === today ? { color: 'var(--primary)' } : null }, h('div', {}, d.slice(8)), h('div', { class: 'small' }, WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()][0]))),
      ['P', 'HD', 'A', 'PL', 'UL', 'Late', 'Late time', 'Hours', 'Comp-off'].map((x) => h('th', {}, x)))),
    h('tbody', {}, data.rows.map((r, i) => h('tr', {},
      h('td', {}, h('strong', {}, r.summary.worked_minutes ? `${i + 1}. ` : '', r.name), h('div', { class: 'small muted' }, `${r.code} · ${r.branch_name}`),
        r.summary.worked_minutes ? h('div', { class: 'small', style: { color: 'var(--ok)', fontWeight: 600 } }, `Worked ${fmtMinutes(r.summary.worked_minutes)}`) : ''),
      r.days.map((d) => h('td', {}, STATUS_SHORT[d.status] !== '' || d.override ? h('span', {
        class: `c ${d.status}${d.override ? ' ovr' : ''}${d.flags.some((x) => x !== 'first_day') ? ' flag' : ''}`,
        title: `${fmtDate(d.date)}: ${STATUS_LABEL[d.status] || d.status}${d.first_in ? ` · ${d.first_in}–${d.last_out || '?'}` : ''}${d.half_day_reasons?.length ? ` · Half day: ${d.half_day_reasons.map((x) => x.text).join('; ')}` : d.flags.length ? ` · ${d.flags.map((x) => FLAG_LABEL[x]).join(', ')}` : ''}`,
        onclick: () => editDay(r, d, data.finalized),
      }, STATUS_SHORT[d.status] || '·') : h('span', { class: 'c', onclick: () => editDay(r, d, data.finalized) }, '·'))),
      h('td', {}, r.summary.present), h('td', {}, r.summary.half_day), h('td', {}, r.summary.absent + r.summary.not_marked),
      h('td', {}, r.summary.paid_leave), h('td', {}, r.summary.unpaid_leave), h('td', { title: r.summary.late_penalties ? `${r.summary.late_penalties} counted as half day` : null }, r.summary.late_penalties ? `${r.summary.late_days} (${r.summary.late_penalties} HD)` : r.summary.late_days),
      h('td', {}, r.summary.late_minutes ? fmtMinutes(r.summary.late_minutes) : ''),
      h('td', {}, (r.summary.worked_minutes / 60).toFixed(1)), h('td', { title: 'Comp-off earned by working on weekly offs' }, r.summary.comp_off_earned || '')))))) : h('div', { class: 'empty' }, 'No employees.');

  el.replaceChildren(
    pageHead('Attendance register',
      A.me.admin.can_edit_attendance ? h('button', { class: 'btn', onclick: bulkMark }, 'Mark days for everyone') : '',
      h('a', { class: 'btn', href: `/api/admin/attendance.csv?month=${month}${branchId ? `&branch_id=${branchId}` : ''}${typeQs(type)}` }, 'Download Excel (CSV)')),
    h('div', { class: 'toolbar' },
      monthPicker(month, (m) => go('attendance', { month: m, branch_id: branchId, type })),
      branchSelect(branchId, (v) => go('attendance', { month, branch_id: v, type })),
      typeSelect(type, (v) => go('attendance', { month, branch_id: branchId, type: v }))),
    data.finalized ? h('div', { class: 'card', style: { marginBottom: '12px' } }, '🔒 Payroll for this month is finalized. Reopen it on the Payroll page to make corrections.') : '',
    grid,
    h('p', { class: 'small muted' }, 'Sorted by hours worked — the person who worked the most hours is at the top. P present · HD half day · A absent · PL/UL paid/unpaid leave · WO week off · H holiday · W working now · – not marked. Dashed border = corrected by admin, red dot = needs attention. Click any cell to correct it.'));
}

function bulkMark() {
  formDialog({
    title: 'Mark days for everyone',
    fields: [
      { name: 'from', label: 'From', type: 'date', required: true, value: `${thisMonth()}-01` },
      { name: 'to', label: 'To', type: 'date', required: true, value: todayIST() },
      { name: 'status', label: 'Mark as', type: 'select', value: 'present', options: ['present', 'half_day', 'absent', 'paid_leave', 'unpaid_leave', 'holiday'].map((v) => ({ value: v, label: STATUS_LABEL[v] })) },
      { name: 'branch_id', label: 'Staff of', type: 'select', options: [{ value: '', label: 'All branches' }, ...A.branches.filter((b) => b.active).map((b) => ({ value: b.id, label: b.name }))] },
      { name: 'note', label: 'Reason', required: true, placeholder: 'e.g. Before the app went live' },
      { name: 'include_week_offs', label: 'Also mark weekly off days (Sundays)', type: 'checkbox', value: false },
    ],
    submitLabel: 'Mark days',
    async onSubmit(v) {
      const r = await api('POST', '/api/admin/attendance/bulk-override', { ...v, branch_id: v.branch_id || null });
      toast(`Marked ${r.days} day(s) for ${r.employees} employee(s).`);
      route();
      return true;
    },
  });
}

function editDay(r, d, finalized) {
  if (!A.me.admin.can_edit_attendance) {
    modal(`${r.name} · ${fmtDate(d.date)}`, h('div', {},
      h('dl', { class: 'kv' },
        h('dt', {}, 'Status'), h('dd', {}, STATUS_LABEL[d.status] || d.status),
        d.half_day_reasons?.length ? [h('dt', {}, 'Why half day'), h('dd', {}, d.half_day_reasons.map((x) => h('div', {}, x.text)))] : '',
        h('dt', {}, 'In / Out'), h('dd', {}, `${d.first_in || '—'} / ${d.last_out || '—'}`),
        h('dt', {}, 'Worked'), h('dd', {}, fmtMinutes(d.worked_minutes)),
        d.late_minutes ? [h('dt', {}, 'Late'), h('dd', {}, lateText(d, A.me.settings.late_warnings))] : '',
        d.override ? [h('dt', {}, 'Corrected'), h('dd', {}, d.override.note || 'Yes')] : ''),
      h('p', { class: 'small muted', style: { marginTop: '12px' } }, 'Only admins with permission to change the attendance register can correct this day.')));
    return;
  }
  if (finalized) return toast('This month is finalized. Reopen payroll to edit.', 'error');
  const info = h('dl', { class: 'kv', style: { marginBottom: '14px' } },
    h('dt', {}, 'Calculated'), h('dd', {}, STATUS_LABEL[d.status] || d.status),
    d.half_day_reasons?.length ? [h('dt', {}, 'Why half day'), h('dd', {}, d.half_day_reasons.map((x) => h('div', {}, x.text)))] : '',
    h('dt', {}, 'In / Out'), h('dd', {}, `${d.first_in || '—'} / ${d.last_out || '—'}`),
    h('dt', {}, 'Worked'), h('dd', {}, fmtMinutes(d.worked_minutes)),
    d.late_minutes ? [h('dt', {}, 'Late'), h('dd', {}, lateText(d, A.me.settings.late_warnings))] : '',
    d.comp_off_earned ? [h('dt', {}, 'Comp-off'), h('dd', {}, `Worked on a weekly off: ${d.comp_off_earned} day earned`)] : '',
    d.flags.length ? [h('dt', {}, 'Attention'), h('dd', {}, d.flags.map((x) => FLAG_LABEL[x]).join(', '))] : '');
  const dlg = formDialog({
    title: `${r.name} · ${fmtDate(d.date)}`,
    fields: [
      { name: 'status', label: 'Set status', type: 'select', value: d.override ? d.status : '',
        options: [{ value: '', label: 'Automatic (from punches)' }, ...['present', 'half_day', 'absent', 'paid_leave', 'unpaid_leave', 'week_off', 'holiday'].map((s) => ({ value: s, label: STATUS_LABEL[s] }))] },
      { name: 'worked_minutes', label: 'Worked minutes (optional)', type: 'number', min: 0, max: 1440, value: d.override?.worked_minutes ?? '', hint: 'Used for hourly-paid staff. Leave blank to keep punched hours.' },
      { name: 'note', label: 'Reason', type: 'text', value: d.override?.note || '', placeholder: 'e.g. Forgot to punch out, verified with manager' },
    ],
    async onSubmit(v) {
      await api('PUT', '/api/admin/attendance/override', {
        employee_id: r.employee_id, date: d.date, status: v.status || null, worked_minutes: v.worked_minutes === '' ? null : Number(v.worked_minutes), note: v.note,
      });
      toast('Attendance updated');
      route();
      return true;
    },
  });
  // Out-of-step punches (Punch Out in the morning, Punch In in the evening): put them back in order.
  const fixOrder = h('button', { class: 'btn btn-sm', type: 'button', onclick: async (e) => {
    if (!(await confirmDialog('Fix In / Out order?', `For every day in ${fmtMonth(d.date.slice(0, 7))}, ${r.name}'s first punch becomes Punch In, the next Punch Out, and so on. Use this when they tapped Punch Out in the morning and Punch In in the evening.`, 'Fix order'))) return;
    const res = await run(() => api('POST', '/api/admin/punches/fix-order', { employee_id: r.employee_id, month: d.date.slice(0, 7) }), e.currentTarget);
    if (!res) return;
    dlg.close();
    toast(res.changed.length ? `Fixed ${res.changed.length} punch(es): ${res.changed.map((x) => `${fmtDate(x.date)} ${x.time} → ${x.to === 'IN' ? 'In' : 'Out'}`).join(', ')}` : 'Punches were already in order.');
    route();
  } }, '⇅ Fix In / Out order for this month');
  document.querySelector('.modal .form').prepend(info, h('p', { class: 'small row' }, isPayrollLogin() ? '' : h('a', { href: `#/punches?date=${d.date}&employee_id=${r.employee_id}`, onclick: () => dlg.close() }, 'See selfies for this day →'), fixOrder));
}

// ---------------------------------------------------------------- month-end half-day review

const REASON_TITLE = {
  missing_out: 'No punch-out by midnight', late_out: 'Punched out late, away from site', offsite_in: 'Punched in away from site',
  very_late: 'Over 1 hour late', late_penalty: 'Every 3rd late', short_hours: 'Short hours', admin: 'Set by admin',
};

async function pageHalfDays(el, params) {
  await loadBranches();
  const month = params.get('month') || thisMonth();
  const branchId = params.get('branch_id') || '';
  const type = pageType(params);
  const reason = REASON_TITLE[params.get('reason')] ? params.get('reason') : '';
  const qs = `month=${month}${branchId ? `&branch_id=${branchId}` : ''}${typeQs(type)}`;
  const d = await api('GET', `/api/admin/half-days?${qs}`);
  const keep = { month, branch_id: branchId, type, reason };
  const counts = {};
  for (const r of d.rows) for (const x of new Set(r.reasons.map((y) => y.code))) counts[x] = (counts[x] || 0) + 1;
  const rows = reason ? d.rows.filter((r) => r.reasons.some((x) => x.code === reason)) : d.rows;
  const canEdit = A.me.admin.can_edit_attendance;
  const setDay = (r, status, note) => run(async () => {
    await api('PUT', '/api/admin/attendance/override', { employee_id: r.employee_id, date: r.date, status, note });
    toast(status ? `${r.name}: full day given for ${fmtDate(r.date)}` : `${r.name}: ${fmtDate(r.date)} back to the calculated result`);
    route();
  });
  el.replaceChildren(
    pageHead('Half-day review', h('a', { class: 'btn', href: `/api/admin/half-days.csv?${qs}` }, 'Download Excel (CSV)')),
    h('div', { class: 'toolbar' },
      monthPicker(month, (m) => go('halfdays', { ...keep, month: m })),
      branchSelect(branchId, (v) => go('halfdays', { ...keep, branch_id: v })),
      typeSelect(type, (v) => go('halfdays', { ...keep, type: v }))),
    h('p', { class: 'muted small' }, 'Every half day this month and why. Staff see the same reasons in their app. Review at month end: give a full day where it was genuine; the rest stay half days. Nothing else changes them.'),
    h('div', { class: 'stats', style: { marginBottom: '14px' } },
      h('a', { class: `stat${reason ? '' : ' active'}`, href: `#/halfdays?${new URLSearchParams(Object.entries({ ...keep, reason: '' }).filter(([, v]) => v))}` },
        h('div', { class: 'v' }, String(d.rows.length)), h('div', { class: 'l' }, 'All half days')),
      Object.keys(REASON_TITLE).filter((k) => counts[k]).map((k) => h('a', { class: `stat${reason === k ? ' active' : ''}`, href: `#/halfdays?${new URLSearchParams(Object.entries({ ...keep, reason: k }).filter(([, v]) => v))}` },
        h('div', { class: 'v' }, String(counts[k])), h('div', { class: 'l' }, REASON_TITLE[k])))),
    table([
      { label: 'Date', render: (r) => fmtDate(r.date) },
      { label: 'Employee', render: (r) => h('div', {}, h('strong', {}, r.name), h('div', { class: 'small muted' }, `${r.code} · ${r.branch_name}`)) },
      { label: 'In / Out', render: (r) => `${r.first_in || '—'} / ${r.last_out || '—'}` },
      { label: 'Why half day', render: (r) => r.reasons.map((x) => h('div', { class: 'small' }, h('strong', {}, `${REASON_TITLE[x.code] || x.code}: `), x.text)) },
      { label: '', render: (r) => h('div', { class: 'row' },
        canEdit ? h('button', { class: 'btn btn-sm btn-ok', onclick: () => setDay(r, 'present', `${d.review_note} — was: ${r.reasons.map((x) => x.text).join('; ')}`.slice(0, 300)) }, 'Give full day') : '',
        isPayrollLogin() ? '' : h('a', { class: 'btn btn-sm', href: `#/punches?date=${r.date}&employee_id=${r.employee_id}` }, 'Selfies')) },
    ], rows, { empty: reason ? 'None for this reason.' : 'No half days this month.' }),
    d.given.length ? [
      h('h2', { style: { margin: '22px 0 10px' } }, `Full days given at review (${d.given.length})`),
      table([
        { label: 'Date', render: (r) => fmtDate(r.date) },
        { label: 'Employee', render: (r) => h('div', {}, h('strong', {}, r.name), h('div', { class: 'small muted' }, `${r.code} · ${r.branch_name}`)) },
        { label: 'Was', render: (r) => h('span', { class: 'small' }, r.note.replace(`${d.review_note} — was: `, '')) },
        { label: '', render: (r) => (canEdit ? h('button', { class: 'btn btn-sm', onclick: () => setDay(r, null) }, 'Undo') : '') },
      ], d.given)] : '',
    canEdit ? '' : h('p', { class: 'small muted' }, 'Only admins with permission to change the attendance register can give a full day.'));
}

// ---------------------------------------------------------------- monthly late report

async function pageLateOt(el, params) {
  await loadBranches();
  const month = params.get('month') || thisMonth();
  const branchId = params.get('branch_id') || '';
  const type = pageType(params);
  const qs = `month=${month}${branchId ? `&branch_id=${branchId}` : ''}${typeQs(type)}`;
  const d = await api('GET', `/api/admin/late-ot?${qs}`);
  const hrs = (m) => (m ? (m / 60).toFixed(1) : '—');
  const n = (v) => (v ? String(v) : '—');
  const totals = d.rows.reduce((t, r) => ({ late: t.late + r.late_short_days, hour: t.hour + r.late_hour_days, minutes: t.minutes + r.late_minutes, comp: t.comp + r.comp_off_earned }), { late: 0, hour: 0, minutes: 0, comp: 0 });
  el.replaceChildren(
    pageHead('Late report', h('a', { class: 'btn', href: `/api/admin/late-ot.csv?${qs}` }, 'Download Excel (CSV)')),
    h('div', { class: 'toolbar' },
      monthPicker(month, (m) => go('lateot', { month: m, branch_id: branchId, type })),
      branchSelect(branchId, (v) => go('lateot', { month, branch_id: v, type })),
      typeSelect(type, (v) => go('lateot', { month, branch_id: branchId, type: v }))),
    h('div', { class: 'stats', style: { marginBottom: '14px' } },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, String(totals.late)), h('div', { class: 'l' }, `Late ${d.grace_minutes} min – ${d.late_max_minutes / 60} hour`)),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, String(totals.hour)), h('div', { class: 'l' }, `Late over ${d.late_max_minutes / 60} hour`)),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, totals.minutes ? fmtMinutes(totals.minutes) : '—'), h('div', { class: 'l' }, 'Total late time')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, String(totals.comp)), h('div', { class: 'l' }, 'Comp-off days earned (weekly offs worked)'))),
    h('p', { class: 'small muted' }, 'Sorted by total late time — the person late for the most hours is at the top.'),
    table([
      { label: '#', class: 'num', render: (r) => (r.late_minutes ? String(d.rows.indexOf(r) + 1) : '') },
      { label: 'Employee', class: 'col-name', render: (r) => h('div', {}, h('strong', {}, r.name), h('div', { class: 'small muted' }, `${r.code} · ${r.branch_name} · shift ${r.shift_start}`)) },
      { label: 'Total late', class: 'num', render: (r) => (r.late_minutes ? h('strong', { style: { color: 'var(--bad)' } }, fmtMinutes(r.late_minutes)) : '—') },
      { label: 'Late days', class: 'num', render: (r) => n(r.late_days) },
      { label: `Late ${d.grace_minutes} min – ${d.late_max_minutes / 60} hr`, class: 'num', render: (r) => h('strong', { style: r.late_short_days ? { color: 'var(--warn)' } : null }, n(r.late_short_days)) },
      { label: `Late over ${d.late_max_minutes / 60} hr`, class: 'num', render: (r) => h('strong', { style: r.late_hour_days ? { color: 'var(--bad)' } : null }, n(r.late_hour_days)) },
      { label: 'Half days from lates', class: 'num', render: (r) => n(r.late_penalties) },
      { label: 'Late punch-outs (half day)', class: 'num', render: (r) => h('strong', { style: r.late_out.length ? { color: 'var(--bad)' } : null }, n(r.late_out.length)) },
      { label: 'Punch-ins away from site (half day)', class: 'num', render: (r) => h('strong', { style: r.offsite_in.length ? { color: 'var(--bad)' } : null }, n(r.offsite_in.length)) },
      { label: 'Weekly offs worked', class: 'num', render: (r) => n(r.comp_off_earned) },
      { label: '', render: (r) => (r.late.length || r.late_out.length || r.offsite_in.length || r.week_off_worked.length || r.first_day ? h('button', { class: 'btn btn-sm', onclick: () => lateOtDetail(r) }, 'Dates') : '') },
    ], d.rows, { empty: 'No employees.' }),
    h('p', { class: 'small muted' }, 'Working on a weekly off earns a comp-off (a paid day off to take on a weekday). ', `Late = first punch in more than ${d.grace_minutes} minutes after shift start. No late is counted on an employee’s joining day or their first day on the app. Days corrected in the attendance register are not counted.`));
}

function lateOtDetail(r) {
  const dlg = modal(`${r.name} · late arrivals`, h('div', { class: 'stack' },
    r.first_day ? h('p', { class: 'small muted' }, `${fmtDate(r.first_day)}: joining / first day on the app — not counted as late.`) : '',
    h('h3', {}, `Late arrivals (${r.late.length})`),
    r.late.length ? table([
      { label: 'Date', render: (l) => fmtDate(l.date) },
      { label: 'Punched in', render: (l) => l.first_in },
      { label: 'Late by', class: 'num', render: (l) => h('span', { style: l.over_max ? { color: 'var(--bad)', fontWeight: 600 } : null }, fmtMinutes(l.minutes)) },
      { label: 'Total so far', class: 'num', render: (l) => fmtMinutes(l.cumulative) },
      { label: 'Result', render: (l) => l.outcome },
    ], r.late) : h('p', { class: 'muted' }, 'None'),
    h('h3', {}, `Punched out late, away from site (${r.late_out.length})`),
    r.late_out.length ? table([
      { label: 'Date', render: (l) => fmtDate(l.date) },
      { label: 'Punched out', render: (l) => `${l.last_out} (${fmtMinutes(l.minutes)} after shift)` },
      { label: 'Where', render: (l) => [l.distance_m != null ? fmtDistance(l.distance_m) + ' from site' : '', l.note ? h('div', { class: 'small muted' }, `“${l.note}”`) : ''] },
      { label: 'Result', render: () => 'half day' },
    ], r.late_out) : h('p', { class: 'muted' }, 'None'),
    h('h3', {}, `Punched in away from site, not approved (${r.offsite_in.length})`),
    r.offsite_in.length ? table([
      { label: 'Date', render: (l) => fmtDate(l.date) },
      { label: 'Punched in', render: (l) => l.at },
      { label: 'Where', render: (l) => [l.distance_m != null ? fmtDistance(l.distance_m) + ' from site' : '', l.note ? h('div', { class: 'small muted' }, `“${l.note}”`) : ''] },
      { label: 'Result', render: (l) => h('span', {}, 'half day', isPayrollLogin() ? '' : [' · ', h('a', { href: `#/punches?date=${l.date}&employee_id=${r.employee_id}` }, 'approve if genuine')]) },
    ], r.offsite_in) : h('p', { class: 'muted' }, 'None'),
    h('h3', {}, `Weekly offs worked (${r.week_off_worked.length})`),
    r.week_off_worked.length ? table([
      { label: 'Date', render: (w) => fmtDate(w.date) },
      { label: 'In – out', render: (w) => `${w.first_in || '?'} – ${w.last_out || '?'}` },
      { label: 'Comp-off earned', class: 'num', render: (w) => `${w.earned} day` },
    ], r.week_off_worked) : h('p', { class: 'muted' }, 'None'),
    h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary', onclick: () => dlg.close() }, 'Close'))), { wide: true });
}


// ---------------------------------------------------------------- leaves

async function pageLeaves(el, params) {
  const status = params.get('status') || '';
  const year = params.get('year') || todayIST().slice(0, 4);
  const [rows, sum] = await Promise.all([api('GET', `/api/admin/leaves${status ? `?status=${status}` : ''}`), api('GET', `/api/admin/leave-summary?year=${year}`)]);
  const n = (v) => (v ? String(v) : '—');
  const curMonth = sum.rows[0]?.month || thisMonth();
  const mon = new Date(`${curMonth}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });
  const statusKind = { pending: 'warn', approved: 'ok', rejected: 'bad', cancelled: 'neutral' };
  const payroll = isPayrollLogin(); // payroll logins only recommend; a full admin gives the final approval
  const decide = (l, s) => async (e) => {
    if (await run(() => api('POST', `/api/admin/leaves/${l.id}/decision`, { status: s }), e.currentTarget)) {
      toast(payroll ? `${l.name}: ${s === 'approved' ? 'approval' : 'rejection'} recommended. The owner gives the final approval.` : `Leave ${s}`);
      route();
    }
  };
  el.replaceChildren(
    pageHead('Leave requests'),
    payroll ? h('p', { class: 'small muted' }, 'Your decision on a leave request is a recommendation — the owner gives the final approval.') : await leaveApproversCard(),
    h('div', { class: 'toolbar' }, h('select', { onchange: (e) => go('leaves', { status: e.target.value }), 'aria-label': 'Status' },
      [['', 'All'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']]
        .map(([v, l]) => h('option', { value: v, selected: v === status }, l)))),
    table([
      { label: 'Employee', render: (l) => h('div', {}, h('strong', {}, l.name), h('div', { class: 'small muted' }, `${l.code}${l.branch_name ? ` · ${l.branch_name}` : ''}`)) },
      { label: 'Dates', render: (l) => (l.from_date === l.to_date ? fmtDate(l.from_date) : `${fmtDate(l.from_date)} → ${fmtDate(l.to_date)}`) },
      { label: 'Type', render: (l) => (l.comp_off ? badge('Comp-off', 'info') : l.leave_type === 'paid' ? 'Paid' : 'Unpaid') },
      { label: 'Reason', render: (l) => l.reason || '—' },
      { label: 'Status', render: (l) => h('div', {}, badge(l.status, statusKind[l.status]),
        l.rec_status && l.status === 'pending'
          ? h('div', { class: 'small', style: { marginTop: '4px', fontWeight: 600, color: l.rec_status === 'approved' ? 'var(--ok)' : 'var(--bad)' } },
            `${l.rec_by_name || 'Leave approver'} recommends ${l.rec_status === 'approved' ? 'approval' : 'rejection'}`) : '',
        l.decided_by_name && ['approved', 'rejected'].includes(l.status)
          ? h('div', { class: 'small muted' }, `by ${l.decided_by_name}${l.decided_by_approver ? ' (leave approver)' : ''}${l.rec_status ? ` · ${l.rec_by_name || 'approver'} recommended ${l.rec_status === 'approved' ? 'approval' : 'rejection'}` : ''}`) : '') },
      { label: '', render: (l) => (l.status === 'cancelled' ? '' : payroll
        ? (l.status !== 'pending' ? '' : h('div', { class: 'row' },
          l.rec_status !== 'approved' ? h('button', { class: 'btn btn-sm btn-ok', onclick: decide(l, 'approved') }, 'Recommend approval') : '',
          l.rec_status !== 'rejected' ? h('button', { class: 'btn btn-sm', onclick: decide(l, 'rejected') }, 'Recommend rejection') : ''))
        : h('div', { class: 'row' },
          l.status !== 'approved' ? h('button', { class: 'btn btn-sm btn-ok', onclick: decide(l, 'approved') }, 'Approve') : '',
          l.status !== 'rejected' ? h('button', { class: 'btn btn-sm', onclick: decide(l, 'rejected') }, 'Reject') : '')) },
    ], rows, { empty: 'No leave requests.' }),
    h('div', { class: 'spread', style: { margin: '24px 0 10px' } }, h('h2', {}, 'Leaves taken'),
      h('select', { style: { width: 'auto' }, onchange: (e) => go('leaves', { status, year: e.target.value }), 'aria-label': 'Year' },
        [Number(todayIST().slice(0, 4)), Number(todayIST().slice(0, 4)) - 1].map((y) => h('option', { value: y, selected: String(y) === String(sum.year) }, String(y))))),
    table([
      { label: 'Employee', render: (r) => h('div', {}, h('strong', {}, r.name), h('div', { class: 'small muted' }, `${r.code} · ${r.branch_name}`)) },
      { label: 'On app since', render: (r) => (r.since ? fmtDate(r.since) : h('span', { class: 'muted' }, 'not yet')) },
      { label: `Paid ${mon}`, class: 'num', render: (r) => n(r.month_paid) },
      { label: `Unpaid ${mon}`, class: 'num', render: (r) => n(r.month_unpaid) },
      { label: `Paid ${sum.year}`, class: 'num', render: (r) => h('strong', {}, n(r.paid)) },
      { label: `Unpaid ${sum.year}`, class: 'num', render: (r) => h('strong', {}, n(r.unpaid)) },
      { label: 'Comp-off earned / used', class: 'num', render: (r) => (r.comp_off.earned || r.comp_off.used ? `${r.comp_off.earned} / ${r.comp_off.used}` : '—') },
      { label: 'Comp-off left', class: 'num', render: (r) => h('strong', { style: r.comp_off.balance > 0 ? { color: 'var(--ok)' } : null }, n(r.comp_off.balance)) },
    ], sum.rows, { empty: 'No employees.' }),
    h('p', { class: 'small muted' }, 'Days of approved leave (and days you marked as leave in the register) from the day each employee started using the app, counted the same way as payroll. Comp-off: each full day worked on a weekly off earns 1 paid day off (½ for a half day), taken on a working day; pending and approved comp-off requests count as used. Staff see their own numbers on their Leaves tab.'));
}

/** Who approves leave for which location (one person can cover several locations). */
async function leaveApproversCard() {
  const [list] = await Promise.all([api('GET', '/api/admin/leave-approvers'), loadBranches(), loadEmployees()]);
  const covered = new Set(list.flatMap((a) => a.branches.map((b) => b.id)));
  const uncovered = A.branches.filter((b) => b.active && !covered.has(b.id));
  const editApprover = (a) => formDialog({
    title: a ? `Leave approver · ${a.name}` : 'Add a leave approver',
    fields: [
      a ? null : { name: 'employee_id', label: 'Employee', type: 'select', required: true,
        options: byName(A.employees.filter((e) => e.active && !list.some((x) => x.employee_id === e.id))).map((e) => ({ value: e.id, label: `${e.name} (${e.code}) — ${e.branch_name}` })) },
      { name: 'branch_ids', label: 'Approves leave for staff of', type: 'checks', value: (a?.branches || []).map((b) => String(b.id)),
        options: A.branches.filter((b) => b.active).map((b) => ({ value: String(b.id), label: b.name })) },
    ].filter(Boolean),
    submitLabel: 'Save',
    async onSubmit(v) {
      const empId = a ? a.employee_id : Number(v.employee_id);
      if (!v.branch_ids.length) throw new Error('Tick at least one location (or use Remove).');
      await api('PUT', `/api/admin/leave-approvers/${empId}`, { branch_ids: v.branch_ids.map(Number) });
      toast('Leave approver saved. They review requests in the Leaves tab of their staff app; you give the final approval.');
      route();
      return true;
    },
  });
  return h('div', { class: 'card', style: { marginBottom: '16px' } },
    h('div', { class: 'spread' }, h('h2', {}, 'Leave approvers'), h('button', { class: 'btn btn-sm btn-primary', onclick: () => editApprover(null) }, '+ Add leave approver')),
    h('p', { class: 'small muted' }, 'Employees who review leave for the staff of their locations, from the Leaves tab of their own staff app. They can only recommend approval or rejection — nothing is final until you approve or reject it below. They see only those leave requests, nothing else, and never their own.'),
    list.length ? table([
      { label: 'Approver', render: (a) => h('div', {}, h('strong', {}, a.name), h('div', { class: 'small muted' }, a.code), a.active ? '' : badge('inactive', 'neutral')) },
      { label: 'Locations', render: (a) => a.branches.map((b) => b.name).join(', ') },
      { label: '', render: (a) => h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: () => editApprover(a) }, 'Edit'),
        h('button', { class: 'btn btn-sm', onclick: async (e) => {
          if (!(await confirmDialog(`Remove ${a.name} as a leave approver?`, 'They will no longer see or decide leave requests. Decisions they already made stay.', 'Remove'))) return;
          if (await run(() => api('PUT', `/api/admin/leave-approvers/${a.employee_id}`, { branch_ids: [] }), e.currentTarget)) { toast(`${a.name} is no longer a leave approver`); route(); }
        } }, 'Remove')) },
    ], list) : h('p', { class: 'muted' }, 'No leave approvers yet — all requests come to you.'),
    uncovered.length && list.length ? h('p', { class: 'small', style: { color: 'var(--warn)', marginTop: '8px' } }, `No approver yet for: ${uncovered.map((b) => b.name).join(', ')} — those requests come only to you.`) : '');
}

// ---------------------------------------------------------------- employees

/** Employees (monthly staff) and Labour (daily wage) are listed on separate pages. */
async function pageEmployees(el, params, category = 'staff') {
  await Promise.all([loadBranches(), loadEmployees()]);
  const labour = category === 'labour';
  const page = labour ? 'labour' : 'employees';
  const mine = A.employees.filter((e) => (e.category === 'labour') === labour);
  const onlyMissing = params?.get('missing') === '1';
  const branchId = params?.get('branch_id') || '';
  const incomplete = mine.filter((e) => e.active && e.profile_missing?.length);
  const list = (onlyMissing ? incomplete : mine).filter((e) => !branchId || String(e.branch_id) === branchId);
  // Grouped site by site (sites A–Z; inside a site, active first, then by name).
  const sites = new Map();
  for (const e of [...list].sort((a, b) => a.branch_name.localeCompare(b.branch_name) || b.active - a.active || a.name.localeCompare(b.name))) {
    if (!sites.has(e.branch_name)) sites.set(e.branch_name, []);
    sites.get(e.branch_name).push(e);
  }
  const keep = { missing: onlyMissing ? '1' : '', branch_id: branchId };
  el.replaceChildren(
    pageHead(labour ? `Labour (${mine.length})` : `Employees (${mine.length})`,
      h('button', { class: 'btn', onclick: sendLogins }, '🔑 Send login details'),
      h('button', { class: 'btn', onclick: importEmployees }, 'Import from CSV'),
      h('button', { class: 'btn btn-primary', onclick: () => employeeForm(null, category) }, labour ? '+ Add labourer' : '+ Add employee')),
    !A.branches.length ? h('div', { class: 'card' }, 'Add a ', h('a', { href: '#/branches' }, 'branch'), ' first — everyone belongs to a branch.') : '',
    labour ? h('p', { class: 'small muted' }, 'Daily-wage labour. The office enters their details (mobile, Aadhaar, bank or PhonePe, wage); they log in with their short ID (e.g. LAB016) and the last 4 digits of their mobile.') : '',
    h('div', { class: 'toolbar' },
      branchSelect(branchId, (v) => go(page, { ...keep, branch_id: v }), 'All sites'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: onlyMissing, onchange: (ev) => go(page, { ...keep, missing: ev.target.checked ? '1' : '' }) }),
        `Only ${labour ? 'labourers' : 'staff'} with missing details (${incomplete.length})`),
      incomplete.length ? h('span', { class: 'small muted' }, labour ? 'You are reminded every time you open the admin panel until they are filled in.' : 'They see a reminder every time they open the app until they add them.') : ''),
    !list.length ? h('div', { class: 'empty' }, onlyMissing ? 'All details are filled in. 🎉' : branchId ? 'Nobody at this site.' : labour ? 'No labourers yet. Click “Add labourer” or import a CSV.' : 'No employees yet. Click “Add employee”.') : '',
    ...[...sites].map(([site, people]) => h('section', { class: 'site-group' },
      h('h2', { class: 'site-head' }, site, h('span', { class: 'muted small' }, ` · ${people.length} ${labour ? (people.length === 1 ? 'labourer' : 'labourers') : (people.length === 1 ? 'person' : 'people')}`)),
      employeeTable(people, labour))));
}

function employeeTable(list, labour) {
  const rate = (e) => `${money(e.salary_paise)} / ${e.category === 'labour' ? 'day' : 'month'}`;
  return table([
      { label: 'Employee', render: (e) => h('div', {}, h('strong', {}, e.name), h('div', { class: 'small muted' }, `${e.code}${e.designation ? ` · ${e.designation}` : ''}${e.phone ? ` · ${e.phone}` : ''}`)) },
      list.some((e) => e.extra_location_ids) && { label: 'Also at', render: (e) => (e.extra_location_ids ? h('span', { class: 'small muted', title: e.extra_location_ids.split(',').map((x) => A.branches.find((b) => String(b.id) === x)?.name).filter(Boolean).join(', ') }, `+ ${e.extra_location_ids.split(',').length} more location(s)`) : '') },
      { label: labour ? 'Wage' : 'Salary', render: (e) => (e.salary_paise ? rate(e) : h('span', { style: { color: 'var(--warn)' } }, 'not set')) },
      { label: 'Shift', render: (e) => h('div', {}, `${e.shift_start}–${e.shift_end}`, h('div', { class: 'small muted' }, e.follow_branch_shift ? 'branch timing' : 'personal')) },
      { label: 'Week off', render: (e) => weeklyOffText(e.weekly_offs) },
      { label: 'Docs', class: 'num', render: (e) => h('a', { href: `#/documents?employee_id=${e.id}` }, String(e.document_count)) },
      { label: 'Status', render: (e) => h('div', {}, e.active ? badge('active', 'ok') : badge('inactive', 'neutral'),
        e.profile_missing?.length ? h('div', { class: 'small', style: { color: 'var(--warn)', marginTop: '4px' } },
          `Missing: ${e.profile_missing.map((m) => MISSING_LABEL[m].split(' (')[0]).join(', ')}`, e.punch_locked ? h('div', { style: { fontWeight: 700 } }, '🔒 Punch In locked') : '') : '') },
      { label: '', render: (e) => h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: () => employeeForm(e) }, 'Edit'),
        h('button', { class: 'btn btn-sm', onclick: () => payItems(e) }, 'PF / allowances'),
        h('a', { class: 'btn btn-sm', href: `#/preview?employee_id=${e.id}` }, 'Preview'),
        h('button', { class: 'btn btn-sm', onclick: () => resetPin(e) }, 'Reset PIN'),
        h('button', { class: 'btn btn-sm', title: 'Delete permanently', onclick: () => deleteEmployee(e) }, 'Delete')) },
    ].filter(Boolean), list);
}

function pageLabour(el, params) {
  return pageEmployees(el, params, 'labour');
}

function employeeForm(e, defaultCategory = 'staff') {
  const isNew = !e;
  const fields = [
    { type: 'heading', label: 'Basic details' },
    { name: 'category', label: 'Type', type: 'select', value: e?.category || defaultCategory, options: [
      { value: 'staff', label: 'Staff — monthly salary, fills in own details' },
      { value: 'labour', label: 'Labour — daily wage, office enters their details' }] },
    { name: 'code', label: 'Employee ID', required: true, value: e?.code, hint: 'They log in with this. Letters, digits, / - or _. Login also works without the / and without “SECPL” (SECPL/LAB/001 → LAB001).', autocomplete: 'off' },
    { name: 'name', label: 'Full name', required: true, value: e?.name },
    { name: 'phone', label: 'Phone', type: 'tel', value: e?.phone },
    { name: 'designation', label: 'Designation', value: e?.designation },
    { name: 'branch_id', label: 'Branch', type: 'select', required: true, value: e?.branch_id, options: A.branches.filter((b) => b.active || b.id === e?.branch_id).map((b) => ({ value: b.id, label: b.name })) },
    { name: 'joined_on', label: 'Joining date', type: 'date', value: e ? e.joined_on : todayIST(), hint: 'Leave blank if not known.' },
    { name: 'aadhaar_no', label: 'Aadhaar number (entered by office)', inputmode: 'numeric', value: e?.aadhaar_no || '', placeholder: '12 digits', maxlength: 14,
      hint: 'For staff who can’t upload their Aadhaar card. Only the last 4 digits are kept (XXXX XXXX 1234).' },
    { name: 'pan_no', label: 'PAN number (entered by office)', value: e?.pan_no || '', placeholder: 'ABCDE1234F', maxlength: 10,
      hint: 'Typing the PAN here counts as done — no PAN card upload needed.' },
    { type: 'heading', label: 'Salary payment (staff can also fill this in themselves)' },
    { name: 'upi_id', label: 'UPI ID', value: e?.upi_id, placeholder: 'e.g. 98xxxxxxxx@ybl' },
    { name: 'bank_account', label: 'Bank account number', inputmode: 'numeric', value: e?.bank_account },
    { name: 'bank_ifsc', label: 'IFSC code', value: e?.bank_ifsc, placeholder: 'e.g. SBIN0001234' },
    { type: 'heading', label: 'Salary & shift' },
    { name: 'salary', label: e?.category === 'labour' ? 'Daily wage (₹ per day)' : 'Monthly salary (₹)', type: 'number', step: '0.01', min: 0, required: true, value: e ? e.salary_paise / 100 : '',
      hint: 'Staff: per-day pay = salary ÷ days in the month. Labour: paid this amount for each day worked (weekly offs and holidays are not paid).' },
    { name: 'follow_branch_shift', label: 'Use the branch’s office timings', type: 'checkbox', value: e ? !!e.follow_branch_shift : true },
    { name: 'shift_start', label: 'Personal shift start', type: 'time', value: e?.shift_start || '09:00', hint: 'Only used when “Use the branch’s office timings” is unticked.' },
    { name: 'shift_end', label: 'Personal shift end', type: 'time', value: e?.shift_end || '18:00' },
    { name: 'weekly_offs', label: 'Weekly off days', type: 'checks', value: e ? [...new Set(e.weekly_offs.split(',').filter(Boolean).map((t) => t.split('#')[0]))] : ['0'], options: WEEKDAYS.map((d, i) => ({ value: String(i), label: d })) },
    { name: 'off_weeks', label: 'Which weeks', type: 'select', value: offWeeksOf(e?.weekly_offs), options: [
      { value: '', label: 'Every week' }, { value: '2,4', label: '2nd & 4th of the month' }, { value: '1,3', label: '1st & 3rd of the month' },
      { value: '1,3,5', label: '1st, 3rd & 5th of the month' }] },
    { type: 'heading', label: 'Locations' },
    { name: 'extra_locations', label: 'Also allowed to check in/out at', type: 'checks',
      value: String(e?.extra_location_ids || '').split(',').filter(Boolean),
      options: branchCheckOptions(String(e?.extra_location_ids || '').split(',')),
      hint: 'Every branch is listed except the employee’s own branch selected above. Staff can also punch at branches linked to their own branch (Branches → Edit).' },
    { name: 'allow_offsite', label: 'Can punch in from other places (bank, GST office, client office…) even if their branch blocks outside punches — they must write where they are, and you approve it', type: 'checkbox', value: !!e?.allow_offsite },
    isNew
      ? { name: 'pin', label: 'Login PIN (4–6 digits)', type: 'text', inputmode: 'numeric', required: true, maxlength: 6, value: String(Math.floor(1000 + Math.random() * 9000)), hint: 'Share this with the employee. They can change it later.' }
      : { name: 'active', label: 'Active (can log in and is included in payroll)', type: 'checkbox', value: !!e.active },
  ];
  const dlg = formDialog({
    title: isNew ? (defaultCategory === 'labour' ? 'Add labourer' : 'Add employee') : `Edit ${e.name}`,
    fields,
    wide: true,
    async onSubmit(v) {
      // "2nd & 4th" turns each ticked day into that day of those weeks (0#2,0#4).
      if (v.off_weeks) v.weekly_offs = v.weekly_offs.flatMap((d) => v.off_weeks.split(',').map((w) => `${d}#${w}`));
      delete v.off_weeks;
      if (isNew) {
        await api('POST', '/api/admin/employees', v);
        toast(`Employee added. Login: ${v.code} / PIN ${v.pin}`);
      } else {
        await api('PUT', `/api/admin/employees/${e.id}`, v);
        toast('Employee updated');
      }
      route();
      return true;
    },
  });
  // The employee's own branch is never an "extra" location: hide it, following the Branch dropdown.
  const home = dlg.form.querySelector('[name=branch_id]');
  const syncExtra = () => {
    for (const box of dlg.form.querySelectorAll('.checks input')) {
      if (!box.closest('.field')?.textContent.startsWith('Also allowed')) continue;
      const own = box.value === home.value;
      if (own) box.checked = false;
      box.closest('label').classList.toggle('hidden', own);
    }
  };
  home.addEventListener('change', syncExtra);
  syncExtra();
  // The pay field follows the type: monthly salary for staff, daily wage for labour.
  const cat = dlg.form.querySelector('[name=category]');
  const payLabel = dlg.form.querySelector('[name=salary]').closest('.field').querySelector('label');
  const syncPay = () => { payLabel.firstChild.textContent = cat.value === 'labour' ? 'Daily wage (₹ per day)' : 'Monthly salary (₹)'; };
  cat.addEventListener('change', syncPay);
  syncPay();
}

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];
/** "Sun", "Sat, Sun" or "Sun (2nd & 4th)" from the stored weekly offs. */
function weeklyOffText(offs) {
  const days = new Map();
  for (const t of String(offs || '').split(',').filter(Boolean)) {
    const [d, w] = t.split('#');
    if (!days.has(d)) days.set(d, []);
    if (w) days.get(d).push(ORD[w]);
  }
  return [...days].map(([d, ws]) => `${WEEKDAYS[d]}${ws.length ? ` (${ws.join(' & ')})` : ''}`).join(', ') || 'None';
}
function offWeeksOf(offs) {
  const ws = [...new Set(String(offs || '').split(',').filter((t) => t.includes('#')).map((t) => t.split('#')[1]))].sort();
  return ws.join(',');
}

/**
 * Tick-box options for "where else can they punch": every active branch, plus inactive ones that are
 * already ticked (so saving never drops them silently). Branches without a GPS location are marked.
 */
function branchCheckOptions(ticked, excludeId) {
  const on = new Set(ticked.map(String));
  return A.branches
    .filter((b) => b.id !== excludeId && (b.active || on.has(String(b.id))))
    .map((b) => ({ value: b.id, label: `${b.name}${b.active ? '' : ' (inactive)'}${b.location_set ? '' : ' (location not set)'}` }));
}

async function payItems(e) {
  const items = await run(() => api('GET', `/api/admin/employees/${e.id}/pay-items`));
  if (!items) return;
  const body = h('div', { class: 'stack' },
    h('p', { class: 'small muted' }, 'Like the salary, these are in proportion to attendance: e.g. ₹9,000 room rent with 25 paid days in a 30-day month = ₹7,500. Untick “By attendance” for an amount that must stay the same every month. For one-off bonuses or fines, use Payroll → Bonus & deductions.'),
    table([
      { label: 'Type', render: (x) => (x.kind === 'addition' ? badge('earning', 'ok') : badge('deduction', 'bad')) },
      { label: 'Item', render: (x) => x.label },
      { label: 'Full month', class: 'num', render: (x) => money(x.amount_paise) },
      { label: 'By attendance', render: (x) => {
        const text = h('span', {}, x.prorate !== 0 ? 'Yes' : 'No — full amount');
        return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.prorate !== 0, onchange: async (ev) => {
          const want = ev.target.checked;
          if (!(await run(() => api('PUT', `/api/admin/pay-items/${x.id}`, { prorate: want })))) { ev.target.checked = !want; return; }
          x.prorate = want ? 1 : 0;
          text.textContent = want ? 'Yes' : 'No — full amount';
          toast(`${x.label}: ${want ? 'in proportion to attendance' : 'full amount every month'}`);
        } }), text);
      } },
      { label: '', render: (x) => h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: () => {
          dlg.close();
          formDialog({
            title: `Edit ${x.label} · ${e.name}`,
            fields: [
              { name: 'kind', label: 'Type', type: 'select', value: x.kind, options: [{ value: 'deduction', label: 'Deduction (PF, ESIC, PT, TDS…)' }, { value: 'addition', label: 'Earning (conveyance, room rent…)' }] },
              { name: 'label', label: 'Name', required: true, value: x.label },
              { name: 'amount', label: 'Amount for a full month (₹)', type: 'number', step: '0.01', min: 1, required: true, value: x.amount_paise / 100 },
              { name: 'prorate', label: 'In proportion to attendance. Professional Tax is always the full amount.', type: 'checkbox', value: x.prorate !== 0 },
            ],
            async onSubmit(v) {
              await api('PUT', `/api/admin/pay-items/${x.id}`, v);
              setTimeout(() => payItems(e), 0);
              return true;
            },
          });
        } }, 'Edit'),
        h('button', { class: 'btn btn-sm', onclick: async (ev) => {
          if (await run(() => api('DELETE', `/api/admin/pay-items/${x.id}`), ev.currentTarget)) { dlg.close(); payItems(e); }
        } }, 'Remove')) },
    ], items, { empty: 'No fixed pay items.' }),
    h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary', onclick: () => {
      dlg.close();
      formDialog({
        title: `Add fixed monthly item · ${e.name}`,
        fields: [
          { name: 'kind', label: 'Type', type: 'select', options: [{ value: 'deduction', label: 'Deduction (PF, ESIC, PT, TDS…)' }, { value: 'addition', label: 'Earning (conveyance, room rent…)' }] },
          { name: 'label', label: 'Name', required: true, placeholder: 'e.g. PF' },
          { name: 'amount', label: 'Amount for a full month (₹)', type: 'number', step: '0.01', min: 1, required: true },
          { name: 'prorate', label: 'In proportion to attendance (e.g. 25 of 30 days → 25/30 of the amount). Professional Tax is always the full amount.', type: 'checkbox', value: true },
        ],
        async onSubmit(v) {
          await api('POST', `/api/admin/employees/${e.id}/pay-items`, v);
          setTimeout(() => payItems(e), 0);
          return true;
        },
      });
    } }, '+ Add item')));
  const dlg = modal(`PF / allowances · ${e.name}`, body, { wide: true });
}

function importEmployees() {
  const file = h('input', { type: 'file', accept: '.csv,text/csv' });
  const out = h('div', { class: 'stack' });
  let csv = '';
  const check = h('button', { class: 'btn btn-primary', onclick: async (ev) => {
    if (!file.files[0]) return toast('Choose a CSV file first', 'error');
    csv = await file.files[0].text();
    const res = await run(() => api('POST', '/api/admin/employees/import', { csv, dry_run: true }), ev.currentTarget);
    if (res) showPreview(res);
  } }, 'Check file');
  const help = h('details', { class: 'small' }, h('summary', {}, 'File format'),
    h('p', {}, 'Save your Excel sheet as CSV with a header row. Columns (any order):'),
    h('ul', {},
      h('li', {}, h('b', {}, 'employee_id, name, branch, salary'), ' – required. Branches that don’t exist yet are created; you then set their location.'),
      h('li', {}, 'designation, phone, joined_on (DD-MM-YYYY, may be blank), salary (monthly salary, or the daily wage for labour)'),
      h('li', {}, 'category – “labour” for daily-wage labour (blank = staff); aadhaar – 12-digit number, only the last 4 digits are kept'),
      h('li', {}, 'upi_id (name@bank, or a mobile number like “9876543210 PhonePe”), bank_account and ifsc'),
      h('li', {}, 'shift_start, shift_end (default 09:00 and 18:00), weekly_off (default Sun), branch_radius_m (default 150)'),
      h('li', {}, 'branch_maps_link – Google Maps link of the branch (needed on one row per branch); its location is read automatically'),
      h('li', {}, 'pf, esic, pt, tds – fixed monthly deductions; conveyance, room_rent – fixed monthly earnings'),
      h('li', {}, 'pin – optional; if blank a random 4-digit PIN is created and shown after import')));

  function showPreview(res) {
    const bad = res.error_count;
    out.replaceChildren(
      h('p', {}, bad
        ? h('strong', { style: { color: 'var(--bad)' } }, `${bad} row(s) have problems. Fix them in the file and check again. Nothing has been imported.`)
        : h('strong', {}, `${res.rows.length} employee(s) ready to import.`),
      res.new_branches.length ? ` New branches to be created: ${res.new_branches.map((b) => `${b.name}${b.located ? ' 📍' : ''}`).join(', ')}.` : '',
      res.new_branches.some((b) => !b.located) ? ' Branches without 📍 have no location yet — you can set it afterwards on the Branches page.' : ''),
    res.link_warnings?.length ? h('div', { class: 'card', style: { borderColor: 'var(--warn)' } },
      h('strong', {}, '⚠ Could not read these Maps links (the import can still go ahead; set these locations afterwards):'),
      h('ul', { class: 'small' }, res.link_warnings.map((w) => h('li', {}, w)))) : '',
      table([
        { label: 'Line', render: (r) => String(r.line) },
        { label: 'Employee', render: (r) => h('div', {}, h('strong', {}, r.name || '—'), h('div', { class: 'small muted' }, `${r.code} · ${r.designation || ''}`)) },
        { label: 'Branch', render: (r) => r.branch },
        { label: 'Pay', class: 'num', render: (r) => `${money(r.salary_paise)} / ${r.category === 'labour' ? 'day' : 'month'}` },
        { label: 'Mobile · Aadhaar', render: (r) => h('div', { class: 'small' }, r.phone || '—', h('div', { class: 'muted' }, r.aadhaar_no || 'no Aadhaar')) },
        { label: 'Paid to', render: (r) => h('span', { class: 'small' }, r.payment || '—') },
        { label: 'Joined', render: (r) => (r.joined_on ? fmtDate(r.joined_on) : '—') },
        { label: 'Fixed items', render: (r) => r.items.map((i) => `${i.label} ${i.kind === 'deduction' ? '−' : '+'}${money(i.amount_paise)}`).join(', ') || '—' },
        { label: 'Problems', render: (r) => (r.errors.length ? h('span', { style: { color: 'var(--bad)' } }, r.errors.join('; ')) : '✓') },
      ], res.rows, { rowClass: (r) => (r.errors.length ? 'row-flag' : null) }),
      bad ? '' : h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary', onclick: async (ev) => {
        const done = await run(() => api('POST', '/api/admin/employees/import', { csv }), ev.currentTarget);
        if (done) showDone(done);
      } }, `Import ${res.rows.length} employee(s)`)));
  }

  function showDone(done) {
    const pinsCsv = ['Employee ID,Name,Branch,PIN', ...done.created.map((c) => [c.code, c.name, c.branch, c.pin].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','))].join('\r\n');
    out.replaceChildren(
      h('p', {}, h('strong', {}, `Imported ${done.created.length} employee(s).`),
        ' Download the PIN list now — PINs are stored encrypted and cannot be shown again (you can always reset a PIN).'),
      h('div', { class: 'row' },
        h('a', { class: 'btn btn-primary', href: URL.createObjectURL(new Blob([`\uFEFF${pinsCsv}`], { type: 'text/csv' })), download: 'staff-pins.csv' }, 'Download PIN list'),
        done.new_branches.length ? h('a', { class: 'btn', href: '#/branches', onclick: () => dlg.close() }, 'Set branch locations →') : ''),
      table([
        { label: 'Employee ID', render: (c) => c.code },
        { label: 'Name', render: (c) => c.name },
        { label: 'Branch', render: (c) => c.branch },
        { label: 'PIN', render: (c) => h('code', {}, c.pin) },
      ], done.created));
    file.disabled = true;
    check.remove();
  }

  const dlg = modal('Import employees from CSV', h('div', { class: 'stack' }, help, h('div', { class: 'row' }, file, check), out),
    { wide: true, onClose: () => route() });
}

async function deleteEmployee(e) {
  const ok = await confirmDialog(`Delete ${e.name}?`,
    `This permanently deletes ${e.name} (${e.code}) and all their attendance, selfies, documents, leaves and pay items. It cannot be undone. `
    + 'If the person has left the company, use Edit → untick "Active" instead, which keeps their records for payroll.', 'Delete permanently', true);
  if (!ok) return;
  if (await run(() => api('DELETE', `/api/admin/employees/${e.id}`))) {
    toast(`${e.name} deleted`);
    route();
  }
}

function resetStaff() {
  formDialog({
    title: 'Delete all staff and branches',
    fields: [
      { type: 'heading', label: 'This cannot be undone' },
      { name: 'info', label: 'What is deleted', type: 'textarea', value: 'Every employee with all their attendance, selfies, documents, leaves, advances and pay items, and every branch. Admin accounts, settings, company-wide holidays and finalized payroll are kept.' },
      { name: 'password', label: 'Your admin password', type: 'password', required: true, autocomplete: 'current-password' },
      { name: 'confirm', label: 'Type DELETE to confirm', required: true, placeholder: 'DELETE' },
    ],
    submitLabel: 'Delete everything',
    async onSubmit(v) {
      if (v.confirm !== 'DELETE') throw new Error('Type DELETE in capital letters to confirm');
      const r = await api('POST', '/api/admin/reset-staff', { password: v.password, confirm: v.confirm });
      toast(`Deleted ${r.employees} employee(s) and ${r.branches} branch(es). You can import fresh data now.`);
      go('employees');
      return true;
    },
  });
  const info = document.querySelector('.modal [name=info]');
  if (info) info.readOnly = true;
}

/** Pick staff, give them new PINs, and get one ready-to-send message per person. */
function sendLogins() {
  const staff = A.employees.filter((e) => e.active);
  const boxes = new Map();
  const list = h('div', { class: 'pick-list' }, staff.map((e) => {
    const box = h('input', { type: 'checkbox', checked: !e.last_login_at });
    boxes.set(e.id, box);
    return h('label', { class: 'pick' }, box,
      h('span', { style: { flex: 1 } }, h('strong', {}, e.name), h('span', { class: 'small muted' }, ` · ${e.code} · ${e.branch_name}`)),
      e.last_login_at ? badge(`using app since ${fmtDate(new Date(e.last_login_at + 5.5 * 3600000).toISOString().slice(0, 10))}`, 'ok') : badge('not logged in yet', 'warn'));
  }));
  const go = h('button', { class: 'btn btn-primary' });
  const refresh = () => {
    const n = [...boxes.values()].filter((b) => b.checked).length;
    go.textContent = `Create new PINs for ${n} staff`;
    go.disabled = !n;
  };
  list.addEventListener('change', refresh);
  refresh();
  const setAll = (v) => { boxes.forEach((b) => { b.checked = v; }); refresh(); };
  const dlg = modal('Send login details', h('div', { class: 'stack' },
    h('p', { class: 'small' }, 'PINs are stored scrambled, so existing PINs can’t be shown. This gives the ticked staff a ', h('strong', {}, 'new'), ' PIN and logs them out. Staff already using the app are unticked — they know their PIN.'),
    h('div', { class: 'row' }, h('button', { class: 'btn btn-sm', onclick: () => setAll(true) }, 'Tick all'), h('button', { class: 'btn btn-sm', onclick: () => setAll(false) }, 'Untick all')),
    list,
    h('div', { class: 'form-actions' }, h('button', { class: 'btn', onclick: () => dlg.close() }, 'Cancel'), go)), { wide: true });
  go.addEventListener('click', async () => {
    const ids = [...boxes].filter(([, b]) => b.checked).map(([id]) => id);
    const out = await run(() => api('POST', '/api/admin/employees/reset-pins', { ids }), go);
    if (!out) return;
    dlg.close();
    showLogins(out);
    loadEmployees();
  });
}

function loginMessage(e) {
  return `Hi ${e.name}, your Sanitech attendance app login:\n`
    + `App: ${location.origin}\n`
    + `Employee ID: ${e.code}\n`
    + `PIN: ${e.pin}\n\n`
    + 'Open the link in Chrome → ⋮ → Add to Home screen. After logging in, change your PIN under More → Change PIN.';
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } }, text);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  if (btn) { const old = btn.textContent; btn.textContent = '✓ Copied'; setTimeout(() => { btn.textContent = old; }, 1500); }
}

function showLogins(rows) {
  const all = rows.map(loginMessage).join('\n\n—————\n\n');
  const table = ['Employee ID\tName\tPIN', ...rows.map((e) => `${e.code}\t${e.name}\t${e.pin}`)].join('\n');
  const dlg = modal(`New login details (${rows.length})`, h('div', { class: 'stack' },
    h('p', { class: 'small', style: { color: 'var(--warn)', fontWeight: 600 } }, '⚠ Send or note these now — the PINs can’t be shown again once you close this window (you can always create new ones).'),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-sm', onclick: (ev) => copyText(table, ev.currentTarget) }, 'Copy ID + PIN table'),
      h('button', { class: 'btn btn-sm', onclick: (ev) => copyText(all, ev.currentTarget) }, 'Copy all messages')),
    rows.map((e) => {
      const msg = loginMessage(e);
      const phone = String(e.phone || '').replace(/\D/g, '').slice(-10);
      return h('div', { class: 'login-msg' },
        h('div', { class: 'spread' }, h('strong', {}, `${e.name} · ${e.code} · PIN ${e.pin}`),
          h('div', { class: 'row' },
            h('button', { class: 'btn btn-sm', onclick: (ev) => copyText(msg, ev.currentTarget) }, 'Copy'),
            phone.length === 10 ? h('a', { class: 'btn btn-sm btn-ok', href: `https://wa.me/91${phone}?text=${encodeURIComponent(msg)}`, target: '_blank', rel: 'noopener' }, 'WhatsApp') : '')),
        h('pre', {}, msg));
    }),
    h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary', onclick: () => dlg.close() }, 'Done'))), { wide: true });
}

function resetPin(e) {
  formDialog({
    title: `Reset PIN for ${e.name}`,
    fields: [{ name: 'pin', label: 'New PIN (4–6 digits)', inputmode: 'numeric', required: true, maxlength: 6, value: String(Math.floor(1000 + Math.random() * 9000)) }],
    submitLabel: 'Reset PIN',
    async onSubmit(v) {
      await api('POST', `/api/admin/employees/${e.id}/reset-pin`, v);
      toast(`New PIN for ${e.code}: ${v.pin}`);
      return true;
    },
  });
}

// ---------------------------------------------------------------- documents

async function pageDocuments(el, params) {
  await loadEmployees();
  const f = { status: params.get('status') || '', employee_id: params.get('employee_id') || '' };
  const rows = await api('GET', `/api/admin/documents?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`);
  const statusKind = { pending: 'warn', verified: 'ok', rejected: 'bad' };
  const review = (d, status) => async (e) => {
    let note = '';
    if (status === 'rejected') {
      note = prompt('Reason for rejecting (shown to the employee):', 'Not clear, please re-upload') ?? null;
      if (note === null) return;
    }
    if (await run(() => api('POST', `/api/admin/documents/${d.id}/review`, { status, note }), e.currentTarget)) route();
  };
  el.replaceChildren(
    pageHead('Documents', h('button', { class: 'btn btn-primary', onclick: () => uploadFor(f.employee_id) }, '+ Upload for employee')),
    h('div', { class: 'toolbar' },
      employeeSelect(f.employee_id, (v) => go('documents', { ...f, employee_id: v })),
      h('select', { onchange: (e) => go('documents', { ...f, status: e.target.value }), 'aria-label': 'Status' },
        [['', 'All'], ['pending', 'To verify'], ['verified', 'Verified'], ['rejected', 'Rejected']].map(([v, l]) => h('option', { value: v, selected: v === f.status }, l)))),
    h('p', { class: 'small muted' }, 'Files are encrypted on the server. Every time an admin opens a document it is recorded in the audit log. Only the last 4 digits of Aadhaar numbers are stored.'),
    table([
      { label: 'Employee', render: (d) => h('div', {}, h('strong', {}, d.name), h('div', { class: 'small muted' }, d.code)) },
      { label: 'Document', render: (d) => h('div', {}, DOC_LABEL[d.doc_type], d.label ? h('div', { class: 'small muted' }, d.label) : '') },
      { label: 'Number', render: (d) => d.doc_number || '—' },
      { label: 'Uploaded', render: (d) => h('div', {}, fmtDateTime(d.uploaded_at), h('div', { class: 'small muted' }, `by ${d.uploaded_by} · ${Math.round(d.size_bytes / 1024)} KB`)) },
      { label: 'Status', render: (d) => h('div', {}, badge(d.status, statusKind[d.status]), d.review_note ? h('div', { class: 'small muted' }, d.review_note) : '') },
      { label: '', render: (d) => h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: () => openDocument(`/api/admin/documents/${d.id}/file`, d.mime, `${d.name} · ${DOC_LABEL[d.doc_type]}`) }, 'View'),
        d.status !== 'verified' ? h('button', { class: 'btn btn-sm btn-ok', onclick: review(d, 'verified') }, 'Verify') : '',
        d.status !== 'rejected' ? h('button', { class: 'btn btn-sm', onclick: review(d, 'rejected') }, 'Reject') : '',
        h('button', { class: 'btn btn-sm', onclick: async (e) => {
          if (!(await confirmDialog('Delete document?', `This permanently deletes ${DOC_LABEL[d.doc_type]} of ${d.name}.`, 'Delete', true))) return;
          if (await run(() => api('DELETE', `/api/admin/documents/${d.id}`), e.currentTarget)) route();
        } }, 'Delete')) },
    ], rows, { empty: 'No documents.' }));
}

function uploadFor(employeeId) {
  formDialog({
    title: 'Upload document for employee',
    fields: [
      { name: 'employee_id', label: 'Employee', type: 'select', required: true, value: employeeId, options: employeeOptions() },
      { name: 'doc_type', label: 'Document', type: 'select', options: Object.entries(DOC_LABEL).map(([value, label]) => ({ value, label })) },
      { name: 'doc_number', label: 'Document number', hint: 'Aadhaar: only the last 4 digits are stored. PAN: e.g. ABCDE1234F.' },
      { name: 'label', label: 'Note (optional)' },
      { name: 'file', label: 'Photo or PDF', type: 'file', accept: 'image/jpeg,image/png,application/pdf', required: true },
    ],
    submitLabel: 'Upload',
    async onSubmit(v) {
      const file = await prepareUpload(v.file);
      await api('POST', '/api/admin/documents', { ...v, file });
      toast('Document uploaded and marked verified');
      route();
      return true;
    },
  });
}

// ---------------------------------------------------------------- branches

async function pageBranches(el) {
  await loadBranches();
  el.replaceChildren(
    pageHead('Branches',
      h('button', { class: 'btn', onclick: checkLocations }, '🔎 Check all locations'),
      h('button', { class: 'btn btn-primary', onclick: () => branchForm() }, '+ Add branch')),
    h('p', { class: 'muted small' }, 'Staff punch at their own branch, plus the branches linked to it (Edit → “All staff of this branch can also punch at”) and any extra locations on their employee page. Anywhere else, the punch is flagged for your review or blocked, depending on their branch’s setting.'),
    table([
      { label: 'Branch', render: (b) => h('div', {}, h('strong', {}, b.name), b.address ? h('div', { class: 'small muted' }, b.address) : '',
        b.linked_ids ? h('div', { class: 'small' }, `Staff can also punch at: ${b.linked_ids.split(',').map((i) => A.branches.find((o) => o.id === Number(i))?.name).filter(Boolean).join(', ')}`) : '') },
      { label: 'Location', render: (b) => (b.location_set
        ? h('div', {}, `${b.lat.toFixed(5)}, ${b.lng.toFixed(5)} `, mapLink(b.lat, b.lng))
        : h('button', { class: 'btn btn-sm btn-primary', onclick: () => branchForm(b) }, '⚠ Set location')) },
      { label: 'Timing', render: (b) => h('div', {}, `${b.shift_start}–${b.shift_end}`, b.field_visits ? h('div', {}, badge('field visit selfies', 'info')) : '') },
      { label: 'Radius', class: 'num', render: (b) => `${b.radius_m} m` },
      { label: 'Outside radius', render: (b) => (b.geofence_mode === 'block' ? badge('Block punch', 'bad') : badge('Allow & flag', 'warn')) },
      { label: 'Staff', class: 'num', render: (b) => String(b.employee_count) },
      { label: 'Status', render: (b) => (b.active ? badge('active', 'ok') : badge('inactive', 'neutral')) },
      { label: '', render: (b) => h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: () => branchForm(b) }, 'Edit'),
        b.all_employee_count ? '' : h('button', { class: 'btn btn-sm', onclick: async (ev) => {
          if (!(await confirmDialog(`Delete ${b.name}?`, 'This branch has no employees. It will be removed permanently.', 'Delete', true))) return;
          if (await run(() => api('DELETE', `/api/admin/branches/${b.id}`), ev.currentTarget)) route();
        } }, 'Delete')) },
    ], A.branches, { empty: 'No branches yet. Add your first branch — stand inside it and use “Use my current location”.' }));
}

/** Checks every branch pin against its Google Maps link, its place name and where its staff punch. */
async function checkLocations() {
  const body = h('div', { class: 'empty' }, '⏳ Checking each branch (Google Maps link, place name, staff punches)… this takes a few seconds per branch.');
  const dlg = modal('Branch location check', body, { wide: true });
  body.closest('.modal').style.maxWidth = '1240px';
  let rows;
  try {
    rows = await api('GET', '/api/admin/branches/check');
  } catch (err) {
    body.textContent = `Error: ${err.message}`;
    return;
  }
  const kind = { ok: ['Looks right', 'ok'], check: ['Check', 'warn'], bad: ['Looks off', 'bad'] };
  const off = rows.filter((r) => r.verdict === 'bad').length;
  body.replaceWith(h('div', { class: 'stack' },
    h('p', {}, off ? h('strong', { style: { color: 'var(--bad)' } }, `⚠ ${off} branch location(s) look off.`) : h('strong', { style: { color: 'var(--ok)' } }, '✅ No branch location looks off.'),
      ' Also read the place name of each pin — if it isn’t where that office or site really is, fix the pin.'),
    table([
      { label: 'Branch', render: (r) => h('div', {}, h('strong', {}, r.name), r.address ? h('div', { class: 'small muted' }, r.address) : '') },
      { label: 'Result', render: (r) => badge(...kind[r.verdict]) },
      { label: 'Saved pin is in', render: (r) => (r.location_set ? h('div', {}, r.place || '—', h('div', { class: 'small' }, mapLink(r.lat, r.lng, 'Open pin'))) : '—') },
      { label: 'Google Maps link', render: (r) => (r.link_distance_m !== undefined
        ? h('div', {}, r.link_distance_m <= Math.max(r.radius_m, 200) ? 'Matches' : `${fmtDistance(r.link_distance_m)} apart`, h('div', { class: 'small' }, h('a', { href: r.maps_link, target: '_blank', rel: 'noopener' }, 'Open link')))
        : r.maps_link ? h('a', { href: r.maps_link, target: '_blank', rel: 'noopener' }, 'Open link') : '—') },
      { label: 'Staff punches (60 days)', render: (r) => (r.punches
        ? h('div', {}, `${r.punches} · ${r.inside_share}% inside`, h('div', { class: 'small muted' }, `usually ${fmtDistance(r.staff_distance_m)} from pin `, mapLink(r.staff_lat, r.staff_lng, 'map')))
        : h('span', { class: 'muted' }, 'none yet')) },
      { label: 'What to look at', render: (r) => h('div', { class: 'small' }, [...r.issues.map((t) => h('div', { style: { color: 'var(--bad)' } }, `• ${t}`)), ...r.notes.map((t) => h('div', { class: 'muted' }, `• ${t}`))]) },
      { label: '', render: (r) => h('div', { class: 'row' },
        r.punches >= 3 && r.staff_distance_m > Math.max(2 * r.radius_m, 500)
          ? h('button', { class: 'btn btn-sm btn-primary', title: 'Move the pin to where this branch’s staff usually punch', onclick: async (ev) => {
            if (!(await confirmDialog(`Move the ${r.name} pin?`, `The pin will move ${fmtDistance(r.staff_distance_m)} to where its staff usually punch (${r.staff_lat.toFixed(5)}, ${r.staff_lng.toFixed(5)}). Open the map first if you want to double-check. Recent punches will be measured again.`, 'Move pin'))) return;
            const res = await run(() => api('POST', `/api/admin/branches/${r.id}/pin`, { lat: r.staff_lat, lng: r.staff_lng }), ev.currentTarget);
            if (res) { toast(`Pin moved. ${res.remeasured} recent punch(es) measured again.`); dlg.close(); await loadBranches(); route(); }
          } }, 'Move pin here')
          : '',
        h('button', { class: 'btn btn-sm', onclick: () => { dlg.close(); branchForm(A.branches.find((b) => b.id === r.id)); } }, 'Fix')) },
    ], rows, { rowClass: (r) => (r.verdict === 'bad' ? 'row-flag' : null) })));
}

/** Reads coordinates from a pasted Google Maps link as soon as it is entered. */
function autoLocateFromLink(form) {
  const linkInput = form.querySelector('[name=maps_link]');
  const status = h('div', { class: 'hint' });
  linkInput.closest('.field').append(status);
  let timer = null;
  let seq = 0;
  const lookup = async () => {
    const link = linkInput.value.trim();
    if (!link) { status.textContent = ''; return; }
    const mine = ++seq;
    status.textContent = '⏳ Reading location from link…';
    try {
      const r = await api('POST', '/api/admin/maps/resolve', { link });
      if (mine !== seq) return;
      form.querySelector('[name=lat]').value = r.lat.toFixed(6);
      form.querySelector('[name=lng]').value = r.lng.toFixed(6);
      status.replaceChildren('✅ Location found', r.place ? [': ', h('strong', {}, r.place)] : '', ' (', mapLink(r.lat, r.lng, `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}`), ') — check it is the right place.');
    } catch (err) {
      if (mine === seq) status.textContent = `⚠ ${err.message}`;
    }
  };
  linkInput.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(lookup, 500); });
}

function branchForm(b) {
  const dlg = formDialog({
    title: b ? `Edit ${b.name}` : 'Add branch',
    fields: [
      { name: 'name', label: 'Branch name', required: true, value: b?.name },
      { name: 'address', label: 'Address', type: 'textarea', value: b?.address },
      { name: 'maps_link', label: 'Google Maps link', value: b?.maps_link, placeholder: 'https://maps.app.goo.gl/…',
        hint: 'In Google Maps, long-press the exact spot to drop a pin → Share → Copy link, then paste it here. The location is read from the link automatically.' },
      { type: 'button', label: '📍 Use my current location instead', hint: 'Or do this on a phone while standing inside the branch.',
        onclick(form, btn) {
          if (!navigator.geolocation) return toast('Location not available in this browser', 'error');
          btn.disabled = true;
          btn.textContent = 'Locating…';
          navigator.geolocation.getCurrentPosition((pos) => {
            form.querySelector('[name=maps_link]').value = '';
            form.querySelector('[name=lat]').value = pos.coords.latitude.toFixed(6);
            form.querySelector('[name=lng]').value = pos.coords.longitude.toFixed(6);
            btn.disabled = false;
            btn.textContent = `📍 Got it (±${Math.round(pos.coords.accuracy)} m)`;
          }, (err) => {
            btn.disabled = false;
            btn.textContent = '📍 Use my current location';
            toast(`Could not get location: ${err.message}`, 'error');
          }, { enableHighAccuracy: true, timeout: 20000 });
        } },
      { name: 'lat', label: 'Latitude', type: 'number', step: 'any', value: b?.location_set ? b.lat : '', placeholder: 'filled from the link' },
      { name: 'lng', label: 'Longitude', type: 'number', step: 'any', value: b?.location_set ? b.lng : '', placeholder: 'filled from the link' },
      { name: 'shift_start', label: 'Office opens', type: 'time', required: true, value: b?.shift_start || '09:00' },
      { name: 'shift_end', label: 'Office closes', type: 'time', required: true, value: b?.shift_end || '18:00', hint: 'Staff of this branch who follow the branch timing get these hours automatically (late marks and full days are counted from them).' },
      { name: 'radius_m', label: 'Allowed radius (metres)', type: 'number', min: 20, max: 5000, required: true, value: b?.radius_m ?? 150, hint: 'Phone GPS is usually accurate to 10–50 m. 100–200 m works well for most offices.' },
      { name: 'geofence_mode', label: 'When an employee of this branch is outside every branch radius', type: 'select', value: b?.geofence_mode || 'flag',
        options: [{ value: 'flag', label: 'Allow the punch — they write where they are, and it is flagged for your approval' }, { value: 'block', label: 'Block the punch' }] },
      { name: 'linked_branches', label: 'All staff of this branch can also punch at (e.g. its nearby site or office)', type: 'checks',
        value: String(b?.linked_ids || '').split(',').filter(Boolean),
        options: branchCheckOptions(String(b?.linked_ids || '').split(','), b?.id) },
      { name: 'field_visits', label: 'Field visit selfies — staff of this branch travel during the day (banks, GST office, clients) and take a selfie at each place', type: 'checkbox', value: !!b?.field_visits },
      ...(b ? [{ name: 'active', label: 'Active', type: 'checkbox', value: !!b.active }] : []),
    ],
    async onSubmit(v) {
      const body = { ...v, radius_m: Number(v.radius_m), active: b ? v.active : true };
      const r = b ? await api('PUT', `/api/admin/branches/${b.id}`, body) : await api('POST', '/api/admin/branches', body);
      toast(r.remeasured ? `Branch saved. ${r.remeasured} recent punch(es) were measured again against the new location.` : 'Branch saved');
      route();
      return true;
    },
  });
  autoLocateFromLink(dlg.form);
}

// ---------------------------------------------------------------- holidays

async function pageHolidays(el, params) {
  await loadBranches();
  const year = params.get('year') || todayIST().slice(0, 4);
  const rows = await api('GET', `/api/admin/holidays?year=${year}`);
  el.replaceChildren(
    pageHead('Holidays', h('button', { class: 'btn btn-primary', onclick: () => formDialog({
      title: 'Add holiday',
      fields: [
        { name: 'date', label: 'Date', type: 'date', required: true },
        { name: 'name', label: 'Name', required: true, placeholder: 'e.g. Diwali' },
        { name: 'branch_id', label: 'Applies to', type: 'select', options: [{ value: '', label: 'All branches' }, ...A.branches.map((b) => ({ value: b.id, label: b.name }))] },
      ],
      async onSubmit(v) {
        await api('POST', '/api/admin/holidays', v);
        route();
        return true;
      },
    }) }, '+ Add holiday')),
    h('div', { class: 'toolbar' },
      h('button', { class: 'icon-btn', onclick: () => go('holidays', { year: Number(year) - 1 }) }, '‹'), h('strong', {}, year),
      h('button', { class: 'icon-btn', onclick: () => go('holidays', { year: Number(year) + 1 }) }, '›')),
    h('p', { class: 'small muted' }, 'Holidays are paid for monthly-salaried staff. If someone works on a holiday, that day counts as a normal present day.'),
    table([
      { label: 'Date', render: (x) => `${fmtDate(x.date)} (${WEEKDAYS[new Date(`${x.date}T00:00:00Z`).getUTCDay()]})` },
      { label: 'Holiday', render: (x) => x.name },
      { label: 'Branch', render: (x) => x.branch_name || 'All' },
      { label: '', render: (x) => h('button', { class: 'btn btn-sm', onclick: async (e) => { if (await run(() => api('DELETE', `/api/admin/holidays/${x.id}`), e.currentTarget)) route(); } }, 'Delete') },
    ], rows, { empty: `No holidays added for ${year}.` }));
}

// ---------------------------------------------------------------- payroll

async function pagePayroll(el, params) {
  await loadEmployees();
  const month = params.get('month') || shiftMonth(thisMonth(), -1);
  const tab = params.get('tab') || 'sheet';
  const type = pageType(params);
  const head = [
    pageHead('Payroll'),
    h('div', { class: 'toolbar' }, monthPicker(month, (m) => go('payroll', { month: m, tab, type })),
      tab === 'sheet' ? typeSelect(type, (v) => go('payroll', { month, tab, type: v })) : ''),
    h('div', { class: 'tabs' }, [['sheet', 'Salary sheet'], ['advances', 'Advances'], ['adjustments', 'Bonus & deductions']].map(([k, l]) =>
      h('button', { class: tab === k ? 'active' : '', onclick: () => go('payroll', { month, tab: k, type }) }, l))),
  ];
  if (tab === 'advances') return payrollAdvances(el, month, head);
  if (tab === 'adjustments') return payrollAdjustments(el, month, head);

  const p = await api('GET', `/api/admin/payroll?month=${month}${typeQs(type)}`);
  const isPast = month < thisMonth();
  const sum = (xs) => xs.reduce((t, x) => t + x.amount_paise, 0);

  const finalizeBtn = p.finalized
    ? h('button', { class: 'btn', onclick: async (e) => {
      if (!(await confirmDialog('Reopen payroll?', 'Reopening unlocks attendance edits for this month. Payslips disappear from the staff app until you finalize again.', 'Reopen'))) return;
      if (await run(() => api('DELETE', `/api/admin/payroll/${month}/finalize`), e.currentTarget)) route();
    } }, 'Reopen month')
    : h('button', { class: 'btn btn-primary', disabled: !isPast, title: isPast ? '' : 'You can finalize a month after it ends', onclick: async (e) => {
      if (!(await confirmDialog('Finalize payroll?', `This locks attendance for ${fmtMonth(month)} and publishes payslips to staff.`, 'Finalize'))) return;
      if (await run(() => api('POST', `/api/admin/payroll/${month}/finalize`, {}), e.currentTarget)) {
        toast('Payroll finalized. Payslips are now visible to staff.');
        route();
      }
    } }, 'Finalize & publish payslips');

  el.replaceChildren(...head,
    h('div', { class: 'spread', style: { marginBottom: '12px' } },
      h('div', {}, p.finalized
        ? h('span', {}, '🔒 Finalized ', h('span', { class: 'muted small' }, `on ${fmtDateTime(p.finalized_at)}${p.finalized_by ? ` by ${p.finalized_by}` : ''}`))
        : h('span', { class: 'muted small' }, month >= thisMonth() ? 'Month in progress — figures cover days up to today.' : 'Draft — review, then finalize.')),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: `/api/admin/payroll.csv?month=${month}${typeQs(type)}` }, 'Download Excel (CSV)'), finalizeBtn)),
    p.rows.some((r) => r.attendance.half_day) && !p.finalized
      ? h('div', { class: 'card', style: { marginBottom: '12px', borderColor: 'var(--warn)' } },
        `ℹ ${p.rows.reduce((t, r) => t + r.attendance.half_day, 0)} half day(s) this month. Review them before you finalize — give a full day where it was genuine. `,
        h('a', { href: `#/halfdays?month=${month}` }, 'Half-day review →'))
      : '',
    h('div', { class: 'stats', style: { marginBottom: '12px' } },
      h('div', { class: 'stat' }, h('div', { class: 'v' }, money(p.totals.net_paise)), h('div', { class: 'l' }, 'Total net pay')),
      h('div', { class: 'stat' }, h('div', { class: 'v' }, String(p.rows.length)), h('div', { class: 'l' }, type === 'labour' ? 'Labourers' : type === 'staff' ? 'Staff' : 'Staff + labour'))),
    table([
      { label: 'Employee', render: (r) => h('div', {}, h('strong', {}, r.name), h('div', { class: 'small muted' }, `${r.code} · ${r.branch_name}`)) },
      { label: type === 'labour' ? 'Wage' : 'Salary', render: (r) => h('div', {}, money(r.salary_paise), h('div', { class: 'small muted' }, r.salary_type === 'daily' || r.category === 'labour' ? 'per day' : 'per month')) },
      { label: 'Paid days', class: 'num', render: (r) => h('span', { title: `P ${r.attendance.present} · HD ${r.attendance.half_day} · PL ${r.attendance.paid_leave} · WO ${r.attendance.week_off} · H ${r.attendance.holiday} · A ${r.attendance.absent + r.attendance.not_marked}` }, String(r.paid_days)) },
      { label: 'Base', class: 'num', render: (r) => money(r.base_paise) },
      { label: '+ Add', class: 'num', render: (r) => money(sum(r.additions)) },
      { label: '− Ded.', class: 'num', render: (r) => money(sum(r.deductions) + sum(r.advances)) },
      { label: 'Net pay', class: 'num', render: (r) => h('strong', {}, money(r.net_paise)) },
      { label: '', render: (r) => h('button', { class: 'btn btn-sm', onclick: () => openPayslip(p.company_name, month, r) }, 'Payslip') },
    ], p.rows, { empty: 'No employees for this month.' }),
    h('details', { class: 'card', style: { marginTop: '12px' } }, h('summary', {}, 'How salary is calculated'),
      h('ul', { class: 'small' },
        h('li', {}, 'Per-day pay = monthly salary ÷ days in the month. Paid days = present + ½ × half days + paid leave + week offs + holidays.'),
        h('li', {}, 'No overtime pay. Working on a weekly off is paid like any present day and also earns a comp-off: a paid day off to take on a weekday (shown on the Leave requests page).'),
        h('li', {}, `Full day = the employee’s shift length minus the ${A.me.settings.grace_minutes}-minute grace (9:00–18:00 → ${fmtMinutes(540 - A.me.settings.grace_minutes)} worked). Half day needs ${A.me.settings.half_day_hours} h. No punch-out by midnight counts as a half day (you can correct it).`),
        h('li', {}, `Late arrivals: every ${A.me.settings.late_warnings + 1}${A.me.settings.late_warnings + 1 === 3 ? 'rd' : 'th'} late in a month counts as a half day; the others are warnings. A late arrival who stays until shift end is otherwise a full day. More than ${A.me.settings.late_max_minutes} min late is not part of that count: it is a half day; you review it at month end in Half-day review. Punching out away from the site more than ${A.me.settings.late_out_minutes} min after shift end also counts as a half day, and so does a Punch In away from the site that you don’t approve. Every late day and the month’s total late time are shown to you and the employee.`),
        h('li', {}, 'Fixed monthly items (room rent, conveyance, PF, PT…) are in proportion to attendance like the salary: amount × paid days ÷ days in the month (labour: ÷ their working days). Items marked as full amount, advances and one-off bonus/deductions are not reduced.'),
        h('li', {}, 'Net = base + additions − deductions − advances.'))));
}

async function payrollAdvances(el, month, head) {
  const rows = await api('GET', `/api/admin/advances?month=${month}`);
  el.replaceChildren(...head,
    h('div', { class: 'toolbar' }, h('button', { class: 'btn btn-primary', onclick: () => formDialog({
      title: 'Record salary advance',
      fields: [
        { name: 'employee_id', label: 'Employee', type: 'select', required: true, options: employeeOptions() },
        { name: 'amount', label: 'Amount (₹)', type: 'number', step: '0.01', min: 1, required: true },
        { name: 'given_on', label: 'Given on', type: 'date', required: true, value: todayIST() },
        { name: 'deduct_month', label: 'Deduct from salary of', type: 'month', required: true, value: month },
        { name: 'note', label: 'Note' },
      ],
      async onSubmit(v) {
        await api('POST', '/api/admin/advances', v);
        go('payroll', { month: v.deduct_month, tab: 'advances' });
        return true;
      },
    }) }, '+ Record advance')),
    table([
      { label: 'Employee', render: (a) => `${a.name} (${a.code})` },
      { label: 'Given on', render: (a) => fmtDate(a.given_on) },
      { label: 'Amount', class: 'num', render: (a) => money(a.amount_paise) },
      { label: 'Note', render: (a) => a.note || '—' },
      { label: '', render: (a) => h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: () => formDialog({
          title: `Edit advance · ${a.name}`,
          fields: [
            { name: 'amount', label: 'Amount (₹)', type: 'number', step: '0.01', min: 1, required: true, value: a.amount_paise / 100 },
            { name: 'given_on', label: 'Given on', type: 'date', required: true, value: a.given_on },
            { name: 'deduct_month', label: 'Deduct from salary of', type: 'month', required: true, value: a.deduct_month },
            { name: 'note', label: 'Note', value: a.note || '' },
          ],
          async onSubmit(v) {
            await api('PUT', `/api/admin/advances/${a.id}`, v);
            go('payroll', { month: v.deduct_month, tab: 'advances' });
            return true;
          },
        }) }, 'Edit'),
        h('button', { class: 'btn btn-sm', onclick: async (e) => { if (await run(() => api('DELETE', `/api/admin/advances/${a.id}`), e.currentTarget)) route(); } }, 'Delete')) },
    ], rows, { empty: `No advances to deduct in ${fmtMonth(month)}.` }));
}

async function payrollAdjustments(el, month, head) {
  const rows = await api('GET', `/api/admin/adjustments?month=${month}`);
  el.replaceChildren(...head,
    h('div', { class: 'toolbar' }, h('button', { class: 'btn btn-primary', onclick: () => formDialog({
      title: `Bonus or deduction · ${fmtMonth(month)}`,
      fields: [
        { name: 'employee_id', label: 'Employee', type: 'select', required: true, options: employeeOptions() },
        { name: 'kind', label: 'Type', type: 'select', options: [{ value: 'addition', label: 'Addition (bonus, incentive, allowance)' }, { value: 'deduction', label: 'Deduction (fine, PF, damage)' }] },
        { name: 'label', label: 'Label', required: true, placeholder: 'e.g. Diwali bonus' },
        { name: 'amount', label: 'Amount (₹)', type: 'number', step: '0.01', min: 1, required: true },
      ],
      async onSubmit(v) {
        await api('POST', '/api/admin/adjustments', { ...v, month });
        route();
        return true;
      },
    }) }, '+ Add bonus / deduction')),
    table([
      { label: 'Employee', render: (a) => `${a.name} (${a.code})` },
      { label: 'Type', render: (a) => (a.kind === 'addition' ? badge('addition', 'ok') : badge('deduction', 'bad')) },
      { label: 'Label', render: (a) => a.label },
      { label: 'Amount', class: 'num', render: (a) => money(a.amount_paise) },
      { label: '', render: (a) => h('div', { class: 'row' },
        h('button', { class: 'btn btn-sm', onclick: () => formDialog({
          title: `Edit · ${a.name}`,
          fields: [
            { name: 'kind', label: 'Type', type: 'select', value: a.kind, options: [{ value: 'addition', label: 'Addition (bonus, incentive, allowance)' }, { value: 'deduction', label: 'Deduction (fine, PF, damage)' }] },
            { name: 'label', label: 'Label', required: true, value: a.label },
            { name: 'amount', label: 'Amount (₹)', type: 'number', step: '0.01', min: 1, required: true, value: a.amount_paise / 100 },
          ],
          async onSubmit(v) {
            await api('PUT', `/api/admin/adjustments/${a.id}`, v);
            route();
            return true;
          },
        }) }, 'Edit'),
        h('button', { class: 'btn btn-sm', onclick: async (e) => { if (await run(() => api('DELETE', `/api/admin/adjustments/${a.id}`), e.currentTarget)) route(); } }, 'Delete')) },
    ], rows, { empty: `No bonuses or deductions for ${fmtMonth(month)}.` }));
}

// ---------------------------------------------------------------- staff app preview

async function pagePreview(el, params) {
  await loadEmployees();
  const empId = params.get('employee_id') || A.employees.find((e) => e.active)?.id || '';
  const emp = A.employees.find((e) => String(e.id) === String(empId));
  const src = `/?preview=${empId}`;
  el.replaceChildren(
    pageHead('Staff preview', emp ? h('a', { class: 'btn', href: src, target: '_blank', rel: 'noopener' }, 'Open in new tab ↗') : ''),
    h('div', { class: 'toolbar' }, employeeSelect(empId, (v) => go('preview', { employee_id: v }), 'Choose an employee')),
    h('p', { class: 'small muted' }, 'This is exactly what the employee sees in their app — their attendance, leaves, documents and payslips. It is read-only: nothing can be punched or changed here. Opening a preview is recorded in the audit log.'),
    emp
      ? h('div', { class: 'phone' }, h('iframe', { src, title: `${emp.name}'s app`, class: 'phone-screen' }))
      : h('div', { class: 'empty' }, 'Add employees first.'));
}

// ---------------------------------------------------------------- salaries

/** Everyone's pay in one place, site by site: change a salary / daily wage, PF and allowances. */
async function pageSalaries(el, params) {
  await Promise.all([loadBranches(), loadEmployees()]);
  const branchId = params.get('branch_id') || '';
  const type = pageType(params);
  const keep = { branch_id: branchId, type };
  const all = A.employees.filter((e) => e.active
    && (!branchId || String(e.branch_id) === branchId)
    && (!type || (e.category === 'labour') === (type === 'labour')));
  const list = h('div', {});
  const payTo = (e) => (e.upi_id ? `UPI ${e.upi_id}` : e.bank_account ? `A/c ${e.bank_account}${e.bank_ifsc ? ` · ${e.bank_ifsc}` : ''}` : '');
  // Mobile, Aadhaar, PAN and bank / UPI typed in by the office for staff who can't add them in the app.
  const editDetails = (e) => formDialog({
    title: `Details · ${e.name} (${e.code})`,
    fields: [
      { name: 'phone', label: 'Mobile number', type: 'tel', value: e.phone || '', maxlength: 20 },
      { name: 'aadhaar_no', label: 'Aadhaar number', inputmode: 'numeric', value: e.aadhaar_no || '', placeholder: '12 digits', maxlength: 14,
        hint: 'Only the last 4 digits are kept (XXXX XXXX 1234).' },
      e.category === 'labour' ? null : { name: 'pan_no', label: 'PAN number', value: e.pan_no || '', placeholder: 'ABCDE1234F', maxlength: 10 },
      { type: 'heading', label: 'Salary paid to — UPI, or bank account + IFSC' },
      { name: 'upi_id', label: 'UPI ID or UPI phone number', value: e.upi_id || '', placeholder: 'e.g. name@ybl or 9876543210 (PhonePe)' },
      { name: 'bank_account', label: 'Bank account number', inputmode: 'numeric', value: e.bank_account || '' },
      { name: 'bank_ifsc', label: 'IFSC code', value: e.bank_ifsc || '', placeholder: 'e.g. SBIN0001234' },
    ].filter(Boolean),
    submitLabel: 'Save details',
    async onSubmit(v) {
      const r = await api('PUT', `/api/admin/employees/${e.id}/details`, v);
      toast(r.profile_missing.filter((m) => m !== 'wage').length
        ? `${e.name}: saved. Still missing: ${r.profile_missing.filter((m) => m !== 'wage').map((m) => MISSING_LABEL[m].split(' (')[0]).join(', ')}`
        : `${e.name}: all details complete ✓`);
      route();
      return true;
    },
  });
  const editSalary = (e) => formDialog({
    title: `Salary details · ${e.name} (${e.code})`,
    fields: [
      { name: 'category', label: 'Paid as', type: 'select', value: e.category || 'staff', options: [
        { value: 'staff', label: 'Staff — monthly salary (weekly offs and holidays paid)' },
        { value: 'labour', label: 'Labour — daily wage (paid for days worked)' }] },
      { name: 'salary', label: 'Monthly salary, or daily wage for labour (₹)', type: 'number', step: '0.01', min: 1, required: true,
        value: e.salary_paise ? e.salary_paise / 100 : '', hint: 'Staff: per-day pay = salary ÷ days in the month. Labour: this amount for each day worked.' },
      { name: 'joined_on', label: 'Joining date', type: 'date', value: e.joined_on || '', hint: 'Days before this are not paid.' },
      { name: 'designation', label: 'Designation', value: e.designation || '' },
    ],
    submitLabel: 'Save',
    async onSubmit(v) {
      await api('PUT', `/api/admin/employees/${e.id}/salary`, { ...v, salary: Number(v.salary) });
      toast(`${e.name}: ${v.category === 'labour' ? 'daily wage' : 'salary'} ${money(Math.round(Number(v.salary) * 100))}${v.category === 'labour' ? ' / day' : ' / month'} saved`);
      route();
      return true;
    },
  });
  const render = (q) => {
    const want = q.trim().toLowerCase();
    const rows = all.filter((e) => !want || e.name.toLowerCase().includes(want) || e.code.toLowerCase().includes(want));
    const sites = new Map();
    for (const e of bySite(rows)) (sites.get(e.branch_name) || sites.set(e.branch_name, []).get(e.branch_name)).push(e);
    list.replaceChildren(
      rows.length ? '' : h('div', { class: 'empty' }, 'Nobody found.'),
      ...[...sites].map(([site, people]) => h('section', { class: 'site-group' },
        h('h2', { class: 'site-head' }, site, h('span', { class: 'muted small' }, ` · ${people.length}`)),
        table([
          { label: 'Employee', class: 'col-name', render: (e) => h('div', {}, h('strong', {}, e.name), e.category === 'labour' ? [' ', badge('Labour', 'neutral')] : '',
            h('div', { class: 'small muted' }, `${e.code}${e.designation ? ` · ${e.designation}` : ''}`)) },
          { label: 'Pay', class: 'num', render: (e) => (e.salary_paise
            ? h('div', {}, h('strong', {}, money(e.salary_paise)), h('div', { class: 'small muted' }, e.category === 'labour' ? 'per day' : 'per month'))
            : h('span', { style: { color: 'var(--warn)' } }, 'not set')) },
          { label: 'Paid to', render: (e) => h('div', {}, payTo(e) || h('span', { class: 'small', style: { color: 'var(--warn)' } }, 'No bank / UPI yet'),
            (e.profile_missing || []).filter((m) => m !== 'wage' && m !== 'payment').length
              ? h('div', { class: 'small', style: { color: 'var(--warn)' } }, `Missing: ${e.profile_missing.filter((m) => m !== 'wage' && m !== 'payment').map((m) => MISSING_LABEL[m].split(' (')[0]).join(', ')}`) : '') },
          { label: '', render: (e) => h('div', { class: 'row' },
            h('button', { class: 'btn btn-sm btn-primary', onclick: () => editSalary(e) }, 'Salary details'),
            h('button', { class: 'btn btn-sm', onclick: () => editDetails(e) }, 'Edit details'),
            h('button', { class: 'btn btn-sm', onclick: () => payItems(e) }, 'PF / allowances')) },
        ], people))));
  };
  const search = h('input', { type: 'search', placeholder: 'Search name or ID', 'aria-label': 'Search', oninput: (ev) => render(ev.target.value) });
  el.replaceChildren(
    pageHead('Salaries'),
    h('div', { class: 'toolbar' },
      search,
      branchSelect(branchId, (v) => go('salaries', { ...keep, branch_id: v }), 'All sites'),
      typeSelect(type, (v) => go('salaries', { ...keep, type: v }))),
    h('p', { class: 'small muted' }, 'Staff are paid a monthly salary, labour a daily wage. Changes apply to months that are not finalized yet. One-off bonuses, fines and advances: Payroll → Bonus & deductions / Advances.'),
    list);
  render('');
}

// ---------------------------------------------------------------- settings

async function pageSettings(el, params) {
  const tab = params.get('tab') || 'general';
  const tabs = h('div', { class: 'tabs' }, [['general', 'General'], ['admins', 'Admins'], ['audit', 'Audit log']].map(([k, l]) =>
    h('button', { class: tab === k ? 'active' : '', onclick: () => go('settings', { tab: k }) }, l)));

  if (tab === 'admins') {
    const admins = await api('GET', '/api/admin/admins');
    el.replaceChildren(pageHead('Settings'), tabs,
      h('div', { class: 'toolbar' },
        h('button', { class: 'btn btn-primary', onclick: () => formDialog({
          title: 'Add admin',
          fields: [
            { name: 'name', label: 'Name', required: true },
            { name: 'username', label: 'Username', required: true },
            { name: 'password', label: 'Password (min 8 chars)', type: 'password', required: true, autocomplete: 'new-password' },
            { name: 'role', label: 'Access', type: 'select', value: 'full', options: [
              { value: 'full', label: 'Full admin — everything' },
              { value: 'salary', label: 'Payroll — all salary details, PF, advances, bonus/deductions, finalize payroll; correct attendance; recommend leaves' }] },
          ],
          async onSubmit(v) { await api('POST', '/api/admin/admins', v); route(); return true; },
        }) }, '+ Add admin'),
        h('button', { class: 'btn', onclick: async () => {
          await loadEmployees();
          const taken = new Set(admins.map((a) => a.employee_id).filter(Boolean));
          formDialog({
            title: 'Give an employee payroll access',
            fields: [
              { type: 'heading', label: 'They use their own staff login (Employee ID + PIN) — no new password. They can change all salary details, PF, advances and bonus/deductions, finalize payroll, correct attendance and recommend approval or rejection of leaves (you give the final approval). Revoke it here when the work is done.' },
              { name: 'employee_id', label: 'Employee', type: 'select', required: true,
                options: byName(A.employees.filter((e) => e.active && !taken.has(e.id))).map((e) => ({ value: e.id, label: `${e.name} (${e.code}) — ${e.branch_name}` })) },
            ],
            submitLabel: 'Give payroll access',
            async onSubmit(v) {
              await api('POST', '/api/admin/admins/employee', { employee_id: Number(v.employee_id) });
              toast('Payroll access given. They’ll find “Open payroll” in the More tab of their staff app.');
              route();
              return true;
            },
          });
        } }, '+ Give an employee payroll access'),
        h('button', { class: 'btn', onclick: () => formDialog({
          title: 'Change my password',
          fields: [
            { name: 'current_password', label: 'Current password', type: 'password', required: true, autocomplete: 'current-password' },
            { name: 'new_password', label: 'New password (min 8 chars)', type: 'password', required: true, autocomplete: 'new-password' },
          ],
          async onSubmit(v) { await api('POST', '/api/admin/password', v); toast('Password changed'); return true; },
        }) }, 'Change my password')),
      table([
        { label: 'Name', render: (a) => h('span', {}, a.name, a.id === A.me.admin.id ? h('span', { class: 'muted' }, ' (you)') : '') },
        { label: 'Username', render: (a) => (a.employee_id ? h('span', {}, 'Staff login ', h('span', { class: 'muted' }, `(Employee ID ${a.employee_code} + PIN)`)) : a.username) },
        { label: 'Access', render: (a) => (a.employee_id ? badge('Payroll · employee', 'info') : A.me.admin.can_edit_attendance && a.id !== A.me.admin.id
          ? h('select', { 'aria-label': 'Access', onchange: async (ev) => {
            const role = ev.target.value;
            if (!(await run(() => api('PUT', `/api/admin/admins/${a.id}/permissions`, { role })))) { ev.target.value = a.role; return; }
            toast(`${a.name} is now ${role === 'salary' ? 'a payroll login' : 'a full admin'}`);
            route();
          } }, [['full', 'Full admin'], ['salary', 'Payroll']].map(([v, l]) => h('option', { value: v, selected: a.role === v }, l)))
          : (a.role === 'salary' ? badge('Payroll', 'info') : badge('Full admin', 'neutral'))) },
        { label: 'Can change attendance register', render: (a) => (a.role === 'salary' ? badge('Yes', 'ok') : A.me.admin.can_edit_attendance
          ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!a.can_edit_attendance, onchange: async (ev) => {
            const want = ev.target.checked;
            const ok = await run(() => api('PUT', `/api/admin/admins/${a.id}/permissions`, { can_edit_attendance: want }));
            if (!ok) { ev.target.checked = !want; return; }
            toast(`${a.name} ${want ? 'can now' : 'can no longer'} change the attendance register`);
            route();
          } }), a.can_edit_attendance ? 'Yes' : 'No')
          : (a.can_edit_attendance ? badge('Yes', 'ok') : badge('No', 'neutral'))) },
        { label: 'Added', render: (a) => fmtDateTime(a.created_at) },
        { label: '', render: (a) => (a.employee_id ? h('button', { class: 'btn btn-sm', onclick: async (ev) => {
          if (!(await confirmDialog(`Revoke ${a.name}’s payroll access?`, `${a.name} is logged out of the payroll pages straight away. Their staff app keeps working as before.`, 'Revoke access'))) return;
          if (await run(() => api('DELETE', `/api/admin/admins/${a.id}`), ev.currentTarget)) { toast(`${a.name} no longer has payroll access`); route(); }
        } }, 'Revoke access') : h('div', { class: 'row' },
          h('button', { class: 'btn btn-sm', onclick: () => formDialog({
            title: `Edit ${a.name}`,
            fields: [
              { name: 'name', label: 'Name', required: true, value: a.name },
              { name: 'username', label: 'Username (used to log in)', required: true, value: a.username },
            ],
            async onSubmit(v) {
              await api('PUT', `/api/admin/admins/${a.id}`, v);
              if (a.id === A.me.admin.id) A.me.admin = { ...A.me.admin, ...v };
              toast('Admin updated');
              route();
              return true;
            },
          }) }, 'Edit'),
          a.id === A.me.admin.id ? '' : h('button', { class: 'btn btn-sm', onclick: () => formDialog({
            title: `Reset password · ${a.name}`,
            fields: [
              { name: 'new_password', label: `New password for ${a.username} (min 8 chars)`, type: 'password', required: true, autocomplete: 'new-password' },
              { name: 'password', label: 'Your own password (to confirm)', type: 'password', required: true, autocomplete: 'current-password' },
            ],
            submitLabel: 'Reset password',
            async onSubmit(v) {
              await api('POST', `/api/admin/admins/${a.id}/password`, v);
              toast(`Password reset. ${a.name} has been logged out and must use the new password.`);
              return true;
            },
          }) }, 'Reset password'),
          a.id === A.me.admin.id ? '' : h('button', { class: 'btn btn-sm', onclick: () => formDialog({
            title: `Remove admin ${a.name}?`,
            fields: [
              { type: 'heading', label: `${a.name} will no longer be able to log in. Their past approvals stay in the records.` },
              { name: 'password', label: 'Your own password (to confirm)', type: 'password', required: true, autocomplete: 'current-password' },
            ],
            submitLabel: 'Remove admin',
            async onSubmit(v) {
              await api('DELETE', `/api/admin/admins/${a.id}`, v);
              toast(`${a.name} removed`);
              route();
              return true;
            },
          }) }, 'Remove'))) },
      ], admins),
      h('p', { class: 'small muted' }, 'Payroll access given to an employee: they open it from the More tab of their staff app (or log in here with their Employee ID and PIN). Revoke it when the work is done.'));
    return;
  }

  if (tab === 'audit') {
    const rows = await api('GET', '/api/admin/audit');
    el.replaceChildren(pageHead('Settings'), tabs,
      table([
        { label: 'When', render: (x) => fmtDateTime(x.at) },
        { label: 'Who', render: (x) => `${x.actor_name || x.actor_kind}` },
        { label: 'Action', render: (x) => x.action },
        { label: 'Details', render: (x) => h('code', { class: 'small' }, x.detail) },
      ], rows, { empty: 'Nothing logged yet.' }));
    return;
  }

  const s = await api('GET', '/api/admin/settings');
  const form = h('div', { class: 'card', style: { maxWidth: '560px' } },
    h('dl', { class: 'kv' },
      h('dt', {}, 'Company'), h('dd', {}, s.company_name),
      h('dt', {}, 'Full day'), h('dd', {}, `Shift length minus grace (9:00–18:00 → ${fmtMinutes(540 - s.grace_minutes)} worked)`),
      h('dt', {}, 'Half day'), h('dd', {}, `${s.half_day_hours} hours worked`),
      h('dt', {}, 'Late after'), h('dd', {}, `${s.grace_minutes} minutes past shift start`),
      h('dt', {}, 'Late rule'), h('dd', {}, `Every ${s.late_warnings + 1}${s.late_warnings + 1 === 3 ? 'rd' : 'th'} late in a month is a half day (others are warnings)`),
      h('dt', {}, 'Very late'), h('dd', {}, `More than ${s.late_max_minutes} min late: half day; reviewed at month end in Half-day review (not part of the 3rd-late rule)`),
      h('dt', {}, 'Punch in from elsewhere'), h('dd', {}, 'A Punch In away from their sites counts only if you approve it (Punches & selfies); otherwise the day is a half day. Staff who reach the site punch in again there and the day starts from that punch.'),
      h('dt', {}, 'No punch-out'), h('dd', {}, 'Punch Out closes at midnight. No punch-out by then = half day (correct it in the register if needed).'),
      h('dt', {}, 'Late punch-out'), h('dd', {}, `Punching out away from their site more than ${s.late_out_minutes} min after shift end counts as a half day — no exceptions. Review all half days at month end in Half-day review.`),
      h('dt', {}, 'Staff salary view'), h('dd', {}, `From ${fmtMonth(s.salary_visible_from)} onwards`),
      h('dt', {}, 'GPS accuracy'), h('dd', {}, `Flag punches worse than ±${s.max_accuracy_m} m`),
      h('dt', {}, 'Missing details'), h('dd', {}, s.profile_grace_days ? `Punch In is locked after ${s.profile_grace_days} day(s) on the app until phone, Aadhaar, PAN and bank/UPI are added` : 'Never blocks punching (reminders only)'),
      h('dt', {}, 'Weekly off worked'), h('dd', {}, 'Earns a comp-off (paid day off on a weekday) — no overtime pay')),
    h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary', onclick: () => formDialog({
      title: 'Edit settings',
      fields: [
        { name: 'company_name', label: 'Company name', required: true, value: s.company_name },
        { name: 'half_day_hours', label: 'Hours for a half day', type: 'number', step: '0.25', min: 0.5, max: 24, required: true, value: s.half_day_hours, hint: 'Less than this counts as absent.' },
        { name: 'grace_minutes', label: 'Late grace period (minutes)', type: 'number', min: 0, max: 240, required: true, value: s.grace_minutes, hint: 'Also sets the full day: shift length minus this grace.' },
        { name: 'late_warnings', label: 'Warnings between half days', type: 'number', min: 0, max: 31, step: 1, required: true, value: s.late_warnings, hint: 'With 2: the 3rd, 6th, 9th… late in a month is a half day; the others are warnings.' },
        { name: 'late_max_minutes', label: 'Arrivals later than this (minutes) are a half day unless you give a full day (instead of the 3rd-late rule)', type: 'number', min: 0, max: 480, required: true, value: s.late_max_minutes },
        { name: 'late_out_minutes', label: 'Punch-out away from the site this many minutes after shift end counts as a half day', type: 'number', min: 0, max: 720, step: 1, required: true, value: s.late_out_minutes },
        { name: 'salary_visible_from', label: 'Staff can see salary from (month)', type: 'month', required: true, value: s.salary_visible_from },
        { name: 'profile_grace_days', label: 'Lock Punch In after this many days on the app if details are still missing (0 = never lock)', type: 'number', min: 0, max: 60, step: 1, required: true, value: s.profile_grace_days },
        { name: 'max_accuracy_m', label: 'Flag punches with GPS accuracy worse than (metres)', type: 'number', min: 10, max: 5000, required: true, value: s.max_accuracy_m },
      ],
      async onSubmit(v) {
        const saved = await api('PUT', '/api/admin/settings', v);
        A.me.settings = saved;
        toast('Settings saved');
        route();
        return true;
      },
    }) }, 'Edit settings')));
  const danger = h('div', { class: 'card', style: { maxWidth: '560px', marginTop: '16px', borderColor: 'var(--bad)' } },
    h('h2', {}, 'Danger zone'),
    h('p', { class: 'small muted' }, 'Start over: delete every employee and branch (for example to re-import staff from a corrected file).'),
    h('button', { class: 'btn btn-danger', onclick: resetStaff }, 'Delete all staff and branches…'));
  el.replaceChildren(pageHead('Settings'), tabs, form, danger);
}

const PAGE_FNS = {
  dashboard: pageDashboard,
  salaries: pageSalaries,
  punches: pagePunches,
  visits: pageVisits,
  attendance: pageAttendance,
  late: (el, params) => go('halfdays', { month: params.get('month') || '', reason: 'very_late' }), // old Late approvals link
  lateot: pageLateOt,
  halfdays: pageHalfDays,
  leaves: pageLeaves,
  employees: pageEmployees,
  labour: pageLabour,
  preview: pagePreview,
  documents: pageDocuments,
  branches: pageBranches,
  holidays: pageHolidays,
  payroll: pagePayroll,
  settings: pageSettings,
};

boot();
