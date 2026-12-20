import * as T from 'three';

type Side='left'|'right';
const bell=(n:number)=>Math.exp(-n*n);
const signedPow=(v:number,n:number)=>Math.sign(v)*Math.abs(v)**n;

// The dorsal surface is a loft, not a scaled sphere. Each section controls
// z (towards the player), half-width, height and the sweep towards the wrist.
// The two hands have mirrored thenar pads and diverge towards the forearms.
export function palmSurface(side:Side){
  const rows=[
    [-.348,.01,.01,.05],[-.332,.49,.25,.06],[-.302,.70,.52,.073],
    [-.264,.82,.69,.084],[-.217,.88,.81,.082],[-.17,.90,.87,.075],
    [-.116,.92,.94,.061],[-.065,.93,1,.044],[-.012,.917,1.01,.03],
    [.055,.89,1.035,.016],[.115,.836,1.046,.01],[.175,.771,1.026,.014],
    [.25,.675,.956,.027],[.318,.609,.92,.053],[.376,.566,.88,.086],
    [.423,.55,.852,.137],[.449,.548,.842,.171],[.475,.541,.839,.21],
    [.515,.552,.849,.28],[.60,.564,.872,.446],[.74,.59,.925,.714],
    [.92,.614,.99,1.06],[1.15,.671,1.06,1.46],[1.44,.739,1.18,1.97],
    [1.82,.818,1.31,2.64],[2.18,.873,1.41,3.24],[2.46,.90,1.5,3.68],
  ];
  const geo=new T.BufferGeometry(),positions:number[]=[],detail:number[]=[],idx:number[]=[];
  const sign=side==='right'?1:-1,segments=44;
  for(let j=0;j<rows.length;j++){
    const [z,w,h,drift]=rows[j];
    for(let i=0;i<segments;i++){
      const a=i/segments*Math.PI*2;
      const u=signedPow(Math.cos(a),.89),v=signedPow(Math.sin(a),.79);
      const lateral=u*sign,top=Math.max(0,v);
      const radial=Math.max(0,-lateral);
      const thumb=radial*radial*bell((z-.049)/.187);
      const web=radial*radial*bell((z+.044)/.147);
      const heel=bell((z-.145)/.16)*Math.max(0,-v);
      const crease=bell((z-.445)/.021);
      // Four dorsal knuckles form a shallow, staggered arch. Their tendons
      // converge towards the wrist rather than running as parallel stripes.
      let knuckle=0,tendons=0;
      for(let k=0;k<4;k++){
        const x0=(k-1.5)*.392+.088;
        const center=x0*(1-.52*T.MathUtils.smoothstep(z,-.24,.36));
        const zone=bell((lateral-center)/.146);
        knuckle+=zone*bell((z+.222-.058*Math.abs(x0))/.095);
        tendons+=bell((lateral-center)/.085)*bell((z+.016)/.212);
      }
      const x=sign*drift+u*w-sign*(.025*thumb+.009*web);
      const y=v*h-.067*thumb+.128*heel+.103*tendons*top+.201*knuckle*top
        -.027*crease-.12*lateral*bell((z+.04)/.21)-.29*Math.max(0,z-.27);
      const depth=z+.072*lateral*lateral*bell((z+.208)/.142)
        +.022*thumb+.047*bell((z+.29)/.16)-.041*knuckle;
      positions.push(x,y,depth);
      detail.push(T.MathUtils.smoothstep(z,-.11,.685),(.68*tendons+knuckle)*top,crease,web);
      if(j){
        const l=(j-1)*segments+i,n=(j-1)*segments+(i+1)%segments;
        idx.push(l,n,l+segments,n,n+segments,l+segments);
      }
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('detail',new T.Float32BufferAttribute(detail,4));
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
  const rings=[0,.058,.118,.18,.29,.39,.52,.68,.80,.91,.965,1];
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
    uniforms:{webOffset:{value:new T.Vector2()},rim:{value:new T.Color(side==='left'?0x219bfd:0xad3dfb)}},
    vertexShader:`
      uniform vec2 webOffset;
      attribute vec4 detail;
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
          // The ring centers follow a cubic Hermite arc, so a curled
          // distal joint rounds into its pad instead of making a sharp V.
          vec3 a=normalize(cross(back0,right0)),b=normalize(cross(back1,right1));
          float lengthAB=length(axis);
          vec3 ca=a*lengthAB-axis,cb=b*lengthAB-axis;
          vec3 bend=t*(1.-t)*((1.-t)*ca-t*cb);
          vec3 tangent=normalize(axis+(1.-4.*t+3.*t*t)*ca+(3.*t*t-2.*t)*cb);
          vec3 back=normalize(cross(mix(right0,right1,t),tangent));
          vec3 right=normalize(cross(tangent,back));
          float radius=mix(length(right0),length(right1),t);
          float height=mix(length(back0),length(back1),t);
          float knuckle=1.-smoothstep(.0,.275,min(t,1.-t));
          float fold=exp(-pow(abs(t-.118)*24.,2.))*(digitPart==0?.04:1.);
          float nailSide=max(0.,position.z);
          float bulge=1.+knuckle*.069-.042*fold;
          if(end)bulge=mix(bulge,1.,smoothstep(.56,1.,t));
          if(digitPart==0)bulge+=.152*sin(3.14159265*t);
          float cap=end&&!nail?detail.x:1.;
          float roundEnd=end&&!nail?detail.y:0.;
          p=instanceMatrix[3].xyz+(t-.5)*axis+bend;
          vec3 radial=right*position.x+back*position.z;
          n=normalize(radial*cap+tangent*roundEnd);
          p+=bulge*cap*(right*position.x*radius+back*position.z*height)
             +radius*tangent*roundEnd;
          float crease=fold*(.24+.76*nailSide);
          if(nail){
            if(!end) p=instanceMatrix[3].xyz;
            else {
              p+=back*radius*(.054+.084*(1.-detail.x*detail.x));
              n=normalize(back+right*position.x*.87+along*(detail.y-.5)*.45);
              crease=1.-smoothstep(.0,.28,detail.y);
            }
          }
          surface=vec4(0.,knuckle*.32,crease,nail?1.+detail.y:0.);
          accent=clamp(instanceColor.b-1.,0.,1.)*(.16+.84*t);
        #else
          p.xz+=webOffset*detail.w;
          surface=vec4(detail.xyz,0.);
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
        vec3 light=normalize(vec3(-.79,.68,.24));
        float edge=1.-clamp(dot(n,view),0.,1.);
        float soft=.5+.5*dot(n,light);
        float contour=pow(edge,2.35);
        float fill=max(0.,dot(n,normalize(vec3(.72,.54,-.15))));
        float shine=clamp(dot(n,normalize(view+light)),0.,1.);
        float arm=surface.x;
        float nail=step(.9,surface.w);
        vec3 base=mix(vec3(.386,.222,.182),vec3(.029,.037,.09)+rim*.097,arm);
        base=mix(base,vec3(.702,.44,.407)+.21*smoothstep(1.75,1.98,surface.w),nail);
        vec3 color=base*(.075+.94*soft*soft+.178*surface.y-.24*surface.z);
        color+=vec3(.125,.148,.186)*pow(shine,19.)+vec3(.26)*nail*pow(shine,65.);
        #ifdef USE_INSTANCING
          float edgeWeight=1.;
        #else
          float edgeWeight=.33+.52*arm;
        #endif
        color+=rim*(.051+.124*fill+.64*accent+1.44*contour*edgeWeight);
        color+=vec3(.022,.067,.13)*(1.-soft)*(.68+.32*edge);
        color+=vec3(.47,.81,1.)*pow(edge,4.)*(1.-.64*nail)*edgeWeight;
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
}
