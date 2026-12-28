@group(0) @binding(1) var smp:sampler;
@group(0) @binding(2) var bigA:texture_2d_array<f32>;
@group(0) @binding(3) var bigB:texture_2d_array<f32>;
@group(0) @binding(4) var smallA:texture_2d_array<f32>;
@group(0) @binding(5) var smallB:texture_2d_array<f32>;
@group(0) @binding(6) var panorama:texture_2d<f32>;
@group(0) @binding(7) var probeR:texture_3d<f32>;
@group(0) @binding(8) var probeG:texture_3d<f32>;
@group(0) @binding(9) var probeB:texture_3d<f32>;
@group(0) @binding(10) var edge:sampler;
struct Influence { joints:vec4f, weights:vec4f }
@group(0) @binding(11) var<storage,read> influences:array<Influence>;
@group(0) @binding(12) var<storage,read> palette:array<mat4x4f>;
@group(1) @binding(0) var shadow:texture_depth_2d_array;
@group(1) @binding(1) var pcf:sampler_comparison;
struct Vertex {
 @builtin(vertex_index) index:u32,
 @location(0) pos:vec3f, @location(1) normal:vec3f, @location(2) uv:vec2f,
 @location(3) x:vec4f,@location(4) y:vec4f,@location(5) z:vec4f,
 @location(6) origin:vec4f,@location(7) color:vec4f,@location(8) fx:vec4f,@location(9) motion:vec4f
}
struct Output {
 @builtin(position) @invariant clip:vec4f,@location(0) wp:vec3f,@location(1) normal:vec3f,@location(2) uv:vec2f,
 @location(3) @interpolate(flat) tint:vec4f,@location(4) @interpolate(flat) info:vec4f,@location(5) @interpolate(flat) effect:vec4f,
 @location(6) local:vec3f,@location(7) @interpolate(flat) dims:vec3f,
 @location(8) @interpolate(flat) ax:vec3f,@location(9) @interpolate(flat) ay:vec3f,
 @location(10) now:vec3f,@location(11) before:vec3f,@location(12) @interpolate(flat) fade:f32,@location(13) face:vec3f
}
// Alpha-tested layers of the small atlas; -1 for opaque materials.
fn cutout(k:i32)->i32{
 switch k {case 7:{return 0;} case 8:{return 1;} case 9:{return 2;} case 27:{return 3;} case 29:{return 4;} default:{return -1;}}
}
fn wind(mat:i32,q:vec3f,v:vec3f,root:vec3f,uv:vec2f,t:f32)->vec3f{
 var p=q;
 if(mat==7 || mat==8 || mat==29){
   let g=sin(t*1.6+p.x*.95+p.z)+.4*sin(t*3.7+p.z*2.1+root.x*3.);
   p.x+=g*max(p.y-root.y,0.)*.055;p.z+=g*max(p.y-root.y,0.)*.02;
 }
 if(mat==9 || mat==27 || mat==3){
   let gust=sin(t*1.36+dot(root.xz,vec2f(.28,.09)));
   p.x+=.12*gust*pow(max(0.,v.y/15.),2.);
   if(mat!=3){
    let tip=smoothstep(.4,4.,length(v.xz));
    p.y+=tip*(.048*gust+.019*sin(3.2*t+dot(p.xz,vec2f(.84,1.5))));
   }
 }
 if(mat==26){p.x+=.054*uv.y*uv.y*sin(dot(p.xz,vec2f(1.5,.68))+t*1.6);}
 return p;
}
fn skin(i:u32,base:f32,shift:u32)->mat4x4f{
 let s=influences[i];
 let j=vec4u(s.joints)+vec4u(u32(base)+shift);
 return palette[j.x]*s.weights.x+palette[j.y]*s.weights.y+palette[j.z]*s.weights.z+palette[j.w]*s.weights.w;
}
fn vertex(v:Vertex,layer:i32)->Output{
 var o:Output;
 let mat=i32(v.x.w);
 let m=mat3x3f(v.x.xyz,v.y.xyz,v.z.xyz);
 var position=v.pos;var past=v.pos;
 var normal=v.normal;
 if(mat==18){
   let pose=skin(v.index,v.z.w,0u);
   position=(pose*vec4f(v.pos,1.)).xyz;
   normal=(pose*vec4f(normal,0.)).xyz;
   past=(skin(v.index,v.z.w,384u)*vec4f(v.pos,1.)).xyz;
 }
 let size=vec3f(length(m[0]),length(m[1]),length(m[2]));
 let norm=normalize(m*(normal/(size*size)));
 var p=wind(mat,m*position+v.origin.xyz,v.pos,v.origin.xyz,v.uv,cam.time);
 var q=wind(mat,m*past+v.origin.xyz,v.pos,v.origin.xyz,v.uv,cam.oldTime)-v.motion.xyz;
 if(mat==13){
   let t=cam.time-v.z.w;let s=cam.oldTime-v.z.w;
   p+=v.fx.xyz*t-vec3f(0,6.*t*t,0);
   q+=v.fx.xyz*s-vec3f(0,6.*s*s,0);
 }
 if(layer>=0){
   o.clip=vec4f(sunClip(p,layer),1.);
 }else{
   let rel=p-cam.eye;
   let z=-dot(rel,cam.back);
   let xy=vec2f(dot(rel,cam.right)/cam.aspect,dot(rel,cam.up))/cam.fov;
   o.clip=vec4f(xy+cam.jitter.xy*vec2f(1,-1)*z,(z-NEAR)*1.00018,z);
   o.now=vec3f(xy,z);
   let old=q-cam.oldEye;
   o.before=vec3f(vec2f(dot(old,cam.oldRight)/cam.oldAspect,dot(old,cam.oldUp))/cam.oldFov,-dot(old,cam.oldBack));
   if(v.origin.w>0.){
    // Held equipment turns with the view: carry the offset in camera space.
    let part=p-v.origin.xyz;let c=v.origin.xyz-v.motion.xyz-cam.oldEye;
    let s=vec3f(dot(c,cam.oldRight)+dot(part,cam.right),dot(c,cam.oldUp)+dot(part,cam.up),-dot(c,cam.oldBack)-dot(part,cam.back));
    o.clip.z*=.12;o.before=vec3f(s.xy/vec2f(cam.oldAspect,1.)/cam.oldFov,s.z);}
 }
 o.effect=v.fx;o.wp=p;o.normal=norm;o.uv=v.uv;o.tint=v.color;o.info=vec4f(v.x.w,v.y.w,v.z.w,v.origin.w);
 o.fade=v.motion.w;o.local=v.pos*size;o.dims=size;o.ax=m[0]/size.x;o.ay=m[1]/size.y;o.face=v.normal;
 let shift=vec2f(v.z.w,v.z.w*1.7);
 if(mat==1){o.uv=p.xz;}
 else if(mat==3){o.uv=vec2f(v.uv.x*select(1.,2.,size.x>.45),-o.local.y*.5)+shift;}
 else if(mat>=2 && mat<=6){
   let l=o.local;let f=abs(v.normal);
   var a=l.y;var b=l.x;var long=size.y;
   if(v.color.w>1.5){
     // Barrel surfaces wrap a whole number of tiles; lids map flat.
     if(f.y>.5){a=l.x;b=l.z;}else{b=v.uv.x*max(1.,round(size.x*3.14*.46))/.46;}
   }else{
     if(f.x>.5){b=l.z;}else if(f.y>.5){a=l.x;b=l.z;long=size.x;}
     let other=select(select(size.x,size.z,f.x>.5),size.z,f.y>.5);
     if(other>long){let t=a;a=b;b=t;}
   }
   // The grain follows the longest side of every board.
   o.uv=select(vec2f(a,-b),vec2f(b,-a),mat==6)*.46+shift;
 }
 return o;
}
@vertex fn vs(v:Vertex)->Output{return vertex(v,-1);}
@vertex fn nearVS(v:Vertex)->Output{return vertex(v,0);}
@vertex fn farVS(v:Vertex)->Output{return vertex(v,1);}
@fragment fn depthFS(f:Output){
 let layer=cutout(i32(f.info.x));
 if(layer>=0 && textureSampleLevel(smallA,smp,f.uv,layer,1.).a<.4){discard;}
}
// Coverage is settled here, so the lit pass shades every pixel only once.
fn covered(k:i32,uv:vec2f,ux:vec2f,uy:vec2f,fade:f32,grain:f32)->bool{
 if((fade>=0. && grain>fade && fade<1.) || (fade<0. && grain<=-fade)){return false;}
 let layer=cutout(k);
 if(layer<0){return true;}
 let lod=log2(max(length(ux),length(uy))*1024.+.001);
 let crown=k==9 || k==27;let bias=select(.75,.45,crown);
 let a=textureSampleGrad(smallA,smp,uv,layer,ux*bias,uy*bias).a;
 return a*(1.+max(0.,lod)*select(.2,.07,crown))>=select(.32,.38,crown)+.3*grain;
}
@fragment fn preFS(f:Output){
 if(!covered(i32(f.info.x),f.uv,dpdx(f.uv),dpdy(f.uv),f.fade,dither(f.clip.xy))){discard;}
}
fn skyColor(d:vec3f,lod:f32)->vec3f{return textureSampleLevel(panorama,smp,skyUV(d),lod).rgb;}

