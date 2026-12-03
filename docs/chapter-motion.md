# Cinematic overhaul — phase 3: chapter motion

The chapter bar now has a thin champagne progress rail based on the **actual** active chapter, animated active/completed step states, and responsive layout. It is not a measure of AI or order progress. Existing clickable chapter navigation, prerequisite guards, detection/astronomy cancellation, and saved state are unchanged.

Incoming chapter copy rises or settles gently depending on direction. Panels fade in without shifting the sky canvas or form layout; the full-screen photo editor retains its image-first layout. A restrained FLIP-style transition matches the existing photo panels when moving directly between Horizon and Moment, only with the same image and visible source/destination. The live astronomical canvas and modal are deliberately excluded from shared-photo transforms. Other chapters use short copy/panel reveals. No outgoing duplicate DOM, timers gating navigation, new npm dependencies or animation API calls to servers.

On stage changes, scroll resets immediately before paint and stable chapter headings receive keyboard focus without scrolling. Loading screens keep their existing live progress; the photo editor retains focus management. Reduced-motion preferences disable the motion; browser Web Animations support is optional.

## Visual acceptance

1. On a clean slate, click an unavailable chapter: the actual chapter indicator remains on Photograph and the original prerequisite notice appears.
2. Upload a photo: the rail advances when horizon detection finishes, without a fake delay; observe the headline and panel reveal.
3. Select a sky above the photo and continue to Moment. The same photo panel should settle gently into its new position; use Change sky placement to see the reverse. If offscreen, reduced motion is enabled, or the image changed, the panel just fades in.
4. Enter date, time and location; reveal the sky; move to Keepsake; use chapter navigation back and forth. State should be retained as before. Check the rail moves backwards and forwards, never jumps ahead of the actual unlocked chapter.
5. Enter the full-screen polishing editor: canvas stays stable, tools and undo/redo remain immediate. Confirm all four guided phases still work.
6. Resize to phone width, use keyboard Tab and reduced-motion preference. No overlapping step controls, blocked clicks, artificial waits or horizontal scroll. Verify the owner dashboard is unchanged.
