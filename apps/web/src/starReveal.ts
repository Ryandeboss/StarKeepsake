/** Apparent magnitude is inverse brightness: smaller values are brighter.
 * Delays affect presentation only, never which stars are visible or selected.
 * Range: 0–1100 ms, plus a 650 ms fade. Equal magnitudes appear together.
 */
export function starRevealDelay(magnitude:number):number{
  if(!Number.isFinite(magnitude))return 1100
  return Math.round(Math.max(0,Math.min(1,(magnitude+1.5)/8))*1100)
}
