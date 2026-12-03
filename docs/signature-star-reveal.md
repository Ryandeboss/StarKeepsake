# Cinematic design overhaul — phase 4: signature star reveal

After a successful astronomy calculation, Chapter 04 briefly reveals the actual visible catalogue stars by apparent magnitude (lower magnitude first), followed by subtle atmospheric brightening. Existing projection, mask filtering, physical LED selection, hover information, star links and artwork exports are unchanged. No decorative stars or invented constellation lines are added. The reveal runs for under two seconds and is not required to continue. Skip, replay, drag, keyboard interaction and perspective controls are supported. Returning to a saved sky does not automatically reveal it again; replay is available. Reduced motion disables the reveal. Chapter 05 and owner tools never use it.

## Verify
1. Set a date, time and location and select Reveal your night. Once the real astronomy calculation finishes, the sky opens, brighter stars emerge first, then dimmer stars and gentle atmospheric light.
2. Click Skip reveal or drag the sky during the reveal. The full sky appears immediately and controls remain usable.
3. Select Replay star reveal. Existing stars appear in the same positions; no recomputation or API call. The final count and physical LED selection do not change.
4. Test both above-photo and woven-photo layouts. Stars remain within existing sky area; foreground stays stationary.
5. Visit Chapter 05 and return to 04: no automatic replay. Saved design reopen does not generate a new reveal.
6. Test reduced motion and a narrow screen. Full sky appears without animation for reduced motion; no checkout or final file effects.
