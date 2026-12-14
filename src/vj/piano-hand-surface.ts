import * as T from 'three';

type Side='left'|'right';
const bell=(n:number)=>Math.exp(-n*n);
const signedPow=(v:number,n:number)=>Math.sign(v)*Math.abs(v)**n;

// The dorsal surface is a loft, not a scaled sphere. Each section controls
// z (towards the player), half-width, height and the sweep towards the wrist.
// The two hands have mirrored thenar pads and diverge towards the forearms.
export function palmSurface(side:Side){
  const rows=[
    [-.330,.01,.01,.025],[-.318,.60,.27,.012],[-.284,.797,.55,.014],
    [-.241,.9,.73,.024],[-.167,.97,.84,.025],[-.106,.99,.9,.018],
    [-.050,.96,.92,.02],[0,.95,.98,0],[.071,.91,1.02,-.01],
    [.145,.83,1.05,-.02],[.225,.70,.99,-.02],[.310,.57,.91,-.01],
    [.390,.51,.86,.016],[.438,.50,.84,.06],[.479,.50,.83,.10],
    [.535,.52,.83,.17],[.62,.54,.87,.28],[.77,.61,.95,.46],
    [1.1,.68,1.06,.82],[1.55,.75,1.20,1.32],[1.58,.01,.01,1.34],
  ];
  const geo=new T.BufferGeometry(),positions:number[]=[],detail:number[]=[],idx:number[]=[];
  const sign=side==='right'?1:-1,segments=40;
  for(let j=0;j<rows.length;j++){
    const [z,w,h,drift]=rows[j];
    for(let i=0;i<segments;i++){
      const a=i/segments*Math.PI*2;
      const u=signedPow(Math.cos(a),.87),v=signedPow(Math.sin(a),.84);
      const thumb=Math.max(0,-u*sign)*bell((z+.015)/.15);
      const thumbPad=thumb*(1-.32*Math.max(0,v));
      const knuckles=bell((z+.142)/.14);
      const tendons=(.5+.5*Math.cos(u*16.3+sign*.3))*Math.max(0,v)*bell((z+.032)/.21);
      const crease=bell((z-.44)/.035);
      const x=sign*drift+u*w-sign*.075*thumbPad;
      const y=v*h-.19*thumbPad+.11*tendons-.25*Math.max(0,z-.24)-.04*crease;
      const depth=z+.058*u*u*knuckles+.035*thumbPad-.045*tendons*knuckles;
      positions.push(x,y,depth);
      detail.push(T.MathUtils.smoothstep(z,.06,.78),tendons,crease);
      if(j){
        const l=(j-1)*segments+i,n=(j-1)*segments+(i+1)%segments;
        idx.push(l,n,l+segments,n,n+segments,l+segments);
      }
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('detail',new T.Float32BufferAttribute(detail,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  return geo;
}

// One instanced strip for all 15 segments. Adjacent sections use the exact
// same boundary frame at each joint. Only the five distal instances unfold
// the rounded fingertip and raised, curved nail bed at the end of the strip.
export function fingerSurface(){
  const geo=new T.BufferGeometry();
  const positions:number[]=[],detail:number[]=[],idx:number[]=[];
  const sides=14;
  const rings=[0,.055,.12,.21,.36,.57,.76,.88,.955,1];
  const caps=4;
  for(let j=0;j<rings.length+caps;j++){
    const t=rings[j]??1;
    const a=Math.max(0,j-rings.length+1)*Math.PI/(2*caps);
    for(let i=0;i<sides;i++){
      const angle=i/sides*Math.PI*2;
      positions.push(Math.cos(angle),t,Math.sin(angle));
      detail.push(Math.cos(a),Math.sin(a),0);
      if(j){
        const l=(j-1)*sides+i,n=(j-1)*sides+(i+1)%sides;
        idx.push(l,l+sides,n,n,l+sides,n+sides);
      }
    }
  }
  const nail=positions.length/3;
  for(let row=0;row<=6;row++){
    const v=row/6;
    for(let col=0;col<=6;col++){
      const u=col/3-1;
      const x=u*(.68-.2*Math.pow(2*v-1,4));
      const t=.24+.76*v+.085*u*u*(1-2*v);
      positions.push(x,t,Math.sqrt(1-x*x));
      detail.push(u,v,1);
      if(row&&col){
        const n=nail+row*7+col;
        idx.push(n-8,n-7,n,n-8,n,n-1);
      }
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('detail',new T.Float32BufferAttribute(detail,3));
  geo.setIndex(idx);
  const frame=()=>new T.InstancedBufferAttribute(new Float32Array(15*3),3).setUsage(T.DynamicDrawUsage);
  const right0=frame(),right1=frame(),back0=frame(),back1=frame();
  const basis={right0,right1,back0,back1};
  for(const [name,attr] of Object.entries(basis))geo.setAttribute(name,attr);
  return {geo,basis};
}

// Soft studio key, colored edge lights, grazing reflectance and a separate
// narrow specular lobe on the nails. Opaque skin stays readable over lit
// keys without translucent draw-order artifacts or extra postprocessing.
export function playingSkin(side:Side){
  return new T.ShaderMaterial({
    uniforms:{rim:{value:new T.Color(side==='left'?0x26adff:0xb04cff)}},
    vertexShader:`
      attribute vec3 detail;
      #ifdef USE_INSTANCING
        attribute vec3 right0,right1,back0,back1;
      #endif
      varying vec3 worldNormal,viewRay;
      varying vec4 surface;
      varying float accent;
      void main(){
        vec3 p=position,n=normal;
        accent=0.;
        #ifdef USE_INSTANCING
          int digitPart=gl_InstanceID%3;
          bool end=digitPart==2;
          bool nail=detail.z>.5;
          float t=position.y;
          vec3 axis=instanceMatrix[1].xyz;
          vec3 along=normalize(axis);
          vec3 right=mix(right0,right1,t),back=mix(back0,back1,t);
          float radius=mix(length(right0),length(right1),t);
          right=normalize(right);
          back=normalize(back);
          vec3 radial=right*position.x+back*position.z;
          float ring=(1.-smoothstep(.0,.26,min(t,1.-t)))*.052;
          float fold=exp(-pow(abs(t-.12)*21.,2.))*(digitPart==0?.12:1.);
          float bulge=1.+ring-.049*fold;
          if(end)bulge=mix(bulge,1.,smoothstep(.8,1.,t));
          if(digitPart==0)bulge+=.17*sin(3.14159265*t);
          float cap=end&&!nail?detail.x:1.;
          float roundEnd=end&&!nail?detail.y:0.;
          p=instanceMatrix[3].xyz+(t-.5)*axis;
          n=normalize(radial*cap+along*roundEnd);
          p+=radius*(radial*(bulge*cap)+along*roundEnd);
          float crease=fold*(.18+.82*max(0.,position.z));
          if(nail){
            if(!end) p=instanceMatrix[3].xyz;
            else {
              p+=back*radius*(.045+.065*(1.-detail.x*detail.x));
              n=normalize(back+right*position.x*.87+along*(detail.y-.5)*.45);
              crease=1.-smoothstep(.0,.28,detail.y);
            }
          }
          surface=vec4(0.,0.,crease,nail?1.+detail.y:0.);
          accent=clamp(instanceColor.b-1.,0.,1.)*(.16+.84*t);
        #else
          surface=vec4(detail,0.);
        #endif
        vec4 eye=modelViewMatrix*vec4(p,1.);
        viewRay=-eye.xyz;
        worldNormal=normalMatrix*n;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform vec3 rim;
      varying vec3 worldNormal,viewRay;
      varying vec4 surface;
      varying float accent;
      void main(){
        vec3 n=normalize(worldNormal),view=normalize(viewRay);
        vec3 light=normalize(vec3(-.42,.74,.6));
        float edge=1.-clamp(dot(n,view),0.,1.);
        float soft=.5+.5*dot(n,light);
        float shine=clamp(dot(n,normalize(view+light)),0.,1.);
        float arm=surface.x;
        float nail=step(.9,surface.w);
        vec3 base=mix(vec3(.43,.165,.165),vec3(.045,.027,.083)+rim*.082,arm);
        base=mix(base,vec3(.71,.375,.32)+.21*smoothstep(1.73,1.98,surface.w),nail);
        vec3 color=base*(.31+.78*soft+.09*surface.y-.34*surface.z);
        color+=vec3(.135,.125,.165)*pow(shine,19.)+vec3(.28)*nail*pow(shine,68.);
        color+=rim*(.115+.145*(1.-soft)+.69*accent+1.95*edge*edge);
        color+=vec3(.38,.67,1.)*pow(edge,4.)*(1.-.68*nail);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
}
