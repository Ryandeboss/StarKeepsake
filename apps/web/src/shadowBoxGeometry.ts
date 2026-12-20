/** Provisional showroom dimensions, in inches from the front face toward
 * the rear. Supplier usable depth is not the measured outside depth.
 * This module is visual-only: never use it to generate maker coordinates. */
export type ShadowBoxConstruction={
  glazingSetbackIn:number; glazingThicknessIn:number; airGapIn:number;
  backingThicknessIn:number; outsideAllowanceIn:number;
}
export const DEFAULT_SHADOW_BOX:ShadowBoxConstruction={
  glazingSetbackIn:.15,glazingThicknessIn:.10,airGapIn:1.15,
  backingThicknessIn:.12,outsideAllowanceIn:.30,
}
const clamp=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n))
export function shadowBoxLayers(usableDepthIn:number,overrides:Partial<ShadowBoxConstruction>={}){
  const c={...DEFAULT_SHADOW_BOX,...overrides}
  const usable=Number.isFinite(usableDepthIn)?clamp(usableDepthIn,.875,8):2.5
  const outerDepth=usable+clamp(c.outsideAllowanceIn,.15,.6)
  const glazingFront=clamp(c.glazingSetbackIn,.06,.25)
  const glazingThickness=clamp(c.glazingThicknessIn,.06,.16)
  const glazingBack=glazingFront+glazingThickness
  const sintraThickness=3/25.4
  const backingThickness=clamp(c.backingThicknessIn,.08,.2)
  // Reserve a rear space even on the shallowest provisional frame.
  const maxGap=Math.max(.18,outerDepth-glazingBack-sintraThickness-backingThickness-.35)
  const airGap=clamp(c.airGapIn,.18,maxGap)
  const printFront=glazingBack+airGap
  const sintraBack=printFront+sintraThickness
  const rearInner=outerDepth-backingThickness
  return {outerDepth,glazingFront,glazingBack,glazingThickness,airGap,
    printFront,sintraBack,sintraThickness,rearInner,backingThickness,
    electronicsCavity:rearInner-sintraBack}
}
