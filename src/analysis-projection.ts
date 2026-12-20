import {binDb,frequencyAt} from './audio-analysis.ts';

export const SPECTROGRAM_FOOTER = 16;

/** The time labels below the raster are not part of its frequency scale. */
export function spectrogramPosition(pointerY:number,height:number){
 return Math.min(1,Math.max(0,1-pointerY/Math.max(1,height-SPECTROGRAM_FOOTER)));
}

export type SpectralPeak={hz:number;db:number;channel:'A'|'B'};

/** A bin measurement, not a pitch estimate. Never report out-of-view peaks. */
export function visiblePeak(spectrum:Float32Array,rate:number,low:number,high:number,channel:'A'|'B'):SpectralPeak|null{
 const step=rate/(2*(spectrum.length-1));
 const end=Math.min(spectrum.length-1,Math.floor(high/step));
 let best=-1;
 for(let i=Math.max(1,Math.ceil(low/step));i<=end;i++){
  if(spectrum[i]>-120&&(best===-1||spectrum[i]>spectrum[best]))best=i;
 }
 return best<0?null:{hz:step*best,db:spectrum[best],channel};
}

/**
 * A screen pixel can cover many FFT bins, especially at high frequencies on
 * a log scale. Include every bin in its half-pixel bounds. Interpolate where
 * zooming leaves gaps between bins. In difference mode, subtract at the SAME
 * frequency before reducing; the largest absolute difference keeps its sign.
 * No averaging or rescaling of the measurement or exported data is involved.
 */
export function projectSpectrum(
 spectrum:Float32Array,rate:number,low:number,high:number,log:boolean,
 pixels:number,reference?:Float32Array,
){
 const width=Math.max(1,Math.round(pixels)),result=new Float32Array(width);
 const binsPerHz=2*(spectrum.length-1)/rate;
 let first=Math.max(0,Math.ceil(low*binsPerHz));
 for(let x=0;x<width;x++){
  const hz=frequencyAt(width===1 ? .5 : x/(width-1),low,high,log);
  const edge=x===width-1?high:frequencyAt((x+.5)/(width-1),low,high,log);
  const last=Math.min(spectrum.length-1,Math.floor(edge*binsPerHz));
  let value=binDb(spectrum,hz,rate)-(reference?binDb(reference,hz,rate):0);
  for(;first<=last;first++){
   const sample=spectrum[first]-(reference?reference[first]:0);
   if(reference?Math.abs(sample)>Math.abs(value):sample>value)value=sample;
  }
  result[x]=value;
 }
 return result;
}

/**
 * Keep short transients visible when many samples share one horizontal pixel.
 * Emit extrema in sample order, not an artificial low-to-high zigzag.
 * At most two vertices per column; no per-sample allocations.
 */
export function traceScope(
 samples:Float32Array,start:number,count:number,pixels:number,visit:(fraction:number,value:number)=>void,
){
 const n=Math.min(samples.length-start,Math.floor(count));
 const columns=Math.min(n,Math.max(1,Math.ceil(pixels)));
 for(let x=0;x<columns;x++){
  const begin=Math.floor(x*n/columns),end=Math.floor((x+1)*n/columns);
  let low=begin,high=begin;
  for(let i=begin+1;i<end;i++){
   if(samples[start+i]<samples[start+low])low=i;
   if(samples[start+i]>samples[start+high])high=i;
  }
  const first=Math.min(low,high),last=Math.max(low,high);
  visit(first/n,samples[start+first]);
  if(last!==first)visit(last/n,samples[start+last]);
 }
}
