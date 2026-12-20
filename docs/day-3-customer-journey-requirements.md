# StarKeepsake — Day 3: Customer Journey Requirements

**Status:** Draft for Ryan to review and edit — December 19, 2026  
**Goal:** A first-time customer can create, review, save, reopen and prepare an eligible keepsake for Etsy checkout without assistance.  
**Scope:** Customer-facing UX and immediate order handoff. This document does not authorize implementation or launch.

## Editing and priorities

Edit, add, remove or reprioritize anything in this file. Keep the stable CJ IDs for discussion. P0 = essential, P1 = desirable before launch, P2 = optional. Check a box only when the behavior has been verified, even if it already exists. Owner notes are deliberately left editable.

Day 1 (browser CI infrastructure) and Day 2 (security/dependency audits) are deferred, not waived. Individual UX acceptance checks remain part of this plan.

## Baseline and guardrails

Main at drafting: `2b56509b404093679a2aa81e9acf3e173e712941`. The five chapters, AI mask editor, astronomy, physical LED selection, 3D viewer, local drafts, private saved designs and Etsy preparation already exist. Improve rather than rebuild them.

- Current supported checkout configurations: 11 × 14 Two-Tone Walnut and Matte Black. These are not physically approved for production yet.
- All 26 supplier styles remain available to explore. Custom sizes, mats and additional styles are preview-only until verified. No invented quotes or delivery promises.
- Preserve actual astronomy, composition, fit, print bleed, selected star IDs, LED count and registration. Maximum 24 physical LEDs; preserve existing zero-star and manufacturing guards.
- Etsy handles payment; never collect cards on StarKeepsake, bypass checkout guards or make real purchases for testing.
- Keep private editing credentials, customer photos and manufacturing files private. Maintain existing owner authorization.
- Premium, restrained, readable design: prioritize clarity over additional animations or unnecessary options.

---

## A. Entry and design creation

### CJ-01 — Welcome and start (P0)

**Requirement:** A visitor understands what StarKeepsake makes and can begin immediately. A returning visitor can resume instead of starting again.

**Acceptance criteria**
- [ ] Explain the custom photograph and real illuminated stars in concise, nontechnical language.
- [ ] One dominant start/upload action; resume/open saved design is clearly secondary.
- [ ] No trial, debug or simulation actions in the ordinary customer welcome.
- [ ] Concept previews are not presented as photographs of a finished physical prototype.
- [ ] Cancelling upload leaves current work intact.

Owner notes: _._

### CJ-02 — Five-chapter navigation (P0)

**Requirement:** Customers know their current stage, what must be completed and how to move forward or edit prior choices.

- [ ] Chapter indicators and titles accurately reflect progress; no false completion.
- [ ] One clear primary Continue/Next action per stage, with understandable prerequisites.
- [ ] Back/edit preserves completed choices unless an upstream change genuinely invalidates them.
- [ ] Warn before discarding meaningful downstream work; never silently clear unrelated settings.
- [ ] Desktop and phone controls remain readable, accessible and reachable without horizontal overflow.

Owner notes: _._

### CJ-03 — Photo upload and composition (P0)

**Requirement:** Help customers choose a good photograph and understand woven/within-photo versus above-photo composition.

- [ ] Show supported formats/limits and practical quality guidance near upload.
- [ ] Display actual detection status; no fake progress percentages or unexplained endless loading.
- [ ] Detected sky is visible; no-sky or failed detection offers above-photo or manual correction.
- [ ] Replacing the photo during detection cannot apply a stale result to the new photo.
- [ ] Show cropping or contain margins honestly; never stretch the image to fill the frame.

Owner notes: _._

### CJ-04 — Horizon editor simplicity (P1)

**Requirement:** A nontechnical customer can accept or correct the detected sky. Advanced tools remain available without cluttering the main path.

- [ ] Explain mask color, add-to-sky and keep-in-photo actions briefly.
- [ ] Accept AI result, brush corrections, restore original, undo/redo and reset have distinct meanings.
- [ ] Clear Finish/Continue action; warn before discarding unsaved edits.
- [ ] Zoom, pan, fit, brush and mobile controls do not overlap or become inaccessible.
- [ ] Explain print-quality warnings and what to do about them; honor existing blocking rules.
- [ ] Final prepared foreground matches the one used in saved design and export.

