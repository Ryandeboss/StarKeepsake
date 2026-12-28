# Retention operations — approved Dec 28, 2026
Owner-approved targets: unpaid server designs 90 days from creation; local browser drafts 30 days from last save; paid design/photo/ZIP 90 days after verified delivery or final dispute resolution, whichever is later; support correspondence one year after resolution; necessary accounting records seven years subject to applicable requirements.

## Implemented now
- Existing local expiry and clear-draft UI retained. Expired IndexedDB record is now removed in the same serialized read/write transaction on next storage check rather than a separate delayed delete. No promise of execution while browser is closed.
- Owner-only GET /api/admin/designs/retention is a bounded, read-only aged-design report (first 100; truncated flag). Requires existing admin key. Any Etsy item, production job, or material plan link is held regardless of paid status. It cannot delete data. Source requires Azure deployment and endpoint verification.
- infra/supabase/retention-review.sql provides full aggregate review independent of page limits. Live Dec 28 result: 14 designs, 0 at least 90 days old, 0 linked to imported orders. No rows or files changed.
- Customer help provides contact and access/correction/deletion request instructions. Public copy distinguishes approved targets from inactive automatic deletion.

## Required before enabling server deletion
1. Reconcile complete Etsy receipt history and any unmatched or pending order references; sync freshness and payment-race controls. Empty receipts table is not proof of nonpurchase. Track delivery timestamp and dispute closure; current receipt schema has no authoritative delivered/dispute-resolved time.
2. Inventory Vercel Blob frozen ZIP and simulation references, Supabase original/foreground/relit, provider retention, orphaned uploads, backups, support mail, and Etsy/accounting records. Review legal holds and recovery. Never purge simulation-linked, pending, held, disputed or paid work from the draft path.
3. Design idempotent multi-store deletion job with tombstone/receipt accounting separation, no private data in logs, dry-run review, per-ID lock and recheck against Etsy immediately before deletion; retry partial failures safely. Do not delete via SQL on storage.objects. Verify Supabase Storage API and private Blob cleanup and that all access paths are closed. Preserve legally necessary accounting metadata.
4. Test only with synthetic eligible/unexpired/paid/disputed/unknown/held cases and simulated failures; validate backup and restoration and provider-specific retention. Enable a scheduled cleanup only after these checks and operational readiness. No destructive production job is configured now.
5. Support requests: verify requestor authority, document scope, remove applicable data from each store and respond with actual completion or lawful retention reason. Never ask a customer to publicly send their edit secret.
