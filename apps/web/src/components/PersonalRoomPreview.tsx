import { useEffect,useState } from 'react'
import type { ReactNode } from 'react'
import { HomeShowroom } from './HomeShowroom'
import type { RoomScene } from './HomeShowroomOptions'

export function PersonalRoomPreview({mode,room,studioRoom,imageAspect,lightsOn,children}:{mode:'none'|'own'|'sample'|'flat';room:RoomScene;studioRoom:RoomScene;imageAspect:number;lightsOn:boolean;children:ReactNode}){
  const [photo,setPhoto]=useState<File|null>(null)
  const [url,setUrl]=useState('')
  const [error,setError]=useState('')
  const [position,setPosition]=useState({x:50,y:40})
  const [width,setWidth]=useState(25)
  useEffect(()=>{
    if(!photo)return
    const next=URL.createObjectURL(photo)
    let active=true
    queueMicrotask(()=>{if(active)setUrl(next)})
    return ()=>{active=false;URL.revokeObjectURL(next)}
  },[photo])
  if(mode==='none'||mode==='sample')return <HomeShowroom room={mode==='none'?studioRoom:room} imageAspect={imageAspect} lightsOn={lightsOn}>{children}</HomeShowroom>
  return <div className="at-personal-room">
    {mode==='own'&&<div className="at-personal-room-controls">
      <strong>See it in your room</strong>
      <label>Upload a photo of your wall<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>{
        const file=event.target.files?.[0]
        if(!file)return
        if(file.size>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){
          setError('Choose a JPG, PNG or WebP image up to 10 MB.');return
        }
        setUrl('');setPhoto(file);setPosition({x:50,y:40});setError('')
      }}/></label>
      {error&&<p role="alert">{error}</p>}
      {url&&<><small>Click the wall to place your frame, or adjust its position and size below.</small>
        <label>Frame size<input type="range" min="10" max="55" value={width} onChange={e=>setWidth(Number(e.target.value))}/></label>
        <label>Horizontal position<input type="range" min="10" max="90" value={position.x} onChange={e=>setPosition(p=>({...p,x:Number(e.target.value)}))}/></label>
        <label>Vertical position<input type="range" min="10" max="90" value={position.y} onChange={e=>setPosition(p=>({...p,y:Number(e.target.value)}))}/></label>
        <button type="button" className="at-outline" onClick={()=>{setPhoto(null);setUrl('')}}>Remove room photo</button></>}
      <small>Private, local mockup only. No room photo is uploaded or stored with your order.</small>
    </div>}
    {mode==='own'&&url?<div className="at-personal-room-scene" onClick={event=>{
      const r=event.currentTarget.getBoundingClientRect()
      setPosition({x:Math.max(10,Math.min(90,(event.clientX-r.left)/r.width*100)),y:Math.max(10,Math.min(90,(event.clientY-r.top)/r.height*100))})
    }}>
      <img src={url} alt="Your room" onError={()=>{setError('Could not open this room photo.');setPhoto(null);setUrl('')}}/>
      <div className="at-personal-room-frame" style={{left:position.x+'%',top:position.y+'%',width:width+'%'}}>{children}</div>
    </div>:<div className="at-standalone-keepsake">{children}</div>}
  </div>
}
