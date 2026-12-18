import{B as e,E as t,j as n}from"./registry-asj7V8TQ.js";import{$ as r,D as i,Jt as a,P as o,V as s,Zt as c,dn as l,l as u,pn as d,s as f}from"./three.core-C0FbQzHz.js";var p=null;function m(){return p||=new r(1,1)}function h(t,n,r,i=1){let a=Math.max(0,i),o=Math.abs(t-n);if(r<=1e-6)return o>1e-6?a:0;let s=e(o/r,0,1);return s*s*(3-2*s)*a}var g=`
out vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,_=`
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform float uHasTex;
uniform vec2 uTexSize;
uniform float uMaxLod;
uniform float uAspect;
uniform float uCornerRadiusFrac;
uniform float uBorderWidthFrac;
uniform vec3 uBorderColor;
uniform float uAlpha;
uniform float uDesat;
uniform float uBlur;
uniform float uBrightness;
uniform vec3 uTint;
uniform float uTintStrength;
uniform float uSoftEdge;
uniform vec2 uCropScale;
uniform vec2 uCropOffset;
uniform float uDebugDof;

float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + vec2(radius);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

vec4 sampleMipBlurred(vec2 uv, float blurNorm) {
  float lod = clamp(blurNorm, 0.0, 1.0) * uMaxLod;
  vec4 center = textureLod(uTex, uv, lod);
  if (blurNorm <= 0.015) {
    return center;
  }

  float mipScale = exp2(lod);
  vec2 stepUv = (mipScale / max(uTexSize, vec2(64.0))) * (0.65 + blurNorm * 1.45);
  vec4 acc = center * 0.24;
  float wEdge = 0.095;
  acc += textureLod(uTex, clamp(uv + vec2(stepUv.x, 0.0), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv - vec2(stepUv.x, 0.0), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv + vec2(0.0, stepUv.y), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv - vec2(0.0, stepUv.y), 0.0, 1.0), lod) * wEdge;

  vec2 diag = stepUv * 0.7071;
  acc += textureLod(uTex, clamp(uv + vec2(diag.x, diag.y), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv + vec2(-diag.x, diag.y), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv + vec2(diag.x, -diag.y), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv + vec2(-diag.x, -diag.y), 0.0, 1.0), lod) * wEdge;
  return acc;
}

