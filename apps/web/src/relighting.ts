// Proposed offer only: not a charge, entitlement or Etsy price.
export const RELIGHT_OFFER={proposedPriceCents:299,currency:'USD',renders:1,customerAvailable:false} as const
export const RELIGHT_STYLES=[
  {id:'blue_hour',label:'Blue hour',description:'Soft blue twilight with visible foreground detail.'},
  {id:'moonlight',label:'Moonlight',description:'Cool, gentle moonlit atmosphere.'},
  {id:'midnight',label:'Midnight',description:'Deep nighttime lighting and muted reflections.'},
] as const
export type RelightStyle=typeof RELIGHT_STYLES[number]['id']
export const relightPrice=()=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(RELIGHT_OFFER.proposedPriceCents/100)
