import {macroGridBeat,macroValueAt,MACRO_BEAT_STEP,sanitizeMacroKeys,type FxMacro,type MacroKey} from './track-fx-model.ts';
/** Touch writes only during the gesture. Beat coordinates follow the live transport. */
export class MacroTouch {
 private samples:MacroKey[]=[];
 private source:FxMacro;
 constructor(source:FxMacro){this.source=source;}
 sample(beat:number,value:number){
  if(!Number.isFinite(beat)||beat<0||beat>2048||!Number.isFinite(value))throw Error('录制位置或数值无效');
  const q=macroGridBeat(beat),v=Math.max(0,Math.min(1,value)),last=this.samples.at(-1);
  if(last&&q<last.beat)throw Error('播放位置回退，请重新开始录制');
  if(last?.beat===q){last.value=v;return;}
  // Preserve the last held value before a changed point.
  if(this.samples.length>=2&&last&&last.value===v&&this.samples.at(-2)!.value===v){last.beat=q;return;}
  if(this.samples.length>=128)throw Error('录制超过 128 个点，请缩短本次手势');
  this.samples.push({beat:q,value:v,curve:'linear'});
 }
 get active(){return this.samples.length>0;}
 keys():MacroKey[]{
  if(!this.samples.length)return sanitizeMacroKeys(this.source.automation??[]);
  const a=this.samples[0].beat,b=this.samples.at(-1)!.beat,old=this.source.automation??[];
  const before=a-MACRO_BEAT_STEP,after=b+MACRO_BEAT_STEP;
  const kept=old.filter(k=>k.beat<a||k.beat>b);
  // Return to the original curve after release; do not remove future keys.
  if(before>=0&&!kept.some(k=>k.beat===before))kept.push({beat:before,value:macroValueAt(this.source,before),curve:'linear'});
  if(after<=2048&&!kept.some(k=>k.beat===after))kept.push({beat:after,value:macroValueAt(this.source,after),curve:'linear'});
  const result=[...kept,...this.samples].sort((x,y)=>x.beat-y.beat);
  if(result.length>128)throw Error('自动化超过 128 点，录制未保存');
  return sanitizeMacroKeys(result);
 }
}