void main() {
  vec2 halfSize = vec2(max(0.1, uAspect) * 0.5, 0.5);
  vec2 p = (vUv - 0.5) * vec2(max(0.1, uAspect), 1.0);
  float maxRadius = min(halfSize.x, halfSize.y);
  float radius = clamp(uCornerRadiusFrac, 0.0, maxRadius);

  float dOuter = sdRoundedBox(p, halfSize, radius);
  float aa = max(fwidth(dOuter), 0.002);
  float outerMask = 1.0 - smoothstep(-aa - uSoftEdge, aa, dOuter);
  if (outerMask <= 0.001 || uAlpha <= 0.001) {
    discard;
  }

  float borderW = clamp(uBorderWidthFrac, 0.0, 0.25) * max(0.1, uAspect);
  float photoMask = 1.0;
  if (borderW > 0.0001) {
    vec2 innerHalf = max(halfSize - vec2(borderW), vec2(0.005));
    float innerRadius = max(radius - borderW, 0.0);
    float dInner = sdRoundedBox(p, innerHalf, innerRadius);
    photoMask = 1.0 - smoothstep(-aa, aa, dInner);
  }

  vec2 cropUv = (vUv - 0.5) * uCropScale + 0.5 + uCropOffset;
  cropUv = clamp(cropUv, 0.0, 1.0);

  vec3 photoRgb = vec3(0.16, 0.19, 0.25);
  if (uHasTex > 0.5) {
    photoRgb = sampleMipBlurred(cropUv, uBlur).rgb;
  }

  float luma = dot(photoRgb, vec3(0.2126, 0.7152, 0.0722));
  photoRgb = mix(photoRgb, vec3(luma), clamp(uDesat, 0.0, 1.0));
  photoRgb *= uBrightness;
  photoRgb = mix(photoRgb, photoRgb * uTint, clamp(uTintStrength, 0.0, 1.0));

  vec3 finalRgb = mix(uBorderColor, photoRgb, photoMask);

  if (uDebugDof > 0.5) {
    vec3 sharpCol = vec3(0.13, 0.77, 0.37);
    vec3 midCol = vec3(0.96, 0.62, 0.04);
    vec3 farCol = vec3(0.93, 0.28, 0.60);
    float b = clamp(uBlur, 0.0, 1.0);
    vec3 heat = b < 0.5
      ? mix(sharpCol, midCol, b * 2.0)
      : mix(midCol, farCol, (b - 0.5) * 2.0);
    finalRgb = mix(finalRgb, heat, 0.72);
  }

  fragColor = vec4(finalRgb, outerMask * clamp(uAlpha, 0.0, 1.0));
}
`,v=class{mesh;material;constructor(e=1.5){this.material=new c({glslVersion:i,vertexShader:g,fragmentShader:_,transparent:!0,depthWrite:!0,side:2,uniforms:{uTex:{value:null},uHasTex:{value:0},uTexSize:{value:new l(512,512)},uMaxLod:{value:5},uAspect:{value:e},uCornerRadiusFrac:{value:0},uBorderWidthFrac:{value:0},uBorderColor:{value:new u(`#FFFFFF`)},uAlpha:{value:1},uDesat:{value:0},uBlur:{value:0},uBrightness:{value:1},uTint:{value:new u(`#FFFFFF`)},uTintStrength:{value:0},uSoftEdge:{value:0},uCropScale:{value:new l(1,1)},uCropOffset:{value:new l(0,0)},uDebugDof:{value:0}}}),this.mesh=new s(m(),this.material),this.mesh.frustumCulled=!0}setDimensions(e,t){let n=Math.max(.001,t),r=Math.max(.001,e);this.mesh.scale.set(r,n,1),this.material.uniforms.uAspect.value=r/n}setTexture(e,t=512,n=512){this.material.uniforms.uTex.value=e,this.material.uniforms.uHasTex.value=+!!e,this.material.uniforms.uTexSize.value.set(t,n);let r=Math.max(64,t,n);this.material.uniforms.uMaxLod.value=Math.min(6.5,Math.max(1,Math.log2(r)-3))}setStyle(e){let t=this.material.uniforms;e.cornerRadiusFrac!==void 0&&(t.uCornerRadiusFrac.value=e.cornerRadiusFrac),e.borderWidthFrac!==void 0&&(t.uBorderWidthFrac.value=e.borderWidthFrac),e.borderColor!==void 0&&t.uBorderColor.value.set(e.borderColor),e.alpha!==void 0&&(t.uAlpha.value=e.alpha),e.desat!==void 0&&(t.uDesat.value=e.desat),e.blur!==void 0&&(t.uBlur.value=e.blur),e.brightness!==void 0&&(t.uBrightness.value=e.brightness),e.tint!==void 0&&t.uTint.value.set(e.tint),e.tintStrength!==void 0&&(t.uTintStrength.value=e.tintStrength),e.softEdge!==void 0&&(t.uSoftEdge.value=e.softEdge),e.cropScale!==void 0&&t.uCropScale.value.set(e.cropScale[0],e.cropScale[1]),e.cropOffset!==void 0&&t.uCropOffset.value.set(e.cropOffset[0],e.cropOffset[1]),e.debugDof!==void 0&&(t.uDebugDof.value=+!!e.debugDof)}dispose(){this.material.dispose()}},y=`
varying vec2 vUv;
uniform vec4 uRect; // xCenterNdc, yCenterNdc, widthNdc, heightNdc

void main() {
  vUv = uv;
  vec2 posNdc = uRect.xy + position.xy * uRect.zw;
  gl_Position = vec4(posNdc, 0.0, 1.0);
}
`,b=`
precision highp float;
varying vec2 vUv;

uniform sampler2D uTex;
uniform float uAlpha;

