import{t as e}from"./CameraRig-CEbSKpRA.js";import{A as t,Jt as n,P as r,V as i,Y as a,Zt as o,b as s,j as c,l,s as u}from"./three.core-C0FbQzHz.js";import{i as d,n as f,o as p,t as m}from"./Vignette-Cdg5xIhg.js";import{B as h,N as g,T as _,U as v,V as y}from"./registry-asj7V8TQ.js";import{a as b,n as x}from"./TexturePool-DrgKwR_v.js";function S(e,t,n){let r=y(n),i=r()>.5,a=r()>.5,o=[];for(let n=0;n<t;n+=1){let r=i?t-1-n:n,s=n%2==0!==a;for(let t=0;t<e;t+=1){let n=s?t:e-1-t;o.push(r*e+n)}}return o}function C(e,t,n,r){let i=Math.hypot(e,t),a=n/200,o=r/200;return i<=a&&i>=o}function w(e,t,n,r={}){let i=Math.max(1,t),a=Math.max(1,n),o=r.wallHeight??1,s=(r.gapPxAt1080??3)/1080*o,c=o/a,l=Math.max(.002,c-s),u=i*c,d=a*c,f=S(i,a,r.seed??909),p=Array(i*a);f.forEach((e,t)=>{p[e]=t});let m=r.outerDiameterPct??84,h=r.innerDiameterPct??44,g=[],_=e.length>0?e:[`demo_sunset_01`];for(let e=0;e<a;e+=1)for(let t=0;t<i;t+=1){let n=e*i+t,r=-u*.5+(t+.5)*c,a=d*.5-(e+.5)*c,s=C(r/o,a/o,m,h),f=p[n]??n;g.push({index:n,col:t,row:e,assetId:_[f%_.length],x:r,y:a,size:l,revealRank:f,inDonut:s})}return g}var T=`
attribute vec4 aShadowParams; // x = cornerRadiusFrac, y = blurFrac, z = opacity, w = aspect
varying vec2 vUv;
varying vec4 vParams;

void main() {
  vUv = uv;
  vParams = aShadowParams;
  vec4 worldPos = instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`,E=`
precision highp float;

varying vec2 vUv;
varying vec4 vParams;

uniform vec3 uShadowColor;

float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + vec2(radius);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  float cornerR = vParams.x;
  float blurFrac = max(0.01, vParams.y);
  float opacity = vParams.z;
  float aspect = max(0.1, vParams.w);

  if (opacity <= 0.001) discard;

  // Pad inner box inward so soft falloff fits inside the unit quad cleanly
  float pad = blurFrac * 1.15;
  vec2 halfSize = max(vec2(aspect * 0.5, 0.5) - vec2(pad), vec2(0.05));
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float r = clamp(cornerR, 0.0, min(halfSize.x, halfSize.y));

  float d = sdRoundedBox(p, halfSize, r);
  float falloff = 1.0 - smoothstep(-blurFrac * 0.25, blurFrac * 1.15, d);
  float alpha = falloff * falloff * opacity;
  if (alpha <= 0.001) discard;

  gl_FragColor = vec4(uShadowColor, alpha);
}
`,D=class{mesh;material;paramArray;paramAttr;maxInstances;dummy=new a;constructor(e=128,n=`#000000`){this.maxInstances=e,this.paramArray=new Float32Array(e*4),this.paramAttr=new t(this.paramArray,4),this.paramAttr.setUsage(s);let r=p().clone();r.setAttribute(`aShadowParams`,this.paramAttr),this.material=new o({vertexShader:T,fragmentShader:E,transparent:!0,depthWrite:!1,uniforms:{uShadowColor:{value:new l(n)}}}),this.mesh=new c(r,this.material,e),this.mesh.count=0,this.mesh.frustumCulled=!1}update(e){let t=Math.min(e.length,this.maxInstances);this.mesh.count=t;for(let n=0;n<t;n+=1){let t=e[n],r=h(t.heightAboveWall,0,1),i=.04+r*.24,a=(.02+r*.16)*t.width,o=-(.025+r*.18)*t.height,s=1+i*2.1;this.dummy.position.set(t.x+a,t.y+o,t.z),this.dummy.rotation.set(0,0,0),this.dummy.scale.set(t.width*s,t.height*s,1),this.dummy.updateMatrix(),this.mesh.setMatrixAt(n,this.dummy.matrix);let c=n*4;this.paramArray[c]=t.cornerRadiusFrac??.02,this.paramArray[c+1]=i,this.paramArray[c+2]=(t.opacity??.36)*(1-r*.45),this.paramArray[c+3]=Math.max(.1,t.width/Math.max(.001,t.height))}this.mesh.instanceMatrix.needsUpdate=!0,this.paramAttr.needsUpdate=!0}dispose(){this.mesh.geometry.dispose(),this.material.dispose()}},O=24,k=24,A=14,j=-500,M=1e3,N=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,P=`
precision highp float;
varying vec2 vUv;

uniform sampler2D uWallTex;
uniform float uUseDonut;
uniform float uAspect;
uniform float uOuterRadius;
uniform float uInnerRadius;
uniform float uWallScale;
uniform vec3 uWallColor;
uniform float uFlashAlpha;

void main() {
  vec4 tex = texture2D(uWallTex, vUv);
  vec3 col = mix(uWallColor, tex.rgb, tex.a);

  if (uUseDonut > 0.5) {
    vec2 p = (vUv - 0.5) * vec2(uAspect * uWallScale, uWallScale);
    float d = length(p);
    float aa = max(fwidth(d), 0.002);
    float outerMask = 1.0 - smoothstep(uOuterRadius - aa, uOuterRadius + aa, d);
    float innerMask = smoothstep(uInnerRadius - aa, uInnerRadius + aa, d);
    float ringMask = outerMask * innerMask;
    col = mix(uWallColor, tex.rgb, ringMask * tex.a);
  }

  col = mix(col, vec3(1.0), clamp(uFlashAlpha, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;async function F(t){let{host:a}=t,{scene:s,camera:c,renderer:y}=a,S=new x(y),C=new e,T=new D(O,`#0F172A`),E=new m(`#DDE2EA`,.34,.42,.96),F=new f(1024,220,960),I=document.createElement(`canvas`);I.width=1920,I.height=1080;let L=I.getContext(`2d`),R=new u(I);R.colorSpace=n,R.minFilter=r,R.magFilter=r;let z=new o({vertexShader:N,fragmentShader:P,depthWrite:!0,uniforms:{uWallTex:{value:R},uUseDonut:{value:0},uAspect:{value:16/9},uOuterRadius:{value:.42},uInnerRadius:{value:.22},uWallScale:{value:1},uWallColor:{value:new l(`#F7F8FA`)},uFlashAlpha:{value:0}}}),B=16/9*M,V=new i(p(),z);V.scale.set(B,M,1),V.position.set(0,0,0);let H=[];for(let e=0;e<O;e+=1){let e=new d(1);e.mesh.visible=!1,H.push(e),s.add(e.mesh)}s.add(V),s.add(T.mesh),s.add(E.mesh),s.add(F.mesh);let U=[],W=[],G=[],K=``,q=``,J=!1,Y=!1,X=0,Z=e=>{let t=e.globalParams,n=Number(t.seed??909),r=h(Number(t.tileCount??76),36,100),i=Number(t.gapPx??3),a=Number(t.dropCadence??.1),o=String(t.cameraStyle??`balanced-tour`),s=e.sections.find(e=>e.typeId===`mosaic_build`),c=e.sections.find(e=>e.typeId===`ring_outro`),l=s?.mediaLists?.tiles??[],u=Object.values(e.assets).filter(e=>e.kind===`image`).map(e=>e.id),d=(l.length>0?l:u).slice(0,r),f=Math.max(5,Math.round(Math.sqrt(r/1.77)));U=w(d,Math.max(8,Math.ceil(r/f)),f,{wallHeight:M,gapPxAt1080:i,seed:n}).slice(0,r),W=w(d,k,A,{wallHeight:M,gapPxAt1080:i,outerDiameterPct:Number(c?.params.outerDiameterPct??84),innerDiameterPct:Number(c?.params.innerDiameterPct??44),seed:n+17});let p=g(e.sections),m=p.entries.find(e=>e.section.typeId===`mosaic_build`),_=p.entries.find(e=>e.section.typeId===`ring_outro`),v=m?.startTime??0,y=m?.section.duration??r*a,b=_?.startTime??v+y,x=_?.section.duration??10.5,S=M/(2*Math.tan(42*Math.PI/180*.5)),C=[...U].sort((e,t)=>e.revealRank-t.revealRank),T=[];for(let e=0;e<6;e+=1){let t=e/5,n=C[Math.min(C.length-1,Math.floor(t*(C.length-1)))],r=v+t*y,i=0,a=0,s=S*.72;o===`balanced-tour`?(i=n.x*.42,a=n.y*.42-90,s=S*.78):o===`wide-orbit`?(i=n.x*.55+Math.sin(t*Math.PI)*240,a=n.y*.45-150,s=S*.85):(i=0,a=0,s=S*.92),T.push({time:r,position:[i,a,s],target:[n.x*.35,n.y*.35,0],roll:0,fov:42,easing:e===0?void 0:`easeInOutSine`})}G=[...T,{time:b+.02,position:[0,0,S/1.45],target:[0,0,0],roll:0,fov:42,easing:`easeOutCubic`},{time:b+x,position:[0,0,S],target:[0,0,0],roll:0,fov:42,easing:`easeOutCubic`}],q=``},Q=e=>{let t=e.sections.find(e=>e.typeId===`mosaic_build`),n=e.sections.find(e=>e.typeId===`ring_outro`),r=JSON.stringify({g:e.globalParams,tiles:t?.mediaLists?.tiles??[],outro:n?.params??{},durations:e.sections.map(e=>[e.typeId,e.duration]),assetIds:Object.keys(e.assets)});r!==K&&(K=r,Z(e))},ee=async(e,t)=>{Q(e);let n=g(e.sections).entries.find(e=>e.section.typeId===`ring_outro`),r=n&&t>=n.startTime?W.filter(e=>e.inDonut):U,i=new Set,a=[];for(let e of r){if(i.has(e.assetId))continue;i.add(e.assetId);let t=b(3,{safeMode:Y,isHero:!1});a.push({spec:{id:`mosaic_${e.index}`,assetId:e.assetId,position:[e.x,e.y,0],rotation:[0,0,0],width:e.size,height:e.size,aspectRatio:1},tier:Y?512:Math.min(t,1024)})}await S.prepareTexturesForCards(e,a)},$=(e,t,n,r)=>{if(!L)return;let i=I.width,a=I.height;L.fillStyle=n,L.fillRect(0,0,i,a);let o=a/M,s=i*.5,c=a*.5;for(let n of e){if(!r&&n.revealRank>t||r&&!n.inDonut)continue;let e=S.getTexture(n.assetId,Y?512:1024),i=n.size*o,a=s+n.x*o-i*.5,l=c-n.y*o-i*.5,u=e?.texture.image;if(u){let t=e.width,n=e.height,r=Math.min(t,n),o=(t-r)*.5,s=(n-r)*.5;L.drawImage(u,o,s,r,r,a,l,i,i)}else L.fillStyle=`#CBD5E1`,L.fillRect(a,l,i,i)}R.needsUpdate=!0};return{async init(){},prepareFrame:ee,renderFrame:(e,t,n)=>{Q(e);let r=e.globalParams,i=String(r.wallColor??`#F7F8FA`),a=Number(r.dropCadence??.1),o=g(e.sections),s=o.entries.find(e=>e.section.typeId===`mosaic_build`),l=o.entries.find(e=>e.section.typeId===`ring_outro`),u=s?.startTime??0,d=Number(s?.section.params.dropDuration??.55),f=Number(s?.section.params.shadowStrength??.36),p=l?.startTime??o.totalDuration,m=!!(l&&t>=p),b=l?.section.duration??10.5,x=Math.max(0,t-p),w=m?h(x/Math.max(.1,b),0,1):0;y.setClearColor(i,1),C.setFromKeyframes(G,t),C.apply(c);let D=z.uniforms;if(D.uWallColor.value.set(i),m&&l){let e=l.section.params,t=Number(e.outerDiameterPct??84),n=Number(e.innerDiameterPct??44),r=Number(e.flashIntensity??.95),a=v(1.45,1,_(w,`easeOutCubic`)),o=x<.55?Math.sin(x/.55*Math.PI)*r:0,s=`ring_${W.length}_${i}_${+!!Y}`;s!==q&&(q=s,$(W,W.length,i,!0)),D.uUseDonut.value=1,D.uOuterRadius.value=t/200,D.uInnerRadius.value=n/200,D.uWallScale.value=a,D.uFlashAlpha.value=o;for(let e of H)e.mesh.visible=!1;T.update([]);let c=_(h((w-.14)/.25,0,1),`easeOutCubic`);F.setRect(.29,.41,.42,.18),F.updateText({text:String(e.outroTitle??`The Circle`),fontFamily:String(e.fontFamily??`Barlow Condensed`),fontWeight:`400`,color:String(e.titleColor??`#999999`),letterSpacingEm:.14,uppercase:!1,maxLines:2}),F.setAlpha(c),E.update({color:`#D8DEE8`,strength:.36,innerRadius:.48,outerRadius:.98}),X=W.filter(e=>e.inDonut).length;return}F.setAlpha(0),D.uUseDonut.value=0,D.uFlashAlpha.value=0;let k=Math.max(0,t-u),A=-1,M=[];for(let e of U){let t=k-e.revealRank*a;t<0||(t>=d?e.revealRank>A&&(A=e.revealRank):M.push({cell:e,progress:h(t/Math.max(.05,d),0,1)}))}let N=`build_${A}_${U.length}_${i}_${+!!Y}`;N!==q&&(q=N,$(U,A,i,!1));let P=[],I=M.slice(0,O);for(let e=0;e<H.length;e+=1){let t=H[e],n=I[e];if(!n){t.mesh.visible=!1;continue}let r=_(n.progress,`easeOutCubic`),i=v(j,1.5,r),a=1-r,o=(1-r)*.88;t.mesh.visible=!0,t.setDimensions(n.cell.size,n.cell.size),t.mesh.position.set(n.cell.x,n.cell.y,i),t.mesh.rotation.set(0,0,0);let s=S.getTexture(n.cell.assetId,Y?512:1024);s&&t.setTexture(s.texture,s.width,s.height),t.setStyle({cornerRadiusFrac:.01,borderWidthFrac:0,alpha:h(n.progress*3.2,0,1),blur:o,debugDof:J}),P.push({x:n.cell.x,y:n.cell.y,z:.4,width:n.cell.size,height:n.cell.size,heightAboveWall:a,cornerRadiusFrac:.015,opacity:f})}T.update(P),E.update({color:`#D8DEE8`,strength:.3,innerRadius:.44,outerRadius:.96}),X=I.length+Math.max(0,A+1)},getStats(){let e=S.getStats();return{visibleCards:Math.min(X,100),drawCalls:a.getDrawCalls(),textureMemoryBytes:e.totalBytes,budgetBytes:e.budgetBytes,activeTextures:e.activeTextures,isSoftwareGl:a.isSoftwareGl,frameMs:0,videoFallbackCount:e.videoFallbackCount}},getCameraKeyframes:()=>G,setDebugDof:e=>{J=e},setSafeMode:e=>{Y=e},dispose(){for(let e of H)s.remove(e.mesh),e.dispose();T.dispose(),E.dispose(),F.dispose(),R.dispose(),z.dispose(),S.dispose()}}}export{F as createMosaicWallThreeRenderer};