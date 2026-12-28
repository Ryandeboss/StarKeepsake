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

## Dec 28 — owner-approved upgrade and privacy implementation batch
Candidate 52386028253 passed build, storage/checkout/save/parity checks and both Chromium scripts; generated lockfile audit 0 full/0 production. Imported exact SHA-256-verified artifact via isolated branch run 52390631526. Main uses the tested package and lock blobs; no temporary import workflow merged. Re-run ordinary CI and dependency audit on combined commit.
Live Supabase metadata read-only inspection: all 15 public tables RLS enabled, no anon/authenticated SELECT/INSERT/UPDATE/DELETE grants, private starkeepsake-designs bucket; only informational no-policy advisories (server-only tables). 14 saved designs, none aged 90 days, zero linked orders. Existing M1 key hashing/length validation, save/load limits, MIME signature checks, owner keys and paid-job file authorization reviewed. Tightened backend CORS to exact known origins + explicit HTTPS configuration and development loopback; removed broad .vercel.app trust. Disable redirects on DesignRepository and SkyMaskClient; avoid SkyMask request logs. Bounded Vercel freeze/checklist control JSON by actual streamed bytes. Azure code not confirmed deployed. Add tests for CORS, malformed/oversized JSON and local retention boundary; retain previous tests.
Owner approved support address and business policies; customer help now exposes contact, cancellation/return/design/ordering/ownership policies and data map; confirmed delivery estimates remain on Etsy listing, provisional 10–15 days not a live promise. Privacy text accurately distinguishes 30-day local expiry and 90-day/one-year/seven-year targets from inactive automatic server deletion. Added owner-only read-only retention endpoint and SQL aggregate review; see retention-operations.md. No permanent deletion, actual payment, provider processing call, or database DDL. Remaining: combined CI, Azure release verification, live synthetic cross-design isolation, Blob/ZIP integrity, AI provider/backup/retention verification, complete Etsy reconciliation and deletion implementation/activation. Do not claim complete security/privacy audit.

## Dec 28 — isolated security verification candidate
Baseline main 46ff4a15: all five CI suites passed (52392212700); Azure API release 52391878078 succeeded; production npm audit 0 full/0 production (52391877971). Production unauthenticated archive/freeze/simulation probes returned 401 with private/no-store; Supabase live RLS and no browser CRUD or public-function grants verified. Added actual in-process Kestrel HTTP endpoint tests with two fake private design records and mock Storage; correct key succeeds, cross-key/missing/owner key denied without reaching asset store, customer keys cannot access owner retention, no upstream writes. Added independent ZIP verifier with six tamper cases and actual synthetic browser export verification (CRC, entry allowlist, identity, preferences, star registration, original photo equality, holds). This verifier is offline candidate evidence only: production freeze still checks path/authorization/MIME/size/count rather than contents. Do not treat a malicious client ZIP as trusted or approve fabrication. Need server-side validation, independent render/source verification and cross-store retention. Expanded dependency audit to resolved Python, NuGet transitive and pinned CDN npm packages (CDN bundle/model asset content and actual deployed version still require review). No production mutation, customer data or paid calls. Candidate branch security/final-verification; review evidence before merge.

### Follow-up — Pillow and archive download guard candidate
Isolated verification run 52394630180 all five PASS (actual Kestrel two-design authorization, browser ZIP verification); npm, NuGet and CDN audit threshold pass. Retrieved exact Python audit artifact 18092425345: Pillow 12.3.0 had 43 advisories, each lists 13.0.0 as fix. Pinned Pillow==13.0.0 on verification branch; re-resolve and run Python audit/engine tests. Added shared server validator on paid and simulated maker ZIP downloads: exact stored ZIP directory/local entry agreement and CRC, no duplicate/traversal/extra files, bounded streaming reads, authoritative saved photo/foreground/relit byte matching, deterministic current maker plan/CSV/SVG/print spec matching and PNG dimensions. Added paid-job-scoped relit asset endpoint. Actual synthetic Chromium ZIP exercised through Node verifier; wrong ID/photo/directory mutations rejected. Fail closed with hold on verification failure (legacy format may need reviewed recovery). This guards owner downloads; checkout archive existence alone still not integrity validation; do not represent client-rendered print pixels as verified. Need validated receipt before checkout and live private Blob rehearsal, provider retention, backup/restore. All changes remain on candidate branch until test evidence reviewed; no deletion or real paid orders.

### Python residual and external provider retention review
Pillow 13.0.0 passes engine tests (52395727036) and resolves the initial 43 reported issues. New audit artifact 18092960215 reports one CVE-2026-137940, no fixed version listed, concerning ImageMath integer division/modulo with crafted mode-I data. Engraving does not call ImageMath and uses JPEG/PNG/WebP only; explicitly restrict Image.open decoders before detection, exercise GIF/TIFF/BMP and allowed-format tests. Keep audit failing on the residual advisory; do not suppress it or claim zero Python findings. Re-audit and upgrade when a fixed version is available. Not proof of immunity across every deployed library path.
Fal documentation https://fal.ai/docs/documentation/model-apis/media-expiration reviewed: request-history payload opt-out and generated CDN media retention are separate, and do not establish zero data retention. Both clients already set X-Fal-Store-IO:0 and request inline outputs rather than following third-party URLs. Add one-hour CDN lifecycle preference and bounded segmentation response parser. No paid calls, account-level changes or live provider retention verification; model logs/coverage remain open. Confirm settings with provider before any zero-retention claim.
