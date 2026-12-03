# Cinematic redesign — phase 7: product showroom

The Chapter 05 primary product preview now has a framed presentation surface, a real lights-on/off control (same existing state), subtle ambient light outside the artwork, a distinct matte-black finish and warmer walnut, and a one-time reveal. The existing subtle pointer tilt is kept for standalone preview; own-room placement remains still. In sample rooms, the already registered photographic scene and artwork reveal together when ready (fade-through loading state, not a crossfade of mismatched plates). Existing closer and glass controls remain. Own-room preview suppresses inspection chrome so the small product fits the wall. Room photographs and all projection math remain unchanged. No new assets, API calls, dependencies, astronomy, saved-design, manufacturing or checkout logic changes.

## Acceptance checks
1. Enter Chapter 05 directly from the Observatory. The product appears in a calm, well-lit display with the selected finish and light toggle. Move the mouse; the standalone frame responds gently, then settles.
2. Switch walnut / matte black; verify material visibly changes, stars and artwork remain identical. Toggle lights in the preview header and confirm the lower lighting control remains synchronized.
3. Choose Sample rooms and switch repeatedly between warm, modern, angled and detail. The new plate and its art appear together after real loading; check no green areas, doubled frame, misalignment or stale scene. Closer and Glass still work.
4. Choose own room and upload a wall image. The frame is compact, not a nested full-size inspector. Click to place, adjust size and position, remove photo, and return to standalone; room image stays local.
5. Review selected LED count, inscription, Save draft and Save design & prepare Etsy order; verify the same two-step Design ID handoff and no pricing/payment changes. No real Etsy purchase or paid AI is required for visual QA.
6. Check phone width and reduced-motion preference. Motion must not obstruct interaction.
