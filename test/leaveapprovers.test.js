'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, ist } = require('./helpers');

test('leave approvers only recommend, for their locations; the admin gives the final approval', async (t) => {
  const s = await startServer(ist('2026-12-01', '09:00'));
  t.after(() => s.close());
  const admin = s.client();
  await admin('POST', '/api/admin/setup', { username: 'owner', password: 'password123', name: 'Owner' });
  const br = {};
  for (const n of ['HO Hyderabad', 'M3M Golf Hills', 'Palakollu']) br[n] = (await admin('POST', '/api/admin/branches', { name: n, lat: 17.4, lng: 78.4, radius_m: 150, geofence_mode: 'flag' })).data.id;
  const mk = async (code, branch) => (await admin('POST', '/api/admin/employees', { code, name: code, branch_id: br[branch], salary: 30000, weekly_offs: ['0'], joined_on: '', pin: '1234' })).data.id;
  const pid = await mk('APPROVER', 'HO Hyderabad');
  await mk('HO1', 'HO Hyderabad');
  await mk('M3M1', 'M3M Golf Hills');
  await mk('PAL1', 'Palakollu');
  const login = async (code) => { const c = s.client(); await c('POST', '/api/employee/login', { code, pin: '1234' }); return c; };
  const [p, ho1, m3m1, pal1] = await Promise.all(['APPROVER', 'HO1', 'M3M1', 'PAL1'].map(login));
  const ask = async (c, from) => (await c('POST', '/api/employee/leaves', { from_date: from, to_date: from, leave_type: 'paid', reason: 'family function' })).data.id;
  const l = { ho1: await ask(ho1, '2026-12-08'), m3m1: await ask(m3m1, '2026-12-09'), pal1: await ask(pal1, '2026-12-10'), own: await ask(p, '2026-12-11') };

  // Not an approver yet
  assert.equal((await p('GET', '/api/employee/approvals')).status, 403);
  assert.deepEqual((await p('GET', '/api/employee/me')).data.approver_locations, []);

  // One person approves for two locations
  assert.equal((await admin('PUT', `/api/admin/leave-approvers/${pid}`, { branch_ids: [br['HO Hyderabad'], br['M3M Golf Hills']] })).status, 200);
  const list = (await admin('GET', '/api/admin/leave-approvers')).data;
  assert.deepEqual(list.map((a) => [a.name, a.branches.map((b) => b.name)]), [['APPROVER', ['HO Hyderabad', 'M3M Golf Hills']]]);
  const me = (await p('GET', '/api/employee/me')).data;
  assert.deepEqual([me.approver_locations, me.approvals_pending], [['HO Hyderabad', 'M3M Golf Hills'], 2]);
  const appr = (await p('GET', '/api/employee/approvals')).data;
  assert.deepEqual(appr.pending.map((x) => [x.name, x.branch_name, x.days]), [['HO1', 'HO Hyderabad', 1], ['M3M1', 'M3M Golf Hills', 1]], 'not Palakollu, not their own');

  // They recommend for their locations' requests; not other locations', not their own
  assert.equal((await p('POST', `/api/employee/approvals/${l.ho1}/decision`, { status: 'approved' })).status, 200);
  assert.equal((await p('POST', `/api/employee/approvals/${l.m3m1}/decision`, { status: 'rejected' })).status, 200);
  assert.equal((await p('POST', `/api/employee/approvals/${l.pal1}/decision`, { status: 'approved' })).status, 404);
  assert.equal((await p('POST', `/api/employee/approvals/${l.own}/decision`, { status: 'approved' })).status, 404);
  assert.equal((await ho1('GET', '/api/employee/approvals')).status, 403, 'ordinary staff');
  let after = (await p('GET', '/api/employee/approvals')).data;
  assert.deepEqual([after.pending.length, after.recommended.map((x) => [x.name, x.status, x.rec_status]), after.recent.length],
    [0, [['M3M1', 'pending', 'rejected'], ['HO1', 'pending', 'approved']], 0], 'only recommendations: still pending');
  assert.equal((await p('GET', '/api/employee/me')).data.approvals_pending, 0);
  // Nothing is final: the employee still sees it pending, with the recommendation; attendance doesn't count it yet
  const own = (await ho1('GET', '/api/employee/leaves')).data[0];
  assert.deepEqual([own.status, own.rec_status, own.rec_by_name], ['pending', 'approved', 'APPROVER']);
  const days = (await ho1('GET', '/api/employee/attendance?month=2026-12')).data.days;
  assert.notEqual(days.find((d) => d.date === '2026-12-08').status, 'paid_leave');
  // They can change a recommendation while it waits
  assert.equal((await p('POST', `/api/employee/approvals/${l.m3m1}/decision`, { status: 'approved' })).status, 200);
  // The admin sees the recommendation and gives the final decision
  let rows = (await admin('GET', '/api/admin/leaves')).data;
  const ho1Row = rows.find((x) => x.id === l.ho1);
  assert.deepEqual([ho1Row.status, ho1Row.rec_status, ho1Row.rec_by_name, ho1Row.branch_name], ['pending', 'approved', 'APPROVER', 'HO Hyderabad']);
  assert.equal((await admin('POST', `/api/admin/leaves/${l.ho1}/decision`, { status: 'approved' })).status, 200);
  assert.equal((await admin('POST', `/api/admin/leaves/${l.m3m1}/decision`, { status: 'rejected' })).status, 200, 'the admin can overrule');
  rows = (await admin('GET', '/api/admin/leaves')).data;
  assert.deepEqual([rows.find((x) => x.id === l.ho1).status, rows.find((x) => x.id === l.ho1).decided_by_name], ['approved', 'Owner']);
  assert.equal(rows.find((x) => x.id === l.m3m1).status, 'rejected');
  assert.equal((await ho1('GET', '/api/employee/attendance?month=2026-12')).data.days.find((d) => d.date === '2026-12-08').status, 'paid_leave');
  // Once finalized, the approver can't change it
  assert.equal((await p('POST', `/api/employee/approvals/${l.ho1}/decision`, { status: 'rejected' })).status, 409);
  after = (await p('GET', '/api/employee/approvals')).data;
  assert.deepEqual(after.recent.map((x) => [x.name, x.status, x.decided_by_name]).sort(), [['HO1', 'approved', 'Owner'], ['M3M1', 'rejected', 'Owner']]);
  assert.ok((await admin('GET', '/api/admin/audit')).data.some((x) => x.action === 'leave.recommended_approval' && x.actor_name === 'APPROVER'));

  // Approvers have no other powers
  for (const url of ['/api/admin/leaves', '/api/admin/employees', '/api/admin/attendance?month=2026-12']) assert.equal((await p('GET', url)).status, 401, url);
  assert.equal((await p('POST', `/api/admin/leaves/${l.pal1}/decision`, { status: 'approved' })).status, 401);
  assert.equal((await p('POST', '/api/employee/payroll-session')).status, 403);

  // Removed as an approver: no more access
  assert.equal((await admin('PUT', `/api/admin/leave-approvers/${pid}`, { branch_ids: [] })).status, 200);
  assert.equal((await p('GET', '/api/employee/approvals')).status, 403);
  assert.equal((await p('POST', `/api/employee/approvals/${l.ho1}/decision`, { status: 'rejected' })).status, 404);
  assert.deepEqual((await admin('GET', '/api/admin/leave-approvers')).data, []);

  // Only full admins set up approvers
  await admin('POST', '/api/admin/admins', { username: 'accounts', password: 'password123', name: 'Accounts', role: 'salary' });
  const acc = s.client(); await acc('POST', '/api/admin/login', { username: 'accounts', password: 'password123' });
  assert.equal((await acc('GET', '/api/admin/leave-approvers')).status, 403);
  assert.equal((await acc('PUT', `/api/admin/leave-approvers/${pid}`, { branch_ids: [br.Palakollu] })).status, 403);
});