struct Lit { @location(0) color:vec4f, @location(1) ambient:vec4f, @location(2) surface:vec4f, @location(3) motion:vec2f }
fn oct(n:vec3f)->vec2f{
 let p=n.xy/(abs(n.x)+abs(n.y)+abs(n.z));
 let s=select(vec2f(-1.),vec2f(1.),p>=vec2f(0.));
 return select((1.-abs(p.yx))*s,p,n.z>=0.)*.5+.5;
}
@vertex fn skyVS(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
 return vec4f(f32((i<<1u)&2u)*2.-1.,f32(i&2u)*2.-1.,1.,1.);
}
@fragment fn skyFS(@builtin(position) p:vec4f)->Lit{
 let ndc=p.xy/vec2f(cam.width,cam.height)*2.-1.-cam.jitter.xy;
 let d=normalize(cam.right*ndc.x*cam.aspect*cam.fov-cam.up*ndc.y*cam.fov-cam.back);
 var o:Lit;
 o.color=vec4f(min(skyColor(d,0.),vec3f(14.)),1.);
 let z=-dot(d,cam.oldBack);
 let old=vec2f(dot(d,cam.oldRight)/cam.oldAspect,-dot(d,cam.oldUp))/(cam.oldFov*max(z,.001));
 o.motion=(ndc-old)*.5;
 o.surface=vec4f(.5,.5,1.,0.);
 return o;
}