void main() {
  vec4 tex = texture2D(uTex, vUv);
  float a = tex.a * uAlpha;
  if (a <= 0.002) discard;
  gl_FragColor = vec4(tex.rgb, a);
}
`,x=class{mesh;material;canvas;ctx;texture;lastKey=``;constructor(e=1024,t=256,n=960){this.canvas=document.createElement(`canvas`),this.canvas.width=e,this.canvas.height=t,this.ctx=this.canvas.getContext(`2d`),this.texture=new f(this.canvas),this.texture.colorSpace=a,this.texture.minFilter=o,this.texture.magFilter=o,this.texture.generateMipmaps=!1,this.material=new c({vertexShader:y,fragmentShader:b,transparent:!0,depthTest:!1,depthWrite:!1,uniforms:{uTex:{value:this.texture},uAlpha:{value:1},uRect:{value:new d(0,0,1.5,.35)}}}),this.mesh=new s(m(),this.material),this.mesh.frustumCulled=!1,this.mesh.renderOrder=n}setRect(e,t,n,r){let i=(e+n*.5)*2-1,a=1-(t+r*.5)*2;this.material.uniforms.uRect.value.set(i,a,n*2,r*2)}setAlpha(e){this.material.uniforms.uAlpha.value=e,this.mesh.visible=e>.002}updateText(e){let r=JSON.stringify(e);if(r===this.lastKey)return;this.lastKey=r;let i=this.ctx;if(!i)return;let a=this.canvas.width,o=this.canvas.height;i.clearRect(0,0,a,o);let s=(e.uppercase?e.text.toUpperCase():e.text).trim();if(!s){this.texture.needsUpdate=!0;return}let c=e.fontFamily??`Barlow Condensed`,l=n(c),u=e.fontWeight??`600`,d=1.1,f=t(s,{width:a*.9,height:o*.82},{fontName:c,fontWeight:u,minFontSize:Math.max(12,Math.round(o*.14)),maxFontSize:Math.round(o*.68),lineHeightRatio:d,wordWrap:(e.maxLines??2)>1,letterSpacing:(e.letterSpacingEm??.18)*(o*.35)});i.save(),i.fillStyle=e.color??`#FFFFFF`,i.font=`${u} ${f.fontSize}px ${l}`,i.textBaseline=`middle`;let p=e.align??`center`;i.textAlign=p,e.shadowColor&&(i.shadowColor=e.shadowColor,i.shadowBlur=e.shadowBlur??Math.round(o*.06));let m=(e.letterSpacingEm??.18)*f.fontSize;`letterSpacing`in i&&(i.letterSpacing=`${m}px`);let h=p===`left`?a*.05:p===`right`?a*.95:a*.5,g=f.fontSize*d,_=(o-f.lines.length*g)*.5+g*.5;f.lines.forEach((e,t)=>{i.fillText(e,h,_+t*g)}),i.restore(),this.texture.needsUpdate=!0}dispose(){this.texture.dispose(),this.material.dispose()}};function S(e=512,t=Math.PI*.55){let n=document.createElement(`canvas`);n.width=e,n.height=e;let r=n.getContext(`2d`),i=new f(n);i.colorSpace=a,i.minFilter=o,i.magFilter=o;let s=(n,a=`#FFFFFF`)=>{if(!r)return;r.clearRect(0,0,e,e);let o=e*.5,s=e*.5,c=e*.44,l=t*Math.min(1,Math.max(0,n));if(l<=.005){i.needsUpdate=!0;return}r.save(),r.strokeStyle=a,r.lineCap=`round`,r.lineWidth=Math.max(2,e*.014),r.globalAlpha=.25*Math.min(1,n*1.4),r.beginPath(),r.arc(o,s,c*.93,0,Math.PI*2),r.stroke();let u=n*Math.PI*.45-Math.PI*.25;r.globalAlpha=.92,r.beginPath(),r.arc(o,s,c,u,u+l),r.stroke(),r.beginPath(),r.arc(o,s,c,u+Math.PI,u+Math.PI+l),r.stroke(),r.restore(),i.needsUpdate=!0};return s(1),{canvas:n,texture:i,redraw:s}}var C=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`,w=`
precision highp float;
varying vec2 vUv;

uniform vec3 uColor;
uniform float uInnerRadius;
uniform float uOuterRadius;
uniform float uStrength;

void main() {
  if (uStrength <= 0.001) discard;
  vec2 centered = (vUv - 0.5) * vec2(1.18, 1.0);
  float dist = length(centered);
  float vig = smoothstep(uInnerRadius, uOuterRadius, dist) * clamp(uStrength, 0.0, 1.0);
  gl_FragColor = vec4(uColor, vig);
}
`,T=class{mesh;material;constructor(e=`#0B0C0E`,t=.65,n=.36,r=.92){this.material=new c({vertexShader:C,fragmentShader:w,transparent:!0,depthTest:!1,depthWrite:!1,uniforms:{uColor:{value:new u(e)},uInnerRadius:{value:n},uOuterRadius:{value:r},uStrength:{value:t}}}),this.mesh=new s(m(),this.material),this.mesh.frustumCulled=!1,this.mesh.renderOrder=950}update(e){let t=this.material.uniforms;e.color!==void 0&&t.uColor.value.set(e.color),e.strength!==void 0&&(t.uStrength.value=e.strength),e.innerRadius!==void 0&&(t.uInnerRadius.value=e.innerRadius),e.outerRadius!==void 0&&(t.uOuterRadius.value=e.outerRadius),this.mesh.visible=t.uStrength.value>.002}dispose(){this.material.dispose()}};export{h as a,v as i,x as n,m as o,S as r,T as t};