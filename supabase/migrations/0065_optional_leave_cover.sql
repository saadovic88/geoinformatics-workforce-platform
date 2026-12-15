-- A work-cover colleague is optional; when supplied it cannot be the requester.
drop policy if exists "leave requests create self with proxy" on public.leave_requests;
drop policy if exists "leave requests create self optional proxy" on public.leave_requests;
create policy "leave requests create self optional proxy" on public.leave_requests
for insert to authenticated
with check (employee_id = auth.uid() and public.can_submit_leave()
  and (proxy_employee_id is null or proxy_employee_id <> employee_id));
