# Operational backups and push delivery

## Application backups

Run `node scripts/backup-company.mjs`. It reads public API tables, Auth user metadata, Storage objects and migration source files. Each run creates a new encrypted directory under `Documents/Geoinformatics Backups`; it never deletes previous copies or changes live records. `COMPANY_BACKUP_DIR` can select another destination.

The private `.env.local` must contain the project's existing service-role key. The encryption key is outside Git, at `%LOCALAPPDATA%/Geoinformatics/backup-keys/company-backup.key`. Keep a separate protected copy of this key and the backup directory: losing the key prevents recovery. Never commit either.

A `COMPLETE.json` marker is written only after every downloaded file passes authenticated decryption and a hash check. Verify a completed copy again with `node scripts/verify-company-backup.mjs "<directory>"`. Failed runs remain incomplete and do not replace prior completed copies.

This is an application API snapshot, **not a transactional PostgreSQL backup**. It does not include Auth password hashes, SQL roles, database functions or WAL. Writes during export can span different moments. For full disaster recovery, additionally configure PostgreSQL dumps or managed Supabase backups/PITR and copy Storage objects separately. No paid plan is enabled by these scripts.

Install the Windows daily 06:00 task with `powershell -File scripts/install-backup-task.ps1`. It runs the PowerShell runner while this user is logged in, catches up after a missed start, and needs network access and the repository's Node dependencies. A sleeping/offline computer cannot provide an always-on backup service. Check `latest-run.json` after runs; move verified copies and the key to separate protected storage.

## Server push

Migration `0070_server_push_outbox.sql` adds an INSERT trigger on new notification documents, a durable outbox and delivery receipts. `pg_net` calls `dispatch-push` asynchronously; `pg_cron` retries every three minutes, at most eight attempts. Old notifications are not replayed. Delivery and expired-device receipts are retained; operational data is not removed.

Deploy `supabase/functions/dispatch-push/index.ts` with the existing VAPID secrets and `verify_jwt=false` from `config.toml`: authentication happens inside the handler using the private delivery token. Configure the single `push_delivery_config` row with the project's function URL and public API key (never a service-role key). Clients cannot read outbox tokens or invoke the retry worker. Each server request needs its matching private per-notification token, and successful device receipts are skipped on retry. Rare duplicates remain possible if delivery succeeds but recording its receipt fails.

Push requires the employee to grant OS/browser notification permission and register their device once. A closed application can receive Web Push where the OS/browser supports background delivery. OS focus modes, browser shutdown/background settings and iOS installation requirements still apply. A delivery receipt means the push service accepted the message, not that a person read it.

Device registration runs for every authenticated account on startup, independently of the navigation bar. Approved devices register silently; an undecided browser is prompted on the first trusted click/tap or key interaction. Denied permission is respected. Online/focus/permission changes retry setup, and connection failures get three timed retries. A shared browser with an endpoint owned by a previous account replaces its browser subscription without weakening database ownership policies. On iPhone/iPad, use the installed Home Screen web app and grant the system prompt once.
