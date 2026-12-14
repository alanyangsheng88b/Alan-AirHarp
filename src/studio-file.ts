import {sanitizeProject} from './sound-design-model.ts';

const record=(item:unknown):item is Record<string,unknown>=>!!item&&typeof item==='object'&&!Array.isArray(item);

/** A full V16 project is a wrapper, not a loose synth preset. Resolve every
 * fallible sound conversion before the host starts replacing the arrangement. */
export function prepareStudioFile(raw:unknown){
 if(!record(raw)||raw.version!==16||!record(raw.sound)||!record(raw.external)||
    !record(raw.fx)||typeof raw.volume!=='number'||!Number.isFinite(raw.volume))throw Error('无效 V1.16 完整工程');
 const fx:Record<string,number>=Object.create(null);
 for(const [id,value] of Object.entries(raw.fx))if(typeof value==='number'&&Number.isFinite(value))fx[id]=value;
 return {external:raw.external,sound:sanitizeProject(raw.sound),fx,volume:raw.volume,
  preset:typeof raw.preset==='string'?raw.preset:'',zones:raw.zones===true,
  locked:raw.locked===true,autoPlay:raw.autoPlay===true};
}

/** File.text cannot be aborted. A superseded read must neither commit nor
 * replace the status of a later selection, even if it resolves in error. */
export class LatestProjectRead{
 private revision=0;
 cancel(){this.revision++;}
 async read(file:Pick<File,'text'>,apply:(value:unknown)=>void,fail:(reason:unknown)=>void){
  const revision=++this.revision;
  try{
   const text=await file.text();
   if(revision===this.revision)apply(JSON.parse(text));
  }catch(error){if(revision===this.revision)fail(error);}
 }
}