// Baked irradiance: first-order spherical harmonics on a regular grid.
fn irradiance(p:vec3f,n:vec3f)->vec3f{
 let uvw=((p+n*.32-vec3f(-16.,.2,-22.))/vec3f(1.,.8,1.)+.5)/vec3f(33.,6.,45.);
 let a=vec4f(1.,n);
 let r=textureSampleLevel(probeR,edge,uvw,0.);let g=textureSampleLevel(probeG,edge,uvw,0.);let b=textureSampleLevel(probeB,edge,uvw,0.);
 return max(vec3f(dot(r,a),dot(g,a),dot(b,a)),vec3f(r.x,g.x,b.x)*.16);
}
fn pcss(p:vec3f,n:vec3f,phase:f32,cheap:bool,layer:i32)->f32{
 let extent=select(31.,cam.near.z,layer==0);
 let dims=vec2f(textureDimensions(shadow));
 let texel=2.*extent/dims.x;
 let q=sunClip(p+n*(texel*1.1+.004),layer);
 let uv=q.xy*vec2f(.5,-.5)+.5;
 let receiver=q.z-select(.00018,.00007,layer==0);
 let rot=mat2x2f(cos(phase),sin(phase),-sin(phase),cos(phase));
 if(cheap){
   var sum=0.;
   for(var i=0;i<6;i++){sum+=textureSampleCompareLevel(shadow,pcf,uv+rot*disk[i]*(.035/texel)/dims,layer,receiver);}
   return sum/6.;
 }
 let gradient=clamp(vec2f(dot(n,cam.lx),-dot(n,cam.ly))/max(.18,dot(n,cam.light)),vec2f(-2.5),vec2f(2.5))*texel/90.;
 var gap=0.;var hits=0.;
 let search=.24/texel;
 for(var i=0;i<12;i++){
  let offset=rot*disk[i]*search;
  let dz=receiver+dot(gradient,offset)-textureLoad(shadow,vec2i(uv*dims+offset),layer,0);
  if(dz>.0002){gap+=dz*90.;hits+=1.;}
 }
 if(hits<.5){return 1.;}
 let radius=clamp(gap/hits*.0125/texel,.8,.3/texel);
 let count=select(12,16,cam.quality>1.5);
 var sum=0.;
 for(var i=0;i<count;i++){
  let offset=rot*disk[i]*radius;
  sum+=textureSampleCompareLevel(shadow,pcf,uv+offset/dims,layer,receiver+dot(gradient,offset));
 }
 return sum/f32(count);
}
fn visibility(p:vec3f,n:vec3f,phase:f32,cheap:bool)->f32{
 let a=abs(sunClip(p,0).xy);
 let k=smoothstep(.84,.97,max(a.x,a.y));
 var s=1.;
 if(k<1.){s=pcss(p,n,phase,cheap,0);}
 if(k>0.){
  let b=abs(sunClip(p,1).xy);
  var far=.6;
  if(max(b.x,b.y)<.995){far=pcss(p,n,phase,cheap,1);}
  s=mix(s,far,k);
 }
 return s;
}
struct Tap { color:vec3f, height:f32, normal:vec2f, rough:f32, ao:f32 }
fn big(uv:vec2f,layer:i32,dx:vec2f,dy:vec2f)->Tap{
 let a=textureSampleGrad(bigA,smp,uv,layer,dx,dy);let b=textureSampleGrad(bigB,smp,uv,layer,dx,dy);
 return Tap(a.rgb,a.a,b.xy*2.-1.,b.z,b.w);
}
fn blend(a:Tap,b:Tap,k:f32)->Tap{
 return Tap(mix(a.color,b.color,k),mix(a.height,b.height,k),mix(a.normal,b.normal,k),mix(a.rough,b.rough,k),mix(a.ao,b.ao,k));
}
// Two rotated copies at unrelated scales hide the tile without blurring it.
fn varied(uv:vec2f,layer:i32,dx:vec2f,dy:vec2f,mask:f32)->Tap{
 let r=mat2x2f(.7986,.6018,-.6018,.7986)*.83;
 let a=big(uv,layer,dx,dy);
 var b=big(r*uv+.37,layer,r*dx,r*dy);
 b.normal=transpose(mat2x2f(.7986,.6018,-.6018,.7986))*b.normal;
 let k=clamp((mask-.5)*5.+(b.height-a.height)*1.4+.5,0.,1.);
 return blend(a,b,k);
}
fn over(a:Tap,b:Tap,w:f32)->Tap{
 let k=clamp((w*2.4-1.2)+(b.height-a.height)*1.1+(w-.5)*.6+.5,0.,1.)*smoothstep(0.,.12,w);
 return blend(a,b,k);
}
// Noise projected along the three object axes, for sculpted parts without UVs.
fn solid(l:vec3f,g:vec3f,s:f32)->f32{
 let w=pow(abs(g),vec3f(6.));let q=l*s;
 return (noise(q.yz)*w.x+noise(q.zx+17.)*w.y+noise(q.xy+31.)*w.z)/max(1e-4,w.x+w.y+w.z);
}
struct Paint { d:f32, thick:f32 }
fn paint(uv:vec2f,s:f32,age:f32)->Paint{
 var p=uv*2.-1.;
 p+=.05*(vec2f(noise(p*5.+s),noise(p*5.+s+31.))-.5);
 let a=atan2(p.y,p.x);let r=length(p);
 let spike=pow(.5+.5*sin(a*(9.+floor(fract(s)*5.))+s+2.2*sin(a*3.+s*2.)),5.);
 let edge=.27+.33*spike*noise(vec2f(a*3.+s,s))+.17*(fbm(p*7.+s)-.45)+.07*sin(a*3.+s);
 var d=edge-r;
 // Jittered droplets thrown outwards.
 for(var j=0;j<2;j++){
  let f=select(5.,11.,j==1);let c=floor(p*f);
  let h=hash(c+s+f32(j)*7.);let o=vec2f(hash(c+s*1.3+3.),hash(c+s*1.7+9.));
  let q=(fract(p*f)-.25-.5*o);let dir=normalize(p+.001);
  let e=vec2f(dot(q,dir)*.62,dot(q,vec2f(-dir.y,dir.x)));
  if(h>.63+r*.22 && r<.92){d=max(d,((h-.6)*.52-length(e))/f*2.);}
 }
 let col=floor(p.x*7.+s);let run=hash(vec2f(col,s));
 let line=.055*run-abs(fract(p.x*7.+s)-.5+.12*sin(p.y*9.+s))/7.*2.;
 if(p.y>0. && run>.55 && abs(p.x)<.3){d=max(d,min(line,(.2+.62*clamp(age*.68,0.,1.)*run)-p.y));}
 return Paint(d,smoothstep(0.,.11,d)*(.6+.4*noise(p*6.+s)));
}
@fragment fn fs(f:Output,@builtin(front_facing) front:bool)->Lit{
 let k=i32(f.info.x);
 var uv=f.uv;
 let p=f.wp;
 let eye=cam.eye-p;
 let v=normalize(eye);
 let dist=length(eye);
 let grain=dither(f.clip.xy);
 let dx=dpdx(p);let dy=dpdy(p);let ux=dpdx(uv);let uy=dpdy(uv);
 let geo=normalize(f.normal);
 var n=geo;
 var albedo=pow(f.tint.rgb,vec3f(2.2));
 var rough=f.info.y;
 var metal=0.;
 var ao=1.;
 var bump=vec2f(0.);
 var through=vec3f(0.);
 var glow=vec3f(0.);
 let layer=cutout(k);
 let plant=layer>=0 || k==26;
 let crown=k==9 || k==27;
 let boxy=f.tint.w>.5 && f.tint.w<1.5;
 // Distance to the nearest box edge drives both rounded corners and wear.
 var rim=1.;
 if(boxy){
  let half=f.dims*.5-abs(f.local);let g=abs(f.face);
  let e=half+g*9.;
  rim=min(e.x,min(e.y,e.z));
  let r=select(.007,.016,k==5);
  if(min(f.dims.x,min(f.dims.y,f.dims.z))>.012){
   let s=sign(f.local)*(1.-smoothstep(vec3f(0.),vec3f(r),e));
   n=normalize(n+(f.ax*s.x+f.ay*s.y+cross(f.ax,f.ay)*s.z)*.85);
  }
 }
 if(layer>=0){
  let bias=select(.75,.45,crown);
  let c=textureSampleGrad(smallA,smp,uv,layer,ux*bias,uy*bias);
  if(!front && !crown){n=-n;}
  albedo*=mix(c.rgb,vec3f(luma(c.rgb)),select(.12,.34,crown))*select(1.,1.08,crown);
  rough=.62;
  if(crown){
   let mid=normalize(vec3f(f.local.x,(f.local.y-f.dims.y*8.)*.35,f.local.z)+.001);
   n=normalize(mix(n*sign(dot(n,v)+.0001),normalize(f.ax*mid.x+vec3f(0,1,0)*mid.y+cross(f.ax,f.ay)*mid.z),.62)+vec3f(0,.18,0));
   ao=.34+.66*smoothstep(.6,3.4,length(f.local.xz));
   albedo*=mix(vec3f(.82,.80,.80),vec3f(1.18,1.02,.86),noise(p.xz*.9+f.info.z*40.));
   through=albedo*vec3f(1.05,.90,.50);
  }else{
   ao=smoothstep(-.05,.3,f.wp.y)*.6+.4;
   n=normalize(n+vec3f(0,.75,0));
   through=albedo*vec3f(1.5,1.5,.55);
  }
 }else if(k==1){
  let q=p.xz;
  let wide=fbm(q*.13+3.);let mid=fbm(q*.55+20.);let fine=noise(q*2.7);
  let trail=exp(-pow((abs(q.x+1.6*sin(q.y*.23))-4.4)/1.5,2.))+.8*exp(-pow((q.x-1.5*sin(q.y*.3))/1.25,2.));
  let gu=q*.42;let gx=dpdx(gu);let gy=dpdy(gu);
  var t=varied(gu,0,gx,gy,fine);
  let shift=v.xz/max(.35,v.y)*(t.height-.5)*.022*(1.-smoothstep(5.,11.,dist));
  if(dist<11.){t=varied(gu+shift,0,gx,gy,fine);}
  t.color=mix(t.color,vec3f(luma(t.color)),.28)*vec3f(.84,.80,.74);
  let mossy=smoothstep(.42,.72,wide*.55+mid*.5-trail*.16);
  t=over(t,varied(gu*.9+shift+.31,1,gx*.9,gy*.9,mid),mossy);
  let dirt=smoothstep(.36,.86,trail*.62+mid*.42);
  t=over(t,varied(gu*1.1+shift+.7,2,gx*1.1,gy*1.1,mid),dirt);
  let low=smoothstep(.57,.74,fbm(q*.31+71.)+trail*.09);
  t=over(t,varied(gu*.95+shift+.13,3,gx*.95,gy*.95,fine),low);
  albedo*=t.color*(.72+.56*wide);
  bump=t.normal*1.25;rough=clamp(t.rough*1.04-.12*low,.3,1.);ao=t.ao*mix(.72,1.,t.height);
  // Damp hollows; only the deepest ones hold a little water.
  let pool=smoothstep(.635,.70,fbm(q*.31+71.)+trail*.05-t.height*.09+.02*fine);
  albedo*=1.-.45*smoothstep(.55,.66,fbm(q*.31+71.)+trail*.09);
  rough=mix(rough,.07,pool);bump*=1.-.94*pool;albedo*=1.-.45*pool;ao=mix(ao,1.,pool);
 }else if(k>=2 && k<=6){
  let id=select(select(select(7,6,k==5),5,k==3),4,k==2);
  let t=big(uv,id,ux,uy);
  bump=t.normal*select(1.15,1.5,k==3);rough=t.rough;ao=t.ao;
  let q=select(vec2f(p.x+p.z,p.y),p.xz,abs(geo.y)>.6);
  let stain=fbm(q*1.3+f.info.z*9.);let speck=fbm(q*9.+4.);
  if(k==5){
   // Grey cast concrete under patchy moss instead of a uniform green wall.
   let stone=mix(vec3f(.20,.19,.17),vec3f(.33,.31,.275),speck)*(.7+.6*t.height);
   let grown=smoothstep(.34,.66,stain*.72+.3*speck+.22*(1.-smoothstep(0.,.8,p.y))+.16*max(0.,geo.y));
   albedo=mix(stone,t.color*vec3f(1.0,.92,.95),grown);
   rough=mix(.82,.93,grown);
   albedo*=mix(1.,.62,smoothstep(.5,.75,fbm(vec2f(q.x*3.4,q.y*.45)+8.))*step(abs(geo.y),.6));
  }else{
   albedo*=mix(t.color,vec3f(luma(t.color)),select(.2,0.,k==3))*(.78+.5*stain);
   if(k==3){
    albedo*=1.35*mix(vec3f(.9,.95,1.),vec3f(1.12,.98,.84),stain);
    let side=.5+.5*dot(geo,normalize(vec3f(-.6,.1,.8)));
    let green=smoothstep(.55,.95,side*.55+.42*speck+.5*(1.-smoothstep(.1,2.2,p.y)))*t.height;
    albedo=mix(albedo,vec3f(.055,.075,.022),.75*green);
   }else{
    // Silvered timber, dark water runs and pale worn arrises.
    let sun=smoothstep(.35,.75,stain*.8+.25*max(0.,geo.y)+.1);
    albedo=mix(albedo,vec3f(luma(albedo))*vec3f(1.16,1.1,1.02)*1.35,.5*sun);
    let runs=smoothstep(.5,.78,fbm(vec2f(q.x*5.,q.y*.6)+2.))*step(abs(geo.y),.6);
    albedo*=1.-.42*runs;
    if(boxy){
     let worn=1.-smoothstep(.002,.013,rim+.012*(speck-.45));
     albedo=mix(albedo,albedo*1.7+vec3f(.035,.026,.017),worn*.6);
     ao*=mix(.62,1.,smoothstep(0.,.012,rim+.5*worn*.02));
    }
   }
  }
  // Splashed soil and damp rise from the ground, broken up by noise.
  if(k!=3 || p.y<.6){
   let h=p.y+.22*(speck-.5)+.12*(stain-.5);
   let soil=1.-smoothstep(.02,.34,h);
   albedo=mix(albedo,vec3f(.052,.037,.022)*(.7+.7*speck),soil*.72);
   albedo*=1.-.22*(1.-smoothstep(.25,.7,h));
  }
  if(geo.y>.7 && p.y>.5){
   let dust=smoothstep(.42,.7,speck*.6+stain*.5);
   albedo=mix(albedo,vec3f(.10,.075,.038),.5*dust);
  }
 }else if(k==18 || (k>=30 && k<=32)){
  let id=select(5,k-24,k>=30);
  let c=textureSampleGrad(smallA,smp,uv,id,ux,uy).rgb;
  let b=textureSampleGrad(smallB,smp,uv,id,ux,uy);
  bump=b.xy*2.-1.;rough=clamp(b.z,.42,.97);ao=b.w;
  if(k==18){
   albedo*=mix(c,vec3f(luma(c)),.5)*1.55;
   let dirt=fbm(vec2f(f.local.x*7.+f.local.z*5.,f.local.y*7.)+f.info.z);
   let low=1.-smoothstep(.12,.75,p.y+.35*(dirt-.5));
   albedo=mix(albedo,vec3f(.085,.06,.036),.55*low+.16*smoothstep(.55,.7,dirt));
   rough=max(rough,.7);
  }else{albedo*=c*select(1.3,1.,k==30);}
 }else if(k==10 || k==17){
  let tile=vec2f(f32(i32(f.info.z)%4),floor(f.info.z/4.));
  let c=textureSampleGrad(smallA,smp,(uv+tile)*.25,select(9,10,k==17),ux*.25,uy*.25);
  let wear=fbm(p.xy*vec2f(3.,21.)+p.z*3.)*.6+.4*fbm((p.xy+p.zz)*34.);
  if(k==10){
   if(c.a<.5 || wear>.64){discard;}
   albedo=vec3f(.44,.40,.30)*(.55+.62*fbm(p.xy*7.+p.z*7.))*smoothstep(.66,.5,wear);
   rough=.72;
  }else{
   if(c.a<.42){discard;}
   albedo=c.rgb*(.62+.3*noise(uv*40.));rough=.8;
  }
 }else if(k==12){
  let age=select(9.,cam.time-f.effect.x,f.effect.x>0.);
  let d=paint(uv,f.info.z,age);
  if(d.d<.004*grain){discard;}
  let gx=dpdx(d.thick);let gy=dpdy(d.thick);
  let slope=(cross(dy,geo)*gx+cross(geo,dx)*gy)*sign(dot(cross(dx,dy),geo))/max(1e-9,length(cross(dx,dy)));
  n=normalize(geo-clamp(slope*.0045,vec3f(-1.2),vec3f(1.2)));
  let fresh=f.effect.x>0.;
  let grime=fbm(uv*9.+f.info.z);
  if(fresh){rough=.16+.2*(1.-d.thick);albedo*=.8+.3*d.thick;}
  else{albedo=mix(albedo,vec3f(luma(albedo)),.18)*(.42+.38*grime)*(.7+.4*d.thick);rough=.55+.3*grime;if(grime>.63){discard;}}
 }else if(k==34){
  albedo=mix(albedo,vec3f(.09,.07,.045),.35+.3*fbm(p.xz*60.));rough=.42;
 }else if(k==13){
  rough=.18;glow=albedo*.1;
 }else if(k==14){
  // Moulded rubber and coarse nylon.
  let g=fbm(uv*vec2f(90.,60.));let dust=fbm(p.xy*11.+p.z*7.);
  albedo*=.72+.5*g;rough=clamp(rough+.12*(g-.4)+.1*dust,.56,.95);albedo+=.011;
  albedo=mix(albedo,vec3f(.09,.07,.048),.16*smoothstep(.45,.72,dust));
 }else if(k==15 || k==33){
  // Anodised shell; bare metal shows through on edges and scratches.
  let g=noise(uv*vec2f(210.,34.)+f.info.z*70.);let w=fbm(uv*13.+f.info.z*50.);
  let scratch=smoothstep(.93,.99,noise(vec2f(uv.x*23.+uv.y*140.,uv.y*19.-uv.x*31.)+f.info.z*31.))*step(.5,w);
  var bare=scratch*.6;
  if(boxy){bare=max(bare,(1.-smoothstep(.0002,.0011,rim+.0012*(w-.4)))*.8);}
  if(k==33){
   metal=1.;albedo=mix(vec3f(.43,.42,.40),vec3f(.30,.285,.26),w);rough=.3+.24*w+.08*g;
   if(f.tint.r>f.tint.b*1.3){let rust=smoothstep(.38,.6,w);albedo=mix(albedo,vec3f(.13,.055,.022),rust);metal=1.-rust;rough=mix(rough,.9,rust);}
  }else{
   rough=clamp(rough*1.02+.15*(w-.4)+.05*g,.34,.8);albedo+=.006;
   metal=step(.5,bare);albedo=mix(albedo*(.85+.25*w),vec3f(.46,.45,.43),metal);
  }
 }else if(k==22){
  // Mirrored polycarbonate lens.
  metal=1.;albedo=mix(albedo*1.7,vec3f(.42,.37,.28),.25);rough=.09+.09*smoothstep(.5,.75,fbm(uv*vec2f(9.,5.)));
 }else if(k>=35 && k<=42){
  // Sculpted equipment: UV carries baked occlusion and convex edge wear.
  let l=f.local;let g=f.face;let cavity=f.uv.x;let ridge=f.uv.y;
  let px=length(dpdx(l))+length(dpdy(l));
  let broad=solid(l,g,28.);let mid=solid(l+.31,g,110.);let fine=solid(l+.7,g,420.);
  ao=cavity;var relief=0.;var depth=0.;
  let near=1.-smoothstep(.0005,.0016,px);
  if(k==35){
   // Matte anodising, rubbed to bare aluminium on the arrises.
   let bare=smoothstep(.62,.80,ridge*.62+.34*mid+.28*fine)*step(.12,ridge);
   let nick=smoothstep(.95,.99,solid(l*vec3f(1.,1.,.10)+.2,g,520.))*step(.70,broad)*.5;
   metal=max(bare,nick);
   rough=clamp(rough+.16*(broad-.5)+.10*(fine-.5),.28,.8);
   albedo=mix(albedo*(.8+.4*broad),vec3f(.50,.49,.47),metal);rough=mix(rough,.34,metal);
   relief=fine;depth=.00006;
  }else if(k==36){
   // Moulded polymer: fine grain, pale scuffs on the edges.
   relief=solid(l,g,1300.);depth=.00016;
   albedo*=.78+.44*broad;
   albedo+=vec3f(.030,.029,.027)*smoothstep(.45,.85,ridge*.7+.45*mid);
   rough=clamp(rough+.14*(mid-.5)-.10*ridge,.3,.92);
  }else if(k==37){
   metal=1.;albedo*=.75+.5*mid;rough=clamp(rough+.2*(broad-.4)+.1*fine,.2,.6);
  }else if(k==38){
   // Loader shell with dried paint and dull scuffs.
   let spot=solid(l+.011*broad,g,150.)*.72+.28*solid(l,g,390.);
   let dried=smoothstep(.80,.815,spot);let scuff=smoothstep(.55,.8,solid(l*vec3f(1.,1.,.3),g,190.));
   relief=dried*2.+.12*fine;depth=.0004;
   albedo=albedo*(.75+.45*broad)+vec3f(.022)*smoothstep(.4,.8,ridge*.8+.4*mid);
   albedo*=1.+.45*scuff;rough=clamp(rough+.14*(broad-.5)+.14*scuff,.36,.85);
   albedo=mix(albedo,vec3f(.50,.27,.012)*(.6+.6*broad),dried);rough=mix(rough,.38,dried);
  }else if(k==41){
   let chip=step(.66,ridge*.4+.5*mid+.25*fine);
   albedo=mix(albedo*(.75+.35*broad),vec3f(.03),chip);rough=mix(rough,.6,chip);
  }else{
   // Cloth: thread relief along two object directions.
   let t=(l.z+l.x*.6)*select(1500.,900.,k==40);let r=(l.y+l.x*.35)*select(1500.,900.,k==40);
   let cloth=1.-smoothstep(.0004,.0011,px);
   relief=sin(t)*sin(r)*cloth;depth=select(.00012,.0002,k==40);
   albedo*=(.72+.5*broad)*(1.+.16*relief)*(.55+.45*cavity);
   if(k==42){
    let c=solid(l+.02*mid,g,24.);let d=solid(l*vec3f(1.,1.,.8)+3.,g,31.);
    let camo=mix(mix(vec3f(.62,.68,.42),vec3f(1.25,1.08,.72),smoothstep(.47,.5,c)),vec3f(.2,.21,.17),smoothstep(.60,.625,d));
    albedo*=camo;
   }
   if(k==39){
    // Grip side of the glove is smoother and darker leather.
    albedo*=mix(1.,.62,smoothstep(.5,.62,solid(l+9.,g,17.)));
   }
   albedo+=vec3f(.020,.018,.014)*ridge;rough=clamp(rough+.1*(mid-.5),.7,.96);
  }
  let hx=dpdx(relief)*depth*near;let hy=dpdy(relief)*depth*near;
  let area=cross(dx,dy);
  let slope=(cross(dy,geo)*hx+cross(geo,dx)*hy)*sign(dot(area,geo))/max(1e-10,length(area));
  n=normalize(geo-clamp(slope,vec3f(-.5),vec3f(.5)));
  // Dust settles in recesses and on upward faces.
  let dust=(.30*(1.-cavity)+.16*max(0.,geo.y))*smoothstep(.35,.75,broad*.6+mid*.5);
  albedo=mix(albedo,vec3f(.115,.088,.055),dust*(1.-metal));rough=mix(rough,.9,dust*(1.-metal));
 }else if(k==28){
  albedo=mix(albedo,vec3f(luma(albedo)),.35)*(.1+.45*uv.x+.1*uv.y);rough=.85;
 }else if(k==26){
  if(!front){n=-n;}
  albedo*=.25+1.0*uv.y;rough=.6;n=normalize(n+vec3f(0,.8,0));
  ao=.4+.6*uv.y;through=albedo*vec3f(1.3,1.35,.4);
 }else{
  albedo*=.85+.3*fbm(p.xy*9.+p.z*9.);
  if(boxy && f.info.w<.5){
   // Painted boards chip along the arrises.
   let chip=fbm((p.xy+p.zz)*23.);
   if(chip>.56+min(.2,rim*3.)){albedo=vec3f(.12,.085,.055);rough=.9;}
  }
 }
 if(any(bump!=vec2f(0.))){
  let t=cross(dy,n)*ux.x+cross(n,dx)*uy.x;
  let bi=cross(dy,n)*ux.y+cross(n,dx)*uy.y;
  let inv=inverseSqrt(max(max(dot(t,t),dot(bi,bi)),1e-16));
  n=normalize(n+bump.x*t*inv-bump.y*bi*inv);
 }
 if(f.effect.w>.5){
   let rel=p-f.effect.xyz;
   let radius=.13+.11*fbm(p.xy*17.+p.z*9.);
   if(length(rel)<radius){
    albedo=select(vec3f(.01,.27,.58),vec3f(.78,.38,.006),f.effect.w>1.5);rough=.2;metal=0.;
   }
 }
 // Geometric specular antialiasing.
 let nx=dpdx(n);let ny=dpdy(n);
 let alpha=clamp(rough*rough+min(.18,.35*(dot(nx,nx)+dot(ny,ny))),.004,1.);
 rough=sqrt(alpha);
 let l=cam.light;
 let h=normalize(l+v);
 let nv=clamp(abs(dot(n,v)),.02,1.);
 let raw=dot(n,l);
 let nl=clamp(raw,0.,1.);
 let nh=max(dot(n,h),0.);
 let a2=alpha*alpha;
 let den=nh*nh*(a2-1.)+1.;
 let F0=mix(vec3f(.04),albedo,metal);
 let F=F0+(1.-F0)*pow(1.-clamp(dot(v,h),0.,1.),5.);
 let V=.5/max(.001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
 let spec=F*(a2/(den*den))*V;
 let diffuse=albedo*(1.-metal);
 // Held equipment must not be darkened by the player's own shadow body.
 let vis=visibility(p+cam.light*select(0.,1.1,f.info.w>.5),select(geo,n,plant),2.*PI*grain,plant || k==28)*select(1.,smoothstep(0.,.45,f.uv.x),k>=35 && k<=42);
 // The sun term omits 1/pi because the light is given as reflected radiance.
 var color=(diffuse*(1.-F*.6)*select(nl,.25+.65*nl,plant)+spec*nl*select(1.,.35,plant))*SUN*vis;
 if(plant){
  let forward=pow(max(0.,dot(-v,l)),3.);
  color+=through*SUN*vis*(.08+.34*forward)*(1.-.6*nl);
 }
 // Baked light inside the arena; panorama above the barricades.
 let open=smoothstep(4.,13.,p.y);
 let probe=irradiance(p,n);
 let above=skyColor(n,8.5)*.52;
 var fill=mix(probe,above,open);
 if(plant){fill=mix(fill,mix(irradiance(p,-n),above,open),.35);}
 if(k==1){
  var occlusion=1.;
  for(var i=0;i<16;i++){
   let c=cam.contacts[i];let d=p.xz-c.xz;
   occlusion*=1.-c.w*max(0.,1.-c.y)*.62*pow(max(0.,1.-dot(d,d)*1.5),2.);
  }
  ao*=occlusion;
 }
 let ambient=diffuse*fill*ao;
 // Split-sum environment reflection with occlusion taken from the probes.
 let r=reflect(-v,n);
 let env=vec4f(-1.,-.0275,-.572,.022)*rough+vec4f(1.,.0425,1.04,-.04);
 let a004=min(env.x*env.x,exp2(-9.28*nv))*env.x+env.y;
 let brdf=(F0*(-1.04*a004+env.z)+(1.04*a004+env.w))*select(1.,.3,plant);
 let around=mix(irradiance(p,r),skyColor(r,8.5)*.52,open);
 let wide=skyColor(r,8.5);
 let shade=clamp(mix(vec3f(luma(around)/max(.02,luma(wide))),around/max(vec3f(.02),wide),.8),vec3f(0.),vec3f(1.));
 let mirror=min(skyColor(r,lobe(rough)),vec3f(9.))*shade*mix(.6,1.,ao);
 color+=mirror*brdf;
 var o:Lit;
 o.color=vec4f(min(color+ambient+glow,vec3f(60.)),1.);
 o.ambient=vec4f(ambient,luma(brdf)*(1.-smoothstep(.22,.42,rough)));
 o.surface=vec4f(oct(n),rough,select(0.,1.,plant));
 o.motion=vec2f(1,-1)*(f.now.xy/f.now.z-f.before.xy/max(f.before.z,.001))*.5;
 return o;
}
