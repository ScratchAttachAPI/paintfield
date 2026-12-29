struct View {
 eye:vec3f, time:f32, right:vec3f, fov:f32, up:vec3f, aspect:f32, back:vec3f, quality:f32,
 light:vec3f, width:f32, lx:vec3f, height:f32, ly:vec3f, frame:f32,
 jitter:vec4f, near:vec4f,
 oldEye:vec3f, oldTime:f32, oldRight:vec3f, oldFov:f32, oldUp:vec3f, oldAspect:f32, oldBack:vec3f, reset:f32,
 contacts:array<vec4f,16>,
 visor:vec4f, lens:vec4f,
 splats:array<vec4f,6>, puffs:array<vec4f,8>, puffy:array<vec4f,2>
}
@group(0) @binding(0) var<uniform> cam:View;
const SUN=vec3f(6.1,5.05,3.95);
const PI=3.14159265;
const NEAR=.022;
// Keep the panorama's own sun aligned with the directional light.
const SKY_TURN=.4346;
fn skyUV(d:vec3f)->vec2f{
 return vec2f(SKY_TURN+atan2(d.x,-d.z)*.159155,.5-asin(clamp(d.y,-1.,1.))*.31831);
}
// Mip level whose footprint matches the width of the reflection lobe.
fn lobe(rough:f32)->f32{return clamp(8.2+1.3*log2(max(rough,.01)),0.,8.2);}
fn luma(c:vec3f)->f32{return dot(c,vec3f(.2126,.7152,.0722));}
fn hash(p:vec2f)->f32{
 var q=fract(vec3f(p.xyx)*vec3f(.1031,.103,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
// Value noise baked once at load time; it repeats every 64 units.
@group(0) @binding(13) var noises:texture_2d<f32>;
@group(0) @binding(14) var tiled:sampler;
fn noise(p:vec2f)->f32{return textureSampleLevel(noises,tiled,p/64.,0.).r;}
fn fbm(p:vec2f)->f32{
 let r=mat2x2f(.8,.6,-.6,.8);
 let a=r*p*2.03+17.1;let b=r*a*2.01+9.2;
 return noise(p)*.54+noise(a)*.29+noise(b)*.17;
}
// Interleaved gradient noise, shifted every frame for temporal accumulation.
fn dither(p:vec2f)->f32{
 let q=p+5.588238*(cam.frame%64.);
 return fract(52.9829189*fract(dot(q,vec2f(.06711056,.00583715))));
}
const disk=array<vec2f,16>(
 vec2f(.11,.09),vec2f(-.39,.29),vec2f(.06,-.68),vec2f(.52,.67),
 vec2f(-.92,-.16),vec2f(.41,-.25),vec2f(-.15,.63),vec2f(-.39,-.74),
 vec2f(.91,.33),vec2f(-.25,-.08),vec2f(.28,-.93),vec2f(.12,.87),
 vec2f(-.79,.48),vec2f(.79,-.48),vec2f(.45,.21),vec2f(-.5,-.39)
);
// Cascade 0 follows the camera, cascade 1 covers the whole arena.
fn sunClip(p:vec3f,layer:i32)->vec3f{
 let q=vec2f(dot(p,cam.lx),dot(p,cam.ly));
 let z=.5-dot(p,cam.light)/90.;
 if(layer==0){return vec3f((q-cam.near.xy)/cam.near.z,z);}
 return vec3f(q/31.,z);
}
