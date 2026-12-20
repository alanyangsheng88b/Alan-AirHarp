import {unifiedDraft,type TrackFx,type UnifiedCable,type UnifiedPort} from './track-fx-model.ts';
type Entry={baseline:string;edges:UnifiedCable[]};
const copy=(edges:readonly UnifiedCable[])=>edges.map(e=>({...e}));
/** Session-only drafts; never enter the audio graph or serialized project before Apply. */
export class UnifiedDraftStore{
 private entries=new Map<string,Entry>();
 private baseline(p:TrackFx){return JSON.stringify([unifiedDraft(p),p.order,p.enabled,(p.inserts??[]).map(i=>i.id)]);}
 read(key:string,p:TrackFx,ports:ReadonlySet<UnifiedPort>){const item=this.entries.get(key);if(!item)return null;let valid=false;try{valid=item.baseline===this.baseline(p)&&item.edges.every(e=>ports.has(e.from)&&ports.has(e.to));}catch{}if(!valid){this.entries.delete(key);return null;}return copy(item.edges);}
 write(key:string,p:TrackFx,edges:readonly UnifiedCable[]){let baseline:string;try{baseline=this.baseline(p);}catch{return;}if(JSON.stringify(edges)===JSON.stringify(unifiedDraft(p))){this.entries.delete(key);return;}this.entries.set(key,{baseline,edges:copy(edges)});}
 clear(key?:string){if(key===undefined){this.entries.clear();return;}this.entries.delete(key);}
 clearTrack(track:number){for(const key of this.entries.keys())if(key.startsWith(track+':'))this.entries.delete(key);}
}
