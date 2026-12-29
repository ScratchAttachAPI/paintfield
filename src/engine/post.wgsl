@group(0) @binding(1) var lin:sampler;
@group(0) @binding(2) var depths:texture_depth_2d;
@group(0) @binding(3) var surface:texture_2d<f32>;
@group(0) @binding(4) var shadow:texture_depth_2d_array;
@group(0) @binding(5) var pcf:sampler_comparison;
@group(0) @binding(6) var src:texture_2d<f32>;
@group(0) @binding(7) var aux:texture_2d<f32>;
@group(0) @binding(8) var fogs:texture_2d<f32>;
@group(0) @binding(9) var occl:texture_2d<f32>;
@group(0) @binding(10) var panorama:texture_2d<f32>;
@group(0) @binding(11) var wrap:sampler;
@group(0) @binding(12) var motion:texture_2d<f32>;
struct Quad { @builtin(position) p:vec4f, @location(0) uv:vec2f }
@vertex fn quad(@builtin(vertex_index) i:u32)->Quad{
 let uv=vec2f(f32((i<<1u)&2u),f32(i&2u));
 return Quad(vec4f(uv*vec2f(2.,-2.)+vec2f(-1.,1.),0.,1.),uv);
}
// The first-person equipment occupies the first 12% of the depth range.
fn meters(d:f32)->f32{return NEAR/max(.00005,1.-select(d,d/.12,d<.15)/1.00018);}
fn ray(uv:vec2f)->vec3f{
 let q=uv*2.-1.-cam.jitter.xy;
 return cam.right*q.x*cam.aspect*cam.fov-cam.up*q.y*cam.fov-cam.back;
}
fn project(p:vec3f)->vec3f{
 let r=p-cam.eye;let z=-dot(r,cam.back);
 return vec3f(vec2f(dot(r,cam.right)/cam.aspect,-dot(r,cam.up))/(cam.fov*z)*.5+.5+cam.jitter.xy*.5,z);
}
fn unoct(e:vec2f)->vec3f{
 let f=e*2.-1.;var n=vec3f(f,1.-abs(f.x)-abs(f.y));
 let t=max(-n.z,0.);n.x+=select(t,-t,n.x>=0.);n.y+=select(t,-t,n.y>=0.);
 return normalize(n);
}
struct Half { @location(0) occ:vec4f, @location(1) fog:vec4f, @location(2) bounce:vec4f }
fn lit(p:vec3f)->f32{
 if(cam.quality<-.5){return 1.;}
 let q=sunClip(p,0);
 if(max(abs(q.x),abs(q.y))<.98){return textureSampleCompareLevel(shadow,pcf,q.xy*vec2f(.5,-.5)+.5,0,q.z-.0002);}
 let r=sunClip(p,1);
 if(max(abs(r.x),abs(r.y))>.99){return .5;}
 return textureSampleCompareLevel(shadow,pcf,r.xy*vec2f(.5,-.5)+.5,1,r.z-.0003);
}
// Half resolution: horizon occlusion, contact shadow and volumetric light.
@fragment fn half(v:Quad)->Half{
 let size=vec2f(textureDimensions(depths));
 let pixel=vec2i(v.p.xy)*2;
 let d=textureLoad(depths,pixel,0);
 let uv=(vec2f(pixel)+.5)/size;
 let dir=ray(uv);
 let sky=d>=1.;let front=d<.15;
 let z=select(meters(d),60.,sky);
 let p=cam.eye+dir*z;
 let grain=dither(v.p.xy);
 var o:Half;
 var ao=1.;var contact=1.;var bounce=vec3f(0.);
 if(!sky && z<45.){
  let s=textureLoad(surface,pixel,0);let n=unoct(s.xy);
  // Visibility bitmask (Therrien et al. 2023): 32 sectors per slice. Thin things
  // let light pass behind them, and each newly covered sector adds its colour.
  let radius=select(2.4,.06,front);let thick=select(.22,.012,front);
  let reach=clamp(radius/(z*2.*cam.fov)*size.y,4.,size.y*.34);
  let slices=select(select(1,2,cam.quality>.5),3,cam.quality>1.5);let taps=select(5,9,cam.quality>1.5);
  let view=-normalize(dir);var open=0.;
  for(var i=0;i<slices;i++){
   let a=(f32(i)+grain)*PI/f32(slices);let axis=vec2f(cos(a),sin(a));
   let plane=normalize(cross(cam.right*axis.x-cam.up*axis.y,view));let tang=cross(view,plane);
   let pn=n-plane*dot(n,plane);let tilt=atan2(dot(pn,tang),dot(pn,view));
   var bits=0u;var close=0u;
   for(var side=-1.;side<2.;side+=2.){
    for(var j=0;j<taps;j++){
     let t=(f32(j)+.25+.75*fract(grain*7.13+f32(j)*.37))/f32(taps);
     let q=vec2i(vec2f(pixel)+axis*side*max(1.5,t*t*reach));
     if(any(q<vec2i(0)) || any(vec2f(q)>=size)){break;}
     let e=textureLoad(depths,q,0);
     if((e<.15)!=front || e>=1.){continue;}
     let w=cam.eye+ray((vec2f(q)+.5)/size)*meters(e)-p;
     let len=length(w);if(len>radius || len<1e-4){continue;}
     let f=w/len;let b=normalize(w-view*thick);
     let ang=vec2f(acos(clamp(dot(f,view),-1.,1.))*sign(dot(f,tang)),acos(clamp(dot(b,view),-1.,1.))*sign(dot(b,tang)));
     let h=clamp((ang-tilt)/PI+.5,vec2f(0.),vec2f(1.))*32.;
     let lo=u32(min(h.x,h.y)+.5);let count=u32(max(h.x,h.y)+.5)-lo;
     if(count==0u || lo>31u){continue;}
     let mask=select((1u<<count)-1u,0xffffffffu,count>31u)<<lo;
     let fresh=countOneBits(mask&~bits);bits|=mask;
     if(len<select(1.0,.05,front)){close|=mask;}
     let c=dot(n,f);
     if(fresh>0u && c>.02){
      let facing=max(0.,dot(unoct(textureLoad(surface,q,0).xy),-f));
      bounce+=min(textureLoad(src,q,0).rgb,vec3f(5.))*(f32(fresh)*PI/32.*c*sqrt(1.-c*c)*smoothstep(0.,.25,facing));
     }
    }
   }
   open+=1.-f32(countOneBits(close))/32.;
  }
  bounce/=f32(slices);ao=open/f32(slices);ao=mix(ao,ao*ao,.35);
  let away=smoothstep(30.,45.,z);bounce*=1.-away;
  ao=mix(mix(ao,1.,.35*s.w),1.,away);
  // Short march towards the sun closes the gap left by shadow bias.
  if(dot(n,cam.light)>0. && z<26.){
   let span=select(.20+.016*z,.03,front);let count=select(10,18,cam.quality>1.5);
   for(var i=0;i<count;i++){
    let w=p+n*.004+cam.light*span*pow((f32(i)+.3+.7*grain)/f32(count),1.4);
    let q=project(w);
    if(any(abs(q.xy-.5)>vec2f(.5))){break;}
    let e=textureLoad(depths,vec2i(q.xy*size),0);
    if((e<.15)!=front){continue;}
    let gap=q.z-meters(e);
    if(gap>.003+.0012*z && gap<select(.09,.02,front)){contact=pow(f32(i)/f32(count),2.)*.8;break;}
   }
   if(s.w>.5){contact=mix(contact,1.,.5);}
  }
 }
 o.occ=vec4f(ao,contact,0.,1.);o.bounce=vec4f(bounce,1.);
 // Height fog with drifting density, lit through the shadow cascades.
 let look=normalize(dir);let end=min(length(dir)*z,58.);
 let steps=select(select(10,16,cam.quality>.5),28,cam.quality>1.5);
 let mu=dot(look,cam.light);let g=.72;
 let phase=.27*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)+.10;
 var trans=1.;var light=vec3f(0.);
 if(!front){
  var last=0.;
  for(var i=0;i<steps;i++){
   let t=(f32(i)+grain)/f32(steps);let at=end*t*t;let len=max(end*(f32(i+1)/f32(steps))*(f32(i+1)/f32(steps))-last,0.);
   last+=len;
   let w=cam.eye+look*at;
   let drift=noise(w.xz*.21+vec2f(cam.time*.09,cam.time*.03)+w.y*.35);
   let density=(.00125*exp(-max(w.y,0.)*.07)+.0012*exp(-max(w.y,0.)*.9))*(.55+.95*drift);
   let depth=exp(-density*len);
   let shade=lit(w);
   let glow=SUN*phase*shade+vec3f(.15,.19,.225);
   light+=trans*(1.-depth)*glow;trans*=depth;
  }
 }
 // Kicked-up dust and marker gas: soft balls with a closed-form thickness.
 if(!front){for(var i=0;i<8;i++){
  let k=cam.puffy[i/4][i%4];if(k==0.){continue;}
  let c=cam.puffs[i];let oc=c.xyz-cam.eye;let b=dot(oc,look);let near=look*b-oc;let e=dot(near,near)/(c.w*c.w);
  if(b<.05 || e>1.){continue;}
  let w=cam.eye+look*min(b,end);
  let curl=.35+1.3*fbm((w.xz+w.y*1.7)*(1.1/c.w)+f32(i)*7.3+c.w*2.);
  let cover=smoothstep(-.6*c.w,.6*c.w,length(dir)*z-b)*smoothstep(.05,.5,b);
  let a=1.-exp(-abs(k)*pow(1.-e,2.)*curl*cover);
  let tone=select(vec3f(.46,.40,.33),vec3f(.80,.82,.85),k<0.);
  let glow=tone*(SUN*lit(w)*(.10+phase*.55)+vec3f(.20,.22,.24));
  light=light*(1.-a)+glow*a;trans*=1.-a;
 }}
 o.fog=vec4f(light,trans);
 return o;
}
fn hit(p:vec3f,r:vec3f,grain:f32)->vec4f{
 let size=vec2f(textureDimensions(depths));
 var t=.06;var prev=t;
 for(var i=0;i<36;i++){
  let w=p+r*t;let q=project(w);
  if(q.z<.05 || any(abs(q.xy-.5)>vec2f(.499))){return vec4f(0.);}
  let e=textureLoad(depths,vec2i(q.xy*size),0);
  if(e>=.15 && e<1.){
   let gap=q.z-meters(e);
   if(gap>0. && gap<.12+t*.12){
    var a=prev;var b=t;
    for(var j=0;j<5;j++){
     let m=.5*(a+b);let s=project(p+r*m);
     if(s.z>meters(textureLoad(depths,vec2i(s.xy*size),0))){b=m;}else{a=m;}
    }
    let s=project(p+r*b).xy;let fade=smoothstep(.5,.38,max(abs(s.x-.5),abs(s.y-.5)));
    return vec4f(min(textureSampleLevel(src,lin,s,0.).rgb,vec3f(9.)),fade);
   }
  }
  prev=t;t+=(.05+t*.13)*(.8+.4*grain);
 }
 return vec4f(0.);
}
@group(0) @binding(15) var bounced:texture_2d<f32>;
@fragment fn compose(v:Quad)->@location(0) vec4f{
 let pixel=vec2i(v.p.xy);let d=textureLoad(depths,pixel,0);
 let lit4=textureLoad(src,pixel,0);let base=lit4.rgb;
 let z=meters(d);let front=d<.15;
 // Depth-aware upsample of the half-resolution buffers.
 let half=textureDimensions(occl);
 let c=(v.p.xy-1.)*.5;let i0=vec2i(floor(c));let f=fract(c);
 var occ=vec2f(0.);var fog=vec4f(0.);var total=0.;var around=vec3f(0.);var ring=0.;var hide=0.;
 for(var j=0;j<4;j++){
  let o=vec2i(j&1,j>>1);let q=clamp(i0+o,vec2i(0),vec2i(half)-1);
  let e=textureLoad(depths,q*2,0);
  let near=select(0.,1.,(e<.15)==front && (e>=1.)==(d>=1.));
  let w=(select(1.-f.x,f.x,o.x==1)*select(1.-f.y,f.y,o.y==1)+.01)*(near/(1.+18.*abs(meters(e)-z)/z)+1e-4);
  occ+=textureLoad(occl,q,0).xy*w;fog+=textureLoad(fogs,q,0)*w;total+=w;
 }
 occ/=total;fog/=total;
 // The indirect terms are noisier: gather them over a wider, edge-aware window.
 if(d<1.){
  let n0=unoct(textureLoad(surface,pixel,0).xy);let mid=vec2i(round(c));
  let wide=select(1,2,cam.quality>1.5);
  for(var y=-wide;y<=wide;y++){for(var x=-wide;x<=wide;x++){
   let q=clamp(mid+vec2i(x,y),vec2i(0),vec2i(half)-1);let e=textureLoad(depths,q*2,0);
   if((e<.15)!=front || e>=1.){continue;}
   let w=exp(-.22*f32(x*x+y*y))*pow(max(0.,dot(n0,unoct(textureLoad(surface,q*2,0).xy))),8.)/(1.+40.*abs(meters(e)-z)/z)+1e-5;
   around+=textureLoad(bounced,q,0).rgb*w;hide+=textureLoad(occl,q,0).x*w;ring+=w;
  }}
  if(ring>0.){around/=ring;occ.x=hide/ring;}
 }
 if(d>=1.){return vec4f(base*fog.a+fog.rgb,1.);}
 let ambient=textureLoad(aux,pixel,0);
 var color=max(base-ambient.rgb,vec3f(0.))*mix(1.,occ.y,.9)+ambient.rgb*occ.x;
 // Tint of the surface is close to that of its own ambient light.
 color+=around*lit4.a*mix(vec3f(1.),ambient.rgb/max(1e-4,luma(ambient.rgb)),.7);
 if(ambient.a>.02 && cam.quality>.5){
  let s=textureLoad(surface,pixel,0);
  let dir=normalize(ray(v.uv));let p=cam.eye+ray(v.uv)*z;
  let r=reflect(dir,unoct(s.xy));
  if(!front){
   let h=hit(p+unoct(s.xy)*.02,r,dither(v.p.xy));
   color+=ambient.a*h.a*(h.rgb-min(textureSampleLevel(panorama,wrap,skyUV(r),lobe(s.z)).rgb,vec3f(9.))*.35);
  }
 }
 return vec4f(max(color,vec3f(0.))*fog.a+fog.rgb,1.);
}
@fragment fn fast(v:Quad)->@location(0) vec4f{
 return textureSampleLevel(src,lin,v.uv,0.);
}
// Dust motes near the camera, visible only where sunlight reaches them.
struct Mote { @builtin(position) p:vec4f, @location(0) uv:vec2f, @location(1) @interpolate(flat) light:vec3f, @location(2) z:f32 }
@vertex fn moteVS(@builtin(vertex_index) k:u32,@builtin(instance_index) i:u32)->Mote{
 let s=f32(i);let cell=vec3f(9.,4.,9.);
 let seed=vec3f(hash(vec2f(s,1.3)),hash(vec2f(s,7.1)),hash(vec2f(s,3.7)));
 let q=seed*cell+vec3f(.16*sin(cam.time*.23+s),-.035*cam.time+.1*sin(cam.time*.4+s*2.),.05*cam.time+.12*cos(cam.time*.3+s));
 let w=cam.eye+(fract((q-cam.eye)/cell+.5)-.5)*cell;
 let v=project(w);
 let corner=vec2f(f32(k&1u),f32(k>>1u))*2.-1.;
 let r=(.0011+.0016*seed.x*seed.y)/(max(v.z,.3)*2.*cam.fov)+.45/cam.height;
 var o:Mote;
 o.uv=corner;o.z=v.z;
 let q2=(v.xy*2.-1.)*vec2f(1.,-1.)+corner*r*2.*vec2f(1./cam.aspect,1.);
 o.p=vec4f(q2,0.,select(1.,-1.,v.z<.35));
 let mu=max(0.,dot(normalize(w-cam.eye),cam.light));
 o.light=SUN*lit(w)*(.02+.34*pow(mu,6.))*smoothstep(4.4,2.6,v.z)*smoothstep(.35,.8,v.z);
 return o;
}
@fragment fn moteFS(o:Mote)->@location(0) vec4f{
 if(o.z>meters(textureLoad(depths,vec2i(o.p.xy),0))){discard;}
 return vec4f(o.light*pow(max(0.,1.-dot(o.uv,o.uv)),2.),0.);
}
fn ycocg(c:vec3f)->vec3f{return vec3f(dot(c,vec3f(.25,.5,.25)),dot(c,vec3f(.5,0.,-.5)),dot(c,vec3f(-.25,.5,-.25)));}
fn unycocg(c:vec3f)->vec3f{return vec3f(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z);}
fn squash(c:vec3f)->vec3f{return c/(1.+luma(c));}
fn expand(c:vec3f)->vec3f{return c/max(.004,1.-luma(c));}
// src = current, aux = history.
@fragment fn resolve(v:Quad)->@location(0) vec4f{
 let pixel=vec2i(v.p.xy);let size=vec2f(textureDimensions(src));let top=vec2i(size)-1;
 var m1=vec3f(0.);var m2=vec3f(0.);var sum=vec3f(0.);var weight=0.;
 var closest=2.;var at=pixel;
 for(var y=-1;y<2;y++){for(var x=-1;x<2;x++){
  let q=clamp(pixel+vec2i(x,y),vec2i(0),top);
  let c=ycocg(squash(textureLoad(src,q,0).rgb));
  let o=vec2f(f32(x),f32(y))-cam.jitter.xy*size*.5;
  let w=exp(-2.1*dot(o,o));
  m1+=c;m2+=c*c;sum+=c*w;weight+=w;
  let e=textureLoad(depths,q,0);if(e<closest){closest=e;at=q;}
 }}
 let c=sum/weight;
 if(cam.reset>.5){return vec4f(expand(unycocg(c)),1.);}
 let vel=textureLoad(motion,at,0).xy;let uv=v.uv-vel;
 if(any(abs(uv-.5)>vec2f(.5))){return vec4f(expand(unycocg(c)),1.);}
 // Catmull-Rom history fetch in five bilinear taps.
 let pos=uv*size;let ctr=floor(pos-.5)+.5;let f=pos-ctr;
 let w0=f*(-.5+f*(1.-.5*f));let w1=1.+f*f*(-2.5+1.5*f);let w2=f*(.5+f*(2.-1.5*f));let w3=f*f*(-.5+.5*f);
 let w12=w1+w2;let t0=(ctr-1.)/size;let t3=(ctr+2.)/size;let t12=(ctr+w2/w12)/size;
 var h=textureSampleLevel(aux,lin,vec2f(t12.x,t0.y),0.).rgb*w12.x*w0.y+textureSampleLevel(aux,lin,vec2f(t0.x,t12.y),0.).rgb*w0.x*w12.y
  +textureSampleLevel(aux,lin,t12,0.).rgb*w12.x*w12.y+textureSampleLevel(aux,lin,vec2f(t3.x,t12.y),0.).rgb*w3.x*w12.y
  +textureSampleLevel(aux,lin,vec2f(t12.x,t3.y),0.).rgb*w12.x*w3.y;
 h/=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
 let old=ycocg(squash(max(h,vec3f(0.))));
 let mean=m1/9.;let dev=sqrt(max(m2/9.-mean*mean,vec3f(0.)))*1.25+.0015;
 let e=(old-mean)/dev;let far=max(abs(e.x),max(abs(e.y),abs(e.z)));
 let kept=select(old,mean+(old-mean)/far,far>1.);
 let speed=length(vel*size);
 let k=mix(.93,.84,clamp(speed*.05,0.,1.));
 return vec4f(max(expand(unycocg(mix(c,kept,k))),vec3f(0.)),1.);
}
// Bloom pyramid: 13-tap reduction, tent expansion.
@fragment fn down(v:Quad)->@location(0) vec4f{
 let t=1./vec2f(textureDimensions(src));var c=vec3f(0.);var w=0.;
 for(var y=-1;y<2;y++){for(var x=-1;x<2;x++){
  let s=min(textureSampleLevel(src,lin,v.uv+vec2f(f32(x),f32(y))*t*1.5,0.).rgb,vec3f(24.));
  let k=1./(1.+luma(s)*.35);c+=s*k;w+=k;
 }}
 return vec4f(c/w,1.);
}
@fragment fn up(v:Quad)->@location(0) vec4f{
 let t=1./vec2f(textureDimensions(src));var c=vec3f(0.);
 for(var y=-1;y<2;y++){for(var x=-1;x<2;x++){
  c+=textureSampleLevel(src,lin,v.uv+vec2f(f32(x),f32(y))*t,0.).rgb*f32((2-abs(x))*(2-abs(y)))/16.;
 }}
 return vec4f(c,.62);
}
// AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch.
fn agx(c:vec3f)->vec3f{
 let into=mat3x3f(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 let out=mat3x3f(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
 let x=(clamp(log2(max(into*c,vec3f(1e-10))),vec3f(-12.47393),vec3f(4.026069))+12.47393)/16.5;
 let x2=x*x;let x4=x2*x2;
 var y=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
 // Restrained look: a touch of contrast, warm lights and cool shade.
 let l=luma(y);
 y=pow(max(y,vec3f(0.)),vec3f(1.30))*1.06;
 y=mix(vec3f(luma(y)),y,1.04);
 y*=mix(vec3f(.985,1.,1.02),vec3f(1.01,1.,.985),smoothstep(.15,.7,l));
 return clamp(out*y,vec3f(0.),vec3f(1.));
}
// One texel that remembers how bright the view has been.
@fragment fn meter(v:Quad)->@location(0) vec4f{
 var sum=0.;var w=0.;
 for(var y=0;y<7;y++){for(var x=0;x<9;x++){
  let q=vec2f((f32(x)+.5)/9.,(f32(y)+.5)/7.);let e=(q-.5)*2.;
  let k=1.2-.45*dot(e,e);
  sum+=log(max(.003,luma(textureSampleLevel(src,lin,q,0.).rgb)))*k;w+=k;
 }}
 // Only part of the difference is corrected: shade must still read as shade.
 let goal=clamp(pow(.17/exp(sum/w),.42),.72,1.75);
 let old=textureLoad(aux,vec2i(0),0).x;
 if(cam.reset>.5 || old<=0.){return vec4f(goal);}
 let rate=select(1.3,3.2,goal<old);
 return vec4f(old+(goal-old)*(1.-exp(-rate*clamp(cam.time-cam.oldTime,0.,.2))));
}
fn bend(uv:vec2f)->vec2f{
 let a=vec2f(cam.aspect,1.);let q=(uv-.5)*a;
 return .5+(uv-.5)*(1.+cam.lens.x*4.*dot(q,q)/dot(a,a))/(1.+cam.lens.x);
}
fn tap(uv:vec2f,vel:vec2f,grain:f32)->vec3f{
 var c=textureSampleLevel(src,lin,uv,0.).rgb;
 if(dot(vel,vel)==0.){return c;}
 for(var i=0;i<6;i++){c+=textureSampleLevel(src,lin,uv+vel*((f32(i)+grain)/6.-.5),0.).rgb;}
 return c/7.;
}
// The rim of the goggles, a hand's breadth from the eye and so out of focus.
struct Rim { d:f32, q:vec2f }
fn rim(uv:vec2f)->Rim{
 let q=(uv-.5)*vec2f(cam.aspect,1.)+cam.visor.yz;
 let a=vec2f(cam.aspect*.5+.055,.54);
 let nose=.10*exp(-pow(q.x/.15,2.));
 let y=q.y+select(-.012,nose,q.y>0.);
 let r=pow(pow(abs(q.x/a.x),4.6)+pow(abs(y/a.y),3.8),.24);
 return Rim((r-1.)*.5,q);
}
@fragment fn present(v:Quad)->@location(0) vec4f{
 if(cam.quality<-.5){
  let q=v.uv-.5;
  let uv=.5+q*(1.+cam.lens.x*.15*dot(q,q));
  let color=textureSampleLevel(src,lin,uv,0.).rgb;
  let film=agx(color*vec3f(.965,1.,1.065)*1.62);
  return vec4f(film*(1.-.18*dot(q,q))+(dither(v.p.xy)-.5)*.006,1.);
 }
 let size=vec2f(textureDimensions(src));let px=1./size;
 let grain=dither(v.p.xy);let helmet=cam.visor.x;
 let uv=bend(v.uv);
 var vel=textureSampleLevel(motion,lin,uv,0.).xy*cam.lens.y*.42;
 let run=length(vel*size);
 if(run<1.2 || cam.reset>.5){vel=vec2f(0.);}else{vel*=min(1.,46./run);}
 var c=tap(uv,vel,grain);
 var lo=c;var hi=c;var ring=vec3f(0.);
 if(dot(vel,vel)==0.){
  for(var i=0;i<4;i++){
   let o=vec2f(select(0.,f32(1-2*(i&1)),i<2),select(f32(1-2*(i&1)),0.,i<2));
   let s=textureSampleLevel(src,lin,uv+o*px,0.).rgb;lo=min(lo,s);hi=max(hi,s);ring+=s;
  }
  // Contrast-adaptive sharpening limited to the local range.
  c=clamp(c+(c-ring*.25)*mix(.42,.62,helmet),lo,hi);
 }
 let bloom=textureSampleLevel(aux,lin,uv,0.).rgb;
 let q=v.uv-.5;
 var x=c;
 if(helmet>0.){
  // Polycarbonate splits colours slightly, only towards the edge.
  let split=q*dot(q,q)*.0062*helmet;
  x=vec3f(textureSampleLevel(src,lin,uv+split,0.).r-textureSampleLevel(src,lin,uv,0.).r+c.r,c.g,
   textureSampleLevel(src,lin,uv-split,0.).b-textureSampleLevel(src,lin,uv,0.).b+c.b);
  x=max(x,vec3f(0.));
 }
 x=mix(x,bloom,.055);
 x*=1.-.32*dot(q,q);
 if(helmet>0.){
  let e=rim(v.uv);
  // Dust, wiped smears and fine scratches light up against the sun.
  let g=e.q;
  let smear=smoothstep(.46,.80,fbm(vec2f(g.x*2.3+g.y*1.6,g.y*6.-g.x*2.)+3.));
  let cell=g*21.;let id=floor(cell);let at=fract(cell)-.2-.6*vec2f(hash(id+4.),hash(id+9.));
  let speck=smoothstep(.085*hash(id+2.)+.02,0.,length(at))*step(.72,hash(id));
  let line=abs(noise(vec2f(g.x*3.1-g.y*5.3,g.x*1.7+g.y*1.1)*2.3)-.5);
  let scratch=smoothstep(.0035,0.,line)*smoothstep(.55,.72,noise(g*5.+31.));
  let glare=max(bloom-vec3f(.05),vec3f(0.));
  x+=glare*(.045*smear+.10*speck+.07*scratch)*helmet;
  x*=1.-.10*speck*helmet;
  // Paint that burst close by: too near the eye to be sharp.
  for(var i=0;i<6;i++){
   let s=cam.splats[i];if(s.w<=0.){continue;}
   let o=(g-s.xy)/abs(s.z);let r=length(o);if(r>2.2){continue;}
   // A lumpy blot, loose droplets around it and one slow run downwards.
   let seed=s.xy*37.;
   let warp=o+.55*(vec2f(fbm(o*1.3+seed),fbm(o*1.3+seed+9.))-.5);
   let body=smoothstep(.78,.18,length(warp)+.45*(fbm(o*2.6+seed)-.5));
   let drops=smoothstep(.56,.70,fbm(o*3.1+seed+20.))*smoothstep(2.0,.7,r);
   let drip=smoothstep(.24,.02,abs(o.x+.16*(noise(vec2f(o.y*1.4,seed.x))-.5)))*smoothstep(0.,.3,o.y)*smoothstep(1.8,.8,o.y);
   let m=max(body,max(drops*.75,drip*.7))*min(1.,s.w)*helmet;
   let hue=select(vec3f(.92,.55,.03),vec3f(.03,.50,.88),s.z<0.);
   x=mix(x,hue*(bloom*.62+.05*luma(bloom)+.012),m*.90);
  }
  // Breath condenses from the bottom up.
  let wet=cam.visor.w*smoothstep(-.12,.5,g.y+.16*(fbm(g*5.)-.5)+.12*abs(g.x));
  x=mix(x,bloom*.9+vec3f(.018,.02,.022),clamp(wet*.8,0.,.8));
  // Foam and rubber around the opening, lit by whatever lies behind it.
  var seen=vec3f(0.);
  for(var i=0;i<8;i++){seen+=textureSampleLevel(aux,lin,clamp(.5+(v.uv-.5)*.72+disk[i]*vec2f(.10,.17),vec2f(0.),vec2f(1.)),0.).rgb*.125;}
  seen=min(seen,vec3f(2.));
  let foam=.55+.5*fbm(g*46.)+.35*noise(g*150.);
  let lip=smoothstep(-.034,-.012,e.d)*(1.-smoothstep(-.012,.006,e.d));
  let shell=(mix(seen,vec3f(luma(seen)),.6)*.062+vec3f(.003,.0031,.0034))*foam*(1.-.65*smoothstep(.01,.09,e.d));
  x*=1.-.5*smoothstep(-.11,.0,e.d)*helmet;
  x+=seen*lip*.09*helmet;
  x=mix(x,shell,smoothstep(-.013,.013,e.d)*helmet);
 }
 // White balance of a camera set for daylight under trees.
 let film=agx(x*vec3f(.965,1.,1.065)*1.62*textureLoad(occl,vec2i(0),0).x);
 return vec4f(film+(grain-.5)*(.010+.006*helmet-.006*luma(film)),1.);
}
