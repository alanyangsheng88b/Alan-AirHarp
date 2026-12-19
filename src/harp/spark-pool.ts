import {BufferAttribute,BufferGeometry,DynamicDrawUsage,Color} from 'three';
import type {Vec2} from './geometry.ts';

const CAPACITY=512;
const attribute=(width:number)=>new BufferAttribute(new Float32Array(CAPACITY*width),width).setUsage(DynamicDrawUsage);

// A dense prefix, never 512 mostly transparent points. The write head wraps
// at the current quality limit, including *between* display frames.
export class HarpSparks {
  private readonly position=attribute(3);
  private readonly alpha=attribute(1);
  private readonly size=attribute(1);
  private readonly color=attribute(3);
  private readonly tint=new Color();
  private readonly velocity=new Float32Array(CAPACITY*2);
  private readonly life=new Float32Array(CAPACITY);
  private readonly age=new Float32Array(CAPACITY);
  readonly geometry=new BufferGeometry()
    .setAttribute('position',this.position)
    .setAttribute('aAlpha',this.alpha)
    .setAttribute('aSize',this.size)
    .setAttribute('aColor',this.color);
  private limit=CAPACITY;
  private cursor=0;
  private count=0;
  private appearanceDirty=false;

  constructor(){this.geometry.setDrawRange(0,0);}
  get alive(){return this.count;}
  setQuality(quality:'power'|'balanced'|'high'){
    this.limit=quality==='power'?180:quality==='balanced'?330:CAPACITY;
    this.count=Math.min(this.count,this.limit);
    this.cursor%=this.limit;
    this.geometry.setDrawRange(0,this.count);
  }
  emit(p:Vec2,velocity:number,hue:number,count:number,mobile:boolean){
    const c=this.tint.setHSL(hue,.9,.73);
    for(let i=0;i<count;i++){
      const k=this.count<this.limit?this.count++:this.cursor++%this.limit;
      this.position.setXYZ(k,p.x,p.y,.20);
      const direction=Math.random()*Math.PI*2,speed=(.12+Math.random()*.36)*velocity;
      this.velocity[k*2]=Math.cos(direction)*speed;
      this.velocity[k*2+1]=Math.sin(direction)*speed;
      this.life[k]=.3+Math.random()*.48;
      this.age[k]=0;
      this.alpha.setX(k,1);
      this.size.setX(k,2+Math.random()*(mobile?4:8));
      this.color.setXYZ(k,c.r,c.g,c.b);
      this.appearanceDirty=true;
    }
  }
  private upload(attr:BufferAttribute){
    attr.clearUpdateRanges();
    attr.addUpdateRange(0,this.count*attr.itemSize);
    attr.needsUpdate=true;
  }
  update(dt:number,high:number){
    if(!this.count)return;
    const xyz=this.position.array;
    for(let i=0;i<this.count;){
      this.age[i]+=dt;
      const t=this.age[i]/this.life[i];
      if(t>=1){
        const last=--this.count;
        if(i!==last){
          // The tail has not advanced yet. Move it into the hole and process
          // this index again, advancing each surviving particle exactly once.
          xyz.copyWithin(i*3,last*3,last*3+3);
          this.velocity.copyWithin(i*2,last*2,last*2+2);
          this.color.array.copyWithin(i*3,last*3,last*3+3);
          this.size.array[i]=this.size.array[last];
          this.age[i]=this.age[last];
          this.life[i]=this.life[last];
          this.appearanceDirty=true;
        }
        continue;
      }
      xyz[i*3]+=this.velocity[i*2]*dt;
      xyz[i*3+1]+=this.velocity[i*2+1]*dt;
      this.alpha.setX(i,(1-t)*(1-t)*(1+high*.3));
      i++;
    }
    this.geometry.setDrawRange(0,this.count);
    if(!this.count)return;
    this.upload(this.position);
    this.upload(this.alpha);
    if(this.appearanceDirty){
      this.upload(this.size);
      this.upload(this.color);
      this.appearanceDirty=false;
    }
  }
}
