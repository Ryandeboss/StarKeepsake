import type { WorkshopDetectionPhase } from '../skyBlend'

const steps: ReadonlyArray<{id:WorkshopDetectionPhase;label:string;detail:string}>= [
  {id:'preparing',label:'Prepare',detail:'Preparing your photograph for analysis.'},
  {id:'model',label:'AI model',detail:'Getting the sky recognition model ready.'},
  {id:'detecting',label:'Find the sky',detail:'Identifying open sky and the horizon in your photograph.'},
  {id:'finishing',label:'Preview',detail:'Refining the detected area and checking its lighting.'},
]

/** A visual scan, not a claim that the detector processes individual scan lines.
 * Phase labels follow the real asynchronous detector, without timers or percentages. */
export function CinematicSkyScanner({photoUrl,phase}:{photoUrl:string;phase:WorkshopDetectionPhase}){
  const index=steps.findIndex(step=>step.id===phase)
  return <div className="at-sky-scanner" data-phase={phase}>
    <div className="at-scanner-intro">
      <span className="at-kicker">CHAPTER 01 / PHOTOGRAPH ANALYSIS</span>
      <h2 aria-label="Detecting the horizon">Detecting the <em>horizon.</em></h2>
      <p>Finding where your photograph meets the sky.</p>
    </div>
    <div className="at-scanner-stage">
      {photoUrl?<div className="at-scanner-image">
        <img src={photoUrl} alt="Your photograph being analyzed" draggable={false}/>
        <div className="at-scanner-visual" aria-hidden="true">
          <div className="at-scanner-grid"/>
          <div className="at-scanner-beam"/>
          <i className="at-scanner-corner at-scanner-tl"/><i className="at-scanner-corner at-scanner-tr"/>
          <i className="at-scanner-corner at-scanner-bl"/><i className="at-scanner-corner at-scanner-br"/>
        </div>
      </div>:<div className="at-scanner-fallback" aria-hidden="true">✧</div>}
    </div>
    <div className="at-scanner-progress">
      <ol className="at-scanner-steps" aria-label="Photo analysis steps">
        {steps.map((step,i)=><li key={step.id} data-complete={i<index?'true':undefined}
          aria-current={i===index?'step':undefined}>
          <span aria-hidden="true">{i<index?'✓':String(i+1).padStart(2,'0')}</span>
          <strong>{step.label}</strong>
        </li>)}
      </ol>
      <p className="at-scanner-status" role="status" aria-live="polite">{steps[index]?.detail}</p>
      <div className="at-scanner-track" role="progressbar" aria-label="Analyzing photograph">
        <span aria-hidden="true"/>
      </div>
      <small>AI analysis runs on your device. The scanning light is a visual effect; your real detected sky will appear next.</small>
    </div>
  </div>
}
