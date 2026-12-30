// Owner-facing recovery instructions; no automatic matching or payment actions.
export const SHARED_ETSY_LISTING_ID=4615287450
export function designReviewReason(state:string,quantity:number,listingId:number|null,jobStatus?:string){
  if(listingId!==SHARED_ETSY_LISTING_ID)return 'Different or unverified Etsy listing'
  if(quantity!==1)return 'Quantity needs review — one Design ID per keepsake'
  if(jobStatus==='hold')return 'Production job on hold'
  switch(state){
    case 'missing':return 'Design ID missing'
    case 'invalid':return 'Design ID invalid'
    case 'ambiguous':return 'Multiple Design IDs — confirm the intended design'
    case 'design_not_found':return 'Design ID not found or expired'
    case 'payment_review':return 'Payment or refund review'
    case 'multiple_units_review':return 'Quantity needs review'
    default:return 'Verify production job and saved design'
  }
}
export function designRecoveryMessage(receiptId:number){
  if(!Number.isSafeInteger(receiptId)||receiptId<1)throw Error('Invalid Etsy receipt')
  return 'Hi, thank you for ordering a StarKeepsake! We need to confirm the design for Etsy order #'+receiptId+'. Please open your saved design and send the correct 19-character StarKeepsake Design ID here through Etsy Messages. If you have not created a design yet, visit https://starkeepsake.vercel.app and prepare your keepsake first. Open the correct saved design, prepare the order if needed, expand Already paid on Etsy? Correct a Design ID, enter this Etsy order number and send the confirmation code in this conversation. Do not pay again or share your private editing link. Your order is on hold until we confirm the design. Thank you, Ryan — StarKeepsake'
}
export function needsOrderAttention(state:string){
  return ['Review design','Refund review','Not paid','On hold'].includes(state)
}
