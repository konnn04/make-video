import{V as e}from"./registry-asj7V8TQ.js";import{V as t,Zt as n,a as r,et as i,i as a,l as o}from"./three.core-C0FbQzHz.js";import{o as s}from"./Vignette-Cdg5xIhg.js";var c=`
attribute vec3 aDrift;
attribute float aSize;
attribute float aPhase;

uniform float uTime;
uniform float uPixelRatioHeight;

varying float vAlpha;

void main() {
  vec3 pos = position;
  pos.x += sin(uTime * aDrift.x + aPhase) * 0.45;
  pos.y += cos(uTime * aDrift.y + aPhase * 1.3) * 0.35;
  pos.z += sin(uTime * aDrift.z + aPhase * 0.7) * 0.55;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;

  float dist = max(1.0, -mvPos.z);
  gl_PointSize = clamp((aSize * uPixelRatioHeight) / dist, 2.0, 26.0);
  vAlpha = 0.25 + 0.55 * (0.5 + 0.5 * sin(uTime * 1.1 + aPhase * 2.1));
}
`,l=`
precision highp float;

uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  float soft = smoothstep(0.5, 0.08, r);
  gl_FragColor = vec4(uColor, soft * vAlpha * uOpacity);
}
`,u=class{points;material;geometry;constructor(t={}){let s=Math.max(20,Math.min(60,t.count??42)),u=t.seed??707,d=t.bounds??[14,8,16],f=t.zCenter??0,p=e(u),m=new Float32Array(s*3),h=new Float32Array(s*3),g=new Float32Array(s),_=new Float32Array(s);for(let e=0;e<s;e+=1)m[e*3]=(p()-.5)*d[0],m[e*3+1]=(p()-.5)*d[1],m[e*3+2]=f+(p()-.5)*d[2],h[e*3]=.25+p()*.55,h[e*3+1]=.2+p()*.45,h[e*3+2]=.15+p()*.4,g[e]=.04+p()*.11,_[e]=p()*Math.PI*2;this.geometry=new r,this.geometry.setAttribute(`position`,new a(m,3)),this.geometry.setAttribute(`aDrift`,new a(h,3)),this.geometry.setAttribute(`aSize`,new a(g,1)),this.geometry.setAttribute(`aPhase`,new a(_,1)),this.material=new n({vertexShader:c,fragmentShader:l,transparent:!0,depthWrite:!1,blending:2,uniforms:{uTime:{value:0},uPixelRatioHeight:{value:540},uColor:{value:new o(t.color??`#FDE6B8`)},uOpacity:{value:t.opacity??.55}}}),this.points=new i(this.geometry,this.material),this.points.frustumCulled=!1}update(e,t,n){this.material.uniforms.uTime.value=e,this.material.uniforms.uPixelRatioHeight.value=t,n!==void 0&&(this.material.uniforms.uOpacity.value=n),this.points.visible=this.material.uniforms.uOpacity.value>.002}dispose(){this.geometry.dispose(),this.material.dispose()}},d=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.9999, 1.0);
}
`,f=`
precision highp float;
varying vec2 vUv;

uniform vec3 uInnerColor;
uniform vec3 uOuterColor;
uniform float uTime;
uniform float uSeed;
uniform float uHazeStrength;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    v += amp * noise(p);
    p *= 2.02;
    amp *= 0.5;
  }
  return v;
}

void main() {
  float radial = smoothstep(0.05, 0.95, length((vUv - 0.5) * vec2(1.3, 1.0)));
  vec3 base = mix(uInnerColor, uOuterColor, radial);

  vec2 q = vUv * vec2(3.2, 2.2) + vec2(uTime * 0.04, -uTime * 0.025) + vec2(uSeed * 0.71);
  float haze = fbm(q) * 0.65 + fbm(q * 1.7 - vec2(uTime * 0.03)) * 0.35;
  vec3 smokeTint = mix(uOuterColor, uInnerColor * 1.35, 0.55);
  vec3 col = mix(base, smokeTint, clamp(haze * uHazeStrength, 0.0, 0.55));

  gl_FragColor = vec4(col, 1.0);
}
`,p=class{mesh;material;constructor(e=`#252A32`,r=`#0B0C0E`,i=.38){this.material=new n({vertexShader:d,fragmentShader:f,depthTest:!1,depthWrite:!1,uniforms:{uInnerColor:{value:new o(e)},uOuterColor:{value:new o(r)},uTime:{value:0},uSeed:{value:1},uHazeStrength:{value:i}}}),this.mesh=new t(s(),this.material),this.mesh.frustumCulled=!1,this.mesh.renderOrder=-1e3}update(e){let t=this.material.uniforms;e.innerColor!==void 0&&t.uInnerColor.value.set(e.innerColor),e.outerColor!==void 0&&t.uOuterColor.value.set(e.outerColor),e.timeSec!==void 0&&(t.uTime.value=e.timeSec),e.seed!==void 0&&(t.uSeed.value=e.seed),e.hazeStrength!==void 0&&(t.uHazeStrength.value=e.hazeStrength)}dispose(){this.material.dispose()}};export{u as n,p as t};