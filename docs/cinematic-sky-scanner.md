# Cinematic redesign — Phase 8: photographic sky analysis

When the existing local DeepLab sky detector runs, the current photograph is displayed in a bounded, uncropped scanning surface. A decorative cyan beam, subtle grid, and corner marks indicate activity, not actual row-by-row inference. The four displayed statuses follow the actual image preparation, model readiness, segmentation and mask preparation. Analysis progress is indeterminate: no percentage, timer-driven fake stages or minimum delay. Once the real result is available, the app immediately navigates to the existing composition choice. A positive detected mask is progressively revealed over the original using the detector's existing cyan overlay; no fabricated regions or changes to alpha, mask thresholds, placement recommendations or photo processing. No-sky and detector-error flows retain existing manual/above-photo options. The replacement/drop controls and stale-result version guards remain. The astronomy loading screen retains its previous behavior. No new dependencies, backend or paid AI calls.

## Acceptance
1. Upload a photograph with sky. Observe the photo, moving scan line and stage labels while analysis runs. The first uncached model load can take longer than a repeat. Very fast results may skip visible intermediate labels rather than artificially delaying the user.
2. After completion, look for real blue sky reveal on the composition page; trees and foreground should be unchanged from previous detector output. Toggle Show detected sky; the original is restored immediately.
3. Choose woven sky, enter photo polishing and verify the same actual prepainted mask, brush and erase; the scan does not change the editor.
4. Try an indoor/no-sky photo; no false blue reveal or positive detection claim, recommended above-photo remains. If detector fails, manual options remain.
5. During processing replace/drop another photograph; the old result must not navigate or update the new scan.
6. Check portrait and landscape photos and mobile, including reduced-motion preference. No automatic paid AI or image upload is introduced.