Owner notes: _._

### CJ-05 — Meaningful date, time and location (P0)

**Requirement:** Enter the meaningful moment without knowing astronomical terminology.

- [ ] Clear date, local time, time-unknown and location labels with examples.
- [ ] Distinguish similarly named places; show selected location and resolved time zone.
- [ ] Invalid or ambiguous time/date and lookup errors have a correction or retry path.
- [ ] Explain what time-unknown means; do not invent a precise customer time.
- [ ] Changing the moment recalculates the sky; stale requests cannot override newer choices.
- [ ] Review displays the actual selected/resolved moment.

Owner notes: _._

### CJ-06 — Observatory and illuminated stars (P0)

**Requirement:** Customers can orient the sky and understand which stars physically illuminate.

- [ ] Explain sky orientation and show real star field; preserve existing astronomy.
- [ ] Distinguish digital stars in view from selected physical LEDs with concise contextual help.
- [ ] Automatic choices respect existing eligibility, brightness, spacing/clearance and max 24 rules.
- [ ] Manual selection and restore automatic are available and understandable.
- [ ] Selected HIP IDs and count agree across Chapters 04/05, review, saved design and order manifest.
- [ ] If no physical stars are selected, explain how to adjust the view or selection before ordering.
- [ ] Printed stars remain visible but do not masquerade as physical LED apertures.

Owner notes: _._

---

## B. Frame customization and final review

### CJ-07 — Frame collection organization (P0)

**Requirement:** Keep all 26 supplier styles discoverable while prioritizing the two currently supported initial products. Avoid overwhelming shoppers with an undifferentiated wall of options.

- [ ] Prominent 11 × 14 walnut and matte black choices; preview-only status clearly labeled on others.
- [ ] All additional styles remain accessible, e.g. expandable collection grouped by depth/finish.
- [ ] Selected finish, known face width/depth and size restrictions are understandable; unknown specifications remain unknown.
- [ ] Selecting any style updates the same interactive preview.
- [ ] Experimental selections cannot prepare checkout or overwrite the orderable configuration.
- [ ] Return to supported configuration is easy to find and restores original standard choices and fit.
- [ ] Supplier links are secondary reference links, not retail checkout buttons.

Owner notes: _Decide collapsed/expanded default or separate collection tab._

### CJ-08 — Dimensions, fit and mats (P0)

**Requirement:** Customers understand artwork opening versus outside frame dimensions. Explore size and mat options without confusing them with purchasable configurations.

- [ ] Standard artwork dimensions/orientation shown exactly; recommended custom sizes not presented as final.
- [ ] Whole photo, fill, upper/lower crop explain their visual trade-offs; no stretching.
- [ ] Custom sliders and mat options update preview with clearly estimated outside dimensions and known supplier constraints.
- [ ] Mat/fit changes do not silently hide selected LEDs or change finalized trim.
- [ ] Custom preview data cannot overwrite standard saved/order-ready configuration.
- [ ] No unsupported custom checkout or invented quote.

Owner notes: _._

### CJ-09 — Interactive showroom (P1)

**Requirement:** One main premium product preview with natural inspection controls and truthful visual expectations.

- [ ] Day/night switch shows craftsmanship and selected LED glow distinctly.
- [ ] Drag follows mouse; smooth hover-wheel zoom, pinch and keyboard controls work; reset is clear.
- [ ] Zoom is contained in the viewport, never covers controls; page scroll works outside.
- [ ] Front/angled/side/rear views and usable fallback are retained.
- [ ] Additional materials, glazing, brightness and rear hardware are clearly illustrative until samples are verified.
- [ ] Inspecting the frame never changes the actual crop, sky or physical star selection.
- [ ] Product preview matches reviewed photo, orientation, finish, dimensions and LED count.

Owner notes: _._

### CJ-10 — Final design/order review (P0)

**Requirement:** Provide one clear review step or summary panel before preparing an Etsy order. Customer verifies exactly what they intend to buy and can edit relevant choices.

