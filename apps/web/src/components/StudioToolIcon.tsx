import type { ReactNode } from 'react'

type IconName='aperture'|'check'|'chapters'|'close'|'hand'|'minus'|'plus'|'fit'|'sparkles'|'person'|'shield'|'brush'|'eraser'|'wand'|'lasso'|'size'|'horizon'|'reflection'|'undo'|'redo'|'more'|'back'|'next'|'info'

// Original, lightweight 24px line icons. Labels remain real text and the
// icons are decorative, never a replacement for a control's accessible name.
const shapes:Record<IconName,ReactNode>={
  aperture:<><circle cx="12" cy="12" r="9"/><path d="m14 3 4 7-4 7H6m14 0h-8L8 10l4-7M4 7l4 7-4 7"/></>,
  check:<path d="m5 12 4 4L19 6"/>,
  chapters:<><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
  close:<path d="m6 6 12 12M18 6 6 18"/>,
  hand:<path d="M8 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7c0 4-2 6-6 6h-2c-2 0-3-1-5-3l-3-4c-1-2 1-3 3-2l1 1Z"/>,
  minus:<path d="M5 12h14"/>,
  plus:<path d="M5 12h14M12 5v14"/>,
  fit:<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>,
  sparkles:<><path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3ZM20 2v4m-2-2h4"/></>,
  person:<><circle cx="12" cy="7" r="3"/><path d="M6 20v-3a6 6 0 0 1 12 0v3M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4"/></>,
  shield:<><path d="m12 3 8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6l8-3Z"/><path d="m8 12 3 3 5-6"/></>,
  brush:<><path d="m10 13 8-9a2 2 0 0 1 3 3l-9 8-2-2Z"/><path d="M12 15c1 4-2 6-9 6 2-2 0-6 4-7 2-1 4 0 5 1Z"/></>,
  eraser:<><path d="m4 13 9-9a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-9 9H8l-4-4a2 2 0 0 1 0-3Z"/><path d="m9 8 8 8M11 20h10"/></>,
  wand:<><path d="m4 20 13-13 3 3L7 23M13 11l3 3M6 3v4M4 5h4M19 2v4m-2-2h4M3 12h4m-2-2v4"/></>,
  lasso:<><path d="M8 18c-4-1-6-4-5-8 1-5 8-8 14-6 6 2 6 9 2 12-3 3-10 2-12-1-1-3 3-4 5-1s-1 7-4 7"/><path d="m8 21-4-1"/></>,
  size:<><circle cx="12" cy="12" r="8" strokeDasharray="2 3"/><circle cx="12" cy="12" r="3"/></>,
  horizon:<><path d="M3 16h18M6 16a6 6 0 0 1 12 0M12 3v3M4 7l2 2m14-2-2 2M5 20h14"/></>,
  reflection:<><path d="M3 11h18M5 8l7-5 7 5M5 15l7 5 7-5M3 14h18"/></>,
  undo:<><path d="M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3"/></>,
  redo:<><path d="m15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10h3"/></>,
  more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  back:<path d="m11 5-7 7 7 7M4 12h16"/>,
  next:<path d="m13 5 7 7-7 7M4 12h16"/>,
  info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/></>,
}
export function StudioToolIcon({name}:{name:IconName}){
  return <svg className="studio-tool-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[name]}</svg>
}
