import {handFor,validPianoNotes,type PianoNote} from './piano-model';
// Uncompressed score-partwise. Timing is accumulated in quarter-note beats before
// applying the shared score tempo map. Ties merge only identical voice/staff/pitch.
export function readPianoXml(text:string):PianoNote[]{
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='score-partwise')throw Error('需要未压缩的 score-partwise MusicXML');
 const val=(e:Element,s:string,f=0)=>Number(e.querySelector(s)?.textContent??f),raw:PianoNote[]=[],tempo=[{beat:0,bpm:120}];
 const semis:Record<string,number>={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
 for(const part of Array.from(doc.querySelectorAll('score-partwise > part'))){
  let at=0,div=1,last=0,transpose=0;const ties=new Map<string,PianoNote>();
  for(const measure of Array.from(part.children)){
   if(measure.localName!=='measure')continue;const start=at;let end=at;
   for(const el of Array.from(measure.children)){
    const tag=el.localName;
    if(tag==='attributes'){div=val(el,'divisions',div);if(!Number.isFinite(div)||div<=0)throw Error('无效 MusicXML divisions');if(el.querySelector('transpose'))transpose=val(el,'transpose > chromatic')+12*val(el,'transpose > octave-change');continue;}
    if(tag==='direction'||tag==='sound'){const bpm=Number((tag==='sound'?el:el.querySelector('sound'))?.getAttribute('tempo'));if(bpm>0&&Number.isFinite(bpm))tempo.push({beat:Math.max(0,at+val(el,'offset')/div),bpm});continue;}
    const duration=val(el,'duration')/div;if(!Number.isFinite(duration)||duration<0)throw Error('无效 MusicXML 时值');
    if(tag==='backup'){at=Math.max(start,at-duration);continue;}if(tag==='forward'){at+=duration;end=Math.max(end,at);continue;}
    if(tag!=='note'||el.querySelector('grace'))continue;
    const chord=!!el.querySelector('chord'),onset=chord?last:at;if(!chord){last=at;at+=duration;}end=Math.max(end,at,onset+duration);
    const pitch=el.querySelector('pitch');if(!pitch||duration<=0)continue;
    const step=pitch.querySelector('step')?.textContent??'',midi=(val(pitch,'octave',4)+1)*12+(semis[step]??NaN)+val(pitch,'alter')+transpose,staff=val(el,'staff');
    const key=staff+':'+(el.querySelector('voice')?.textContent??'1')+':'+midi;
    const tieStart=!!el.querySelector('tie[type="start"],tied[type="start"]'),tieStop=!!el.querySelector('tie[type="stop"],tied[type="stop"]');
    const old=tieStop?ties.get(key):undefined;
    if(old&&Math.abs(old.at+old.duration-onset)<1e-5){old.duration=onset+duration-old.at;if(!tieStart)ties.delete(key);continue;}
    const dynamics=Number(el.querySelector('sound')?.getAttribute('dynamics')??72);
    const note:PianoNote={midi,at:onset,duration,velocity:Number.isFinite(dynamics)&&dynamics>0?Math.min(1,dynamics/100):.72,hand:staff===2?'left':staff===1?'right':handFor(midi)};raw.push(note);if(tieStart)ties.set(key,note);
    if(raw.length>10000)throw Error('乐谱超过 10000 音符');
   }at=end;
  }
 }
 tempo.sort((a,b)=>a.beat-b.beat);
 const seconds=(beat:number)=>{let t=0,last=0,bpm=120;for(const p of tempo){if(p.beat>beat)break;t+=(p.beat-last)*60/bpm;last=p.beat;bpm=p.bpm;}return t+(beat-last)*60/bpm;};
 return validPianoNotes(raw.map(n=>({...n,at:seconds(n.at),duration:seconds(n.at+n.duration)-seconds(n.at)})));
}
