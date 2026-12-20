import test from 'node:test';
import assert from 'node:assert/strict';
import {visualFilmQuality,visualScaleCeiling,VISUAL_FRAME_EDGE,VISUAL_FRAME_PIXELS} from '../src/vj/visual-fidelity.ts';

test('The Visual Studio high setting requests real supersampling on desktop',()=>{
 assert.equal(visualScaleCeiling(1.5,920,540,false,false),1.5);
 assert.equal(visualScaleCeiling(1,920,540,false,false),1);
 assert.equal(visualScaleCeiling(.65,920,540,false,false),.65);
});

test('Mobile views and crossfades retain the frame buffer limits',()=>{
 assert.equal(visualScaleCeiling(1.5,388,216,true,false),.8);
 assert.equal(visualScaleCeiling(1.5,820,350,true,true),.6);
 for(const [w,h] of [[8000,3500],[2000,1300],[1000,4000]]){
  const s=visualScaleCeiling(1.5,w,h,false,false);
  assert.ok(w*s<=VISUAL_FRAME_EDGE&&h*s<=VISUAL_FRAME_EDGE&&w*h*s*s<=VISUAL_FRAME_PIXELS+1e-6);
 }
 assert.equal(visualScaleCeiling(NaN,NaN,0,false,false),1);
});

test('Film quality follows actual resolution and does not raise phone cost',()=>{
 assert.equal(visualFilmQuality(1.5,1.4,false),1.5);
 assert.equal(visualFilmQuality(1.5,.8,true),1);
 assert.equal(visualFilmQuality(1.5,.64,false),.65);
 assert.equal(visualFilmQuality(1.5,1.02,false),1);
 assert.equal(visualFilmQuality(.65,1,false),.65);
});

test('Adaptive film tier uses hysteresis without ignoring an explicit low selection',()=>{
 assert.equal(visualFilmQuality(1.5,.75,false,.65),.65);
 assert.equal(visualFilmQuality(1.5,.75,false,1),1);
 assert.equal(visualFilmQuality(1.5,1.15,false,1),1);
 assert.equal(visualFilmQuality(1.5,1.15,false,1.5),1.5);
 assert.equal(visualFilmQuality(.65,1.15,false,1.5),.65);
});