- [ ] Recognizable preview of their actual finalized design and frame, not a placeholder.
- [ ] Summary shows photo/composition, date/time or time-unknown, location, dimensions/orientation, finish, fit, physical LED count and inscription if any.
- [ ] Supported vs preview-only state unmistakable; unsupported choices show a return-to-supported action.
- [ ] Display verified retail price only, or “Price on Etsy”; distinguish supplier costs from retail pricing.
- [ ] Do not promise unconfirmed lead time or delivery dates.
- [ ] Edit links return to relevant stages, preserve other settings and update review on return.
- [ ] Review reflects current design signature; edits invalidate stale checkout readiness.
- [ ] No raw manifests, cost breakdown, drill templates or internal manufacturing jargon in customer review.

Owner notes: _Decide inline Chapter 05 review or separate screen; confirmation checkbox only if helpful._

---

## C. Save, restore and recovery

### CJ-11 — Clear save and purchase states (P0)

**Requirement:** Saving a design is not a purchase. Distinguish local draft, private saved design, prepared unpaid order and completed Etsy purchase.

- [ ] “Save design for later” and “Continue to order” have distinct purposes and success messages.
- [ ] Saved indicator reflects current signature only, not a stale snapshot, failed save or pending request.
- [ ] Repeated clicks while saving cannot create accidental duplicates.
- [ ] Unchanged snapshot can be reused; changes create the appropriate new revision/Design ID under existing immutable snapshot semantics.
- [ ] Saved/prepared unpaid designs never display as paid.
- [ ] No new mandatory account system assumed in this phase.

Owner notes: _._

### CJ-12 — Reopen saved work (P0)

**Requirement:** Resume local work after refresh and reopen a server-saved design using its private link in another tab/browser.

- [ ] Resume prompt and start-over action are distinct; starting over does not accidentally delete work.
- [ ] Restore photo, foreground, moment, orientation/FOV, fit, selection, finish and inscription exactly.
- [ ] Explain which state was restored; no silent fallback to different design.
- [ ] Invalid/expired/unavailable private link has useful recovery guidance without exposing private data.
- [ ] Local storage failure retains valid in-memory work and offers an appropriate next step.
- [ ] Copy private editing link is easy to find with privacy explanation and manual fallback.
- [ ] Public Design ID is not treated as the private editing credential.

Owner notes: _Decide resume placement and whether explicit save reminders are useful._

### CJ-13 — Loading, failure and retry (P0)

**Requirement:** Recover from errors without losing valid completed work.

- [ ] Specific status messages for upload, detection, location, sky generation, saving, rendering and archiving.
- [ ] Errors use plain language and actionable correction/retry, not raw stack traces.
- [ ] Retry keeps valid choices and saved Design ID when render/archive fails.
- [ ] Busy state clears on completion/failure/cancellation; conflicting actions disabled while appropriate.
- [ ] Failed/stale archive cannot unlock checkout; reconcile existing saved ID on retry where supported.
- [ ] Pre-Etsy failure clearly indicates no purchase was completed.

Owner notes: _._

---

## D. Etsy handoff and customer/internal separation

### CJ-14 — Simplified Etsy ordering (P0)

**Requirement:** One primary order action prepares the reviewed design, then guides the customer to the existing trusted Etsy listing. Preserve the current private archive and checkout gates.

- [ ] Preparation requires finished composition, valid physical selection and supported trim/finish.
- [ ] Progress reflects actual save, render and private archive stages.
- [ ] Continue to Etsy appears only when current saved ID, frozen manifest, supported configuration and listing match.
- [ ] Design ID is selectable/copyable; clear feedback and manual fallback.
- [ ] Explain where to paste Design ID in Etsy and select matching finish/size, especially shared listing.
- [ ] Correct trusted HTTPS Etsy listing; no payment capture, auto-cart or transmission of private editing key.
- [ ] Returning from Etsy does not mark purchase paid based solely on navigation.
- [ ] If listing unavailable, preserve saved design and explain what to do next.

Owner notes: _Decide button wording, same/new tab, and order confirmation placement._

### CJ-15 — Remove development tools from retail UI (P0)

**Requirement:** Ordinary customers never see simulation CTAs, development controls or manufacturing instructions.

- [ ] Test-order functionality remains in intended owner/test experience rather than retail Chapter 05.
- [ ] Customer-facing copy uses consistent customer terms, not internal statuses or raw IDs beyond customer-safe Design ID.
- [ ] Private editing links remain intentional customer controls, not exposed debugging data.
- [ ] Existing owner simulations, order tools and manufacturing exports remain functional.
- [ ] Hiding a control does not replace server-side owner authorization; preserve existing boundary. Day 2 audit remains deferred.