test('leaves an approver had already finalized before this rule go back to the admin as recommendations', async (t) => {
  const s = await startServer(ist('2026-12-01', '09:00'));
  t.after(() => s.close());
  const admin = s.client();
  await admin('POST', '/api/admin/setup', { username: 'owner', password: 'password123', name: 'Owner' });
  const b = (await admin('POST', '/api/admin/branches', { name: 'HO', lat: 17.4, lng: 78.4, radius_m: 150, geofence_mode: 'flag' })).data.id;
  const approver = (await admin('POST', '/api/admin/employees', { code: 'AP', name: 'Approver', branch_id: b, salary: 30000, weekly_offs: ['0'], joined_on: '', pin: '1234' })).data.id;
  await admin('POST', '/api/admin/employees', { code: 'E1', name: 'E1', branch_id: b, salary: 30000, weekly_offs: ['0'], joined_on: '', pin: '1234' });
  const e1 = s.client(); await e1('POST', '/api/employee/login', { code: 'E1', pin: '1234' });
  const id = (await e1('POST', '/api/employee/leaves', { from_date: '2026-12-08', to_date: '2026-12-08', leave_type: 'paid' })).data.id;
  s.db.prepare("UPDATE leave_requests SET status = 'approved', decided_by_employee = ?, decided_at = 1 WHERE id = ?").run(approver, id); // the old way
  require('../server/db').openDb(require('node:path').join(s.dataDir, 'attendance.db')).close(); // update / restart
  const row = (await admin('GET', '/api/admin/leaves')).data[0];
  assert.deepEqual([row.status, row.rec_status, row.rec_by_name, row.decided_by_employee], ['pending', 'approved', 'Approver', null]);
});
