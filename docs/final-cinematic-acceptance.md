# StarKeepsake final cinematic redesign acceptance

Phase 9 combines the remaining responsive, accessibility, interaction and performance refinements. The original eight feature areas are already implemented; there is no additional approved numbered feature backlog. This is a presentation/UX release, not manufacturing or paid Etsy acceptance.

## Included
- Compact labeled mobile chapter navigation; desktop centered navigation retained. Skip link, main focus target, consistent form/control sizing and narrow search layout; 16px phone text inputs to avoid iOS focus zoom. Long location names and Design IDs wrap. Portrait/short landscape and touch controls refined.
- Modal background inert while editing; Tab/Shift+Tab stay in the editor, Escape retains existing behavior. Fit/zoom, canvas coordinates, mask algorithms and history unchanged.
- Real astronomy status (resolve time/location then calculate stars) with indeterminate progress; removed artificial progress interval. Existing errors and version cancellation remain.
- Location query edits and replacing a photo invalidate pending lookup and release the search busy state; no stale response can overwrite the new query.
- Showroom pointer tilt uses CSS custom properties without React rerenders and skips touch, reduced motion and the editable physical-star map. Actual projection/export unchanged.
- Fixed stale Phase 8 structural assertion to check the extracted scanner component; new guards for the above changes. No dependency, backend, Supabase, paid AI, Etsy or manufacturing change.

## One-pass acceptance matrix
Use a desktop browser, then a narrow phone (portrait + landscape). Start with an innocuous outdoor photo; then test a no-sky photo. Do not use real paid checkout or pay for AI merely for testing.

1. Welcome: centered five-step navigation, mobile short labels, product concept, upload/drop, cancel picker, replace. Refresh a local draft and confirm photo/choices remain. Invalid image displays readable error.
2. Detection: photo visible, real stage labels and moving beam; replace/drop during scan. Genuine blue mask reveal; no-sky/error permits above-photo and manual options.
3. Composition/polish: woven and above options; four editor steps, brush/erase, click/lasso, undo/redo, zoom/pan/Fit, subject protection, both lighting sliders. Keyboard Tab stays inside; Escape closes open tool panel then editor. On mobile no photo overlap and Next stays reachable.
4. Moment: date/time or time unknown; search, type a different query during pending search, retry and select matching location. Real calculation status, no timer percentages. Confirm accurate chosen moment and no stale result.
5. Observatory: real star reveal/replay/skip, drag and compass orientation, field of view, keyboard arrows, tone/glow, no fabricated stars; compare digital vs physical counts.
6. Showroom: standalone/room/own room, both finishes, lights, closer/glass, aligned photo. Review manual star options and restore automatic; count <=24. Check preview count vs saved/order count.
7. Save/checkout: inscription, save draft, prepare Etsy order; copy Design ID, confirm matching finish and secure Etsy handoff without purchasing. Reopen private link in a separate tab (keep private). Simulate a test purchase only if desired; compare admin count and exact maker files, no real payment.
8. Cross-cutting: keyboard focus, reduced-motion preference, no horizontal overflow or unexpected nested scrolling; check Chrome/Safari if available. Note exact stage/device for issues.

Full interactive browser, physical prototype, real paid Etsy, and measured performance testing remain separate from CI and are not certified by this release.
