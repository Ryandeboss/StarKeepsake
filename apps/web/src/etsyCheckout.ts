import type { OrderManifest } from './orderManifest'
import {isSellableFrame} from './frameCatalog.ts'

// Etsy is the seller-of-record checkout. StarKeepsake never receives payment
// information, opens carts automatically, or exposes the design access key.
export type PhysicalFinish='walnut'|'ebony'
export type EtsyListingConfig={
  walnut?:string|null
  ebony?:string|null
  shared?:string|null
}
export type EtsyListingChoice={
  url:string
  source:'finish'|'shared'
  requiresFinishSelection:false
  finish:PhysicalFinish
}
const ID=/^SK-[0-9A-F]{16}$/
export function isSavedDesignId(value:string):boolean{return ID.test(value)}
export function trustedEtsyListing(url:string|undefined|null):string|null{
  if(!url||url.trim().length>500)return null
  try {
    const parsed=new URL(url.trim())
    if(parsed.protocol!=='https:' || !['www.etsy.com','etsy.com'].includes(parsed.hostname)||
       parsed.username||parsed.password||parsed.port||parsed.search||parsed.hash)return null
    // Only an actual product listing, not an Etsy shop root or ambiguous search.
    if(!/^\/listing\/[1-9][0-9]{0,19}(?:\/[a-zA-Z0-9_-]+)?\/?$/.test(parsed.pathname))return null
    return 'https://www.etsy.com'+parsed.pathname.replace(/\/$/,'')
  }catch{return null}
}
export function etsyListingForFinish(
  finish:string,settings:EtsyListingConfig
):EtsyListingChoice|null{
  if(finish!=='walnut'&&finish!=='ebony')return null
  // Shared Design-ID-only listing takes precedence over older finish-specific links.
  const shared=trustedEtsyListing(settings.shared)
  if(shared)return {url:shared,source:'shared',requiresFinishSelection:false,finish}
  const direct=trustedEtsyListing(settings[finish])
  return direct?{url:direct,source:'finish',requiresFinishSelection:false,finish}:null
}
export function canContinueToEtsy(input:{
  designSaved:boolean
  savedDesignId:string|null|undefined
  manifest:OrderManifest|null
  listing:EtsyListingChoice|null
}):boolean{
  const {designSaved,savedDesignId,manifest,listing}=input
  if(!designSaved||!savedDesignId||!isSavedDesignId(savedDesignId)||
    !manifest||!listing)return false
  const trim=manifest.design.physicalArtwork
  if(!trim||!isSellableFrame(trim.widthMm,trim.heightMm,manifest.preferences.finish))return false
  return manifest.reference===savedDesignId &&
    manifest.preferences.finish===listing.finish &&
    Boolean(listing.url) && manifest.status==='UNPAID_PREVIEW'
}

