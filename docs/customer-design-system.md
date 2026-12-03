# Customer design system — cinematic overhaul, phase 1

This change is a visual foundation, not a workflow redesign. `apps/web/src/pages/StudioDesignSystem.css` is loaded after the public experience CSS and scopes its tokens to `.at-shell` and `.sky-mask-guided` (the body portal). The owner production studio retains its separate styling.

## Foundation

- Editorial type: Cormorant Garamond, medium/semibold and italic; Georgia fallback. Use for large story headings and select editorial labels.
- Interface type: Manrope, regular through bold; DM Sans/system fallback. Use for navigation, actions, forms, editor instructions and controls.
- Colors: midnight #080f19, surface #152532, lower surface #101c28, raised surface #1c303d, ivory #f4f0e7, muted #aebcc7, champagne #dcc199, light champagne #f2dec0. Sky overlay remains #65d5ff; warnings and success retain their semantic colors.
- Spacing: 4/8/12/16/24/32/48 px. Control radius 10px, panel radius 16px. Larger panels have subtle depth; primary buttons share the champagne treatment; secondary controls use dark surfaces.
- Fonts use the existing Google Fonts import with swap and system fallbacks; no image or customer data sent by the styling layer. No npm package additions.
- Existing layouts, safe navigation, astronomy, mask math, print exports, and payment guards are intentionally unchanged. Keep cinematic animation, hero product art, detection scan, star reveal and showroom upgrades for later phases.

## Acceptance checklist

1. Fresh browser: Upload your photograph is still first and only initial path. Serif hero heading and italic gold phrase; Manrope labels, navy backdrop, consistent CTA.
2. Desktop navigation: centered chapter sequence, no overlap at 1080–1440px; mobile labels remain readable and compact. Tab through buttons and confirm visible focus.
3. Upload a photograph: Chapter 02 composition cards have unified dark surfaces, legible descriptions, champagne selection. Switch placement; correct next action remains available.
4. Polish: large photo still fits without scrolling past controls. Centered instructions, matching tool colors and primary Next; blue sky and green protection colors remain distinguishable. All four phases, Back, Next, Undo, and Fit work.
5. Chapter 03: date/time/location labels readable; select location and reveal the sky. Chapter 04: orientation controls and preview stay accessible. No changes to computed sky.
6. Chapter 05: finish and room choices, LED count and purchase action are visually consistent; save and reopen test design if desired. Do not place a real order just for visual QA.
7. Check 390px phone width and 1280px desktop width. No clipped actions or horizontal page scrolling, and no dark styling on /admin/production.
8. If external fonts are blocked, fallback fonts still render. Browser QA remains required; structural tests guard scope and canvas geometry but do not certify visual quality.
