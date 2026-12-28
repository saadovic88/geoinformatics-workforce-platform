# Approval and attendance synchronization

The server's `transition_company_leave` RPC is authoritative. Migration
`0079_single_approval_remote_work.sql` extends the single assigned-signatory rule
to remote/field work as well as vacations and hourly permissions. Run it in
Supabase SQL Editor after the existing workflow migrations; it works with or
without 0077/0078. Publishing the frontend does not apply this SQL.

One existing authorized approval is sufficient. Another pending/rejected step
does not invalidate it. If the last approval is withdrawn, the remaining steps
determine the request's current status. Assignment routes and self-approval
restrictions remain enforced.

| Request | Current approved effect | Vacation balance |
| --- | --- | --- |
| Vacation | Excuses the covered absence; keeps any actual punches for HR review | Included by vacation type |
| Late arrival | Removes only the approved lateness allowance and credits covered time | No deduction |
| Early departure/hourly permission | Credits covered missing time without double counting or manufacturing overtime | No deduction |
| Remote/field work | Authorizes off-site attendance; does not excuse lateness by itself or create missing punches | No deduction |

`DataContext` recomputes attendance from raw records and current requests through
`applyApprovedPermissions`. Dashboards and exports consume this same result.
Request/balance changes refresh the server-calculated balances. Realtime updates
refresh authorized open sessions, with a recovery poll and refresh on return.

Approval withdrawal and restoration recalculate derived effects. Raw clock-in,
clock-out, coordinates, employee notes and decision history are retained. An
explicit location-review decision is retained as well. Reports may flag a missing
punch or withdrawn off-site authorization for review instead of inventing hours.

Migration 0079 also reconciles partially approved remote/field requests that
already contain an approved step, preserving every signature and changing only
the aggregate request status. It does not rewrite attendance or vacation ledgers.

Validation: `npm test`, `npm run lint`, `npm run build`. Regression tests cover
approval/reversal/restoration, single-signature remote work, payroll labels,
unchanged punches, preserved lateness and exclusion from vacation calculations.
