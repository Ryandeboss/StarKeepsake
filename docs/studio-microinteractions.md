# Cinematic overhaul — phase 5: buttons and micro-interactions

Customer UI only. Shared StudioInteractions.css applies short, consistent timing to real controls, hover effects on precise pointers only, immediate press feedback, actual aria-pressed selection rings/checks, focus feedback, and busy/copy/saved states. Existing CTA handlers, disabled guards, native disclosure behavior, help text and processing state remain authoritative. Native details use intrinsic-size animation where supported, otherwise an opening fade. Editor controls remain stationary, with color feedback and native tool titles. Reduced motion removes new motion. No animation package, fake progress or changes to the artwork, owner tools, payment or astronomy.

## Verify
1. Hover and press primary/secondary buttons on chapters 01–05; no delayed click, text shift, or runaway glow.
2. Chapter 02: composition selection gets a gold check and border; switching selects only one. Chapter 05: frame check follows the actual chosen finish. Room/lighting options retain original behavior.
3. Chapter 04: open and close Photo framing, Light & atmosphere and Change original details. Check keyboard Enter/Space and rapid toggling. Older browsers may just fade open.
4. Open star-count help by hover or click (when applicable), dismiss with Escape or outside click; check no clipping on mobile.
5. In the polishing studio, switch brush/erase/outline and hover for title hints. Tool controls and canvas should stay still; undo/redo and next remain immediate.
6. Save a draft and prepare an Etsy order only as a test; busy controls are disabled with honest status, saved/copy confirmation follows actual success. Do not pay merely for QA.
7. Test touch, keyboard focus, reduced-motion settings; no new movement under reduced motion. Owner UI unchanged.
