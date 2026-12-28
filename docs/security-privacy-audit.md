# StarKeepsake — Security and privacy launch audit

Started 2026-12-28. Baseline: main `9d2f89ccd83a9f0a561ed77df613693ee5a431b8`.
This is an engineering checklist, not a certification or a published privacy policy.

## S1 — Dependency inventory and evidence

- Prior CI run 52374256218: 16 npm advisories (2 critical, 4 high, 10 moderate). Summary alone does not identify affected packages, reachability or runtime exposure.
- Lockfile direct runtime dependencies: React, React DOM and Vercel Blob. Vite, TypeScript, ESLint and their tooling are dev dependencies. A package's scope is not proof of exploitability.
- Added separate GitHub Actions dependency audit: both complete and production-only lockfile reports, advisory IDs/URLs and suggested fixes, fail on high/critical findings or unavailable/invalid report. Reports uploaded even when gate fails. No automated force upgrades.
- [ ] Retrieve new reports; identify each advisory and affected installed version/transitive path.
- [ ] Verify fixed versions, compatible dependency changes, and test build/Chromium/API regressions; document residual advisories and whether they affect deployed execution.
- [ ] Audit Python design-engine resolved packages, .NET transitive packages and external browser CDN scripts separately. npm audit cannot see those.
- [ ] Re-run audit after upgrades. Do not mark S1 complete solely because ordinary CI passes.

## S2 — Private design, owner authorization and archive handling

Reviewed source: apps/web/server/archiveAccess.js, apps/web/api/production/{freeze,archive,checklist,simulate}.js and existing private-production-storage tests.

- Existing controls: server-generated design IDs, separate editing key, Azure authorization, no-store responses, private Blob paths, owner authorization and paid-job checks, immutable maker ZIP upload, allowed ZIP MIME/size and star-count validation.
- Batch 1 hardening: require HTTPS backend URL without embedded credentials/query/fragment, refuse redirects for every credential-bearing backend authorization/asset request and bound fetches to 15 seconds. Added negative regression tests for invalid IDs/configuration, redirects and mismatched saved references.
- Added Vercel no-referrer, nosniff and anti-framing headers (standalone storefront assumption; no approved embedding workflow). No restrictive CSP yet: inventory fonts, image/model/CDN/API origins and test report-only first.
- [ ] Verify actual production response headers (customer and admin routes) and authenticated endpoint behavior, without accessing another real customer's data.
- [ ] Use controlled synthetic designs A and B to verify wrong-key and cross-ID access rejection; no anonymous reads/writes.
- [ ] Review Azure authorization/rate limits, Supabase RLS/service-role grants and Blob store access controls in live configuration.
- [ ] Verify server-side upload content validation and limits, resource use, expiry, archive integrity versus client-provided files. Client manifest checks alone do not authenticate arbitrary uploaded ZIP contents; validate before production use.
- [ ] Review owner simulation retention and key handling, admin endpoint access, credential rotation and logs. Never put secrets or private links in GitHub.

## S3 — Data map and privacy

- [ ] Map local IndexedDB drafts, private server designs/photo assets, Blob maker ZIP, Etsy receipt/contact data and AI/location service data flows. Verify which providers receive actual photographs versus metadata.
- [ ] Verify retention and deletion across each storage layer (including local draft, images, ZIP and backups), recovery, access requests and support procedure.
- [ ] Audit location/AI requests and logs for unnecessary data. Review third-party scripts, consent/disclosure and optional relighting before publishing policy.
- [ ] Confirm owner decisions: customer support channel, retention of unpaid designs, paid fulfillment record retention and deletion process.
- [ ] Draft accurate privacy notice based on verified actual behavior; owner approval before publication. No invented provider promises.

## Exit gates

- Evidence-based advisory remediation, reviewed residual risk, all regression suites passing.
- Live configuration and synthetic cross-account/unauthorized tests pass; sensitive responses remain private.
- Backup/restore and deletion processes tested; owner approves privacy policy.
- Separate Etsy/physical manufacturing gates unchanged. No live purchase, customer-data mutation, credentials, database migrations or production approval authorized by this document.
