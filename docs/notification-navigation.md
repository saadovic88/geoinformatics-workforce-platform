# Notification navigation and approval decisions

Notification actions are resolved centrally in `notificationTarget.ts`. A leave/permission/remote request ID is matched to authorized loaded data: the requester opens their own request category; an assigned signatory opens department approval; full-access non-signatories can inspect the exact request without gaining a signature. Legacy `leave:<id>` actions use the actual request type. Destination views never substitute another item when the requested ID is missing or inaccessible.

The raw notification action is retained while authentication and data loading finish, so cold push launches resolve correctly once records arrive. Repeated clicks reset the destination focus. Manual navigation clears the notification target, preventing later data refreshes from redirecting the user back.

Navbar, personal companion and system push share the same item action format. Generic/legacy cover alerts without an underlying task ID open their own recipient-scoped message. New outside-zone attendance alerts include the attendance record ID; existing SW notification payloads retain their action and recipient notification ID. No database migration or Edge Function deployment is required for this change.

Approval controls use the current actor's step: pending offers approve/reject, approved offers only rejection, rejected offers only approval. Rejection still requires a reason. Confirmation appears only after successful server response, respects reduced motion, and failure preserves the previous decision and typed comment. Stored requests, history, approvals, balances and attendance records are not deleted or reset.
