import {test} from 'node:test';import assert from 'node:assert/strict';import {meterBeats,evenly,occurrences,swingPhase,euclidean,rhythmGroups,METERS,commonCycleBars,trackOccurrences} from '../src/rhythm-clock.ts';
test('polyrhythm 3:2 and 4:3 share one bar',()=>{assert.deepEqual(evenly(3),[0,1/3,2/3]);assert.deepEqual(evenly(2),[0,.5]);assert.deepEqual(evenly(4),[0,.25,.5,.75]);});
test('half-open lookahead windows do not repeat events',()=>{assert.deepEqual(occurrences(.25,0,.25),[]);assert.deepEqual(occurrences(.25,.25,1.25),[.25]);assert.deepEqual(occurrences(.25,1.25,2.26),[1.25,2.25]);});
test('swing leaves downbeats and shifts offbeats',()=>{assert.equal(swingPhase(0,8,.3),0);assert.equal(swingPhase(.25,8,.3),.25);assert.equal(swingPhase(.125,8,.3),.1625);assert.equal(meterBeats('3/4'),3);assert.equal(meterBeats('6/8'),3);});
test('1000 bars: no duplicate or missing events across variable scheduling windows',()=>{let start=0;const fired:number[]=[];while(start<1000){const end=Math.min(1000,start+.037);fired.push(...occurrences(1/3,start,end));start=end;}assert.equal(fired.length,1000);assert.equal(new Set(fired).size,1000);});
test('all supported meters preserve quarter-note duration and group sum',()=>{for(const meter of METERS){const [n,d]=meter.split('/').map(Number);assert.equal(meterBeats(meter),n*4/d);assert.equal(rhythmGroups(meter).reduce((a,b)=>a+b,0),n);}assert.deepEqual(rhythmGroups('5/4'),[3,2]);assert.deepEqual(rhythmGroups('7/8'),[2,2,3]);});
test('Euclidean patterns contain exactly K hits and evenly spaced cyclic gaps',()=>{for(let n=1;n<=64;n++)for(let k=0;k<=n;k++){const p=euclidean(n,k);assert.equal(p.length,n);const hits=p.flatMap((v,i)=>v?[i]:[]);assert.equal(hits.length,k);if(k>0){const gaps=hits.map((v,i)=>((hits[(i+1)%k]-v+n)%n)||n);assert.ok(Math.max(...gaps)-Math.min(...gaps)<=1);}const rotated=euclidean(n,k,3);assert.deepEqual(rotated,p.map((_,i)=>p[(i-3%n+n)%n]));}});

test('full polymeter cycle includes master and all audible tracks',()=>{
 assert.equal(commonCycleBars(16,[12]),3);assert.equal(commonCycleBars(16,[12,20]),15);
 assert.equal(commonCycleBars(16,[16,8]),1);assert.equal(commonCycleBars(16,[]),1);
 assert.equal(trackOccurrences(0,0,15,12,16).length,20);assert.equal(trackOccurrences(0,0,15,20,16).length,12);
 assert.throws(()=>commonCycleBars(16,[61,63]),/128/);
});

import {arrangementOccurrences,inferTriad} from '../src/rhythm-clock.ts';
test('arrangement events repeat at phrase boundaries, not every bar',()=>{assert.deepEqual(arrangementOccurrences(2,.25,4,0,9),[2.25,6.25]);assert.deepEqual(arrangementOccurrences(0,0,4,0,4),[0]);assert.deepEqual(arrangementOccurrences(3,.75,4,3.8,4),[]);});
test('triad inference recognizes C major and A minor pitch collections',()=>{assert.equal(inferTriad([60,64,67]).root,0);assert.equal(inferTriad([57,60,64]).root,9);});

import {regionPosition,regionOccurrences,phraseSection} from '../src/rhythm-clock.ts';
test('region loop repeats only selected events on monotonic clock',()=>{assert.equal(regionPosition(2.5,2,4),2.5);assert.deepEqual(regionOccurrences([.5,2,3.5,4],2,4,0,5),[0,1.5,2,3.5,4]);assert.deepEqual(regionOccurrences([2,3.5],2,4,1.5,2),[1.5]);});
test('AABA and verse chorus structures',()=>{assert.deepEqual(Array.from({length:8},(_,i)=>phraseSection(i,'AABA')),['A','A','A','A','B','B','A','A']);assert.equal(phraseSection(4,'verse-chorus'),'副歌');});
