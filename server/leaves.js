'use strict';
const { compOffBalance, workingDays } = require('./attendance');
const { getSettings } = require('./db');
const { bad, HttpError } = require('./util');
const { assertMonthOpen, notFound } = require('./common');

/**
 * Approve or reject a leave request. Used by admins and by leave approvers (employees who approve
 * leave for the locations assigned to them). `by` is { adminId } or { employeeId }.
 */
function checkDecision(ctx, l, status) {
  const { db } = ctx;
  if (!['approved', 'rejected'].includes(status)) throw bad('Status must be approved or rejected');
  if (!['pending', 'approved', 'rejected'].includes(l.status)) throw bad('This request was cancelled');
  for (const m of new Set([l.from_date.slice(0, 7), l.to_date.slice(0, 7)])) assertMonthOpen(db, m);
  if (status === 'approved' && l.comp_off) {
    const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(l.employee_id);
    const need = workingDays(db, emp, l.from_date, l.to_date).length;
    const bal = compOffBalance(db, emp, getSettings(db), ctx.now(), l.id);
    if (need > bal.balance) throw bad(`${emp.name} has only ${bal.balance} comp-off day(s) left; this request needs ${need}. Approve it as normal paid leave instead, or reject it.`);
  }
}

/** The final decision on a leave request — only admins make it. */
function decideLeave(ctx, leaveId, status, by) {
  const l = ctx.db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(leaveId);
  if (!l) throw notFound();
  checkDecision(ctx, l, status);
  ctx.db.prepare('UPDATE leave_requests SET status = ?, decided_by = ?, decided_by_employee = NULL, decided_at = ? WHERE id = ?')
    .run(status, by.adminId ?? null, ctx.now(), l.id);
  return l;
}

/**
 * A leave approver's decision is only a recommendation: the request stays pending until an admin
 * approves or rejects it. It can be changed until then.
 */
function recommendLeave(ctx, l, status, by) {
  if (l.status !== 'pending') throw new HttpError(409, `The admin has already ${l.status} this request — it can no longer be changed.`);
  checkDecision(ctx, l, status);
  // by: { employeeId } for a leave approver, { adminId } for a payroll login.
  ctx.db.prepare('UPDATE leave_requests SET rec_status = ?, rec_by_employee = ?, rec_by_admin = ?, rec_at = ? WHERE id = ?')
    .run(status, by.employeeId ?? null, by.adminId ?? null, ctx.now(), l.id);
}

/** Locations an employee approves leave for ([] when they are not a leave approver). */
function approverBranches(db, employeeId) {
  return db.prepare('SELECT b.id, b.name FROM leave_approvers a JOIN branches b ON b.id = a.branch_id WHERE a.employee_id = ? ORDER BY b.name').all(employeeId);
}

/** A leave request an approver may decide: someone else's, at one of their locations. */
function requestForApprover(db, approverId, leaveId) {
  const l = db.prepare(
    `SELECT l.* FROM leave_requests l JOIN employees e ON e.id = l.employee_id
     WHERE l.id = ? AND l.employee_id != ? AND e.branch_id IN (SELECT branch_id FROM leave_approvers WHERE employee_id = ?)`,
  ).get(leaveId, approverId, approverId);
  if (!l) throw new HttpError(404, 'This request is not at one of your locations');
  return l;
}

module.exports = { decideLeave, recommendLeave, approverBranches, requestForApprover };