Owner notes: _._

### CJ-16 — Review-to-order parity (P0)

**Requirement:** Reviewed configuration survives existing order preparation unchanged. This is the customer handoff boundary, not a rewrite of payment reconciliation or manufacturing.

- [ ] Synthetic photo test for each supported finish; compare review, saved snapshot, frozen manifest and internal simulated order.
- [ ] Design ID, dimensions, finish, inscription, selected HIP IDs, physical count and print registration agree exactly.
- [ ] Print/bleed and draft drill template tied to same snapshot; no preview-only data enters order.
- [ ] Simulated orders clearly unpaid/internal; no real charge, Etsy listing mutation or supplier purchase.
- [ ] Manufacturing hold remains until physical approval.

Owner notes: _._

### CJ-17 — Final UX consistency (P1)

**Requirement:** Premium appearance should support usability rather than compete with it.

- [ ] Consistent headings, spacing, button hierarchy, type sizes, focus and labels across chapters.
- [ ] Remove redundant explanations and unnecessary controls; contextual help for complex choices.
- [ ] Preserve keyboard navigation, accessible labels, visible focus and reduced-motion preference.
- [ ] Desktop and mobile review layouts readable without horizontal overflow.
- [ ] A first-time tester completes an eligible design without owner coaching; resolve major confusion points.

Owner notes: _._

---

## E. Owner decisions — edit these before implementation

| Decision | Proposed default | Your decision |
| --- | --- | --- |
| Review location | Compact dedicated review within Chapter 05 | TBD |
| Frame catalogue | Two supported choices prominent; expandable full collection | TBD |
| Save behavior | Local draft plus explicit private server save | TBD |
| Order flow | Review → prepare → copy Design ID → Etsy | TBD |
| Custom previews | Clearly separated; restore supported choices on return | TBD |
| Pricing | Verified retail price or Price on Etsy | TBD |
| Help | Brief contextual guidance; full FAQ/policies Day 4 | TBD |
| Visual polish | Only where it improves understanding/use | TBD |

## F. Proposed implementation order

1. CJ-10, CJ-11, CJ-14, CJ-15: review, save state, Etsy handoff, remove internal controls from retail.
2. CJ-07, CJ-08, CJ-09: organize catalogue and product preview.
3. CJ-12, CJ-13, CJ-16: resume, recovery, snapshot parity.
4. CJ-01–CJ-06 and CJ-17: streamline earlier chapters and final consistency.

## G. Day 3 exit criteria

- [ ] Ryan approves edited requirements and open decisions.
- [ ] All P0 items accepted; P1 completed or explicitly deferred with reason.
- [ ] Synthetic journey for each supported finish; resume/reopen, unsupported-frame and retry scenarios.
- [ ] Review-to-snapshot-to-unpaid-admin-order parity verified.
- [ ] No unsupported checkout, public simulation CTA, lost design or confusing paid status.
- [ ] Owner reviews changed desktop and phone UI.
- [ ] Record evidence, unresolved items and changes in handoff #58. Day 3 completion is not launch approval.

## Deferred (not cancelled)

Day 1 browser CI infrastructure; Day 2 dependency/security, storage and authorization audit; Day 4 complete FAQ, contact, privacy, shipping, return/cancellation policies and communications; Day 5 paid Etsy reconciliation, duplicate/refund/cancellation handling and controlled commerce rehearsal; supplier quotes, exact profiles, custom-size ordering, physical samples, electrical/thermal/packaging validation; admin fulfillment, inventory/costing and launch rehearsal.

## References

- [Living handoff #58](https://github.com/Ryandeboss/StarKeepsake/issues/58)
- [Launch-readiness audit](https://github.com/Ryandeboss/StarKeepsake/issues/58#issuecomment-7878464526)
- [Customer studio](https://github.com/Ryandeboss/StarKeepsake/blob/main/apps/web/src/pages/ExperiencePage.tsx)
- [Etsy checkout gate](https://github.com/Ryandeboss/StarKeepsake/blob/main/apps/web/src/etsyCheckout.ts)
- [Supplier catalogue limitations](https://github.com/Ryandeboss/StarKeepsake/blob/main/docs/full-supplier-frame-collection.md)

Revision v0.1 — owner-editable draft, no implementation or launch authorization.
