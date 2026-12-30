import type {RefObject} from 'react'
import {SUPPORT_EMAIL,shopPolicies,privacyTopics} from '../customerPolicy'
import './CustomerHelp.css'

const questions=[
  ['What photograph works best?','Choose a sharp, original JPG, PNG or WebP up to 10 MB. A photo with visible sky works well for the woven layout. If there is no sky, you can place the night sky above the photograph instead.'],
  ['What if I do not know the exact time?','Enter the date and location, then choose Time unknown. The studio uses a representative sky for that date rather than claiming a precise time you do not know.'],
  ['Will all the stars light up?','Up to 24 selected stars can be illuminated. Other stars are printed. The studio considers the visible sky and safe spacing; you can review or change eligible lights.'],
  ['Which frames can I choose?','The standard artwork opening is 11 × 14 inches in Two-tone Walnut or Matte Black. Other finishes, custom dimensions and mats are for exploration only. The interactive visualization is illustrative; final materials and brightness may differ.'],
  ['How do I keep or reopen my design?','Save your design for later and copy the complete private editing link. You can open it from the studio welcome screen or paste it into a browser. Keep the link private; anyone with it can reopen the photograph. A Design ID alone is not an editing link.'],
  ['How does ordering work?','Review your design, prepare the order, and copy its Design ID. When checkout is available, continue to Etsy and enter that ID in the listing personalization field. Your frame and photo are already saved; do not choose them again on Etsy. If you paid using the wrong ID, contact us through Etsy Messages with your order number and correct Design ID. Saving or preparing a design does not mean a purchase has been made.'],
  ['Where can I find delivery information or get help with an order?','Check the actual Etsy listing and checkout for available prices, delivery estimates and shop policies. For an Etsy purchase, contact the shop through Etsy Messages with your order number and Design ID. Do not send your private editing link in public.'],
] as const

export function CustomerHelp({dialogRef}:{dialogRef:RefObject<HTMLDialogElement|null>}){
  return <dialog ref={dialogRef} className="sk-help-dialog" aria-labelledby="sk-help-title">
    <header className="sk-help-header"><div><span>STARKEEPSAKE / CUSTOMER HELP</span><h2 id="sk-help-title">A little guidance.</h2></div>
      <button type="button" aria-label="Close customer help" onClick={()=>dialogRef.current?.close()}>×</button>
    </header>
    <p>Your current design stays open while you read these answers.</p>
    <div className="sk-help-questions">{questions.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
    <section className="sk-help-contact" aria-label="Customer support">
      <h3>Contact StarKeepsake</h3>
      <a href={'mailto:'+SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a>
      <p>We aim to respond within two business days. For an Etsy purchase, use Etsy Messages with your order number and Design ID. Keep private editing links private.</p>
    </section>
    <div className="sk-help-questions sk-help-policies">
      <details><summary>Shop policies</summary>{shopPolicies.map(([title,body])=><section key={title}><h3>{title}</h3><p>{body}</p></section>)}</details>
      <details><summary>Privacy and data retention</summary>{privacyTopics.map(([title,body])=><section key={title}><h3>{title}</h3><p>{body}</p></section>)}</details>
    </div>
    <button type="button" className="sk-help-return" onClick={()=>dialogRef.current?.close()}>Return to your design</button>
  </dialog>
}
