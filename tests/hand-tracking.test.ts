import test from 'node:test';
import assert from 'node:assert/strict';
import {HandTracker} from '../src/hand-tracking.ts';

// A synthetic video clock can advance without presenting any new camera frames.
function syntheticVideo(){
  const queue = new Map<number, VideoFrameRequestCallback>();
  let sequence = 0;
  const video = {
    currentTime: 0, srcObject: {},
    requestVideoFrameCallback(fn:VideoFrameRequestCallback){ queue.set(++sequence,fn); return sequence; },
    cancelVideoFrameCallback(id:number){ queue.delete(id); },
  } as unknown as HTMLVideoElement;
  function take(){
    assert.equal(queue.size,1);
    const [id,callback]=[...queue][0];
    queue.delete(id);
    return ()=>callback(0,{} as VideoFrameCallbackMetadata);
  }
  return {video,take,queue};
}

test('video clock movement alone does not rerun hand detection on the same decoded frame',()=>{
  const t=new HandTracker(),{video,take,queue}=syntheticVideo();
  assert.equal(t.takeFrame(video),true);
  video.currentTime+=.05;
  assert.equal(t.takeFrame(video),false);
  assert.equal(t.takeFrame(video),false);
  take()();
  assert.equal(t.takeFrame(video),true);
  assert.equal(t.takeFrame(video),false);
  assert.equal(queue.size,1);
  t.dispose();
  assert.equal(queue.size,0);
});

test('late callback after switching camera cannot feed the new stream',()=>{
  const t=new HandTracker(),{video,take,queue}=syntheticVideo();
  assert.equal(t.takeFrame(video),true);
  const late=take();
  video.srcObject={} as MediaStream;
  assert.equal(t.takeFrame(video),true);
  late();
  assert.equal(t.takeFrame(video),false);
  take()();
  assert.equal(t.takeFrame(video),true);
  t.resetFrames();
  assert.equal(queue.size,0);
  assert.equal(t.takeFrame(video),true);
});

test('video clock fallback works both without frame callbacks and with an unsupported implementation',()=>{
  for(const requestVideoFrameCallback of [undefined,()=>{throw Error('unsupported');}]){
    const t=new HandTracker(),video={currentTime:0,requestVideoFrameCallback} as unknown as HTMLVideoElement;
    assert.equal(t.takeFrame(video),true);
    assert.equal(t.takeFrame(video),false);
    video.currentTime=.08;
    assert.equal(t.takeFrame(video),true);
    t.resetFrames();
    assert.equal(t.takeFrame(video),true);
  }
});
