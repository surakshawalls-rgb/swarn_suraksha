# Smart Workspace rollout

Both Angular environments and the CLI link target woikgebywlobpjlihzej. Local migrations through 037 and the manually maintained client contract are the audit baseline. Verify deployed helper definitions before rollout because business_members.is_active differs between the local and hosted schemas.

Use AuthService.user.id for personal partitions and WorkspaceService.activeWorkspace$ for business context under the existing dashboard businessGuard. Personal rows require auth.uid() ownership. Members read shared rows and manage their own. Owner/admin can also edit shared rows by others. No direct client delete.

Keep workspaceFlags disabled until each gate passes. Validate text sync and RLS first, then private audio storage and device permissions, calendar and verified holidays, ledger reconciliation and reminders, quote snapshots and atomic conversion, then multilingual assistant drafts. Preserve ss_sales and ss_post_sale as the sale boundary. Reconcile the hosted payment and pledge contracts before connecting any workers. Never replay financial actions from the diary queue.

Before deployment compare remote migration history, test on staging with actual JWTs, check backups and verify old clients. Disable flags to roll back UI without dropping user content.

## Local implementation on main

Angular 21 standalone dashboard routes use the existing Ionic 8 shell and Capacitor 8 project. The changes add no production dependencies or environment variables. Flags in `src/app/core/workspace-flags.ts` are compile-time UI switches. Turning them off does not revoke database permissions. The Android manifest declares microphone permission. Recording requests it only after an explicit action.

| Migration | Contract | Checks still required |
| --- | --- | --- |
| 038 | ss_diary stores versioned blocks, tags, folders, checklists and optional IST schedules. ss_save_diary checks actor, scope and version. | Confirm is_business_member argument name and has_business_role semantics against hosted business_profiles and business_members. Test disabled accounts, account switching and two devices. |
| 039 | ss_diary_audio reserves private paths. The ss-diary-audio bucket limits each clip to 20 MiB and each note has five slots. | Check existing permissive policies on storage.objects, interrupted uploads, signed URL expiry, WebView permissions, media formats and cleanup. |
| 040 | ss_follow_up records one explicit date per business/customer. ss_follow_up_agenda checks ss_customer_ledger_page closing_balance at read time. | Test real payments, settlement, reversal and a new debt after settlement. A stored date can reappear when an account becomes positive again. No notification worker runs. |
| 041 | ss_estimates stores independent numeric totals, shop name, terms and accepted revisions. | Review numbering, PDF layout, Unicode, expiry and customer identity. One local draft per user and business. |
| 042 | ss_convert_estimate locks an accepted estimate, checks ss_metal_rate_snapshots, calls ss_post_sale_with_exchange and verifies ss_sales.subtotal before linking. | Verify actual sale, payment, exchange, Khata, inventory and rate side effects under concurrent requests and forced failure. Rate snapshot preparation remains outside the sale transaction. |

Apply in order only after comparing migration histories. The UI expects all five migrations. The collection agenda uses Calendar. Voice notes use Diary. Assistant routes only support enabled draft editors. No provider key is needed. Avoid enabling a module until its real integration checks pass.

## Reproduction

Run from the project root on Windows with installed application dependencies.

```powershell
npm.cmd test
npm.cmd run build
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/run-workspace.ps1
Push-Location android
.\gradlew.bat :app:compileDebugJavaWithJavac
Pop-Location
```

The separate workspace runner installs pinned PGlite and fake-indexeddb packages under the ignored .test-build folder on first use. It runs the actual SQL migrations against synthetic auth, membership, ledger, sale and Storage contracts. This cannot validate hosted Supabase behavior or real concurrent sessions. The existing 82 tests exercise domain, activity, push and calculator behavior. Test builds do not exercise the disabled screens on a device.

## Remaining release work

The current draft does not implement a web offline app shell, automatic trash and orphan purging, verified festival imports, notification outbox and delivery, Girvi reminders, provider-backed assistant tools, speech transcription or full quotation lifecycle history. Local caches are scoped by account and workspace but not encrypted by the application. Business diary loading requires an online membership check. Review local retention before broad deployment. No release APK has been distributed.

## Production database deployment, 22 December 2026

Access restored. Production had 71 public tables and no CLI migration history table. Migrations 038–042 passed a rollback rehearsal and were applied from an isolated CLI work directory with Vault changes skipped. Verified all five history entries, RLS and no anonymous access on four tables, seven authenticated RPCs with anonymous execute denied, and private audio bucket. Feature flags remain off. Live type regeneration and end-to-end tests are outstanding.

The root dry run still flags 001–037 as missing historical entries. Do not replay them with --include-all or mark them applied without comparing their effects to the live schema. Reconcile that history before routine root-level deployment.
