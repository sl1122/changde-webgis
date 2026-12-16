(()=>{var or=Object.defineProperty;var ir=(t,e,n)=>e in t?or(t,e,{enumerable:!0,configurable:!0,writable:!0,value:n}):t[e]=n;var ke=(t,e,n)=>ir(t,typeof e!="symbol"?e+"":e,n);function Qt(t,e,{omega:n,zeta:o},r){let s=t.x-e;if(o>.9995){let l=t.v+n*s,c=Math.exp(-n*r);t.x=e+(s+l*r)*c,t.v=(t.v-n*l*r)*c}else{let l=n*Math.sqrt(1-o*o),c=(t.v+o*n*s)/l,w=Math.exp(-o*n*r),f=Math.cos(l*r),y=Math.sin(l*r),T=(s*f+c*y)*w;t.x=e+T,t.v=w*l*(c*f-s*y)-o*n*T}let d=Math.max(1,Math.abs(e)),u=Math.abs(t.x-e)<5e-4*d&&Math.abs(t.v)<.005*d;return u&&(t.x=e,t.v=0),!u}var en={amount:3.55,stack:3,select:.45,selectReach:1.6,selectSpread:1.2,selectLeave:.5,reach:1.65,spread:3,hold:.2,riseSpeed:60,fadeSpeed:5.5,spreadSpeed:5,cover:.9,coverUntil:.1,coverFadeSpeed:10,halo:.35},ue={line:1,band:.7,depth:.58,fall:1,soft:1,gain:1.8,dim:.65,under:.08,underFull:.24,reach:.55,reachMin:24,reachMax:96,near:.25,mid:.35,far:.4,bounce:.6,tint:1},In={...en,reach:.7,spread:.7,riseSpeed:24,coverUntil:.5},sr={hold:.05,riseSpeed:90,fadeSpeed:11,spreadSpeed:10},fa={...en,stack:3.5,hold:.5},so={...In,stack:fa.stack,hold:fa.hold},Ye={on:!0,strength:.3,strengthDark:.16,press:1,size:.9,sizeMin:36,sizeMax:180,rise:.24,riseBounce:.2,fade:.42};var Re={on:!0,smallUntil:72,smallReach:4,smallReachPerPx:.15,reach:3,reachPerPx:.04,reachMax:10,resistance:.55,follow:.18,followPerPx:5e-4,release:.5,releaseBounce:.42,stretch:.5,stretchPerSpeed:7e-5,stretchPerDrift:5e-5,smallStretchMax:.2,stretchMax:.12,driftIn:12,driftOut:10},ft={on:!0,reach:1.2,reachMin:2,reachMax:6,light:.07,lightFade:1};function lr(t){return ft.on?Math.min(Math.max(ft.reach*t,ft.reachMin),Math.max(ft.reachMin,ft.reachMax)):0}var Nn=new WeakSet;var ba=`[data-glass-tempo=quick]{--glass-swap-time:.25s;--glass-swap-ease:cubic-bezier(0.23,1,0.32,1);--glass-letter-time:.25s;--glass-letter-ease:cubic-bezier(0.23,1,0.32,1)}
[data-glass-tempo=default]{--glass-swap-time:.38s;--glass-swap-ease:cubic-bezier(.2,.8,.2,1);--glass-letter-time:.4s;--glass-letter-ease:ease-out}`;function ma(t,e,n=.55){return e>0?Math.sign(t)*e*(1-1/(Math.abs(t)*n/e+1)):0}var pa=(t,e,n)=>t+(e-t)*n,_=(t,e=0,n=1)=>Math.max(e,Math.min(n,t)),wn=(t,e,n)=>{let o=_((n-t)/(e-t));return o*o*(3-2*o)};var ur=t=>!!t&&t!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(t)&&!/\/\s*0\)$/.test(t);function vn(t){for(let e=t;e;e=e.parentElement){let n=getComputedStyle(e).backgroundColor;if(ur(n))return n}return getComputedStyle(document.documentElement).colorScheme.includes("dark")?"black":"white"}var cr=120,ga=["uDrops[0]","uDrops[1]","uDrops[2]","uDrops[3]"],hr=`#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`,dr=`#version 300 es
precision highp float;
uniform vec2 uSize, uCenter, uHalf, uLightDir;
uniform float uUnit, uDevicePx, uRadius, uBevel, uBodyX, uBand, uFieldRadius;
// The body's four corners, where they differ (GlassLens.corners): top left, top right, bottom
// right, bottom left. uCorners is their radius, uFieldCorners the radius the bend follows at each
// (as uRadius and uFieldRadius, which all four equal on every other glass).
uniform vec4 uCorners, uFieldCorners;
uniform vec3 uDrop;
// More droplets (GlassLens.droplets), four at most: centre, radius, bridge softness.
uniform vec4 uDrops[4];
uniform float uDropCount;
uniform vec4 uBlob;
uniform vec2 uBlobShape, uBlobNeck, uBlobFade;
uniform float uRim, uCaustic, uInner, uTopRefl, uTopBase, uRimWidth, uFresnel;
uniform float uShadow, uShadowSoft, uShadowOffset, uShadowFlush;
uniform float uLightMix, uEdgeClear;
uniform vec3 uSurface, uColor, uBorder;
uniform float uBorderWidth, uBorderAlpha;
// An outline (GlassLens.outline): its colour and opacity, and its width.
uniform vec4 uOutline;
uniform float uOutlineWidth;
uniform sampler2D uBack, uFront;
uniform float uTextured, uRefract, uMag, uDisp, uBlurCenter, uBlurEdge, uBlurShift, uFrost, uFrostBlur, uFrostMix;
uniform float uFrostEdge, uSaturation, uBendCurve, uEdgeBand;
uniform vec2 uRadial;
uniform vec4 uBezel;
uniform float uBezelShine;
uniform vec4 uGlow;
uniform vec2 uGlowHalo;
uniform float uGlowBlob;
uniform vec4 uLight;
uniform vec4 uBlobMat;
uniform vec4 uBlobLine;
uniform vec4 uBlobLook;
// The frost of large glass, worked out beforehand at a fraction of the size (FROST_PASS in the
// engine). uFrostPass.x: 0 = no such picture, the frost is worked out here as ever; 1 = this draw
// is that picture; 2 = this draw reads it. Then how many pixels one of its texels covers each
// way, and 1 / (that x the picture's size), to find a pixel in it.
uniform sampler2D uFrostPic;
uniform vec4 uFrostPass;
// How many halvings smaller the picture of the page was painted (BACK_SKIP in the engine): its
// mip levels are read that many lower.
uniform float uBackSkip;
uniform float uCssPx;
uniform sampler2D uAround;
uniform vec4 uAroundBox;
uniform float uAroundScale, uReach;
uniform vec4 uMirror, uSeen;
uniform vec2 uBounce;
uniform float uFall, uSoft;
uniform vec2 uUnder;
// The glass this one melts into (COHESION), up to four, in this glass's design units. uNear: centre
// (from the lens centre) and half size. uNearShape: corner radius, the radius its bend follows (as
// uFieldRadius), the bridge's softness, bevel. What the two share across the bridge: uNearTint
// (tint colour and how much of it covers clear glass, or the colour of tinted glass), uNearLine
// (rim line colour and opacity), uNearLook (bend, 1 = clear, rim line width, cursor light angle),
// uNearShade (shadow, its softness and offset, its design unit in this glass's), uNearMirror (as
// uMirror.z, uReach and uSoft, and how much it mirrors, \xD7 this glass's) and the light of a press,
// uNearGlow and uNearLight (as uGlow and uLight).
// uNearPair: 1 = that glass's canvas lies over this one's; how joined the two are (0 = apart, 1 =
// the bridge between them has some body: the light of a press on either fills both).
uniform float uNearCount;
uniform vec4 uNear[4], uNearShape[4], uNearTint[4], uNearLine[4], uNearLook[4], uNearShade[4], uNearMirror[4], uNearGlow[4], uNearLight[4];
uniform vec2 uNearPair[4];
// How far the light of a press runs into the glass it reaches before it has faded (\xD7 its half height).
uniform float uNearFade;
out vec4 outColor;

// design units -> texture uv (textures are uploaded flipped: top row at v = 1)
vec2 toUv(vec2 d) {
  vec2 q = d * uUnit;
  return clamp(vec2(q.x / uSize.x, 1.0 - q.y / uSize.y), vec2(0.0005), vec2(0.9995));
}
vec3 backdrop(vec2 st, float lod) {
  vec4 c = textureLod(uBack, st, max(lod - uBackSkip, 0.0));
  return c.rgb + (1.0 - c.a) * uSurface;
}
// What surrounds the glass (GlassLens.reflection), at a point of the canvas in design units and
// blurred over spread. Where the picture is empty, or there is none, it is the surface colour.
vec3 around(vec2 d, float spread) {
  vec2 st = clamp((d - uAroundBox.xy) / uAroundBox.zw, vec2(0.002), vec2(0.998));
  vec4 c = textureLod(uAround, vec2(st.x, 1.0 - st.y), log2(max(spread * uAroundScale, 1.0)));
  return c.rgb + (1.0 - c.a) * uSurface;
}
// Frosted glass: the backdrop under a gaussian blur of deviation sigma (design units),
// gathered from 32 taps on a golden-angle spiral out to 2.5 deviations. Each tap reads a
// mip about as wide as the gap between taps, so the frost stays smooth while the backdrop moves.
vec3 frosted(vec2 p, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    float w = exp(-0.5 * r * r / (sigma * sigma));
    sum += backdrop(toUv(p + r * vec2(cos(a), sin(a))), lod) * w;
    total += w;
  }
  return sum / total;
}
// The sharp bend: the backdrop at p pushed by bend, its colours split slightly.
vec3 bent(vec2 p, vec2 bend, float split, float lod) {
  return vec3(
    backdrop(toUv(p + bend * (1.0 + split)), lod).r,
    backdrop(toUv(p + bend), lod).g,
    backdrop(toUv(p + bend * (1.0 - split)), lod).b);
}
float roundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// The body: a rounded box with a radius of its own in each corner. (The four distances agree
// where the quadrants meet: away from a corner, a rounded box does not depend on its radius.)
float bodyRect(vec2 p, vec4 r) {
  return roundRect(p, uHalf, p.x < 0.0 ? (p.y < 0.0 ? r.x : r.w) : (p.y < 0.0 ? r.y : r.z));
}
float melt(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);
  return mix(a, b, h) - k * h * (1.0 - h);
}
// The glass shape: a pill body, smoothly unioned with a separating droplet.
float bodyShape(vec2 p) {
  float body = bodyRect(p - vec2(uBodyX, 0.0), uCorners);
  if (uDrop.y > 0.0) {
    float d = length(p - vec2(uDrop.x, 0.0)) - uDrop.y;
    float k = max(uDrop.z, 1e-3);
    float h = clamp(0.5 + 0.5 * (d - body) / k, 0.0, 1.0);
    body = mix(d, body, h) - k * h * (1.0 - h);
  }
  // A row of droplets: each melts into the body and the droplets before it, so they leave as a chain.
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uDropCount) break;
    body = melt(length(p - uDrops[i].xy) - uDrops[i].z, body, max(uDrops[i].w, 1e-3));
  }
  return body;
}
// ...and with the optional second box (uBlobShape.y = its bridge softness, 0 = none).
float blobSoft(vec2 p) {
  float k = uBlobShape.y;
  if (uBlobNeck.y > 0.0) {
    float n = (p.x - uBlobNeck.x) / uBlobNeck.y;
    // A peaked falloff: as the softness drops, the bridge thins into a thread before it breaks.
    k *= exp(0.2 - sqrt(n * n + 0.04));
  }
  // On a small body the bridge belongs to the side that faces the second box: towards the far
  // edge the softness fades out (uBlobFade: how much, and how far in), or it raises a ridge there.
  if (uBlobFade.x > 0.0) {
    float back = smoothstep(-uHalf.y, -uHalf.y + 2.0 * uHalf.y * max(uBlobFade.y, 0.01), p.y * sign(uBlob.y));
    k *= mix(1.0, back, uBlobFade.x);
  }
  return max(k, 1e-3);
}
// The glass's own shape: the body, its droplet and its blob.
float selfShape(vec2 p) {
  float s = bodyShape(p);
  if (uBlobShape.y <= 0.0) return s;
  return melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), s, blobSoft(p));
}
// A glass this one melts into (COHESION): a rounded box.
float nearBox(int i, vec2 p) {
  return roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].x);
}
// The shape: its own, melted into every glass within reach.
float shape(vec2 p) {
  float s = selfShape(p);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    s = melt(nearBox(i, p), s, max(uNearShape[i].z, 1e-3));
  }
  return s;
}
// What casts the drop shadow: the body alone once a blob has a glass of its own.
float caster(vec2 p) {
  return uBlobShape.y > 0.0 && uBlobLine.z > 0.5 ? bodyShape(p) : shape(p);
}
// The body with corners at least as round as the bend is deep (see uBand in main).
float field(vec2 p) {
  float f = bodyRect(p - vec2(uBodyX, 0.0), uFieldCorners);
  if (uBlobShape.y > 0.0) f = melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), f, blobSoft(p));
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    f = melt(roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].y), f, max(uNearShape[i].z, 1e-3));
  }
  return f;
}
// The reference darkens linear colour; on sRGB values the same factor is k^(1/2.2).
float dim(float k) { return pow(clamp(k, 0.0, 1.0), 1.0 / 2.2); }
vec3 dim(vec3 k) { return pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2)); }
float height(vec2 p, float bevel) {
  float t = pow(clamp(-shape(p) / bevel, 0.0, 1.0), 1.0 / 1.4);
  return sqrt(1.0 - (1.0 - t) * (1.0 - t));
}
// Radial bend (the SVG card's): towards the centre, strongest at the rim, fading over the
// half size. uRadial is the full bend per axis (design units); uEdgeBand / 0.35 = bendDepth.
float radialRatio(float d) {
  return clamp(1.0 - abs(d) / (min(uHalf.x, uHalf.y) * uEdgeBand / 0.35), 0.0, 1.0);
}
// d = shape(q): the caller has it already.
vec2 radialBend(vec2 q, float d) {
  vec2 c = q - vec2(uBodyX, 0.0);
  float k = pow(radialRatio(d), uBendCurve) * smoothstep(1.5 * uCssPx, -0.5 * uCssPx, d);
  return -c / max(length(c), 1e-4) * k * uRadial;
}
// Frost after the bend: every tap is bent on its own, and taps outside the glass are left
// out (the SVG filter saw nothing beyond the card), so the rim keeps its colour.
vec3 frostedRadial(vec2 q, float dq, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    vec2 t = q + r * vec2(cos(a), sin(a));
    // One shape per tap: it masks the tap and bends it.
    float dt = shape(t);
    float w = exp(-0.5 * r * r / (sigma * sigma)) * step(dt, 0.0);
    sum += backdrop(toUv(uCenter + t + radialBend(t, dt)), lod) * w;
    total += w;
  }
  return total > 1e-4 ? sum / total : backdrop(toUv(uCenter + q + radialBend(q, dq)), lod);
}
// How much of the frost this deep in the glass is read from the picture (0 = worked out here).
// Within four of the picture's texels of the rim it is worked out in full: it changes too fast
// there for a smaller picture. The picture fades in over the inner half of that band.
float frostDeep(float d) {
  if (uFrostPass.x < 1.5) return 0.0;
  float band = 4.0 * uFrostPass.y * uDevicePx;
  return 1.0 - smoothstep(-band, -0.5 * band, d);
}
vec3 frostPicture() {
  return texture(uFrostPic, gl_FragCoord.xy * uFrostPass.zw).rgb;
}

void main() {
  // The frost's own pass draws one texel for every uFrostPass.y pixels each way, and a little
  // past the rim, so that a pixel on the rim finds its neighbours in the picture.
  bool pre = uFrostPass.x > 0.5 && uFrostPass.x < 1.5;
  vec2 fc = pre ? gl_FragCoord.xy * uFrostPass.y : gl_FragCoord.xy;
  float frostReach = pre ? 1.0 + 2.0 * uFrostPass.y * uDevicePx : 1.0;
  vec2 px = vec2(fc.x, uSize.y - fc.y);
  vec2 local = px / uUnit - uCenter;
  float dist = shape(local);

  // Melted into other glass (COHESION), both canvases draw one body: each its own side of the line
  // where the two glasses are as near (side: how much nearer the nearest neighbour is here). What
  // the look depends on is shared across the bridge: a neighbour takes r / (1 + \u03A3 r) of it, none
  // deep in this glass, half on that line, all of it deep in its own glass. Both canvases work out
  // the same values on the line, so it does not show. Without neighbours, each is this glass's own.
  float side = -1.0;
  float share = 1.0;
  float mine = dist;
  float nearTotal = 1.0;
  float nearT[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float nearD[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float scale = 1.0;
  float bevel = uBevel;
  float refract = uRefract;
  float blurShift = uBlurShift;
  float shadowAmount = uShadow;
  float shadowSoft = uShadowSoft;
  float shadowOffset = uShadowOffset;
  float ny = local.y / uHalf.y;
  float nx = (local.x - uBodyX) / uHalf.x;
  float ly = local.y;
  vec2 lightDir = uLightDir;
  vec3 lineColor = uBorder;
  float lineAlpha = step(1e-4, uBorderWidth) * uBorderAlpha;
  float lineWidth = uBorderWidth;
  vec3 mirrorShape = vec3(uMirror.z, uReach, uSoft);
  float glowNear = 0.0;
  float lightNear = 0.0;
  float ownLight = 1.0;
  if (uNearCount > 0.0) {
    mine = selfShape(local);
    float nearest = 1e9;
    float sumScale = 1.0;
    float sumBevel = uBevel;
    float sumRefract = uRefract;
    vec3 sumShadow = vec3(uShadow, uShadowSoft, uShadowOffset);
    vec3 sumPlace = vec3(ny, nx, ly);
    vec2 sumDir = uLightDir;
    vec3 sumLine = uBorder * lineAlpha;
    float sumAlpha = lineAlpha;
    float sumWidth = uBorderWidth * lineAlpha;
    vec3 sumMirror = mirrorShape;
    float apartAll = 0.0;
    float glowJoined = 0.0;
    float lightJoined = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float d = nearBox(i, local);
      nearD[i] = d;
      nearest = min(nearest, d);
      // How far this point has gone over to the neighbour: 0 to 1 across the bridge's softness.
      float t = clamp(0.5 + (mine - d) / max(uNearShape[i].z, 1e-3), 0.0, 1.0);
      nearT[i] = t;
      float r = t / max(1.0 - t, 1e-4);
      nearTotal += r;
      vec4 n = uNear[i];
      sumScale += r * uNearShade[i].w;
      sumBevel += r * uNearShape[i].w;
      sumRefract += r * uNearLook[i].x;
      sumShadow += r * uNearShade[i].xyz;
      sumPlace += r * vec3((local.y - n.y) / n.w, (local.x - n.x) / n.z, local.y - n.y);
      sumDir += r * vec2(cos(uNearLook[i].w), sin(uNearLook[i].w));
      float a = uNearLine[i].w;
      sumLine += r * a * uNearLine[i].rgb;
      sumAlpha += r * a;
      sumWidth += r * a * uNearLook[i].z;
      sumMirror += r * uNearMirror[i].xyz;
      // The light of a press on either glass: shared like the rest while they are apart, and all of
      // it everywhere once they are joined, so it runs on through the whole body.
      // ...fading as it goes deeper into this glass from the line between them, as a reflection would.
      float join = uNearPair[i].y * exp(-max(d - mine, 0.0) / max(uHalf.y * uNearFade, 0.5));
      float apart = r * (1.0 - join);
      apartAll += apart;
      vec2 gd = (local - uNearGlow[i].xy) / max(uNearGlow[i].z, 1.0);
      float glow = uNearGlow[i].w * exp(-dot(gd, gd));
      float light = uNearLight[i].w * max(1.0 - length(local - uNearLight[i].xy) / max(uNearLight[i].z, 1e-3), 0.0);
      glowNear += apart * glow;
      lightNear += apart * light;
      glowJoined += join * glow;
      lightJoined += join * light;
    }
    side = mine - nearest;
    share = clamp(0.5 - side / (4.0 * uDevicePx), 0.0, 1.0);
    // Lengths built into the look (in design units) follow the shared design unit.
    scale = sumScale / nearTotal;
    bevel = sumBevel / nearTotal;
    refract = sumRefract / nearTotal;
    blurShift = uBlurShift + log2(max(scale, 1e-3));
    shadowAmount = sumShadow.x / nearTotal;
    shadowSoft = sumShadow.y / nearTotal;
    shadowOffset = sumShadow.z / nearTotal;
    ny = sumPlace.x / nearTotal;
    nx = sumPlace.y / nearTotal;
    ly = sumPlace.z / nearTotal;
    if (dot(sumDir, sumDir) > 1e-6) lightDir = normalize(sumDir);
    lineAlpha = sumAlpha / nearTotal;
    if (sumAlpha > 1e-4) {
      lineColor = sumLine / sumAlpha;
      lineWidth = sumWidth / sumAlpha;
    }
    mirrorShape = sumMirror / nearTotal;
    glowNear = glowNear / nearTotal + glowJoined;
    lightNear = lightNear / nearTotal + lightJoined;
    ownLight = 1.0 - apartAll / nearTotal;
  }

  // Drop shadow: tight + ambient, kept near the glass, faded before the canvas edge.
  float vFade = smoothstep(-0.1, 0.9, ny) * 0.92 + 0.08;
  // (uShadowFlush: the shadow is whole from the edge on, with no lighter band between it and the glass.)
  float outside = mix(smoothstep(-4.0 * scale, 14.0 * scale, dist), 1.0, uShadowFlush);
  float near = 1.0 - smoothstep(-6.0 * scale, shadowSoft, caster(local - vec2(0.0, shadowOffset)));
  float far = 1.0 - smoothstep(-10.0 * scale, shadowSoft * 1.5, caster(local - vec2(0.0, shadowOffset * 1.6)));
  float border = min(min(px.x, px.y), min(uSize.x - px.x, uSize.y - px.y));
  float sh = clamp((near + far) * shadowAmount * vFade * outside, 0.0, 0.85) * smoothstep(0.0, 14.0, border);
  vec4 outsideCol = vec4(0.0, 0.0, 0.0, 1.0 - dim(1.0 - sh));

  // Glow (see below): its strength here. It stays inside the glass unless a halo is asked for
  // (uGlowHalo: 1 = around the body, 2 = around the blob; and how much).
  float glowAt = 0.0;
  if (uGlow.w > 0.0) {
    vec2 gd = (local - uGlow.xy) / max(uGlow.z, 1.0);
    glowAt = uGlow.w * exp(-dot(gd, gd));
    if (uGlowHalo.x > 0.5) {
      // Past that edge it brightens the page the same way: the page's own colour at its
      // brightest, laid over just thick enough to lift the surface colour to L^(1 / (1 + halo)).
      float edgeDist = uGlowHalo.x > 1.5 ? roundRect(local - uBlob.xy, uBlob.zw, uBlobShape.x) : bodyRect(local - vec2(uBodyX, 0.0), uCorners);
      float halo = glowAt * uGlowHalo.y * exp(-max(edgeDist, 0.0) / 28.0) * smoothstep(0.0, 14.0, border);
      float pageL = max(dot(uSurface, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      float pageMax = max(max(uSurface.r, uSurface.g), uSurface.b);
      float cover = clamp((pow(pageL, 1.0 / (1.0 + halo)) / pageL - 1.0) * pageMax / max(1.0 - pageMax, 1e-3), 0.0, 1.0);
      outsideCol = vec4(uSurface / max(pageMax, 1e-3) * cover, cover + outsideCol.a * (1.0 - cover));
    }
  }

  // Outside the glass the shadow (and the halo) is the whole pixel: about half of every canvas
  // stops here, before the bevel, the bend and the light are worked out.
  float aa = max(fwidth(dist), 1e-4);
  float mask = 1.0 - smoothstep(-aa, aa, dist);
  // Past the line, the neighbour's own canvas draws the body: here only this glass's share of the
  // shadow the two cast together. Along the line the two canvases cross-fade over a few px: the
  // one beneath draws its glass a little past the line, and the one above fades in over it, so
  // what little the two pictures differ by (each blurs its own picture of the page) does not show
  // as a line. cover: how much of the glass this canvas draws here.
  float cover = 1.0;
  if (uNearCount > 0.0) {
    outsideCol *= share;
    float fade = 4.0 * uCssPx;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float s = mine - nearD[i];
      if (uNearPair[i].x > 0.5) cover *= step(s, fade + 2.0 * uDevicePx);
      else cover *= smoothstep(fade, -fade, s);
    }
    if (cover <= 0.0 && !pre) {
      outColor = outsideCol * (1.0 - mask);
      return;
    }
  }
  if (mask <= 0.0 && !pre) {
    outColor = outsideCol;
    return;
  }

  // The lighting belongs to the body. A melted blob takes none of it (no reflection, inner
  // shading, rim light or caustic): its face stays flat, and the light fades out where it begins.
  float lit = 1.0;
  if (uBlobShape.y > 0.0) lit = 1.0 - smoothstep(-2.0, 8.0, bodyRect(local - vec2(uBodyX, 0.0), uCorners));
  // A blob with a glass of its own: its tint, frost and bend take over where the light leaves.
  float own = (1.0 - lit) * uBlobLine.z;
  float frostCover = mix(uFrost, uBlobMat.x, own);
  float frostBlur = mix(uFrostBlur, uBlobMat.y, own);
  float bendCurve = mix(uBendCurve, uBlobMat.z, own);
  float edgeBand = mix(uEdgeBand, uBlobMat.w, own);

  // Surface normal from the bevel height field.
  float e = 1.25 * scale;
  float h = height(local, bevel);
  vec2 grad = vec2(height(local + vec2(e, 0.0), bevel) - h, height(local + vec2(0.0, e), bevel) - h) / e;
  vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));
  float depth = clamp(1.0 - h, 0.0, 1.0);
  float edge = 1.0 - smoothstep(0.0, bevel * edgeBand, -dist);
  vec2 dir = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);

  vec3 glass;
  if (uTextured > 0.5 && uBezel.x > 0.0) {
    // Bezel bend (Glisse's optics, MIT). uBezel: the bevel's width, the pull at the very edge
    // (design units), the zoom, and how far apart the colours are read along the pull.
    // The way in from the rim turns smoothly round each corner: that of a shape whose corners
    // are at least as round as the bevel is wide (the field; see uFieldRadius).
    float fd = field(local);
    vec2 way = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
    float x = clamp(-dist / uBezel.x, 0.0, 1.0);
    float pull = uBezel.y * (1.0 - sqrt((2.0 - x) * x));
    vec2 middle = uCenter + vec2(uBodyX, 0.0);
    vec2 base = middle + (local - vec2(uBodyX, 0.0)) / uBezel.z - way * pull;
    vec2 spread = way * pull * uBezel.w;
    // (Read apart by under a fifth of a device px, the colours are one reading.)
    bool split = dot(spread, spread) * uUnit * uUnit >= 0.04;
    if (frostBlur > 0.0 && dist < frostReach) {
      // Frosted: each colour gathers its own patch, where the weight of its readings lies.
      // (Deep in large glass it is read from the frost's own picture, as on every other bend.)
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) {
        vec3 here = split
          ? vec3(frosted(base + spread * 0.7778, frostBlur).r, frosted(base, frostBlur).g, frosted(base - spread * 0.7778, frostBlur).b)
          : frosted(base, frostBlur);
        frost = mix(here, frost, deep);
      }
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = frost;
    } else if (split) {
      // Seven readings along the bend: red weighted to the far end, blue to the near, green
      // between, each as soft as the readings are apart, so the colours run into each other.
      float wide = max(log2(max(length(spread) * uUnit / 3.0, 1.0)), 0.0);
      vec3 a = backdrop(toUv(base + spread), wide);
      vec3 b = backdrop(toUv(base + spread * 0.6667), wide);
      vec3 c = backdrop(toUv(base + spread * 0.3333), wide);
      vec3 d = backdrop(toUv(base), wide);
      vec3 f = backdrop(toUv(base - spread * 0.3333), wide);
      vec3 g = backdrop(toUv(base - spread * 0.6667), wide);
      vec3 k = backdrop(toUv(base - spread), wide);
      glass = vec3(
        (a.r + b.r * 0.6667 + c.r * 0.3333) * 0.5,
        (b.g * 0.3333 + c.g * 0.6667 + d.g + f.g * 0.6667 + g.g * 0.3333) / 3.0,
        (f.b * 0.3333 + g.b * 0.6667 + k.b) * 0.5);
    } else {
      glass = backdrop(toUv(base), 0.0);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5 && (uRadial.x > 0.0 || uRadial.y > 0.0)) {
    // Radial bend, then frost: the old SVG card's rim.
    float ratio = radialRatio(dist);
    float sharpLod = max(uBlurShift, 0.0);
    if (uFrostBlur > 0.0 && dist < frostReach) {
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frostedRadial(local, dist, uFrostBlur * mix(1.0, uFrostEdge, pow(ratio, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod), frost, uFrostMix) : frost;
    } else {
      glass = bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5) {
    // Refraction: magnify the middle, bend inwards at the rim, split colours slightly.
    // A lens with square corners (uBand > 0) bends deeper than its corner radius. The
    // bend then follows a shape whose corners are at least that round: on the real
    // shape its direction would break along the diagonals. Mask and light keep the real shape.
    float bendEdge = edge;
    vec2 bendDir = dir;
    if (uBand > 0.0) {
      float fd = field(local);
      bendDir = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
      bendEdge = 1.0 - smoothstep(0.0, uBand, -fd);
    }
    vec2 magnified = local / (uMag * h + 1.0);
    vec2 bend = -bendDir * refract * pow(bendEdge, bendCurve);
    float split = uDisp * 0.35 * (1.0 - own);
    float lod = max(mix(uBlurCenter, uBlurEdge, pow(bendEdge, 1.3)) + blurShift, 0.0);
    vec2 at = uCenter + magnified;
    if (frostBlur > 0.0 && dist < frostReach) {
      // Frosted (inside the glass only: outside, nothing of it shows). The frost hides the
      // colour split, so one bent point is enough; uFrostMix lets the sharp bend show through.
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frosted(at + bend, frostBlur * mix(1.0, uFrostEdge, pow(bendEdge, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(at, bend, split, lod), frost, uFrostMix) : frost;
    } else {
      glass = bent(at, bend, split, lod);
    }
    // Vibrancy: what shows through, more (or less) saturated; a blob's own glass has its own.
    float vivid = mix(uSaturation, uBlobLook.w, own);
    if (vivid != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, vivid), 0.0);
  } else {
    // Tinted glass: its own colour in the middle, thinning towards the rim.
    glass = mix(uSurface, uColor, 1.0 - edge * uEdgeClear);
  }

  // (The frost's own pass ends here: where there is no frost, its picture is empty.)
  if (pre) {
    outColor = vec4(0.0);
    return;
  }

  // Top reflection.
  float top = ((1.0 - smoothstep(-0.05, 0.75, ny)) * (1.0 - nx * 0.12) * uTopRefl * 0.6 + uTopBase) * lit;
  vec3 topDim = dim(1.0 - vec3(1.0, 1.0, 0.72) * top);
  glass *= topDim;
  vec3 seenThrough = glass;

  // Frosted resting state: a still lens is the flat highlight colour.
  glass = mix(glass, mix(uColor, uBlobLook.rgb, own), frostCover * step(0.5, uTextured));
  // Melted into a neighbour (COHESION), the glass turns into that one's tint or colour across the
  // bridge. Clear glass beside tinted turns all the way by the line, for the tinted side cannot
  // draw what lies behind: that one keeps its own look, and the clear side meets it there.
  float mirrorShare = 1.0;
  if (uNearCount > 0.0) {
    vec3 sumLook = glass;
    float sumW = 1.0;
    float sumMirrors = 1.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      bool clearNear = uNearLook[i].y > 0.5;
      float t = clearNear == (uTextured > 0.5) ? nearT[i] : (clearNear ? 0.0 : min(1.0, 2.0 * nearT[i]));
      float w = t / max(1.0 - t, 1e-4);
      vec3 look = clearNear ? mix(seenThrough, uNearTint[i].rgb, uNearTint[i].a) : mix(uSurface, uNearTint[i].rgb, 1.0 - edge * uEdgeClear) * topDim;
      sumLook += w * look;
      sumW += w;
      sumMirrors += w * uNearMirror[i].w;
    }
    glass = sumLook / sumW;
    // What it mirrors is shared the same way: towards tinted glass, which mirrors nothing, it fades
    // out. Each canvas mirrors its own picture of the surroundings, so the mirror fades out across
    // the bridge too, to nothing on the line: the middle of one body mirrors nothing anyway.
    mirrorShare = sumMirrors / sumW;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      mirrorShare *= 1.0 - 4.0 * nearT[i] * (1.0 - nearT[i]);
    }
  }

  // Inner shading: just inside the rim, a wide band on the left, a deep ring.
  float up = clamp(-dir.y, 0.0, 1.0);
  float right = clamp(dir.x, 0.0, 1.0);
  float left = clamp(-dir.x, 0.0, 1.0);
  float down = clamp(dir.y, 0.0, 1.0);
  float inner = uInner * lit;
  float innerBand = smoothstep(bevel * -0.19, bevel * -0.024, dist);
  glass *= dim(1.0 - innerBand * (up + left * 0.6 + right * 0.3 + down * 0.15) * inner * 2.2);
  float deepBand = smoothstep(bevel * -0.73, bevel * -0.13, dist);
  glass *= dim(1.0 - deepBand * left * inner * 2.0);
  float hx = (dist + bevel * 0.45) / (bevel * 0.26);
  float ring = exp(-hx * hx);
  glass *= dim(1.0 - ring * (right * 0.9 + up * 0.5 + left * 0.4 + down * 0.3) * inner * 1.5);

  // Rim light + fresnel; leans a little towards the cursor when there is one.
  float fresnel = pow(clamp(1.0 - normal.z, 0.0, 1.0), 6.0);
  float rimW = max(uDevicePx * 1.1, scale) * uRimWidth;
  float rimLine = 1.0 - smoothstep(0.0, rimW * 1.6, abs(dist + rimW * 1.8));
  float fall = exp(-(ly / (30.0 * scale)) * (ly / (30.0 * scale)));
  float studio = right * right * fall * 0.9 + down * down * 0.2 + left * left * 0.55;
  float lightCos = dot(dir, lightDir);
  float facing = clamp(lightCos, 0.0, 1.0);
  float away = clamp(-lightCos, 0.0, 1.0);
  float aimed = facing * facing * 0.9 + away * away * 0.55;
  float lean = uLightMix * 0.4;
  float rimDir = mix(studio, aimed, lean);
  float front = mix(right, facing, lean);
  float back = mix(left, away, lean);
  // What this point of the glass mirrors. The bevel is a curved mirror: its very edge looks far
  // out, the way the rim faces there, and the look shortens with depth, down to nothing at the
  // band's inner end (uMirror.z). So a neighbour's picture is squeezed into the rim, deepest
  // where it is nearest and thinner as the rim turns away from it: a crescent on a round glass,
  // on a pill a band that tapers round the ends. Each point gathers a soft patch of the
  // surroundings (uSoft wide) at three places along its look, so the picture has no hard edge.
  // What the glass lies on is gathered the same way on the rim's inner side, as far in as the
  // look goes out (no further than the glass's shorter half): the mirror shows what differs from
  // that, so a picture the glass lies on is not taken for a neighbour. It counts once it differs
  // from the page's surface by more than a neighbour's colour can reach in through those soft
  // patches (uUnder: from where, and where in full): on a plain page it is the surface itself.
  float into = clamp(-dist / mirrorShape.x, 0.0, 1.0);
  float look = mirrorShape.y * (1.0 - into);
  vec2 rimAt = uCenter + local - dir * dist;
  vec2 across = vec2(-dir.y, dir.x) * mirrorShape.z * 0.7;
  bool mirrors = uMirror.x + uMirror.y > 0.0 && into < 1.0;
  float inside = min(uHalf.x, uHalf.y);
  vec3 seen = vec3(0.0);
  vec3 under = mirrors ? vec3(0.0) : uSurface;
  for (int i = 0; i < 3; i++) {
    float ahead = look * (0.4 + 0.3 * float(i));
    vec2 at = rimAt + dir * ahead;
    seen += (around(at, mirrorShape.z) * 0.4 + around(at + across, mirrorShape.z) * 0.3 + around(at - across, mirrorShape.z) * 0.3) * uSeen[i];
    if (mirrors) {
      vec2 below = rimAt - dir * min(ahead, inside);
      under += (around(below, mirrorShape.z) * 0.4 + around(below + across, mirrorShape.z) * 0.3 + around(below - across, mirrorShape.z) * 0.3) * uSeen[i];
    }
  }
  vec3 lies = abs(under - uSurface);
  under = mix(uSurface, under, smoothstep(uUnder.x, uUnder.y, max(max(lies.r, lies.g), lies.b)));
  // The light is white where it lands; the far side and the bottom are lit by what bounces back
  // from the surroundings, and take their colour (white from anything dark or grey).
  float seenMax = max(max(seen.r, seen.g), seen.b);
  vec3 bounce = mix(vec3(1.0), seen / max(seenMax, 1e-3), smoothstep(0.08, 0.5, seenMax) * uBounce.y);
  vec3 rimCol = mix(vec3(1.0), bounce, down * 0.6);
  rimCol = mix(rimCol, bounce * uBounce.x, back * 0.85);
  glass += rimCol * (rimLine * rimDir * uRim + fresnel * front * uFresnel * step(0.001, uRim)) * lit;

  // Reflection: the rim mirrors what differs from what the glass lies on (the page's surface, or
  // the picture under it). A neighbour of another colour shows on the rim that faces it; a darker
  // one dims it a little. What lies under the glass itself shows through it and is mirrored
  // nowhere: the tint covers the glass to its edge.
  // (uMirror: on the line, in the band inside it, that band's depth, the dimming. uSeen.w: the gain.)
  // much: how far what is seen differs from what is under; hue: that difference at full strength.
  vec3 differs = (seen - under) * uSeen.w;
  float much = max(max(abs(differs.r), abs(differs.g)), abs(differs.b));
  vec3 hue = differs / max(much, 1e-4);
  much = min(much, 1.0);
  // On the rim it is the rim light's own line, no thicker; the band begins inside that line.
  float band = pow(1.0 - into, uFall) * uMirror.y * smoothstep(0.0, rimW * 1.8, -dist);
  float mirror = min(lit * max(rimLine * uMirror.x, band), 1.0) * much * mirrorShare;
  // What it lacks of the colour under the glass is taken out of the glass; then the glass is
  // lifted towards the neighbour's colour: dark glass mirrors it on any page.
  glass *= 1.0 - max(-hue, 0.0) * mirror * uMirror.w;
  glass += max(clamp(under + hue, 0.0, 1.0) - glass, 0.0) * mirror;

  // Glow: light let in at one point, fading smoothly with distance. It brightens whatever glass
  // is near, evenly from the middle to the rim, a melted blob included (the halo is above),
  // unless the light is kept to the body (uGlowBlob: how much of it the blob takes).
  // Melted, the light of a press on a neighbour runs on into this side of the bridge.
  float glassL = max(dot(glass, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  float glowHere = glowAt * mix(uGlowBlob, 1.0, lit);
  if (uNearCount > 0.0) glowHere = glowHere * ownLight + glowNear;
  glass *= pow(glassL, 1.0 / (1.0 + glowHere)) / glassL;

  // Pointer light (LIGHT): white laid over the glass, strongest where the press landed and falling
  // off evenly to nothing at its radius. (uLight: its centre, its radius, how white.)
  float white = uLight.w > 0.0 ? uLight.w * max(1.0 - length(local - uLight.xy) / max(uLight.z, 1e-3), 0.0) : 0.0;
  if (uNearCount > 0.0) white = white * ownLight + lightNear;
  if (white > 0.0) glass = mix(glass, vec3(1.0), min(white, 1.0));

  // Caustic: warm light gathering inside the bottom edge.
  glass += vec3(1.0, 0.92, 0.86) * smoothstep(0.72, 0.98, depth) * down * uCaustic * lit;

  // Bordered body (outline buttons): a flat line just inside the edge.
  glass = mix(glass, lineColor, smoothstep(-lineWidth - aa, -lineWidth + aa, dist) * lineAlpha);
  // An outline on the very edge, over that line: what is left of the line shows just inside it.
  if (uOutlineWidth > 0.0) glass = mix(glass, uOutline.rgb, smoothstep(-uOutlineWidth - aa, -uOutlineWidth + aa, dist) * uOutline.a);
  // The light on a bezel's rim (Glisse's, as iOS draws it): a line brightest at the very edge
  // and gone 1.22px in, slightly bowed. A light from the upper left lights the left side and the
  // top, its echo the right side and the bottom; it fades out over the corners between and is a
  // little wider on the two it faces.
  if (uBezelShine > 0.0) {
    float toLight = abs(dir.x + dir.y);
    float along = max(-dist, 0.0) / (1.22 * uCssPx * sqrt(max(1.0, toLight)));
    if (along < 1.0) glass = mix(glass, vec3(1.0), uBezelShine * pow(min(1.0, toLight), 1.5) * (1.0 - pow(along, 1.5)));
  }
  // ...and the line of a blob with its own glass, in its own shade.
  glass = mix(glass, vec3(uBlobLine.w), smoothstep(-uBlobLine.x - aa, -uBlobLine.x + aa, dist) * uBlobLine.y * own);
  vec4 col = mix(outsideCol, vec4(clamp(glass, 0.0, 1.0), 1.0), mask * cover);
  // Front layer (selected labels) sits on the frosted pill and fades as the lens clears.
  vec4 fg = texture(uFront, gl_FragCoord.xy / uSize) * mask * cover * uFrost * step(0.5, uTextured);
  outColor = fg + col * (1.0 - fg.a);
}
`;function fr(){let t=document.createElement("canvas"),e=t.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1});if(!e)return null;let n=(a,i)=>{let b=e.createShader(a);return b?(e.shaderSource(b,i),e.compileShader(b),b):null},o=n(e.VERTEX_SHADER,hr),r=n(e.FRAGMENT_SHADER,dr),s=e.createProgram();if(!o||!r||!s)return null;if(e.attachShader(s,o),e.attachShader(s,r),e.linkProgram(s),!e.getProgramParameter(s,e.LINK_STATUS)){for(let a of[o,r])e.getShaderParameter(a,e.COMPILE_STATUS)||console.warn("[liquid-glass] shader failed to compile",e.getShaderInfoLog(a));return null}e.useProgram(s),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW);let d=e.getAttribLocation(s,"a");e.enableVertexAttribArray(d),e.vertexAttribPointer(d,2,e.FLOAT,!1,0,0);let u=()=>{let a=document.createElement("canvas");return{canvas:a,ctx:a.getContext("2d")}},l=a=>{e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,a?e.LINEAR_MIPMAP_LINEAR:e.LINEAR)},c=a=>{let i=e.createTexture();return e.bindTexture(e.TEXTURE_2D,i),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,1,1,0,e.RGBA,e.UNSIGNED_BYTE,new Uint8Array(4)),l(a),a&&e.generateMipmap(e.TEXTURE_2D),i},w=u(),f=(a,i,b,g)=>{let h=i.width,m=i.height;if(!a.tex||a.w!==h||a.h!==m?(a.tex&&e.deleteTexture(a.tex),a.tex=e.createTexture(),e.bindTexture(e.TEXTURE_2D,a.tex),l(b),e.texStorage2D(e.TEXTURE_2D,b?Math.floor(Math.log2(Math.max(h,m)))+1:1,e.RGBA8,h,m),a.w=h,a.h=m,g=null):e.bindTexture(e.TEXTURE_2D,a.tex),g&&w.ctx){let v=Math.min(h,Math.max(w.canvas.width,g.w)),C=Math.min(m,Math.max(w.canvas.height,g.h));(w.canvas.width!==v||w.canvas.height!==C)&&(w.canvas.width=v,w.canvas.height=C),g={x:Math.min(g.x,h-v),y:Math.min(g.y,m-C),w:v,h:C};let k=w.ctx;k.globalCompositeOperation="copy",k.imageSmoothingEnabled=!1,k.drawImage(i,g.x,g.y,g.w,g.h,0,0,g.w,g.h),e.texSubImage2D(e.TEXTURE_2D,0,g.x,m-g.y-g.h,e.RGBA,e.UNSIGNED_BYTE,w.canvas)}else g=null,e.texSubImage2D(e.TEXTURE_2D,0,0,0,e.RGBA,e.UNSIGNED_BYTE,i);return b&&e.generateMipmap(e.TEXTURE_2D),g??null},y=u(),T=u();if(!y.ctx||!T.ctx)return null;let L=12,D=new Map,O=0,F=(a,i)=>{let b=u();return b.canvas.width=a,b.canvas.height=i,b},S=(a,i,b,g)=>{let h=`${a}x${i}|${b}x${g}`,m=D.get(h);if(!m){if(D.size>=L){let v="",C=1/0;for(let[G,E]of D)E.used<C&&([v,C]=[G,E.used]);let k=D.get(v);for(let G of k?[k.back,k.front]:[])G&&(G.canvas.width=G.canvas.height=0);D.delete(v)}D.set(h,m={back:F(a,i),front:null,used:0})}return b&&!m.front&&(m.front=F(b,g)),m.used=++O,m},M={most:2},R=(a,i)=>{let b=a.refraction;if(!b||a.blob?.material||_(b.blurMix??1)<1)return 0;let g=Math.max(0,b.blur??0)*Math.min(1,Math.max(.05,a.tune?.frostEdge??1))*i;return g>0?_(Math.floor(Math.log2(g*.8)-.5),0,M.most):0},p=new Map,N=u();if(!N.ctx)return null;let q=[],H=new Map,j=.5,re=400,ge=2e3,U=!1,J=!1,ce={back:c(!0),front:c(!1)};e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,ce.front),e.activeTexture(e.TEXTURE0);let Q=120;e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL,!0),e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),e.uniform1i(e.getUniformLocation(s,"uBack"),0),e.uniform1i(e.getUniformLocation(s,"uFront"),1),e.uniform1i(e.getUniformLocation(s,"uAround"),2);let I={area:15e4,sigma:5,texel:2.5,most:3};e.uniform1i(e.getUniformLocation(s,"uFrostPic"),3);let oe=e.getUniformLocation(s,"uFrostPass"),xe=0,W={tex:null,fbo:null,w:0,h:0,broken:!1},ie=(a,i)=>{if(W.broken)return!1;if(W.tex&&W.w>=a&&W.h>=i)return!0;let b=Math.max(W.w,a),g=Math.max(W.h,i);return W.tex&&e.deleteTexture(W.tex),W.tex=e.createTexture(),e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,W.tex),l(!1),e.texStorage2D(e.TEXTURE_2D,1,e.RGBA8,b,g),W.fbo??(W.fbo=e.createFramebuffer()),e.bindFramebuffer(e.FRAMEBUFFER,W.fbo),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,W.tex,0),W.broken=e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE,e.bindFramebuffer(e.FRAMEBUFFER,null),W.w=b,W.h=g,!W.broken},be=new Map,Be=a=>(be.has(a)||be.set(a,e.getUniformLocation(s,a)),be.get(a)??null),B=[],ee=[],de=[],x=(a,i,b,g,h)=>{ee.push(a),de.push(b===void 0?1:g===void 0?2:h===void 0?3:4),B.push(i,b??0,g??0,h??0)},ne=new Map,ye=()=>{for(let a=0;a<ee.length;a++){let i=a*4,b=B[i],g=B[i+1],h=B[i+2],m=B[i+3],v=ne.get(ee[a]);if(v&&v[0]===b&&v[1]===g&&v[2]===h&&v[3]===m)continue;v?[v[0],v[1],v[2],v[3]]=[b,g,h,m]:ne.set(ee[a],v=[b,g,h,m]);let C=Be(ee[a]);de[a]===1?e.uniform1f(C,b):de[a]===2?e.uniform2f(C,b,g):de[a]===3?e.uniform3f(C,b,g,h):e.uniform4f(C,b,g,h,m)}},fe=new WeakMap,De=new Set,me=window.matchMedia("(prefers-reduced-motion: reduce)"),He=!1,Je=document.createElement("canvas");Je.width=Je.height=1;let tt=Je.getContext("2d",{willReadFrequently:!0}),xt=/^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|black|white|transparent)$/i,ct=new Map,Ct=a=>{if(!tt)return[1,1,1,1];let i=xt.test(a)&&!/currentcolor/i.test(a),b=i?ct.get(a):void 0;if(b)return[b[0],b[1],b[2],b[3]];let g=document.createElement("span");g.style.color=a,document.body.appendChild(g);let h=getComputedStyle(g).color;g.remove(),tt.clearRect(0,0,1,1),tt.fillStyle=h,tt.fillRect(0,0,1,1);let[m,v,C,k]=tt.getImageData(0,0,1,1).data;return i&&(ct.size>400&&ct.clear(),ct.set(a,[m/255,v/255,C/255,k/255])),[m/255,v/255,C/255,k/255]},se={x:0,y:0,active:!1,moved:!1,mix:0},we={x:0,y:0,over:null,id:-1},Ne=new Map,Ge=!1,_e=a=>a.canvas.parentElement,pt=a=>!!a.blob&&Math.abs(we.x-(a.sx-a.bodyX+a.blob.x))<=a.blob.hx&&Math.abs(we.y-(a.sy+a.blob.y))<=a.blob.hy,Qe=(a,i)=>{if((Math.abs(we.x-i.sx)>i.hx||Math.abs(we.y-i.sy)>i.hy)&&!pt(i))return!1;if(i.free)return!0;let b=_e(a);return!!b&&we.over instanceof Node&&b.contains(we.over)&&!b.matches(':disabled, [data-disabled], [aria-disabled="true"]')},ht=a=>{let i=_e(a);for(let[b,g]of Ne){let h=_e(b);if(b!==a&&!g.free&&b.visible&&i&&h&&h!==i&&i.contains(h)&&Qe(b,g))return!1}return!0},ot=(a,i,b)=>{let g=Ne.get(a);if(!g)return!1;let h=g.press||g.key,m=Ye.on&&h?Ye.press:0;if(b){let v=g.glow.x!==m;return g.glow.x=m,g.glow.v=0,v}return Qt(g.glow,m,h?{omega:2*Math.PI/Math.max(Ye.rise,.01),zeta:_(1-Ye.riseBounce,.05,1)}:{omega:2*Math.PI/Math.max(Ye.fade,.01),zeta:1},i)},nt=":is([role=option],[role=menuitem],[data-glass-item],[data-glass-pick])",ze=new Map,at=(a,i=!1)=>{if(i)return{...at(a),...sr};if(a<=0)return en;if(a>=1)return In;let b={...en};for(let g of Object.keys(b))b[g]=pa(en[g],In[g],a);return b},Ie=(a,i,b,g,h,m=!1,v=!1)=>{let C=_e(a);if(!C)return null;let k=ze.get(a);k||ze.set(a,k={glow:{x:0,v:0},spread:{x:0,v:0},x:0,y:0,hold:0,level:0,small:0,height:0,by:-1,key:!1,choice:!1,halo:!1,brief:!1});let G=C.getBoundingClientRect();k.glow.x<.08&&(k.spread.x=k.spread.v=0),k.x=i===void 0?0:_(i-(G.left+G.width/2),-G.width/2,G.width/2),k.y=b===void 0?0:_(b-(G.top+G.height/2),-G.height/2,G.height/2),k.choice=!!g,k.halo=m,k.brief=v,k.height=(g??h??C).offsetHeight,k.small=g?0:1-wn(2,2.4,(h??C).offsetWidth/Math.max(k.height,1));let E=at(k.small,k.brief);return k.level=Math.min(Math.max(k.glow.x,0)+(g?E.select:1),E.stack),k.hold=E.hold,Ce(),k},vt=(a,i,b)=>{let g=ze.get(a);if(!g)return!1;if(b){let G=g.glow.x!==0;return g.glow.x=g.glow.v=g.spread.x=g.spread.v=g.hold=0,G}let h=g.by!==-1||g.key||g.hold>0,m=g.hold>0;g.hold=Math.max(0,g.hold-i);let v=at(g.small,g.brief),C=Qt(g.glow,h?g.level:0,{omega:h?v.riseSpeed:v.fadeSpeed,zeta:1},i),k=Qt(g.spread,h||g.glow.x>.004?1:0,{omega:v.spreadSpeed,zeta:1},i);return m||C||k&&g.glow.x>.004},dt=a=>{let i=ze.get(a);if(!i||i.glow.x<=.004)return;let b=at(i.small,i.brief),g=Math.max(.5,a.grow??1),h=_(i.spread.x),m=i.choice?b.selectReach+b.selectSpread*h:b.reach+b.spread*h;return{x:i.x/g,y:i.y/g,r:i.height*m,amount:Math.max(0,i.glow.x)*b.amount,blob:1,halo:i.halo?{around:"body",amount:b.halo}:void 0}},Xe=new Map,At=a=>{let i=Xe.get(a);return i||Xe.set(a,i={x:{x:0,v:0},y:{x:0,v:0},by:null,driftX:0,driftY:0,own:null,moved:"",scaled:""}),i},yt=(a,i)=>{let b=a.getBoundingClientRect();return{x:b.left+b.width/2-i.x.x,y:b.top+b.height/2-i.y.x}},Mt=(a,i)=>{i.by=null,a.held=!1},_t=(a,i,b)=>{let g=Xe.get(a);if(!g&&a.grow===void 0)return!1;let h=_e(a);if(!h)return!1;let m=g??At(a);m.by&&(a.pull!==!0||!Re.on)&&Mt(a,m);let v=1,C=1,k=!1;if(b)m.x.x=m.x.v=m.y.x=m.y.v=m.driftX=m.driftY=0;else if(m.by||m.x.x!==0||m.y.x!==0||m.x.v!==0||m.y.v!==0||m.driftX!==0||m.driftY!==0){let Oe=Math.max(h.offsetWidth,1),Ue=Math.max(h.offsetHeight,1),Le=Math.max(Oe,Ue),Pe=Le<=Re.smallUntil,it=0,St=0,le=m.by;if(le){let Fe=yt(h,m),Ut=Pe?le.nowX-le.x-(Fe.x-le.cx):le.nowX-_(le.nowX,Fe.x-Oe/2,Fe.x+Oe/2),Te=Pe?le.nowY-le.y-(Fe.y-le.cy):le.nowY-_(le.nowY,Fe.y-Ue/2,Fe.y+Ue/2),rt=Pe?Re.smallReach+Re.smallReachPerPx*Le:Math.min(Re.reachMax,Re.reach+Re.reachPerPx*Le);it=ma(Ut,rt,Re.resistance),St=ma(Te,rt,Re.resistance),i>0&&(m.driftX+=((Fe.x-le.lastX)/i-m.driftX)*Math.min(1,i*Re.driftIn),m.driftY+=((Fe.y-le.lastY)/i-m.driftY)*Math.min(1,i*Re.driftIn)),le.lastX=Fe.x,le.lastY=Fe.y}else m.driftX=Math.abs(m.driftX)<1?0:m.driftX*Math.exp(-i*Re.driftOut),m.driftY=Math.abs(m.driftY)<1?0:m.driftY*Math.exp(-i*Re.driftOut);let st=le?{omega:2*Math.PI/(Re.follow+Re.followPerPx*le.size),zeta:1}:{omega:2*Math.PI/Re.release,zeta:1-Re.releaseBounce},mn=Qt(m.x,it,st,i),Ft=Qt(m.y,St,st,i),pn=Pe?Re.smallStretchMax:Re.stretchMax,Kt=(Fe,Ut,Te)=>Math.min(pn,Re.stretch*Math.abs(Fe.x)/Ut+Re.stretchPerSpeed*Math.abs(Fe.v)+Re.stretchPerDrift*Math.abs(Te)),jt=Kt(m.x,Oe,m.driftX),Zt=Kt(m.y,Ue,m.driftY);v=(1+jt)/Math.sqrt(1+Zt),C=(1+Zt)/Math.sqrt(1+jt),k=!!le||mn||Ft||m.driftX!==0||m.driftY!==0}let G=Math.abs(m.x.x)>.01||Math.abs(m.y.x)>.01,E=`${m.x.x.toFixed(3)}px`,K=`${m.y.x.toFixed(3)}px`,X=G?m.own?`calc(${m.own[0]} + ${E}) calc(${m.own[1]??"0px"} + ${K})`:`${E} ${K}`:"",z=a.grow??1,he=Math.abs(v-1)<1e-4&&Math.abs(C-1)<1e-4,Ae=he?z===1?"":z.toFixed(4):`${(z*v).toFixed(5)} ${(z*C).toFixed(5)}`;(X!==m.moved||Ae!==m.scaled)&&(k=!0),X!==m.moved&&(h.style.translate=m.moved=X),Ae!==m.scaled&&(h.style.scale=m.scaled=Ae);let Me=a.pulled??(a.pulled={x:0,y:0,sx:1,sy:1});return Me.x=G?m.x.x:0,Me.y=G?m.y.x:0,Me.sx=he?1:v,Me.sy=he?1:C,k},A=a=>{let i=se.x-a.screenX,b=se.y-a.screenY,g=Math.hypot(i,b),h=a.cursorLight?se.mix:0;return{aim:h>0&&g>.5?Math.round(Math.atan2(b,i)*(360/Math.PI))*Math.PI/360:-Math.PI/2,mix:h}},V=(a,i)=>{let b=Ye.on&&i.pointerLight!==!1?_(a.glow.x):0;if(b<=0)return null;let g=.2126*i.surface[0]+.7152*i.surface[1]+.0722*i.surface[2],h=a.onBlob&&a.blob?Math.max(a.blob.hx,a.blob.hy):Math.max(i.hx,i.hy),m=_(Ye.size*2*h,Ye.sizeMin,Math.max(Ye.sizeMin,Ye.sizeMax));return[a.x,a.y,m,b*_(pa(Ye.strengthDark,Ye.strength,wn(.25,.6,g)))]},Y=4,ae=Array.from({length:Y},(a,i)=>["uNear","uNearShape","uNearTint","uNearLine","uNearLook","uNearShade","uNearMirror","uNearGlow","uNearLight"].map(b=>`${b}[${i}]`)),ve=Array.from({length:Y},(a,i)=>`uNearPair[${i}]`),pe=ae[0].length*4+2,te=a=>a.refraction?a.strength*Math.max(0,a.tune?.mirror??1)*_((1-a.refraction.frost)/.4):0,$=a=>{let i=a.reflection?_(a.reflection.height*ue.reach,ue.reachMin,Math.max(ue.reachMin,ue.reachMax)):0;return{deep:Math.max(.01,ue.depth)*Math.max(1,Math.min(a.hx,a.hy,i||1/0)),reach:te(a)>0&&a.reflection?i:0,soft:Math.max(0,ue.soft)*i}},Z=new Map,Ee=new Set,je=!1,Lt=(a,i)=>{let b=_e(a);if(!b||!i||i.width<2||i.height<2)return null;let g=i.scale&&i.scale>0?i.scale:1,h=Math.max(0,Math.min(i.radius,i.hx-.5,i.hy-.5)),m=i.refraction?(i.band??0)*i.unit:0;return{v:a,m:i,host:b,g,sx:i.screenX,sy:i.screenY,x:i.screenX+i.bodyX*g,y:i.screenY,hx:Math.max(i.hx,.5*i.unit)*g,hy:Math.max(i.hy,.5*i.unit)*g,r:h*g,fr:Math.min(Math.max(h,m),Math.max(0,Math.min(i.hx,i.hy)-.5))*g,rest:cr*i.unit*g,du:i.unit*g}},Pt=(a,i,b,g,h)=>{let m=1/a.du,v=i.m,C=v.refraction,k=v.border?Math.max(0,v.borderWidth??1):0,G=v.border??v.color;h.push((i.x-a.sx)*m,(i.y-a.sy)*m,i.hx*m,i.hy*m),h.push(i.r*m,i.fr*m,Math.max(b*m,.001),Math.max(v.bevel,2)*i.du*m),h.push(v.color[0],v.color[1],v.color[2],C?_(C.frost):0),h.push(G[0],G[1],G[2],k>0?_(v.borderAlpha??1):0),h.push((C?.refract??0)*i.du*m,C?1:0,k*i.g*m,A(v).aim),h.push(v.shadow*v.strength,v.shadowSoftness*i.du*m,v.shadowOffset*i.du*m,i.du*m);let E=$(v),K=te(a.m);h.push(E.deep*i.g*m,E.reach*i.g*m,E.soft*i.g*m,K>0?te(v)/K:0);let X=v.glow??dt(i.v);X?h.push((i.sx+X.x*i.g-a.sx)*m,(i.sy+X.y*i.g-a.sy)*m,X.r*i.g*m,Math.max(0,X.amount)):h.push(0,0,1,0);let z=Ne.get(i.v),he=z?V(z,v):null;he?h.push((i.sx+he[0]*i.g-a.sx)*m,(i.sy+he[1]*i.g-a.sy)*m,he[2]*i.g*m,he[3]):h.push(0,0,1,0),h.push(a.host.compareDocumentPosition(i.host)&Node.DOCUMENT_POSITION_FOLLOWING?1:0,g)},on=a=>{let i=[],b=new Set;for(let v of De){if(v.button!==!0||!v.visible)continue;b.add(v);let C=a.get(v);C===void 0&&a.set(v,C=v.lens(!1));let k=Lt(v,C);k&&i.push(k)}Ee=b;let g=new Set,h=new Set,m=new Set;for(let v of i){let C=[];for(let X of i){if(X===v||v.host.contains(X.host)||X.host.contains(v.host))continue;let z=lr(Math.min(v.rest,X.rest));if(z<=0)continue;let he=Math.max(Math.abs(X.x-v.x)-v.hx-X.hx,Math.abs(X.y-v.y)-v.hy-X.hy),Ae=z*(1-wn(.5,1,he/z));Ae>.05&&C.push({b:X,gap:he,k:Ae,join:(1-wn(z/4,z/2,he))*_(ft.light)})}C.sort((X,z)=>X.gap-z.gap);let k=[],G=[];for(let{b:X,k:z,join:he}of C.slice(0,Y))Pt(v,X,z,he,k),G.push(X.host);let E=Z.get(v.v);((E?.length??0)!==k.length||k.some((X,z)=>X!==E[z]))&&g.add(v.v),k.length?(Z.set(v.v,k),m.add(v.v)):Z.delete(v.v);let K=v.v.near??[];(K.length!==G.length||G.some(X=>!K.includes(X)))&&(v.v.near=G.length?G:void 0,h.add(v.v))}for(let v of[...Z.keys()])m.has(v)||(Z.delete(v),g.add(v));return{changed:g,regrouped:h}},$t={grain:32,most:.85},sn=(a,i,b,g,h,m)=>{let v=i.refraction;if(!v?.part||m||(v.blur??0)>0||(v.radial??0)>0||v.bezel&&v.bezel.depth>0||v.magnify<=-1||i.blob||i.droplet&&i.droplet.r>0||i.droplets?.length||a.button===!0&&ft.on&&Z.get(a)?.length)return null;let C=i.unit,k=v.magnify>=0?1:1/(1+v.magnify),G=Math.max(i.hx,C/2)+2,E=Math.max(i.hy,C/2)+2,K=Math.abs(v.refract)*(1+.35*Math.abs(v.dispersion))*C,X=Math.max(v.blurCenter,v.blurEdge)+Math.log2(Math.max(C*b/2.27,.001)),z=2**(Math.ceil(Math.max(X,0))+2)+4,he=(Le,Pe,it)=>{let St=Math.max(0,Math.floor(_(Le*b,0,it)-z)),le=Math.min(it,Math.ceil(_(Pe*b,0,it)+z)),st=Math.min(it,Math.ceil((le-St)/$t.grain)*$t.grain);return[Math.max(0,Math.min(St,it-st)),st]},[Ae,Me]=he(i.cx+Math.min(0,k*(i.bodyX-G))-K,i.cx+Math.max(0,k*(i.bodyX+G))+K,g),[Oe,Ue]=he(i.cy-k*E-K,i.cy+k*E+K,h);return Me*Ue<$t.most*g*h?{x:Ae,y:Oe,w:Me,h:Ue}:null},ln=(a,i)=>!a||!!i&&a.x<=i.x&&a.y<=i.y&&a.x+a.w>=i.x+i.w&&a.y+a.h>=i.y+i.h,Vt={pad:3,most:.85},tr=(a,i,b,g,h,m)=>{if(h||m||a.blob||a.droplet&&a.droplet.r>0||a.droplets?.length)return null;let v=a.unit,C=Math.max(a.hx/v,.5),k=Math.max(a.hy/v,.5),G=C,E=k,K=k;if(a.shadow*a.strength>0){let Le=a.shadowSoftness,Pe=a.shadowOffset;if(!(Le>0)||!Number.isFinite(Pe))return null;G=C+1.5*Le,E=k+Math.max(0,Le-Pe,1.5*Le-1.6*Pe),K=k+Math.max(0,Le+Pe,1.5*Le+1.6*Pe)}let X=v*i,z=(a.cx+a.bodyX)/v,he=a.cy/v,Ae=Math.max(0,Math.floor((z-G)*X)-Vt.pad),Me=Math.min(b,Math.ceil((z+G)*X)+Vt.pad),Oe=Math.max(0,Math.floor((he-E)*X)-Vt.pad),Ue=Math.min(g,Math.ceil((he+K)*X)+Vt.pad);return Me>Ae&&Ue>Oe&&(Me-Ae)*(Ue-Oe)<Vt.most*b*g?{x:Ae,y:Oe,w:Me-Ae,h:Ue-Oe}:null},Dn=(a,i,b,g)=>{let h=g!==void 0?g:a.lens(i),m=fe.get(a);if(m||fe.set(a,m={sent:[],box:""}),!h||h.width<2||h.height<2){a.ctx.clearRect(0,0,a.canvas.width,a.canvas.height),m.sent.length=0;return}let v=`${h.left}|${h.top}|${h.width}|${h.height}`;if(v!==m.box){m.box=v;let P=a.canvas.style;P.left=`${h.left}px`,P.top=`${h.top}px`,P.width=`${h.width}px`,P.height=`${h.height}px`}let C=Math.min(window.devicePixelRatio||1,2),k=Math.max(2,Math.round(h.width*C)),G=Math.max(2,Math.round(h.height*C));(a.canvas.width!==k||a.canvas.height!==G)&&(a.canvas.width=k,a.canvas.height=G,m.sent.length=0);let E=h.unit,K=h.refraction,X=!0,z,he,Ae=!!K&&K.paint.length>1,Me=R(h,C),Oe=K?.part?sn(a,h,C,k,G,Me):null;if(K){z=p.get(a),z||p.set(a,z={back:{tex:null,w:0,h:0},front:{tex:null,w:0,h:0},w:0,h:0,skip:0,at:0,held:null});let P=performance.now(),qe=z.w===k&&z.h===G&&z.skip===Me,$e=ln(z.held,Oe);if(X=!b&&qe&&$e&&P-z.at<Q,!X){let et=Me?Math.max(2,Math.ceil(k/2**Me)):k,wt=Me?Math.max(2,Math.ceil(G/2**Me)):G,Ve=S(et,wt,Ae?k:0,Ae?G:0);Ve.back.ctx.setTransform(1,0,0,1,0,0),Ve.back.ctx.clearRect(0,0,et,wt),Me?Ve.back.ctx.setTransform(et/h.width,0,0,wt/h.height,0,0):Ve.back.ctx.setTransform(C,0,0,C,0,0),Ae&&Ve.front&&(Ve.front.ctx.setTransform(1,0,0,1,0,0),Ve.front.ctx.clearRect(0,0,k,G),Ve.front.ctx.setTransform(C,0,0,C,0,0)),X=K.paint(Ve.back.ctx,(Ve.front??T).ctx)===!1&&qe&&$e,X||(he=Ve,z.w=k,z.h=G,z.skip=Me,z.at=P)}}B.length=ee.length=de.length=0;let Ue=K?_((1-K.frost)/.4):0,Le=h.strength*Math.max(0,h.tune?.mirror??1)*Ue,Pe=Le>.001?h.reflection:void 0;if(i&&h.reflection&&!Pe){let P=H.get(a);P&&(P.due=!0)}let it;if(Pe){let P=H.get(a);P||H.set(a,P={pic:{tex:null,w:0,h:0},w:0,h:0,at:0,left:0,top:0,reach:0,due:!0,timer:0,busy:!1});let qe=P,$e=_(Pe.height*ue.reach,ue.reachMin,Math.max(ue.reachMin,ue.reachMax)),et=Math.max(2,Math.ceil((h.width+2*$e)*j)),wt=Math.max(2,Math.ceil((h.height+2*$e)*j)),Ve=performance.now();if((i||Pe.live&&b||P.w!==et||P.h!==wt||P.reach!==$e)&&(P.due=!0),P.due&&P.w&&U&&!Pe.live&&Ve-P.at<ge)P.busy=!0;else if(P.due&&P.w&&Ve-P.at<re)P.timer||(P.timer=window.setTimeout(()=>{qe.timer=0,H.get(a)===qe&&(a.repaint=!0,Ce())},re-(Ve-P.at)));else if(P.due){P.due=!1,(N.canvas.width!==et||N.canvas.height!==wt)&&(N.canvas.width=et,N.canvas.height=wt);let bn=N.ctx;bn.setTransform(1,0,0,1,0,0),bn.clearRect(0,0,et,wt),bn.setTransform(j,0,0,j,$e*j,$e*j),Pe.paint(bn,$e),it=P,P.w=et,P.h=wt,P.at=Ve,P.left=h.left,P.top=h.top,P.reach=$e,q.push(P),X=!1}x("uAroundBox",(P.left-h.left-P.reach)/E,(P.top-h.top-P.reach)/E,P.w/j/E,P.h/j/E),x("uAroundScale",j*E),x("uReach",$e/E)}else x("uAroundBox",0,0,1,1),x("uAroundScale",1),x("uReach",0);x("uTextured",K?1:0),x("uRefract",K?.refract??0),x("uMag",K?.magnify??0),x("uDisp",K?.dispersion??0),x("uBlurCenter",K?.blurCenter??0),x("uBlurEdge",K?.blurEdge??0),x("uBlurShift",Math.log2(Math.max(E*C/2.27,.001))),x("uFrost",K?.frost??0),x("uBackSkip",Me),x("uFrostBlur",Math.max(0,K?.blur??0)/E),x("uFrostMix",_(K?.blurMix??1));let St=Math.max(0,K?.radial??0);x("uRadial",St*window.innerWidth/E,St*window.innerHeight/E);let le=K?.bezel&&K.bezel.depth>0?K.bezel:void 0;x("uBezel",le?le.depth/E:0,le?le.bend/E:0,le?_(le.zoom??1,.25,8):1,le?Math.max(0,le.split??0):0),x("uBezelShine",le?_(le.shine??0):0),x("uCssPx",1/E),x("uSize",k,G),x("uUnit",E*C),x("uDevicePx",1/(E*C)),x("uCenter",h.cx/E,h.cy/E),x("uHalf",Math.max(h.hx/E,.5),Math.max(h.hy/E,.5));let st=Math.max(0,Math.min(h.radius,h.hx-.5,h.hy-.5)/E);x("uRadius",st);let mn=K?le?le.depth/E:h.band??0:0;x("uBand",mn);let Ft=P=>Math.min(Math.max(P,mn),Math.max(0,(Math.min(h.hx,h.hy)-.5)/E));x("uFieldRadius",Ft(st));let[pn,Kt,jt,Zt]=h.corners?h.corners.map(P=>Math.max(0,Math.min(P,h.hx-.5,h.hy-.5)/E)):[st,st,st,st];x("uCorners",pn,Kt,jt,Zt),x("uFieldCorners",Ft(pn),Ft(Kt),Ft(jt),Ft(Zt)),x("uBodyX",h.bodyX/E),x("uDrop",(h.droplet?.x??0)/E,(h.droplet?.r??0)/E,(h.droplet?.k??0)/E);let Fe=h.droplets,Ut=Fe?Math.min(ga.length,Fe.length):0;x("uDropCount",Ut);for(let P=0;P<Ut;P++)x(ga[P],Fe[P].x/E,Fe[P].y/E,Fe[P].r/E,Fe[P].k/E);let Te=h.blob;x("uBlob",(Te?.x??0)/E,(Te?.y??0)/E,(Te?.hx??0)/E,(Te?.hy??0)/E),x("uBlobShape",(Te?.r??0)/E,(Te?.k??0)/E),x("uBlobNeck",(Te?.neck?.x??0)/E,(Te?.neck?.w??0)/E),x("uBlobFade",Te?.fade?.amount??0,Te?.fade?.reach??.5);let rt=Te?.material;x("uBlobMat",_(rt?.frost??0),Math.max(0,rt?.blur??0)/E,Math.max(.05,rt?.bendCurve??1.6),.35*Math.max(.05,rt?.bendDepth??1)),x("uBlobLine",Math.max(0,rt?.borderWidth??0)/E,_(rt?.borderAlpha??0),rt?1:0,_(rt?.borderShade??1));let zn=rt?.color??h.color;x("uBlobLook",zn[0],zn[1],zn[2],Math.max(0,rt?.saturation??h.tune?.saturation??1)),x("uBevel",Math.max(h.bevel,2));let lt=h.tune??{};x("uRim",.55*h.strength*(lt.rim??1)),x("uCaustic",.08*h.strength*(lt.caustic??1)),x("uInner",.1*h.strength*(lt.inner??1)),x("uTopRefl",.3*h.strength*(lt.reflection??1)),x("uTopBase",.02*h.strength*(lt.reflection??1)),x("uRimWidth",Math.max(.05,lt.rimWidth??1)),x("uFresnel",.02*(lt.fresnel??1));let la=h.reflection?_(h.reflection.height*ue.reach,ue.reachMin,Math.max(ue.reachMin,ue.reachMax)):0,ar=Math.max(.01,ue.depth)*Math.max(1,Math.min(h.hx,h.hy,la||1/0))/E;x("uMirror",_(ue.line)*Le,ue.band*Le,ar,_(ue.dim)),x("uSoft",Math.max(0,ue.soft)*la/E);let _n=Math.max(ue.near+ue.mid+ue.far,.001);x("uSeen",ue.near/_n,ue.mid/_n,ue.far/_n,Math.max(0,ue.gain)),x("uBounce",Math.max(0,ue.bounce),_(ue.tint)*Ue),x("uFall",Math.max(.05,ue.fall)),x("uUnder",Math.max(0,ue.under),Math.max(ue.under+.001,ue.underFull)),x("uBendCurve",Math.max(.05,lt.bendCurve??1.6)),x("uEdgeBand",.35*Math.max(.05,lt.bendDepth??1)),x("uSaturation",Math.max(0,lt.saturation??1)),x("uFrostEdge",Math.max(.05,lt.frostEdge??1)),x("uShadow",h.shadow*h.strength),x("uShadowSoft",h.shadowSoftness),x("uShadowOffset",h.shadowOffset),x("uShadowFlush",h.shadowFlush?1:0),x("uSurface",...h.surface),x("uColor",...h.color),x("uEdgeClear",h.edgeClear),x("uBorder",...h.border??h.color);let Un=h.outline&&h.outline.alpha>0?Math.max(0,h.outline.width):0;x("uBorderWidth",h.border?(Math.max(0,h.borderWidth??1)+Un)/E:0),x("uOutline",...h.outline?.color??h.color,Un?_(h.outline.alpha):0),x("uOutlineWidth",Un/E),x("uBorderAlpha",_(h.borderAlpha??1));let{aim:ua,mix:rr}=A(h);x("uLightDir",Math.cos(ua),Math.sin(ua)),x("uLightMix",rr);let gt=h.glow??dt(a);x("uGlow",(gt?.x??0)/E,(gt?.y??0)/E,(gt?.r??0)/E,Math.max(0,gt?.amount??0)),x("uGlowHalo",gt?.halo?gt.halo.around==="blob"&&Te?2:1:0,_(gt?.halo?.amount??0)),x("uGlowBlob",_(gt?.blob??1));let Se=Ne.get(a),Bt=h.lightOf&&h.lightOf!==a?Ne.get(h.lightOf):void 0;if(Bt)Se={...Bt,x:Bt.x+Bt.sx-Bt.bodyX-h.screenX,y:Bt.y+Bt.sy-h.screenY};else if(Ye.on&&h.pointerLight!==!1){if(!Se){let qe=_e(a);Se={glow:{x:0,v:0},x:0,y:0,press:!1,key:!1,free:!!qe&&getComputedStyle(qe).pointerEvents==="none",sx:0,sy:0,hx:0,hy:0,bodyX:0,blob:null,onBlob:!1},Ne.set(a,Se)}Se.sx=h.screenX+h.bodyX,Se.sy=h.screenY,Se.hx=h.hx,Se.hy=h.hy,Se.bodyX=h.bodyX,Se.blob=Te?{x:Te.x,y:Te.y,hx:Te.hx,hy:Te.hy}:null;let P=Se.press||we.id!==-1&&Qe(a,Se)&&ht(a);P!==Se.press&&(Ge=!0,P&&(Se.x=we.x-h.screenX,Se.y=we.y-h.screenY,Se.onBlob=pt(Se)&&(Math.abs(we.x-Se.sx)>Se.hx||Math.abs(we.y-Se.sy)>Se.hy))),Se.press=P}let Jt=Se?V(Se,h):null;Jt?x("uLight",Jt[0]/E,Jt[1]/E,Jt[2]/E,Jt[3]):x("uLight",0,0,1,0);let Et=a.button===!0&&ft.on?Z.get(a):void 0,gn=Et?Math.min(Y,Et.length/pe):0;x("uNearCount",gn),gn&&x("uNearFade",Math.max(.01,ft.lightFade));for(let P=0;P<gn;P++){let qe=ae[P];for(let $e=0;$e<qe.length;$e++){let et=P*pe+$e*4;x(qe[$e],Et[et],Et[et+1],Et[et+2],Et[et+3])}x(ve[P],Et[P*pe+pe-2],Et[P*pe+pe-1])}if(X&&m.sent.length===B.length&&B.every((P,qe)=>P===m.sent[qe]))return;m.sent=B.slice(),(t.width<k||t.height<G)&&(t.width=Math.max(t.width,k),t.height=Math.max(t.height,G)),e.viewport(0,0,k,G),e.activeTexture(e.TEXTURE0),z&&he?z.held=f(z.back,he.back.canvas,!0,Oe):e.bindTexture(e.TEXTURE_2D,z?.back.tex??ce.back),e.activeTexture(e.TEXTURE1),z&&he?.front&&Ae?f(z.front,he.front.canvas,!1):e.bindTexture(e.TEXTURE_2D,Ae&&z?.front.tex||ce.front),e.activeTexture(e.TEXTURE2),it?f(it.pic,N.canvas,!0):e.bindTexture(e.TEXTURE_2D,Pe&&H.get(a)?.pic.tex||ce.back),ye();let ca=K&&!Te?.material?Math.max(0,K.blur??0)*Math.min(1,Math.max(.05,lt.frostEdge??1))*C:0,bt=ca>=I.sigma&&4*h.hx*h.hy*C*C>=I.area?Math.min(I.most,Math.floor(ca/I.texel)):0,ha=bt>=2?Math.ceil(k/bt)+1:0,da=bt>=2?Math.ceil(G/bt)+1:0;if(bt>=2&&ie(ha,da)){let P=1/(bt*W.w),qe=1/(bt*W.h);e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,ce.front),e.bindFramebuffer(e.FRAMEBUFFER,W.fbo),e.invalidateFramebuffer(e.FRAMEBUFFER,[e.COLOR_ATTACHMENT0]),e.viewport(0,0,ha,da),e.uniform4f(oe,1,bt,P,qe),e.drawArrays(e.TRIANGLES,0,3),e.bindFramebuffer(e.FRAMEBUFFER,null),e.viewport(0,0,k,G),e.bindTexture(e.TEXTURE_2D,W.tex),e.uniform4f(oe,2,bt,P,qe),xe=2}else xe&&(e.uniform4f(oe,0,1,0,0),xe=0);let Ze=tr(h,C,k,G,gn,!!gt?.halo);Ze&&(e.enable(e.SCISSOR_TEST),e.scissor(Ze.x,G-Ze.y-Ze.h,Ze.w,Ze.h)),e.drawArrays(e.TRIANGLES,0,3),a.ctx.clearRect(0,0,k,G),Ze?(e.disable(e.SCISSOR_TEST),a.ctx.drawImage(t,Ze.x,t.height-G+Ze.y,Ze.w,Ze.h,Ze.x,Ze.y,Ze.w,Ze.h)):a.ctx.drawImage(t,0,t.height-G,k,G,0,0,k,G),a.drawn?.()},Yt=new Set,ea=a=>{let i=!1;for(let b of[...Yt])b(a)?i=!0:Yt.delete(b);return i},un=!1,cn=0,ta=a=>{let i=cn?Math.min((a-cn)/1e3,.03333333333333333):.016666666666666666;cn=a,un=ea(i),un?requestAnimationFrame(ta):cn=0},na=()=>{un||!Yt.size||(un=!0,requestAnimationFrame(ta))},hn=0,dn=0,nr=a=>{if(hn=0,He)return;let i=dn?Math.min((a-dn)/1e3,1/30):1/60;dn=a;let b=me.matches,g=se.active&&!b?1:0,h=se.mix;se.mix+=(g-se.mix)*Math.min(1,i*6),Math.abs(se.mix-g)<.002&&(se.mix=g);let m=se.moved||se.mix!==h;se.moved=!1;let v=se.mix!==g;U=J||v,ea(i)&&(v=U=!0);let C=ft.on;if(!C&&Z.size){for(let E of Z.keys())E.near=void 0,E.dirty=!0;Z.clear()}let k=[],G=je;je=!1;for(let E of De){let K=E.step(i,b),X=_t(E,i,b),z=K||X,he=ot(E,i,b),Ae=vt(E,i,b),Me=he||Ae;(z||Me)&&(v=U=!0);let Oe=C&&E.button===!0;if(Oe&&E.visible!==Ee.has(E)&&(G=!0),!E.visible)continue;let Ue=E.repaint===!0;if(z||Me||E.dirty||Ue||m){let Le=E.dirty;E.dirty=!1,E.repaint=!1,Oe?k.push({v:E,refresh:Le,repaint:z||Le||Ue}):Dn(E,Le,z||Le||Ue)}}if(C&&(k.length||G)){let E=new Map;for(let z of k)E.set(z.v,z.v.lens(z.refresh));let{changed:K,regrouped:X}=on(E);for(let z of k)Dn(z.v,z.refresh,z.repaint||X.has(z.v),E.get(z.v));for(let z of K)z.visible&&!k.some(he=>he.v===z)&&Dn(z,!1,X.has(z),E.get(z))}if(Ge&&(v=!0),Ge=!1,v)for(let E of q)E.busy=!0;if(q.length=0,J=v,v)Ce();else{hn||(dn=0);let E=!1;for(let[K,X]of H)X.busy&&(X.busy=!1,X.due=!0,X.at=0,K.repaint=!0,E=!0);E&&Ce()}},Ce=()=>{!hn&&!He&&(hn=requestAnimationFrame(nr))},fn=()=>{for(let a of De)a.dirty=!0;Ce()};window.addEventListener("pointermove",a=>{a.pointerType==="mouse"&&(se.x=a.clientX,se.y=a.clientY,se.active=!0,se.moved=!0,Ce())},{passive:!0}),document.documentElement.addEventListener("pointerleave",()=>{se.active=!1,se.moved=!0,Ce()}),window.addEventListener("pointerdown",a=>{if(!Re.on||a.button!==0||me.matches||!(a.target instanceof Node)||Nn.has(a))return;let i=null,b=null;for(let m of De){let v=_e(m);if(!(m.pull!==!0||!v||!v.contains(a.target)||v.matches(':disabled, [data-disabled], [aria-disabled="true"]'))){if(Xe.get(m)?.by)return;(!b||b.contains(v))&&(i=m,b=v)}}if(!i||!b)return;let g=At(i);if(!g.moved){let m=getComputedStyle(b).translate;g.own=!m||m==="none"?null:m.split(" ")}let h=yt(b,g);g.by={id:a.pointerId,x:a.clientX,y:a.clientY,nowX:a.clientX,nowY:a.clientY,cx:h.x,cy:h.y,lastX:h.x,lastY:h.y,size:Math.max(b.offsetWidth,b.offsetHeight)},g.driftX=g.driftY=0,i.held=!0,Ce()},{passive:!0,capture:!0}),window.addEventListener("pointermove",a=>{for(let i of Xe.values())i.by?.id===a.pointerId&&(i.by.nowX=a.clientX,i.by.nowY=a.clientY,Ce())},{passive:!0,capture:!0});let aa=a=>{for(let[i,b]of Xe)b.by?.id===a.pointerId&&(Mt(i,b),Ce())};window.addEventListener("pointerup",aa,{passive:!0,capture:!0}),window.addEventListener("pointercancel",aa,{passive:!0,capture:!0});let Gn=()=>{se.moved=!0,Ce()};window.addEventListener("pointermove",a=>{!Ye.on||a.pointerId!==we.id||(we.x=a.clientX,we.y=a.clientY,we.over=a.target,Gn())},{passive:!0,capture:!0}),window.addEventListener("pointerdown",a=>{!Ye.on||a.button!==0||Nn.has(a)||(we.x=a.clientX,we.y=a.clientY,we.over=a.target,we.id=a.pointerId,Gn())},{passive:!0,capture:!0});let ra=a=>{if(a.pointerId===we.id){we.id=-1;for(let i of Ne.values())i.press=!1;Gn()}};window.addEventListener("pointerup",ra,{passive:!0,capture:!0}),window.addEventListener("pointercancel",ra,{passive:!0,capture:!0}),window.addEventListener("pointerdown",a=>{if(a.button!==0||Nn.has(a)||!(a.target instanceof Node))return;let i=a.target instanceof Element?a.target.closest(nt):null,b=i&&!i.matches('[data-disabled], [aria-disabled="true"]')?i:null,g=null,h=null;for(let v of De){let C=_e(v);!C||C.matches(':disabled, [data-disabled], [aria-disabled="true"]')||(v.button===!0?!(v.pressArea??C).contains(a.target):!b||v.choices===!1||!v.visible||!C.contains(b))||(!h||h.contains(C))&&(g=v,h=C)}let m=g&&Ie(g,a.clientX,a.clientY,g.button===!0?void 0:b??void 0);m&&(m.by=a.pointerId)},{passive:!0,capture:!0});let oa=a=>{for(let i of ze.values())i.by===a.pointerId&&(i.by=-1,Ce())};window.addEventListener("pointerup",oa,{passive:!0,capture:!0}),window.addEventListener("pointercancel",oa,{passive:!0,capture:!0});let ia=a=>{if(a.key!==" "&&a.key!=="Enter")return;let i=a.type==="keydown";if(i&&a.repeat)return;if(!i){for(let C of ze.values())C.key=!1;return Ce()}let b=document.activeElement;if(!b)return;let g=b.closest(nt),h=g&&!g.matches('[data-disabled], [aria-disabled="true"]')?g:null,m=null,v=null;for(let C of De){let k=_e(C);if(!(!k||k.matches(':disabled, [data-disabled], [aria-disabled="true"]')))if(C.button===!0){if(!b.contains(C.canvas))continue;let G=Ie(C);G&&(G.key=!0)}else h&&C.choices!==!1&&C.visible&&k.contains(h)&&(!v||v.contains(k))&&(m=C,v=k)}if(m&&h){let C=h.getBoundingClientRect(),k=Ie(m,C.left+C.width/2,C.top+C.height/2,h);k&&(k.key=!0)}Ce()};window.addEventListener("keydown",ia,!0),window.addEventListener("keyup",ia,!0),window.addEventListener("focusout",()=>{for(let a of ze.values())a.key=!1;Ce()},!0);let sa=a=>{if(a.key!==" "&&a.key!=="Enter")return;let i=a.type==="keydown";if(i&&(!Ye.on||a.repeat))return;let b=document.activeElement;for(let[g,h]of Ne){let m=i&&!h.free&&!!b&&b.contains(g.canvas);m&&!h.key&&!h.press&&(h.x=h.bodyX,h.y=0),h.key=m}Ce()};return window.addEventListener("keydown",sa,!0),window.addEventListener("keyup",sa,!0),window.addEventListener("focusout",()=>{for(let a of Ne.values())a.key=!1;Ce()},!0),new MutationObserver(fn).observe(document.documentElement,{attributes:!0,attributeFilter:["class","data-theme","style"]}),new MutationObserver(fn).observe(document.body,{attributes:!0,attributeFilter:["data-theme"],subtree:!0}),window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",fn),window.addEventListener("resize",fn,{passive:!0}),t.addEventListener("webglcontextlost",()=>{He=!0;for(let a of De)a.lost(),a.ctx.clearRect(0,0,a.canvas.width,a.canvas.height);for(let[a,i]of Xe){let b=_e(a);a.held=!1,b&&i.moved&&(b.style.translate=""),b&&i.scaled&&(b.style.scale="")}Xe.clear(),na(),xn=void 0}),{add:a=>{De.add(a),je=!0,Ce()},remove:a=>{De.delete(a),Ne.delete(a),ze.delete(a),a.button===!0&&(je=!0,Ce()),Z.delete(a),Ee.delete(a),a.near=void 0;let i=Xe.get(a);if(i){Xe.delete(a),a.held=!1;let h=_e(a);h&&i.moved&&(h.style.translate=""),h&&i.scaled&&(h.style.scale="")}let b=H.get(a);b&&(H.delete(a),clearTimeout(b.timer),e.deleteTexture(b.pic.tex));let g=p.get(a);g&&(p.delete(a),e.deleteTexture(g.back.tex),e.deleteTexture(g.front.tex))},wake:Ce,light:(a,i)=>{a.button===!0||i?.press?Ie(a,void 0,void 0,void 0,i?.on,i?.press===!0&&a.button!==!0,i?.brief):Ie(a,void 0,void 0,i?.on??_e(a)??void 0,void 0,!1,i?.brief)},lit:a=>(ze.get(a)?.glow.x??0)>.004||(Ne.get(a)?.glow.x??0)>.004,drive:a=>(Yt.add(a),He?na():Ce(),()=>{Yt.delete(a)}),resolveColor:Ct}}var xn;function Rt(){return typeof window>"u"?null:(xn===void 0&&(xn=fr()),xn)}var tn=t=>!!t&&t!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(t)&&!/\/\s*0\)$/.test(t);function Tt(t,e){let n=[],o=0,r=0;for(let s=0;s<t.length;s++){let d=t[s];d==="("?o++:d===")"?o--:d===e&&o===0&&(n.push(t.slice(r,s)),r=s+1)}return n.push(t.slice(r)),n.map(s=>s.trim()).filter(Boolean)}var nn=(t,e)=>t.endsWith("%")?e*parseFloat(t)/100:parseFloat(t)||0;function Nt(t,e){if(!t)return e/2;let n=/^calc\(([-\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(t);return n?e*Number(n[1])/100+(n[2]==="-"?-1:1)*Number(n[3]):/^-?[\d.]/.test(t)?nn(t,e):t==="left"||t==="top"?0:t==="right"||t==="bottom"?e:e/2}function Hn(t,e,n){let[o,r,s,d]=Tt(t," ");return d?[o==="right"?e-Nt(r,e):Nt(r,e),s==="bottom"?n-Nt(d,n):Nt(d,n)]:((o==="top"||o==="bottom"||r==="left"||r==="right")&&([o,r]=[r,o]),[Nt(o,e),Nt(r,n)])}var wa=new WeakMap;function Ot(t,e=""){let n=wa.get(t);if(n&&n.key===e)return n.ok;let o=!1;try{let r=document.createElement("canvas");r.width=r.height=1;let s=r.getContext("2d",{willReadFrequently:!0});s&&(s.drawImage(t,0,0,1,1),s.getImageData(0,0,1,1),o=!0)}catch{}return wa.set(t,{key:e,ok:o}),o}var On=new WeakMap;function Xn(t,e){if(t.complete)return t.naturalWidth>0;if(!e)return!1;let n=On.get(t);if(!n){let o=n=new Set;On.set(t,o),t.addEventListener("load",()=>{On.delete(t),o.forEach(r=>r())},{once:!0})}return n.add(e),!1}var mr=t=>{try{let e=new URL(t,location.href);return e.protocol==="data:"||e.protocol==="blob:"||e.origin===location.origin}catch{return!1}},yn=new Map;function Ta(t){let e=yn.get(t);return e||(yn.size>200&&yn.clear(),e=new Image,mr(t)||(e.crossOrigin="anonymous"),e.decoding="async",e.src=t,yn.set(t,e)),e}function xa(t,e,n,o,r,s,d){let u=d.objectFit,l=r.w,c=r.h;if(u!=="fill"){let T=Math.min(r.w/n,r.h/o),L=u==="cover"?Math.max(r.w/n,r.h/o):u==="none"?1:u==="scale-down"?Math.min(1,T):T;l=n*L,c=o*L}let[w,f]=Hn(d.objectPosition,r.w-l,r.h-c),y=s>0||l>r.w+.5||c>r.h+.5;y&&(t.save(),t.beginPath(),t.roundRect(r.x,r.y,r.w,r.h,s),t.clip()),t.drawImage(e,r.x+w,r.y+f,l,c),y&&t.restore()}var va=new WeakMap,ya=!1;function pr(t,e,n,o,r,s){if(ya)return;let d=`${n}|${s}|${Math.round(o.w)}x${Math.round(o.h)}`,u=va.get(e);if(!u||u.key!==d){let l=e.cloneNode(!0),c=[e,...e.querySelectorAll("*")],w=[l,...l.querySelectorAll("*")];c.forEach((y,T)=>{let L=getComputedStyle(y),D=w[T];D.removeAttribute("class"),D.style.fill=L.fill,D.style.stroke=L.stroke,D.style.animation="none"}),l.setAttribute("xmlns","http://www.w3.org/2000/svg"),l.setAttribute("width",String(o.w)),l.setAttribute("height",String(o.h)),l.style.color=n;let f=new Image;f.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(l))}`,u={key:d,image:f},va.set(e,u)}Xn(u.image,r)&&(Ot(u.image)?t.drawImage(u.image,o.x,o.y,o.w,o.h):ya=!0)}function Ma(t,e){let n=[];for(let o of t){let r=Tt(o," "),s=[];for(;r.length&&/^-?[\d.]+(%|px)$/.test(r[r.length-1]);)s.unshift(r.pop());if(!r.length)continue;let d=r.join(" ").replace(/currentcolor/gi,e);s.length||n.push({color:d,at:null,px:!1});for(let u of s)n.push({color:d,at:parseFloat(u),px:u.endsWith("px")})}return n.length>1?n:null}function gr(t,e){let n=/^url\((['"]?)(.*)\1\)$/.exec(t);if(n)return{kind:"url",src:n[2]};let o=/^(repeating-)?(linear|radial)-gradient\(([\s\S]*)\)$/.exec(t);if(!o)return null;let r=!!o[1],s=Tt(o[3],","),d=s[0]??"",u=d.replace(/\bin\s+[\w-]+(\s+\w+\s+hue)?/i,"").trim(),l=u===""&&d!=="";if(o[2]==="linear"){let L=Math.PI,D="",O=l;if(/^to\s/.test(u)){let S=/top/.test(u)?"t":/bottom/.test(u)?"b":"",M=/left/.test(u)?"l":/right/.test(u)?"r":"";S&&M?D=S+M:L={t:0,r:Math.PI/2,b:Math.PI,l:Math.PI*1.5}[S||M]??Math.PI,O=!0}else if(/^-?[\d.]+(deg|grad|rad|turn)$/.test(u)){let S=parseFloat(u);L=u.endsWith("turn")?S*Math.PI*2:u.endsWith("grad")?S*Math.PI/200:u.endsWith("rad")?S:S*Math.PI/180,O=!0}let F=Ma(O?s.slice(1):s,e);return F&&{kind:"linear",repeating:r,stops:F,angle:L,corner:D}}let c=l||/^(circle|ellipse|closest-|farthest-|at\s|-?[\d.]+(px|%))/.test(u),[w="",f="center"]=c?u.split(/\s*\bat\s+/):[],y=w.match(/-?[\d.]+(px|%)/g)??[],T=Ma(c?s.slice(1):s,e);return T&&{kind:"radial",repeating:r,stops:T,circle:/circle/.test(w)||y.length===1,extent:/(closest|farthest)-(side|corner)/.exec(w)?.[0]??"farthest-corner",size:y,at:f}}var Mn=new Map;function br(t){let e=t.backgroundImage,n=/currentcolor/i.test(e)?`${e}|${t.color}`:e,o=Mn.get(n);return o||(Mn.size>300&&Mn.clear(),o=Tt(e,",").map(r=>gr(r,t.color)),Mn.set(n,o)),o}function Sa(t){let e=/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(t);if(e)return`rgba(${e[1]}, ${e[2]}, ${e[3]}, 0)`;let n=/^([a-z-]+\([^/)]+?)\s*(\/[^)]*)?\)$/.exec(t);return n?`${n[1]} / 0)`:t}function Ea(t,e,n,o=1){let r=t.map(w=>w.at===null?null:w.px?w.at/Math.max(e,1e-6):w.at/100);r[0]===null&&(r[0]=0),r[r.length-1]===null&&(r[r.length-1]=1);for(let w=1;w<r.length;w++){if(r[w]===null){let f=w;for(;r[f]===null;)f++;let y=r[w-1],T=Math.max(r[f],y);for(let L=w;L<f;L++)r[L]=y+(T-y)*(L-w+1)/(f-w+1)}r[w]=Math.max(r[w],r[w-1])}let s=[];t.forEach((w,f)=>{let y=r[f],T=t[f-1],L=t[f+1],D=!tn(w.color),O=D&&!!T&&tn(T.color),F=D&&!!L&&tn(L.color);O&&s.push([y,Sa(T.color)]),F&&s.push([y,Sa(L.color)]),!O&&!F&&s.push([y,w.color])});let d=s[0][0],u=s[s.length-1][0],l=u-d;if(n&&l>1e-4){let w=Math.floor(-d/l),f=Math.ceil((o-d)/l)-w;if(f>200)return null;let y=s;s=[];for(let T=w;T<w+f;T++)for(let[L,D]of y)s.push([L+T*l,D]);d+=w*l,u=d+f*l}let c=Math.max(u-d,.02/Math.max(e,1e-6));return{from:d,to:d+c,stops:s.map(([w,f])=>[Math.min(1,Math.max(0,(w-d)/c)),f])}}function wr(t,e,n,o){if(e.kind==="linear"){let L=e.angle;if(e.corner){let N=Math.atan2(o,n);L={tr:N,br:Math.PI-N,bl:Math.PI+N,tl:-N}[e.corner]??N}let D=Math.sin(L),O=Math.cos(L),F=Math.abs(n*D)+Math.abs(o*O),S=Ea(e.stops,F,e.repeating);if(!S)return;let M=N=>n/2+D*F*(N-.5),R=N=>o/2-O*F*(N-.5),p=t.createLinearGradient(M(S.from),R(S.from),M(S.to),R(S.to));for(let[N,q]of S.stops)p.addColorStop(N,q);t.fillStyle=p,t.fillRect(0,0,n,o);return}let[r,s]=Hn(e.at,n,o),d=[Math.abs(r),Math.abs(n-r)],u=[Math.abs(s),Math.abs(o-s)],l=e.extent.startsWith("closest")?Math.min:Math.max,c=l(...d),w=l(...u);if(e.size.length?(c=nn(e.size[0],n),w=e.size[1]?nn(e.size[1],o):c):e.circle?c=w=e.extent.endsWith("corner")?Math.hypot(c,w):l(c,w):e.extent.endsWith("corner")&&(c*=Math.SQRT2,w*=Math.SQRT2),c<.01||w<.01)return;let f=Ea(e.stops,c,e.repeating,Math.hypot(Math.max(...d)/c,Math.max(...u)/w));if(!f)return;let y=Math.max(0,c*f.from),T=t.createRadialGradient(0,0,y,0,0,Math.max(c*f.to,y+.001));for(let[L,D]of f.stops)T.addColorStop(L,D);t.save(),t.translate(r,s),t.scale(1,w/c),t.fillStyle=T,t.fillRect(-r,-s*c/w,n,o*c/w),t.restore()}function xr(t,e,n,o,r){let s=br(e),d=Tt(e.backgroundSize,","),u=Tt(e.backgroundPosition,","),l=Tt(e.backgroundRepeat,",");for(let c=s.length-1;c>=0;c--){let w=s[c];if(!w)continue;let f=null,y=n.w,T=n.h;if(w.kind==="url"){if(f=Ta(w.src),!Xn(f,r)||!Ot(f))continue;y=f.naturalWidth,T=f.naturalHeight}let L=d[c%d.length]??"auto";if(L==="cover"||L==="contain"){let U=(L==="cover"?Math.max:Math.min)(n.w/y,n.h/T);y*=U,T*=U}else{let[U="auto",J="auto"]=Tt(L," "),ce=y/T;U!=="auto"&&(y=nn(U,n.w)),J!=="auto"&&(T=nn(J,n.h)),f&&U!=="auto"&&J==="auto"&&(T=y/ce),f&&U==="auto"&&J!=="auto"&&(y=T*ce)}if(!(y>=.5&&T>=.5))continue;let[D,O]=Hn(u[c%u.length]??"0% 0%",n.w-y,n.h-T),F=l[c%l.length]??"repeat",[S,M=S]=F.split(" "),R=F!=="repeat-y"&&S!=="no-repeat",p=F!=="repeat-x"&&M!=="no-repeat",N=n.x+D,q=n.y+O,H=R?Math.floor((o.x-N)/y):0,j=R?Math.floor((o.x+o.w-N-.01)/y):0,re=p?Math.floor((o.y-q)/T):0,ge=p?Math.floor((o.y+o.h-q-.01)/T):0;if(!((j-H+1)*(ge-re+1)>400))try{for(let U=re;U<=ge;U++)for(let J=H;J<=j;J++)t.save(),t.translate(N+J*y,q+U*T),f?t.drawImage(f,0,0,y,T):wr(t,w,y,T),t.restore()}catch{t.restore()}}}function vr(t,e,n,o,r,s,d,u){let l=e.textContent??"",c=l.replace(/\s+/g," ").trim();if(!c)return;u.selectNodeContents(e);let w=[...u.getClientRects()].filter(M=>M.width>.5);if(!w.some(d))return;let f=n.textTransform;f==="uppercase"?c=c.toLocaleUpperCase(s):f==="lowercase"?c=c.toLocaleLowerCase(s):f==="capitalize"&&(c=c.replace(/(^|\s)(\S)/g,(M,R,p)=>R+p.toUpperCase()));let y=n.direction==="rtl";t.font=`${n.fontStyle} ${n.fontWeight} ${n.fontSize} ${n.fontFamily}`,"letterSpacing"in t&&(t.letterSpacing=n.letterSpacing==="normal"?"0px":n.letterSpacing),t.direction=y?"rtl":"ltr",t.textAlign="left",t.fillStyle=n.color,t.textBaseline="alphabetic";let T=t.measureText("Hg\u0130\u015F"),L=T.fontBoundingBoxAscent,D=T.fontBoundingBoxDescent,O=t.measureText(" ").width,F=c.split(" "),S=0;w.forEach((M,R)=>{let p="";if(R===w.length-1)p=F.slice(S).join(" ");else for(;S<F.length;){let H=p?`${p} ${F[S]}`:F[S];if(p&&t.measureText(H).width>M.width+1)break;p=H,S++}if(!p||!d(M))return;let N=R===0&&!y&&/^\s/.test(l)&&M.width-t.measureText(p).width>O*.5?O:0,q=M.top-r+(M.height-(L+D))/2+L;t.fillText(p,M.left-o+N,q)})}var mt;function yr(t,e,n,o){let r=t.getTransform(),s=r.a,d=r.d,u=Math.max(0,Math.floor(e.x*s+r.e)),l=Math.max(0,Math.floor(e.y*d+r.f)),c=Math.min(t.canvas.width,Math.ceil((e.x+e.w)*s+r.e))-u,w=Math.min(t.canvas.height,Math.ceil((e.y+e.h)*d+r.f))-l;if(c<1||w<1)return;let f=Math.ceil(o*s*3);mt??(mt=document.createElement("canvas")),mt.width=c+2*f,mt.height=w+2*f;let y=mt.getContext("2d");y&&(y.imageSmoothingEnabled=!1,y.drawImage(t.canvas,u,l,c,w,f,f,c,w),y.drawImage(mt,f,f,1,w,0,f,f,w),y.drawImage(mt,f+c-1,f,1,w,f+c,f,f,w),y.drawImage(mt,0,f,c+2*f,1,0,0,c+2*f,f),y.drawImage(mt,0,f+w-1,c+2*f,1,0,f+w,c+2*f,f),t.save(),t.beginPath(),t.roundRect(e.x,e.y,e.w,e.h,n),t.clip(),t.setTransform(1,0,0,1,0,0),t.globalAlpha=1,t.clearRect(u,l,c,w),t.filter=`blur(${o*s}px)`,t.drawImage(mt,u-f,l-f),t.restore())}function Mr(t,e){let n=t.position!=="static",o=(n||e)&&t.zIndex!=="auto"&&parseInt(t.zIndex,10)||0;return o?[o<0?0:3,o]:[n||t.opacity!=="1"||t.transform!=="none"||t.filter!=="none"||t.isolation==="isolate"||(t.backdropFilter||"none")!=="none"?2:1,0]}function Sr(t,e){if(!t||t==="none")return null;let n=/^path\((?:[a-z-]+\s*,\s*)?["'](.*)["']\)$/s.exec(t);if(n){let D=new Path2D;return D.addPath(new Path2D(n[1]),new DOMMatrix().translate(e.x,e.y)),D}let o=/^inset\((.*)\)$/s.exec(t);if(!o)return null;let[r,s=""]=o[1].split(/\s+round\s+/),d=(D,O)=>D.endsWith("%")?parseFloat(D)/100*O:parseFloat(D)||0,u=r.trim().split(/\s+/),l=d(u[0],e.h),c=d(u[1]??u[0],e.w),w=d(u[2]??u[0],e.h),f=d(u[3]??u[1]??u[0],e.w),y=Math.max(0,e.w-f-c),T=Math.max(0,e.h-l-w),L=new Path2D;return L.roundRect(e.x+f,e.y+l,y,T,Math.min(s?d(s.trim().split(/\s+/)[0],Math.min(y,T)):0,y/2,T/2)),L}var Er=["Top","Right","Bottom","Left"],It=(t,e)=>[2*t[0]-e[0],2*t[1]-e[1]],Ra=t=>t.width<=0||t.height<=0||t.width<=1&&t.height<=1,Wn;function Rr(t){if(Wn?.of===t)return Wn.is;let e;try{e=Intl.getCanonicalLocales(t)[0]}catch{}return Wn={of:t,is:e},e}function Sn(t,e,n){let{origin:o,region:r,pinnedIn:s,skip:d,onStale:u,cacheKey:l=document.documentElement.className,found:c}=n,w=o.left,f=o.top,y=[],T=S=>!r||S.right>r.left&&S.left<r.right&&S.bottom>r.top&&S.top<r.bottom,L=Rr(document.documentElement.lang),D=document.createRange(),O=(S,M,R=!1,p=getComputedStyle(S),N)=>{if(d?.(S)||p.display==="none"||p.visibility==="hidden")return;let q=M*Number(p.opacity);if(q<.01)return;if(!R&&S!==e&&(p.position==="fixed"||p.position==="sticky")){y.push({element:S,opacity:M}),c?.pinned.push(S);return}let H=()=>{let U=/flex|grid/.test(p.display),J=[];if(p.contentVisibility==="hidden")return;let ce=S instanceof HTMLDetailsElement&&!S.open?S.querySelector(":scope > summary"):void 0;for(let Q of S.childNodes){if(ce!==void 0&&Q!==ce)continue;if(!(Q instanceof Element)){J.push({node:Q,childStyle:null,layer:1,z:0});continue}let I=getComputedStyle(Q),oe;if(I.position!=="fixed"&&I.position!=="sticky"&&I.display!=="contents"&&(oe=Q.getBoundingClientRect(),Ra(oe)||!T(oe)))continue;let[xe,W]=Mr(I,U);J.push({node:Q,childStyle:I,layer:xe,z:W,rect:oe})}J.sort((Q,I)=>Q.layer-I.layer||Q.z-I.z);for(let{node:Q,childStyle:I,rect:oe}of J)I?O(Q,q,!1,I,oe):Q.nodeType===Node.TEXT_NODE&&(t.globalAlpha=q,vr(t,Q,p,w,f,L,T,D))};if(p.display==="contents"){H();return}let j=N??S.getBoundingClientRect();if(Ra(j)||!T(j))return;if(c){if(R)c.touched=!0;else if(!c.loose){let U=S.style;c.loose=p.animationName!=="none"||p.backgroundImage!=="none"&&p.backgroundAttachment.includes("fixed")||!!U&&!!(U.transform||U.translate||U.rotate||U.scale)}}let re={x:j.left-w,y:j.top-f,w:j.width,h:j.height},ge=Sr(p.clipPath,re);ge&&(t.save(),t.clip(ge));try{F(S,p,j,re,q,H)}finally{ge&&t.restore()}},F=(S,M,R,p,N,q)=>{let H=Math.min(parseFloat(M.borderTopLeftRadius)||0,R.width/2,R.height/2),j=/blur\(([\d.]+)px\)/.exec(M.backdropFilter);j&&yr(t,p,H,Number(j[1])),t.globalAlpha=N;let re=M.backgroundClip!=="text";if(re&&tn(M.backgroundColor)&&(t.beginPath(),t.roundRect(p.x,p.y,p.w,p.h,H),t.fillStyle=M.backgroundColor,t.fill()),re&&M.backgroundImage!=="none"){let U={...p};r&&(U.x=Math.max(p.x,r.left-w),U.y=Math.max(p.y,r.top-f),U.w=Math.min(p.x+p.w,r.right-w)-U.x,U.h=Math.min(p.y+p.h,r.bottom-f)-U.y);let J=M.backgroundAttachment.includes("fixed")?{x:-w,y:-f,w:innerWidth,h:innerHeight}:p;t.save(),t.beginPath(),t.roundRect(p.x,p.y,p.w,p.h,H),t.clip(),xr(t,M,J,U,u),t.restore()}if(M.borderWidth!=="0px"){let U=Er.map(ie=>({width:parseFloat(M[`border${ie}Width`])||0,line:M[`border${ie}Style`],color:M[`border${ie}Color`]})),[J,ce,Q,I]=U.map(ie=>ie.width),oe=U.every(ie=>ie.width===J&&ie.line===U[0].line&&ie.color===U[0].color),xe=[[p.x,p.y],[p.x+p.w,p.y],[p.x+p.w,p.y+p.h],[p.x,p.y+p.h]],W=[[p.x+I,p.y+J],[p.x+p.w-ce,p.y+J],[p.x+p.w-ce,p.y+p.h-Q],[p.x+I,p.y+p.h-Q]];U.forEach(({width:ie,line:be,color:Be},B)=>{if(!(!(ie>0)||be==="none"||!tn(Be)||oe&&B>0)){if(t.save(),t.beginPath(),oe)t.roundRect(p.x+ie/2,p.y+ie/2,p.w-ie,p.h-ie,Math.max(0,H-ie/2));else{let[ee,de,x,ne]=[xe[B],xe[(B+1)%4],W[(B+1)%4],W[B]];H>0&&(t.roundRect(p.x,p.y,p.w,p.h,H),t.clip(),t.beginPath());for(let[De,me]of[It(ee,ne),It(de,x),It(x,de),It(ne,ee)])t.lineTo(De,me);t.clip(),t.beginPath();let ye=[(ee[0]+ne[0])/2,(ee[1]+ne[1])/2],fe=[(de[0]+x[0])/2,(de[1]+x[1])/2];t.moveTo(...It(ye,fe)),t.lineTo(...It(fe,ye))}t.lineWidth=ie,t.strokeStyle=Be,t.setLineDash(be==="dashed"?[4,3]:[]),t.stroke(),t.restore()}})}if(S instanceof SVGSVGElement){pr(t,S,M.color,p,u,l);return}if(S instanceof HTMLCanvasElement){S.width&&S.height&&Ot(S)&&t.drawImage(S,p.x,p.y,p.w,p.h);return}if(S instanceof HTMLImageElement){let U=S.currentSrc||S.src;if(!U)return;let J=S.complete&&S.naturalWidth&&Ot(S,U)?S:Ta(U);Xn(J,u)&&Ot(J,U)&&xa(t,J,J.naturalWidth,J.naturalHeight,p,H,M);return}if(S instanceof HTMLVideoElement){S.readyState>=2&&S.videoWidth&&Ot(S,S.currentSrc)&&xa(t,S,S.videoWidth,S.videoHeight,p,H,M);return}let ge=S!==e&&M.overflow!=="visible"&&S!==document.body&&S!==document.documentElement;ge&&(t.save(),t.beginPath(),t.roundRect(p.x,p.y,p.w,p.h,H),t.clip()),q(),ge&&t.restore()};O(e,1);for(let S=0;S<y.length;S++){if(s){let M=y[S].element.getBoundingClientRect();if(!(M.right>s.left&&M.left<s.right&&M.bottom>s.top&&M.top<s.bottom))continue}O(y[S].element,y[S].opacity,!0)}t.globalAlpha=1}var We={span:420,reach:1.15,in:360,release:220,run:1100,ramp:140,ringIn:120,peek:.08,tight:28,pull:.16,falloff:.45,haze:16,crest:22,trough:8,wake:14,split:2},Tr=120,kr=`#version 300 es
in vec2 aPos;
out vec2 vUV;
void main() {
  vUV = aPos * 0.5 + 0.5;
  vUV.y = 1.0 - vUV.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,Cr=`#version 300 es
precision highp float;
in vec2 vUV;
out vec4 outColor;
uniform sampler2D uPage;
uniform vec2  uRes;     // the field, CSS px
uniform float uDpr;
uniform vec2  uO;       // the point, CSS px from the field's top left
uniform float uSpan;    // the length the lean is measured by, CSS px
uniform float uReach;   // where the field ends, CSS px from the point
uniform float uScale;   // 0..1, how hard the page moves, by the span
uniform float uGather;  // 0..1, pull towards the point (a lean its caller drives: up to 2)
uniform float uHaze;    // 0..1, how much the gather softens
uniform float uFront;   // the crest, CSS px from the point
uniform float uWidth;   // crest half-width, CSS px
uniform float uRing;    // 0..1, ripple strength (fades as it travels)
uniform vec2  uLean;    // the pull at the point, and the share of the span it fades over
uniform vec4  uWave;    // the haze, the crest, the trough and the wake, CSS px
uniform float uSplit;   // how far apart the colours are read at the crest, CSS px
uniform vec4  uKeep;    // what is left as it is: its centre and its half size, CSS px (no size: nothing is)
uniform float uKeepR;   // its corner radius, CSS px

vec4 page(vec2 p, float lod) {
  return textureLod(uPage, clamp(p / uRes, vec2(0.0), vec2(1.0)), lod);
}

vec4 soft(vec2 p, float r) {
  if (r < 0.4) return page(p, 0.0);
  float lod = max(0.0, log2(r * uDpr / 5.0));
  vec4 acc = page(p, lod);
  for (int i = 1; i < 16; i++) {
    float fi = float(i);
    float a = fi * 2.39996;
    acc += page(p + vec2(cos(a), sin(a)) * sqrt(fi / 16.0) * r, lod);
  }
  return acc / 16.0;
}

void main() {
  vec2 px = vUV * uRes;
  vec2 d = px - uO;
  float dist = length(d);
  vec2 dir = dist > 0.001 ? d / dist : vec2(0.0);
  // The field ends where nothing is moved any more: past it the page itself shows.
  float within = 1.0 - smoothstep(0.6 * uReach, uReach, dist);

  // Gather: read further out near the point, so the page there is drawn in towards it. The
  // softening rings it: the point is where something is about to stand, and the blur comes in around it.
  float near = exp(-dist / (uLean.y * uSpan));
  vec2 move = d * uGather * uLean.x * near;
  float blur = uHaze * uWave.x * uScale * near * near * smoothstep(48.0, 48.0 + 0.22 * uSpan, dist);

  // The crest pushes the page on as it passes and a weaker trough behind it pulls back, so the
  // surface ripples and springs flat. It runs out of the point, every way alike.
  float u = (dist - uFront) / uWidth;
  float crest = exp(-u * u);
  float trough = exp(-pow(abs((u + 2.6) / 1.4), 2.0));
  move -= dir * (crest * uWave.y - trough * uWave.z) * uRing * uScale;
  // Heaviest just behind the crest, easing out ahead of it and over a longer run behind.
  blur += uWave.w * uScale * uRing * exp(-pow(abs((u * 0.5 + 0.2) / 0.9), 2.0));

  move *= within;
  blur *= within;

  // The picture shows only where it differs from the page under it.
  float shown = smoothstep(0.2, 1.2, length(move) + blur);
  // What was pressed is left as it is, live: the page leans in around it.
  if (uKeep.z > 0.0) {
    vec2 q = abs(px - uKeep.xy) - uKeep.zw + uKeepR;
    shown *= smoothstep(-0.5, 0.5, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uKeepR);
  }
  // Where it does not show, the picture is not read at all. (Only this: the lines above stay as
  // they are written. Keeping the ripple's own lines for when a ripple runs would spare three
  // exponentials a pixel, and the compiler then rounds one value in two million another way.)
  if (shown <= 0.0) {
    outColor = vec4(0.0);
    return;
  }

  vec2 sp = px + move;
  vec4 col = soft(sp, blur);

  // A hairline of colour either side of the crest, as soft as the page around it.
  float split = crest * uRing * uSplit * uScale * within;
  if (split > 0.3) {
    float lod = max(0.0, log2(blur * uDpr / 5.0));
    col.r = page(sp + dir * split, lod).r;
    col.b = page(sp - dir * split, lod).b;
  }

  outColor = vec4(col.rgb * shown, shown);
}`,En=.19;function Ar(t,e,n,o){let r=u=>u*t*Math.exp(-u/n)+e*Math.exp(-2*u/n);if(t*n/Math.E+e*Math.exp(-96/n)<En)return 0;if(r(o)>=En)return o;let s=Math.min(n,o);if(r(s)<En)return s;let d=o;for(let u=0;u<24;u++){let l=(s+d)/2;r(l)>=En?s=l:d=l}return d}var Wt;function Ca(){if(Wt!==void 0)return Wt;Wt=null;let t=document.createElement("canvas"),e=t.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1}),n=document.createElement("canvas"),o=n.getContext("2d");if(!e||!o)return null;let r=(w,f)=>{let y=e.createShader(w);return y?(e.shaderSource(y,f),e.compileShader(y),y):null},s=r(e.VERTEX_SHADER,kr),d=r(e.FRAGMENT_SHADER,Cr),u=e.createProgram();if(!s||!d||!u)return null;if(e.attachShader(u,s),e.attachShader(u,d),e.linkProgram(u),!e.getProgramParameter(u,e.LINK_STATUS)){for(let w of[s,d])e.getShaderParameter(w,e.COMPILE_STATUS)||console.warn("[liquid-glass] gather shader failed to compile",e.getShaderInfoLog(w));return null}e.useProgram(u),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW);let l=e.getAttribLocation(u,"aPos");e.enableVertexAttribArray(l),e.vertexAttribPointer(l,2,e.FLOAT,!1,0,0),e.uniform1i(e.getUniformLocation(u,"uPage"),0);let c={};for(let w of["uRes","uDpr","uO","uSpan","uReach","uScale","uGather","uHaze","uFront","uWidth","uRing","uLean","uWave","uSplit","uKeep","uKeepR"])c[w]=e.getUniformLocation(u,w);return t.setAttribute("aria-hidden","true"),t.setAttribute("data-glass-skip",""),t.setAttribute("data-glass-gather",""),t.style.cssText="position:fixed;z-index:2147482999;pointer-events:none;margin:0",t.addEventListener("webglcontextlost",()=>{Dt?.end(),Wt=null}),Wt={canvas:t,gl:e,at:c,tex:null,tw:0,th:0,picture:n,ctx:o},Wt}var Dt=null;function Aa(t,e,n,o){if(!Lr())return null;let r=Rt(),s=Ca();if(!r||!s)return null;let{canvas:d,gl:u,at:l,picture:c,ctx:w}=s,f=Math.max(120,e.span??We.span),y=f*We.reach,T=Math.max(0,Math.floor(t.x-y)),L=Math.max(0,Math.ceil(e.above??0),Math.floor(t.y-y)),D=Math.min(innerWidth,Math.ceil(t.x+y)),O=Math.min(innerHeight,Math.ceil(t.y+y)),F=D-T,S=O-L;if(F<8||S<8)return null;let M=Math.min(2,devicePixelRatio||1),R=Dt?.gather??0;Dt?.end();let p=x=>x.hasAttribute("data-glass-skip")||!!e.skip?.(x),N=!1,q=()=>{N=!1,w.setTransform(M,0,0,M,0,0),w.fillStyle=vn(document.body),w.fillRect(0,0,F,S),Sn(w,document.body,{origin:{left:T,top:L},region:{left:T,top:L,right:D,bottom:O},skip:p,onStale:()=>{N=!0}}),u.texSubImage2D(u.TEXTURE_2D,0,0,0,u.RGBA,u.UNSIGNED_BYTE,c),u.generateMipmap(u.TEXTURE_2D)},H=()=>document.getAnimations().some(x=>{if(x.playState!=="running")return!1;let ne=x.effect?.target;if(!ne)return!1;for(let fe=ne;fe;fe=fe.parentElement)if(p(fe))return!1;let ye=ne.getBoundingClientRect();return ye.width>0&&ye.height>0&&ye.right>T&&ye.left<D&&ye.bottom>L&&ye.top<O});c.width=Math.round(F*M),c.height=Math.round(S*M),d.width=c.width,d.height=c.height,d.style.left=`${T}px`,d.style.top=`${L}px`,d.style.width=`${F}px`,d.style.height=`${S}px`,u.viewport(0,0,d.width,d.height),u.activeTexture(u.TEXTURE0),!s.tex||s.tw!==c.width||s.th!==c.height?(s.tex&&u.deleteTexture(s.tex),s.tex=u.createTexture(),u.bindTexture(u.TEXTURE_2D,s.tex),u.texParameteri(u.TEXTURE_2D,u.TEXTURE_WRAP_S,u.CLAMP_TO_EDGE),u.texParameteri(u.TEXTURE_2D,u.TEXTURE_WRAP_T,u.CLAMP_TO_EDGE),u.texParameteri(u.TEXTURE_2D,u.TEXTURE_MAG_FILTER,u.LINEAR),u.texParameteri(u.TEXTURE_2D,u.TEXTURE_MIN_FILTER,u.LINEAR_MIPMAP_LINEAR),u.texStorage2D(u.TEXTURE_2D,Math.floor(Math.log2(Math.max(c.width,c.height)))+1,u.RGBA8,c.width,c.height),s.tw=c.width,s.th=c.height):u.bindTexture(u.TEXTURE_2D,s.tex),q();let j=performance.now(),re=_(f/600,.25,1),ge=.5*y/Math.sqrt(We.tight);u.uniform2f(l.uRes,F,S),u.uniform1f(l.uDpr,M),u.uniform2f(l.uO,t.x-T,t.y-L),u.uniform1f(l.uSpan,f),u.uniform1f(l.uReach,y),u.uniform1f(l.uScale,re),u.uniform1f(l.uWidth,ge);let U=We.pull,J=We.falloff*f,ce=(e.haze??We.haze)*re;u.uniform2f(l.uLean,U,We.falloff),u.uniform4f(l.uWave,e.haze??We.haze,We.crest,We.trough,We.wake),u.uniform1f(l.uSplit,We.split);let Q=e.keep&&parseFloat(getComputedStyle(e.keep).borderTopLeftRadius)||0,I="",oe=()=>{let x=e.keep?.getBoundingClientRect(),ne=x?`${x.left},${x.top},${x.width},${x.height}`:"";!x||ne===I||(I=ne,u.uniform4f(l.uKeep,x.left+x.width/2-T,x.top+x.height/2-L,x.width/2,x.height/2),u.uniform1f(l.uKeepR,Math.min(x.width/2,x.height/2,Q)))};u.uniform4f(l.uKeep,0,0,0,0),u.uniform1f(l.uKeepR,0),oe();let xe=performance.now(),W=!1,ie=()=>{},be=()=>{W||(W=!0,ie(),removeEventListener("scroll",Be,{capture:!0}),removeEventListener("resize",be),d.remove(),Dt===B&&(Dt=null))},Be=()=>{o?.()||be()},B={end:be,gather:R};Dt=B;let ee=!0,de=()=>{if(W)return!1;let x=performance.now();o?.()||(N?q():x-j>=Tr&&(j=x,H()&&q())),e.keep?.isConnected&&!o?.()&&oe();let ne=n(x-xe,R,y);if(!ne)return be(),!1;B.gather=ne.gather;let ye=ne.ring>0?y:Ar(Math.abs(ne.gather)*U,Math.abs(ne.haze)*ce,J,y);if(ye<=0)return ee||(ee=!0,u.clearColor(0,0,0,0),u.clear(u.COLOR_BUFFER_BIT)),!0;ee=!1,u.uniform1f(l.uGather,ne.gather),u.uniform1f(l.uHaze,ne.haze),u.uniform1f(l.uFront,ne.front),u.uniform1f(l.uRing,ne.ring),u.clearColor(0,0,0,0),u.clear(u.COLOR_BUFFER_BIT);let fe=Math.max(0,Math.floor((t.x-T-ye-1)*M)),De=Math.min(d.width,Math.ceil((t.x-T+ye+1)*M)),me=Math.max(0,Math.floor((t.y-L-ye-1)*M)),He=Math.min(d.height,Math.ceil((t.y-L+ye+1)*M)),Je=De-fe<d.width||He-me<d.height;return Je&&(u.enable(u.SCISSOR_TEST),u.scissor(fe,d.height-He,Math.max(0,De-fe),Math.max(0,He-me))),u.drawArrays(u.TRIANGLES,0,3),Je&&u.disable(u.SCISSOR_TEST),!0};return addEventListener("scroll",Be,{capture:!0,passive:!0}),addEventListener("resize",be),u.clearColor(0,0,0,0),u.clear(u.COLOR_BUFFER_BIT),document.body.appendChild(d),ie=r.drive(de),{end:be,canvas:d}}function Lr(){return typeof window>"u"||document.hidden||matchMedia("(prefers-reduced-motion: reduce)").matches?!1:!!Rt()&&!!Ca()}function La(t,e={}){Dt||Aa(t,e,()=>null)?.end()}var ka=2;function Pa(t,e={}){let n=0,o=0,r=0,s=0,d=!1,u=Aa(t,e,(l,c,w)=>({gather:n,haze:o,front:r*w,ring:s}),()=>d);return u&&{lean:(l,c=l)=>{n=_(l,0,ka),o=_(c)},ripple:(l,c)=>{r=_(l),s=_(c,0,ka)},still:()=>{d=!0},end:u.end,canvas:u.canvas}}var Fa={colorful:{colors:[[255,201,21],[126,196,255],[180,40,230],[235,100,160],[255,176,122],[154,160,255],[127,217,238]],ahead:[255,122,182],behind:[90,190,255]},green:{colors:[[53,186,0],[140,235,90],[0,196,110],[190,250,130],[40,160,60],[110,225,160],[90,210,40]],ahead:[196,255,120],behind:[0,150,70]},ocean:{colors:[[40,120,255],[90,200,255],[20,80,200],[120,230,240],[60,150,255],[150,180,255],[0,180,220]],ahead:[150,230,255],behind:[30,70,220]},sunset:{colors:[[255,140,60],[255,90,120],[255,200,80],[240,70,90],[255,170,120],[220,90,200],[255,120,80]],ahead:[255,220,120],behind:[200,60,160]},mono:{colors:[[240,240,245],[200,205,215],[255,255,255],[170,175,190],[225,228,235],[190,195,205],[245,245,250]],ahead:[255,255,255],behind:[160,165,180]}};function Ga(t){let e={type:t,anticipation:.5,travel:2.28,launchGap:0,linger:-.35,rimFade:3.03,returnSpeed:1.45,pull:24,inhale:56,gatherGlow:.33,gatherDots:1,amplitude:34,lensWidth:150,aberration:.78,swell:22,blur:18,blurAhead:90,blurBehind:240,lead:130,tail:300,strength:.92,rimWidth:14,rimUnevenness:1,rimStrength:.82,rimSoftness:343,cornerRadius:62,rimPulse:.6,hairlineWidth:1.5,hairlineOpacity:.9,hairlineWhite:.95,hairlineLinger:.47,hairlineFade:3,orientation:.5,particleCount:64,particleSize:1.8,particleReach:150,particleFlight:30,particleGap:24,particleLife:2.19,particleSpread:1,palette:Fa.colorful};return t!=="center"?e:{...e,anticipation:.25,travel:3.43,rimFade:2.51,hairlineLinger:.96,strength:.6,rimStrength:.6,aberration:0,gatherGlow:0,gatherDots:0,particleCount:89,particleLife:3.93,particleSpread:.64,palette:Fa.green,cornerRadius:48,pull:14.4,inhale:33.6,amplitude:20.4,lensWidth:90,swell:13.2,blur:10.8,blurAhead:54,blurBehind:144,lead:78,tail:180,rimSoftness:205.8,particleReach:90,particleFlight:18,particleGap:11}}function $n(t){return t.anticipation+Math.max(t.travel*.6,t.linger+t.rimFade,t.linger+t.hairlineLinger+t.hairlineFade,t.particleLife)}function Vn(t,e,n,o){let r=(s,d,u)=>{let l=1-s;return 3*l*l*s*d+3*l*s*s*u+s*s*s};return s=>{if(s<=0)return 0;if(s>=1)return 1;let d=0,u=1;for(let l=0;l<24;l++){let c=(d+u)/2;r(c,t,n)<s?d=c:u=c}return r((d+u)/2,e,o)}}var za=Vn(.22,1,.36,1),an=[.22,1,.36,1],Ba=za;function Pr(t){let e=t.easeX1??.22,n=t.easeY1??1,o=t.easeX2??.36,r=t.easeY2??1;return e===.22&&n===1&&o===.36&&r===1?za:((e!==an[0]||n!==an[1]||o!==an[2]||r!==an[3])&&(an=[e,n,o,r],Ba=Vn(Math.min(Math.max(e,0),1),n,Math.min(Math.max(o,0),1),r)),Ba)}var Da=Vn(.42,0,.58,1),Ke=(t,e,n)=>{let o=Math.min(Math.max((n-t)/(e-t),0),1);return o*o*(3-2*o)};function Yn(){return{ox:0,oy:0,tilt:0,spine:0,radius:0,moved:0,squash:1,time:0,energy:0,swell:0,width:0,height:0,gravity:0,glow:0,clearRadius:0,hairClearRadius:0,rim:0,sparkle:0,flying:0,launched:!1,hasCleared:!1,ring:!1,sideways:!1,hold:0}}var Ht=60,Fr=1.4,Br=.22,Dr=.5,Gr=100,zr=.45,_r=.2,Ur=.55;function _a(t,e,n,o,r,s,d){let u=$n(r),l=Math.min(Math.max(t,0),1)*u,c=l-r.anticipation,w=Ke(0,Math.max(r.anticipation,.001),l),f=Math.min(Math.max(c/r.travel,0),1),y=Pr(r)(f),T=r.type==="center",L=r.type==="horizontal",D=T?1:Fr,O=e.x+e.w/2,F=e.y+e.h/2,S=Math.min(e.w,e.h)/2,M=L?e.h:e.w,R=T?0:Math.max(0,M/2-S),p=L?Math.PI/2:0,N=Math.cos(p),q=Math.sin(p),H=0;if(!T&&s){let de=L?s.y-F:s.x-O;H=Math.min(Math.max(de/Math.max(M/2,1),-1),1)}let j=H*M/2*r.orientation,re=H*r.orientation*zr,ge=p+re,U=Ke(0,.45,y),J=Math.cos(ge),ce=Math.sin(ge),Q=0;for(let de=0;de<4;de++){let x=(de&1?n:0)-O-j*N,ne=(de&2?o:0)-F-j*q;Q=Math.max(Q,Math.hypot((J*x+ce*ne)*D,-ce*x+J*ne))}let I=Q+(r.swell+Ht)*D,oe=1-Ke(_r,Ur,f),xe=S+Math.max(r.launchGap,0),W=c<0?xe+r.inhale*(1-w):xe+(I+Gr-xe)*y,ie=Math.min(Dr*Math.max(r.gatherGlow,0),1),be=S-r.rimSoftness,Be=Q+(r.rimSoftness+r.swell)*D,B=d??Yn(),ee=Ke(0,.1,y);return B.ox=O+j*ee*N,B.oy=F+j*ee*q,B.tilt=p+re*ee,B.spine=R*(1-U),B.radius=W,B.moved=y,B.squash=1+(D-1)*Ke(0,.5,y),B.time=l,B.energy=Ke(0,.05,f)*oe,B.swell=r.swell*Ke(0,.3,y),B.width=n,B.height=o,B.gravity=r.pull*w*(1-Ke(0,Br,c)),B.glow=c<0?ie*w:(ie+(1-ie)*Ke(0,.07,f))*oe,B.clearRadius=be+(Be-be)*Da((c-r.linger)/Math.max(r.rimFade,.01)),B.hairClearRadius=be+(Be-be)*Da((c-r.linger-r.hairlineLinger)/Math.max(r.hairlineFade,.01)),B.rim=r.rimStrength*Ke(0,.1,f)*(1-Ke(.9,1,l/u)),B.sparkle=Ke(0,Math.max(r.anticipation,.001)*.35,l),B.flying=Math.max(c,0),B.launched=c>0,B.hasCleared=W>I,B.ring=T,B.sideways=L,B.hold=T?S:0,B}var Gt=7,Nr=new Float32Array(Gt*3),qn=(t,e,n)=>{let o=Math.sin(t*e+n)*43758.5453;return o-Math.floor(o)};function Ua(t,e,n,o,r){let s=Math.max(e/2-o,0),d=Math.max(n/2-o,0),u=4*(s+d+.5*Math.PI*o),l=Nr;for(let c=0;c<Gt;c++){let w=qn(c,12.9898,1.3),f=qn(c,78.233,4.1),y=qn(c,39.425,2.7),T=u*(c+.35*w)/Gt+t*(-22+44*f)*(1+2*r),L=u/Gt*(.2+.25*y),D=(.25+.3*r)*Math.sin(t*(1.1+1.2*w)*(1+r)+c*2.4);l[c*3]=T,l[c*3+1]=L,l[c*3+2]=(.2+2.6*f)*(1+D)}return l}var Ir=.22,Or=.3,Rn=(t,e,n)=>{let o=Math.sin(t*12.9898+e*78.233+n*37.719)*43758.5453;return o-Math.floor(o)};function Na(t){let e=[];for(let n=0;n<Math.round(t.particleCount);n++){let o=n+1,r=d=>o*d%1,s=r(.5497004779);e.push({index:o,column:(r(.7548776662)*2-1)*.92,heading:r(.7548776662)*2*Math.PI,pace:.35+.72*Math.sqrt(r(.8191725134)),drift:15+50*r(.6710436067),sway:3+11*r(.4142135624),swayRate:2.5+3.5*r(.7320508076),twinkleRate:8+12*r(.2360679775),phase:r(.6180339887)*2*Math.PI,life:t.particleLife*(.4+.6*r(.6457513111)),size:t.particleSize*(.55+.45*s*s),brightness:.3+.7*r(.6055512755),hop:.16+.14*r(.1231056256),hopOffset:r(.472135955)})}return e}function Ia(t,e,n,o,r={x:0,y:0,a:0}){let s=.5+.5*Math.sin(e.time*t.twinkleRate+t.phase),d=t.brightness*(.7+.3*s),u=Math.min(Math.max(o.particleSpread,0),1),l=n.x+n.w/2,c=n.y+n.h/2;if(!e.launched){let M=e.time/t.hop+t.hopOffset,R=Math.floor(M),p=M-R,N=Ke(0,.25,p)*(1-Ke(.55,1,p)),q=1-Ke(o.anticipation*.75,o.anticipation,e.time),H=e.sparkle*N*q*d*o.gatherDots;if(e.ring){let B=Rn(t.index,R,1)*2*Math.PI,ee=Math.min(n.w,n.h)/2+o.particleGap+o.particleFlight,x=ee+Math.max(o.particleReach-ee,0)*Rn(t.index,R,2)-o.particleFlight*p*p;return r.x=l+Math.cos(B)*x,r.y=c+Math.sin(B)*x,r.a=H,r}let j=(e.sideways?n.h:n.w)/2,re=(e.sideways?n.w:n.h)/2,ge=(Rn(t.index,R,1)*2-1)*(j+24),U=o.particleGap+o.particleFlight,J=U+Math.max(o.particleReach-U,0)*Rn(t.index,R,2),ce=Math.min(n.w,n.h)/2,Q=re+J,I=Math.min(Math.max(ge,-j+ce),j-ce),oe=e.sideways?l+Q:l+ge,xe=e.sideways?c+ge:c-Q,W=(e.sideways?l+re:l+I)-oe,ie=(e.sideways?c+I:c-re)-xe,be=Math.max(Math.hypot(W,ie),1),Be=o.particleFlight*p*p;return r.x=oe+W/be*Be,r.y=xe+ie/be*Be,r.a=H,r}let f=(1-Ke(t.life*.55,t.life,e.flying))*d,y=t.sway*Math.sin(t.swayRate*e.flying+t.phase)*Math.min(e.flying/.25,1);if(e.ring){let M=Math.min(n.w,n.h)/2,R=M+((e.radius-M)*t.pace+t.drift*e.flying)*u,p=Math.cos(t.heading),N=Math.sin(t.heading);return r.x=e.ox+p*R-N*y,r.y=e.oy+N*R+p*y,r.a=f,r}let T=Math.min(n.w,n.h)/2,L=1+Ir*e.moved*t.pace*u,D=t.column*(e.sideways?n.h:n.w)/2*L+y,O=(T+(e.radius-T)*t.pace*u)*(1-Or*t.column*t.column)+t.drift*e.flying*u,F=Math.cos(e.tilt),S=Math.sin(e.tilt);return r.x=e.ox+F*D+S*O,r.y=e.oy+S*D-F*O,r.a=f,r}function Tn(t){let e=l=>{let c=l/255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)},[n,o,r]=[e(t[0]),e(t[1]),e(t[2])],s=Math.cbrt(.4122214708*n+.5363325363*o+.0514459929*r),d=Math.cbrt(.2119034982*n+.6806995451*o+.1073969566*r),u=Math.cbrt(.0883024619*n+.2817188376*o+.6299787005*r);return[.2104542553*s+.793617785*d-.0040720468*u,1.9779984951*s-2.428592205*d+.4505937099*u,.0259040371*s+.7827717662*d-.808675766*u]}var Kn=`#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`,Wr=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uStep;
uniform float uSigma;
out vec4 outColor;
void main() {
  float r = ceil(uSigma * 3.0);
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (float i = -48.0; i <= 48.0; i += 1.0) {
    if (abs(i) > r) continue;
    float w = exp(-0.5 * i * i / (uSigma * uSigma));
    acc += texture(uTex, vUv + uStep * i) * w;
    wsum += w;
  }
  outColor = acc / wsum;
}`,Hr=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uLod;
out vec4 outColor;
void main() { outColor = textureLod(uTex, vUv, uLod); }`,Xr=`#version 300 es
precision highp float;
uniform vec2 uSize;
uniform vec2 uPx;
uniform float uF[19];
uniform sampler2D uC0;
uniform sampler2D uC1;
uniform sampler2D uC2;
uniform sampler2D uR0;
uniform sampler2D uR1;
uniform sampler2D uR2;
uniform int uContent;
uniform int uRevealed;
uniform int uLens;
uniform int uLive;
uniform int uSame;
uniform int uRound;
uniform float uFloor;
uniform float uRelease;
uniform float uAmplitude;
uniform float uLensWidth;
uniform float uAberration;
uniform float uBlur;
uniform float uBlurAhead;
uniform float uBlurBehind;
uniform float uNear;
uniform vec3 uPal[9];
uniform int uPalCount;
uniform vec3 uAhead;
uniform vec3 uBehind;
uniform float uLead;
uniform float uTail;
uniform float uStrength;
uniform float uRimWidth;
uniform float uRimSoftness;
uniform float uCorner;
uniform float uUneven;
uniform float uPulse;
uniform float uHairW;
uniform float uHairO;
uniform float uHairWhite;
uniform vec3 uLumps[${Gt}];
out vec4 outColor;

const float coverZone = ${Ht.toFixed(1)};
const float PI = 3.14159265;

struct Field { float d; vec2 n; vec2 q; vec2 raw; float g; };

float heldAt(vec2 p) {
  if (uF[16] <= 0.0) return 1.0;
  return smoothstep(uF[16] * 0.9, uF[16] * 1.8, length(p - vec2(uF[0], uF[1])));
}

Field fieldAt(vec2 p) {
  vec2 raw = p - vec2(uF[0], uF[1]);
  float cs = cos(uF[14]), sn = sin(uF[14]);
  vec2 q = vec2(cs * raw.x + sn * raw.y, -sn * raw.x + cs * raw.y);
  float spine = uF[2], radius = uF[3], squash = uF[4], time = uF[5], swell = uF[7];
  float mx = q.x * squash;
  vec2 v = vec2(max(abs(mx) - spine, 0.0), q.y);
  float l = max(length(v), 1e-3);
  vec2 grad = vec2(v.x * sign(q.x) * squash, v.y) / l;
  float g = max(length(grad), 1e-3);
  float bend;
  if (uF[15] > 0.5) {
    float a = atan(q.y, q.x);
    bend = 0.62 * sin(2.0 * a + time * 1.1) + 0.38 * sin(3.0 * a - time * 1.5 + 1.7);
  } else {
    float s = mx * 0.0058;
    bend = 0.62 * sin(s + time * 1.1) + 0.38 * sin(s * 2.1 - time * 1.5 + 1.7);
  }
  vec2 n = grad / g;
  Field o;
  o.d = (l - radius) / g + swell * bend;
  o.n = vec2(cs * n.x - sn * n.y, sn * n.x + cs * n.y);
  o.q = q;
  o.raw = raw;
  o.g = g;
  return o;
}

/* The progressive blur, as the stacked blurred copies: near over sharp, far
   over that, each taking over where the last ends.

   Every read names its level. These calls sit inside branches that differ
   from one pixel to the next, where the derivatives a plain texture() picks
   its mip level from are undefined: along each branch's boundary it would
   read a far smaller level, and draw the boundary as a thin dotted line. */
vec3 side(sampler2D a, sampler2D b, sampler2D c, vec2 s, float tn, float tf) {
  vec2 uv = clamp(s, vec2(0.5), uSize - 0.5) / uSize;
  vec3 col = textureLod(a, uv, 0.0).rgb;
  if (tn > 0.0) col = mix(col, textureLod(b, uv, 0.0).rgb, tn);
  if (tf > 0.0) col = mix(col, textureLod(c, uv, 0.0).rgb, tf);
  return col;
}

const vec3 spectrum[5] = vec3[5](
  vec3(0.571, 0.0, 0.0), vec3(0.343, 0.206, 0.0), vec3(0.086, 0.588, 0.086), vec3(0.0, 0.206, 0.343), vec3(0.0, 0.0, 0.571)
);

vec3 lensed(int which, vec2 s, vec2 split, float tn, float tf) {
  if (dot(split, split) < 0.0625) {
    return which == 0 ? side(uC0, uC1, uC2, s, tn, tf) : side(uR0, uR1, uR2, s, tn, tf);
  }
  vec3 o = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float along = float(i) / 4.0 * 2.0 - 1.0;
    vec3 c = which == 0 ? side(uC0, uC1, uC2, s + split * along, tn, tf) : side(uR0, uR1, uR2, s + split * along, tn, tf);
    o += c * spectrum[i];
  }
  return o;
}

float continuousRectSDF(vec2 p, vec2 halfSize, float radius) {
  float a = min(radius * 1.528665, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - (halfSize - a);
  if (q.x <= 0.0 || q.y <= 0.0) return max(abs(p.x) - halfSize.x, abs(p.y) - halfSize.y);
  const float n = 3.26;
  vec2 u = q / a;
  float norm = pow(pow(u.x, n) + pow(u.y, n), 1.0 / n);
  vec2 gg = pow(u / max(norm, 1e-4), vec2(n - 1.0));
  return (norm - 1.0) * a / max(length(gg), 1e-3);
}

/* The area's edge: the continuous corners of an iOS screen, or the circular
   ones CSS draws. */
float edgeSDF(vec2 p, vec2 halfSize, float radius) {
  if (uRound == 0) return continuousRectSDF(p, halfSize, radius);
  float r = min(radius, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - (halfSize - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec2 perimeterAt(vec2 p, vec2 halfSize, float r) {
  float ex = max(halfSize.x - r, 0.0);
  float ey = max(halfSize.y - r, 0.0);
  float arc = 0.5 * PI * r;
  float P = 4.0 * (ex + ey + arc);
  float ax = abs(p.x), ay = abs(p.y);
  if (ax > ex && ay > ey) {
    vec2 v = p - vec2(sign(p.x) * ex, sign(p.y) * ey);
    float a, base;
    if (p.x >= 0.0 && p.y < 0.0) { a = atan(v.x, -v.y); base = ex; }
    else if (p.x >= 0.0) { a = atan(v.y, v.x); base = ex + arc + 2.0 * ey; }
    else if (p.y >= 0.0) { a = atan(-v.x, v.y); base = 3.0 * ex + 2.0 * arc + 2.0 * ey; }
    else { a = atan(-v.y, -v.x); base = 3.0 * ex + 3.0 * arc + 4.0 * ey; }
    return vec2(base + r * clamp(a, 0.0, 0.5 * PI), P);
  }
  bool sideHit = ax > ex ? true : (ay > ey ? false : (halfSize.x - ax) < (halfSize.y - ay));
  if (sideHit) return vec2(p.x >= 0.0 ? ex + arc + (p.y + ey) : 3.0 * ex + 3.0 * arc + 2.0 * ey + (ey - p.y), P);
  return vec2(p.y < 0.0 ? (p.x >= 0.0 ? p.x : P + p.x) : ex + 2.0 * arc + 2.0 * ey + (ex - p.x), P);
}

float rimThickness(float s, float P) {
  float t = 0.08;
  for (int i = 0; i < ${Gt}; i++) {
    float ds = s - uLumps[i].x;
    ds -= P * floor(ds / P + 0.5);
    float k = ds / uLumps[i].y;
    t += uLumps[i].z * exp(-k * k);
  }
  return t / 1.0498;
}

float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }

vec3 paletteAt(float u) {
  float x = fract(u) * float(uPalCount);
  int i = min(int(x), uPalCount - 1);
  int j = i + 1 == uPalCount ? 0 : i + 1;
  float m = fract(x);
  m = m * m * (3.0 - 2.0 * m);
  return mix(uPal[i], uPal[j], m);
}

vec3 oklabToSRGB(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  vec3 lin = clamp(vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ), 0.0, 1.0);
  return mix(12.92 * lin, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), lin));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uPx.y - gl_FragCoord.y) * (uSize.x / uPx.x);

  if (uLive == 0) {
    outColor = vec4(uRevealed == 1 ? textureLod(uR0, p / uSize, 0.0).rgb : textureLod(uC0, p / uSize, 0.0).rgb, 1.0);
    return;
  }

  Field w = fieldAt(p);
  float energy = uF[6], gravity = uF[10];
  float held = heldAt(p);

  // \u2500\u2500\u2500 The two screens, through the swell (waveLens) \u2500\u2500\u2500
  vec2 s = p;
  vec2 split = vec2(0.0);
  if (uLens == 1) {
    float u = w.d / (uLensWidth * (w.d > 0.0 ? 0.85 : 1.5));
    float lift = exp(-u * u);
    float r = max(length(w.raw), 1.0);
    vec2 swollen = w.n * energy * uAmplitude * lift * held;
    vec2 inward = w.raw / r;
    s = p - swollen + inward * gravity * exp(-r / 900.0) * held;
    split = (swollen - inward * gravity * exp(-r / 240.0) * held) * uAberration;
  }
  // The progressive blur, read where the pixel is (waveBlurMask).
  float bu = w.d / (w.d > 0.0 ? uBlurAhead : uBlurBehind);
  float radius = energy * uBlur * exp(-bu * bu) * held;
  float tn = clamp(radius / max(uNear, 1e-3), 0.0, 1.0);
  tn = tn * tn * (3.0 - 2.0 * tn);
  float tf = clamp((radius - uNear) / max(uBlur - uNear, 1e-3), 0.0, 1.0);
  tf = tf * tf * (3.0 - 2.0 * tf);

  float cover = 1.0;
  if (uContent == 1 && uF[17] > 0.5) cover = smoothstep(-coverZone, coverZone, w.d);
  if (uContent == 0) cover = 0.0;

  // How much of this pixel the canvas owns. All of it when opaque; over a
  // page, only what the wave changes: where the lens moves, splits or blurs
  // the screen, and where the revealed screen has taken over from the
  // content the page is still showing. Each reaches 1 well before its
  // effect can be seen, so the hand-over to the page has no seam.
  float own = uFloor;
  if (own < 1.0) {
    float moved = max(smoothstep(0.03, 0.4, length(s - p)), smoothstep(0.03, 0.4, length(split)));
    own = max(own, max(moved, smoothstep(0.0, 0.6, radius)));
    // (Ours, for a whole page: behind the front the page itself is the revealed screen already, so
    // the canvas lets go of it uRelease points behind the front. 0: it keeps all of it, as the package does.)
    float kept = uRelease > 0.0 ? smoothstep(-uRelease - 40.0, -uRelease, w.d) : 1.0;
    if (uSame == 0 && uContent == 1) own = max(own, (1.0 - smoothstep(0.9, 1.0, cover)) * kept);
  }

  vec3 col = vec3(0.0);
  if (own > 0.0) {
    if (uSame == 1) {
      col = lensed(0, s, split, tn, tf);
    } else {
      bool showRevealed = uRevealed == 1 && w.d <= coverZone + 6.0 && cover < 1.0;
      if (showRevealed) col = lensed(1, s, split, tn, tf);
      if (cover > 0.0) col = mix(col, lensed(0, s, split, tn, tf), cover);
    }
  }

  // \u2500\u2500\u2500 The colour (waveBand) \u2500\u2500\u2500
  float d = w.d, time = uF[5], glow = uF[11], rim = uF[13];
  vec2 c = p - uSize * 0.5;
  float inset = max(-edgeSDF(c, uSize * 0.5, uCorner), 0.0);
  bool nearEdge = rim > 0.0 && inset < max(uRimWidth * 2.2 * (1.0 + 1.9 * uUneven), uHairW * 0.5 + 0.75);
  if (glow <= 0.0 && !nearEdge) {
    outColor = vec4((col + dither(gl_FragCoord.xy) / 255.0) * own, own);
    return;
  }
  bool ring = uF[15] > 0.5;
  float turn = atan(w.q.y, w.q.x);
  float along = w.q.x * 0.0068;
  float lobes = ring
    ? 0.5 + 0.5 * sin(2.0 * turn + time * 1.4) * cos(turn - time * 0.7 + 1.2)
    : 0.5 + 0.5 * sin(along * 1.3 + time * 1.4) * cos(along * 0.6 - time * 0.7 + 1.2);
  float bandA = 0.0;
  if (glow > 0.0 && d < uLead) {
    if (d >= 0.0) {
      float k = 1.0 - d / uLead;
      bandA = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
    } else {
      bandA = pow(1.0 - clamp(-d / (uTail * mix(0.6, 1.3, lobes)), 0.0, 1.0), 2.3);
    }
    bandA *= glow * uStrength * mix(0.6, 1.0, exp(-inset / 140.0)) * held;
  }
  float aroundA = atan(c.y / uSize.y, c.x / uSize.x);
  float rimA = 0.0;
  float hairA = 0.0;
  float shimmer = 0.5;
  if (nearEdge) {
    vec2 edge = perimeterAt(c, uSize * 0.5, uCorner);
    float thickness = 1.0;
    if (uUneven > 0.0) thickness = max(1.0 + (rimThickness(edge.x, edge.y) - 1.0) * uUneven, 0.04);
    float hk = inset / (uRimWidth * thickness);
    float hug = exp(-hk * hk);
    float reached = 1.0 - smoothstep(-uLead * 0.7, uLead * 0.5, d);
    float kept = smoothstep(-uRimSoftness, uRimSoftness, d + (uF[3] - uF[12]) / w.g);
    shimmer = 0.5 + 0.5 * sin(time * 3.4 - edge.x / edge.y * 4.0 * PI);
    rimA = hug * reached * kept * rim * mix(1.0, 0.7 + 0.3 * shimmer, uPulse);
    if (uHairW > 0.0) {
      float line = 1.0 - smoothstep(uHairW * 0.5, uHairW * 0.5 + 0.75, inset);
      float hairKept = smoothstep(-uRimSoftness, uRimSoftness, d + (uF[3] - uF[18]) / w.g);
      hairA = line * reached * hairKept * rim * uHairO
        * mix(0.5, 1.0, smoothstep(0.1, 1.5, thickness))
        * mix(1.0, 0.55 + 0.45 * shimmer, uPulse);
    }
  }
  float a = 1.0 - (1.0 - bandA) * (1.0 - rimA);
  float total = 1.0 - (1.0 - a) * (1.0 - hairA);
  if (total <= 0.0005) {
    outColor = vec4((col + dither(gl_FragCoord.xy) / 255.0) * own, own);
    return;
  }
  float flow = 0.62 + (ring ? turn / (2.0 * PI) : along * 0.2) + time * 0.13 + d * 0.0015 + (ring ? 0.0 : 0.05 * sin(w.q.y * 0.009 + time));
  vec3 lab = paletteAt(flow);
  lab = mix(lab, uAhead, 0.5 * exp(-pow((d - 30.0) / 50.0, 2.0)));
  lab = mix(lab, uBehind, 0.5 * exp(-pow((d + 84.0) / 72.0, 2.0)));
  lab.yz *= 1.22;
  lab = mix(lab, vec3(0.99, 0.0, 0.0), 0.7 * exp(-pow((d + 8.0) / 26.0, 2.0)));
  vec3 rimLab = paletteAt(aroundA / (2.0 * PI) + time * (0.12 + 0.25 * uPulse) + inset * 0.0012);
  rimLab.yz *= 1.1;
  lab = mix(lab, rimLab, rimA / (rimA + bandA + 1e-4));
  vec3 rgb = oklabToSRGB(lab);
  if (hairA > 0.0) {
    vec3 hair = mix(oklabToSRGB(rimLab), vec3(1.0), uHairWhite * (0.5 + 0.5 * shimmer));
    rgb = (rgb * a * (1.0 - hairA) + hair * hairA) / total;
  }
  float noise = dither(gl_FragCoord.xy) * 2.0 / 255.0;
  // The colour over the screens, as the band view over the transition \u2014
  // premultiplied, so it lies as well over the page where the canvas is clear.
  float over = clamp(total + noise, 0.0, 1.0);
  outColor = vec4(col * own * (1.0 - over) + clamp(rgb + noise, 0.0, 1.0) * over, 1.0 - (1.0 - own) * (1.0 - over));
}`,qr=`#version 300 es
in vec3 aDot;
uniform vec2 uSize;
uniform float uPoint;
out float vA;
void main() {
  vec2 clip = vec2(aDot.x / uSize.x * 2.0 - 1.0, 1.0 - aDot.y / uSize.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  gl_PointSize = uPoint;
  vA = aDot.z;
}`,$r=`#version 300 es
precision highp float;
in float vA;
uniform float uScale;
uniform float uPoint;
out vec4 outColor;
void main() {
  float a = fract(vA);
  float size = floor(vA) / 10.0;
  float r = length(gl_PointCoord - 0.5) * uPoint;
  float edge = size * uScale * 0.5;
  float cov = clamp(edge - r + 0.5, 0.0, 1.0);
  outColor = vec4(vec3(1.0) * a * cov, a * cov);
}`;function Oa(t,e,n){let o=t.createShader(e);if(t.shaderSource(o,n),t.compileShader(o),!t.getShaderParameter(o,t.COMPILE_STATUS))throw new Error(`${e===t.VERTEX_SHADER?"vertex":"fragment"} shader: ${t.isContextLost()?"context lost":t.getShaderInfoLog(o)}`);return o}function kn(t,e,n){let o=t.createProgram();if(t.attachShader(o,Oa(t,t.VERTEX_SHADER,e)),t.attachShader(o,Oa(t,t.FRAGMENT_SHADER,n)),t.bindAttribLocation(o,0,"aPos"),t.bindAttribLocation(o,0,"aDot"),t.linkProgram(o),!t.getProgramParameter(o,t.LINK_STATUS))throw new Error(t.getProgramInfoLog(o)||"link");let r=new Map;return{p:o,loc:d=>(r.has(d)||r.set(d,t.getUniformLocation(o,d)),r.get(d))}}var Vr=["uC0","uC1","uC2","uR0","uR1","uR2"],zt=7;function Wa(t){let e=t;return{w:e.naturalWidth||e.videoWidth||e.displayWidth||e.width||1,h:e.naturalHeight||e.videoHeight||e.displayHeight||e.height||1}}var Cn=class{constructor(e,n={}){ke(this,"canvas",e);ke(this,"gl");ke(this,"quad");ke(this,"dots");ke(this,"main");ke(this,"blur");ke(this,"copy");ke(this,"dot");ke(this,"screens",{content:null,revealed:null});ke(this,"blank",null);ke(this,"sizePt",{w:1,h:1});ke(this,"farBlur",-1);ke(this,"field",new Float32Array(19));ke(this,"dotsSize",0);ke(this,"pal",new Float32Array(27));ke(this,"palKey",null);ke(this,"ahead",new Float32Array(3));ke(this,"behind",new Float32Array(3));ke(this,"alpha");ke(this,"ok");ke(this,"scratches",new Map);this.alpha=!!n.alpha;let o=e.getContext("webgl2",{antialias:!1,premultipliedAlpha:!0,alpha:this.alpha,depth:!1,stencil:!1,preserveDrawingBuffer:!1});if(this.ok=!!o,this.gl=o,!o){this.quad=this.dots=null,this.main=this.blur=this.copy=this.dot=null;return}this.main=kn(o,Kn,Xr),this.blur=kn(o,Kn,Wr),this.copy=kn(o,Kn,Hr),this.dot=kn(o,qr,$r),this.quad=o.createBuffer(),o.bindBuffer(o.ARRAY_BUFFER,this.quad),o.bufferData(o.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),o.STATIC_DRAW),this.dots=o.createBuffer()}get lost(){return!this.ok||this.gl.isContextLost()}get maxTextureSize(){return this.ok?this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE):0}has(e){return!!this.screens[e]}texture(e,n,o,r=!1){let s=this.gl,d=s.createTexture();return s.bindTexture(s.TEXTURE_2D,d),s.pixelStorei(s.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),o?s.texImage2D(s.TEXTURE_2D,0,s.RGBA,s.RGBA,s.UNSIGNED_BYTE,o):s.texImage2D(s.TEXTURE_2D,0,s.RGBA,e,n,0,s.RGBA,s.UNSIGNED_BYTE,null),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_MIN_FILTER,r?s.LINEAR_MIPMAP_LINEAR:s.LINEAR),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_MAG_FILTER,s.LINEAR),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_WRAP_S,s.CLAMP_TO_EDGE),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_WRAP_T,s.CLAMP_TO_EDGE),r&&s.generateMipmap(s.TEXTURE_2D),d}target(e,n){let o=this.gl,r=this.texture(e,n),s=o.createFramebuffer();return o.bindFramebuffer(o.FRAMEBUFFER,s),o.framebufferTexture2D(o.FRAMEBUFFER,o.COLOR_ATTACHMENT0,o.TEXTURE_2D,r,0),{tex:r,fb:s,w:e,h:n}}drop(e){e&&(this.gl.deleteTexture(e.tex),this.gl.deleteFramebuffer(e.fb))}quadDraw(e){let n=this.gl;n.useProgram(e.p),n.bindBuffer(n.ARRAY_BUFFER,this.quad),n.enableVertexAttribArray(0),n.vertexAttribPointer(0,2,n.FLOAT,!1,0,0),n.drawArrays(n.TRIANGLE_STRIP,0,4)}blurred(e,n,o,r,s){let d=this.gl,u=n/this.sizePt.w,l=r*u,c=Math.max(1,Math.round(l/5)),w=Math.max(1,Math.round(n/c)),f=Math.max(1,Math.round(o/c)),y=s;(!y||y.w!==w||y.h!==f)&&(this.drop(y),y=this.target(w,f));let T=this.scratch(w,f);d.viewport(0,0,w,f),d.bindFramebuffer(d.FRAMEBUFFER,y.fb),d.activeTexture(d.TEXTURE0),d.bindTexture(d.TEXTURE_2D,e),d.useProgram(this.copy.p),d.uniform1i(this.copy.loc("uTex"),0),d.uniform1f(this.copy.loc("uLod"),Math.log2(c)),this.quadDraw(this.copy);let L=l/c;return d.useProgram(this.blur.p),d.uniform1i(this.blur.loc("uTex"),0),d.uniform1f(this.blur.loc("uSigma"),Math.max(L,.01)),d.bindFramebuffer(d.FRAMEBUFFER,T.fb),d.bindTexture(d.TEXTURE_2D,y.tex),d.uniform2f(this.blur.loc("uStep"),1/w,0),this.quadDraw(this.blur),d.bindFramebuffer(d.FRAMEBUFFER,y.fb),d.bindTexture(d.TEXTURE_2D,T.tex),d.uniform2f(this.blur.loc("uStep"),0,1/f),this.quadDraw(this.blur),d.bindFramebuffer(d.FRAMEBUFFER,null),y}scratch(e,n){let o=`${e}x${n}`,r=this.scratches.get(o);return r||(r=this.target(e,n),this.scratches.set(o,r)),r}setScreen(e,n,o,r,s="content"){if(!this.ok)return;let d=this.gl,{w:u,h:l}=Wa(e);this.sizePt.w=n,this.sizePt.h=o;let c=this.screens[s];c&&(c.w!==u||c.h!==l)&&(this.dropScreen(c),c=null),c?(d.bindTexture(d.TEXTURE_2D,c.sharp),d.pixelStorei(d.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),d.texImage2D(d.TEXTURE_2D,0,d.RGBA,d.RGBA,d.UNSIGNED_BYTE,e),d.generateMipmap(d.TEXTURE_2D)):c={sharp:this.texture(u,l,e,!0),near:null,far:null,w:u,h:l},c.near=this.blurred(c.sharp,c.w,c.h,zt,c.near),c.far=this.blurred(c.sharp,c.w,c.h,Math.max(r,zt),c.far),this.screens[s]=c,this.farBlur=r}setSize(e,n){this.sizePt.w=Math.max(e,1),this.sizePt.h=Math.max(n,1)}clearScreen(e){this.ok&&(this.dropScreen(this.screens[e]),this.screens[e]=null)}dropScreen(e){e&&(this.gl.deleteTexture(e.sharp),this.drop(e.near),this.drop(e.far))}patchScreen(e,n,o,r){if(!this.ok)return;let s=this.screens[e];if(!s)return;let{w:d,h:u}=Wa(n);if(o<0||r<0||o+d>s.w||r+u>s.h)return;let l=this.gl;l.bindTexture(l.TEXTURE_2D,s.sharp),l.pixelStorei(l.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),l.texSubImage2D(l.TEXTURE_2D,0,o,r,l.RGBA,l.UNSIGNED_BYTE,n),l.generateMipmap(l.TEXTURE_2D)}reblur(e){if(!this.ok)return;let n=this.screens[e];n&&(n.near=this.blurred(n.sharp,n.w,n.h,zt,n.near),n.far=this.blurred(n.sharp,n.w,n.h,Math.max(this.farBlur,zt),n.far))}setBlur(e){if(!(!this.ok||e===this.farBlur)){this.farBlur=e;for(let n of[this.screens.content,this.screens.revealed])n&&(n.far=this.blurred(n.sharp,n.w,n.h,Math.max(e,zt),n.far))}}clear(){if(!this.ok)return;let e=this.gl;e.bindFramebuffer(e.FRAMEBUFFER,null),e.viewport(0,0,this.canvas.width,this.canvas.height),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT)}blankTexture(){if(!this.blank){let e=this.gl;this.blank=e.createTexture(),e.bindTexture(e.TEXTURE_2D,this.blank),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,1,1,0,e.RGBA,e.UNSIGNED_BYTE,new Uint8Array(4)),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST)}return this.blank}render(e,n,o,r,s={}){if(!this.ok)return;let d=this.screens.content;if(!d&&!this.alpha)return;if(!e&&this.alpha){this.clear();return}let u=s.same?d:this.screens.revealed??d,l=this.gl,c=this.canvas.width,w=this.canvas.height;l.bindFramebuffer(l.FRAMEBUFFER,null),l.viewport(0,0,c,w),l.disable(l.BLEND);let f=this.main;l.useProgram(f.p);let y=d?null:this.blankTexture();for(let R=0;R<6;R++){let p=R<3?d:u,N=p?R%3===0?p.sharp:R%3===1?p.near.tex:p.far.tex:y;l.activeTexture(l.TEXTURE0+R),l.bindTexture(l.TEXTURE_2D,N),l.uniform1i(f.loc(Vr[R]),R)}l.uniform2f(f.loc("uSize"),this.sizePt.w,this.sizePt.h),l.uniform2f(f.loc("uPx"),c,w);let T=!!e;if(l.uniform1i(f.loc("uLive"),T?1:0),!e){l.uniform1i(f.loc("uRevealed"),0),this.quadDraw(f);return}let L=d?Math.min(Math.max(s.gain??1,0),1):0,D=e.energy*L,O=e.gravity*L,F=this.field;F[0]=e.ox,F[1]=e.oy,F[2]=e.spine,F[3]=e.radius,F[4]=e.squash,F[5]=e.time,F[6]=D,F[7]=e.swell,F[8]=e.width,F[9]=e.height,F[10]=O,F[11]=e.glow,F[12]=e.clearRadius,F[13]=e.rim,F[14]=e.tilt,F[15]=e.ring?1:0,F[16]=e.hold,F[17]=e.launched?1:0,F[18]=e.hairClearRadius,l.uniform1fv(f.loc("uF"),F);let S=D>0;l.uniform1i(f.loc("uContent"),e.hasCleared?0:1),l.uniform1i(f.loc("uRevealed"),e.launched?1:0),l.uniform1i(f.loc("uLens"),S||O>0?1:0),l.uniform1i(f.loc("uSame"),s.same||u===d?1:0),l.uniform1i(f.loc("uRound"),s.round?1:0),l.uniform1f(f.loc("uFloor"),Math.min(Math.max(s.floor??(this.alpha?0:1),0),1)),l.uniform1f(f.loc("uRelease"),Math.max(s.release??0,0)),l.uniform1f(f.loc("uAmplitude"),n.amplitude),l.uniform1f(f.loc("uLensWidth"),n.lensWidth),l.uniform1f(f.loc("uAberration"),n.aberration),l.uniform1f(f.loc("uBlur"),S?Math.max(n.blur,zt):0),l.uniform1f(f.loc("uBlurAhead"),n.blurAhead),l.uniform1f(f.loc("uBlurBehind"),n.blurBehind),l.uniform1f(f.loc("uNear"),zt);let M=Math.min(n.palette.colors.length,9);if(this.palKey!==n.palette){this.palKey=n.palette;for(let R=0;R<M;R++)this.pal.set(Tn(n.palette.colors[R]),R*3);this.ahead.set(Tn(n.palette.ahead)),this.behind.set(Tn(n.palette.behind))}if(l.uniform3fv(f.loc("uPal"),this.pal),l.uniform1i(f.loc("uPalCount"),Math.max(M,1)),l.uniform3fv(f.loc("uAhead"),this.ahead),l.uniform3fv(f.loc("uBehind"),this.behind),l.uniform1f(f.loc("uLead"),n.lead),l.uniform1f(f.loc("uTail"),n.tail),l.uniform1f(f.loc("uStrength"),n.strength),l.uniform1f(f.loc("uRimWidth"),n.rimWidth),l.uniform1f(f.loc("uRimSoftness"),n.rimSoftness),l.uniform1f(f.loc("uCorner"),n.cornerRadius),l.uniform1f(f.loc("uUneven"),n.rimUnevenness),l.uniform1f(f.loc("uPulse"),n.rimPulse),l.uniform1f(f.loc("uHairW"),n.hairlineWidth),l.uniform1f(f.loc("uHairO"),n.hairlineOpacity),l.uniform1f(f.loc("uHairWhite"),n.hairlineWhite),l.uniform3fv(f.loc("uLumps"),o),this.quadDraw(f),r&&r.count>0){let R=this.dot;l.enable(l.BLEND),l.blendFunc(l.ONE,l.ONE_MINUS_SRC_ALPHA),l.useProgram(R.p),l.uniform2f(R.loc("uSize"),this.sizePt.w,this.sizePt.h);let p=c/this.sizePt.w;l.uniform1f(R.loc("uScale"),p),l.uniform1f(R.loc("uPoint"),Math.ceil((n.particleSize+1)*p)+2),l.bindBuffer(l.ARRAY_BUFFER,this.dots),this.dotsSize<r.data.length&&(l.bufferData(l.ARRAY_BUFFER,r.data.byteLength,l.DYNAMIC_DRAW),this.dotsSize=r.data.length),l.bufferSubData(l.ARRAY_BUFFER,0,r.data,0,r.count*3),l.enableVertexAttribArray(0),l.vertexAttribPointer(0,3,l.FLOAT,!1,0,0),l.drawArrays(l.POINTS,0,r.count),l.disable(l.BLEND)}}prime(e,n,o,r,s={}){if(!this.ok)return;let d=this.gl;d.enable(d.SCISSOR_TEST),d.scissor(0,0,1,1),this.render(e,n,o,r,s),d.disable(d.SCISSOR_TEST),this.clear()}dispose(){if(!this.ok)return;let e=this.gl;this.dropScreen(this.screens.content),this.dropScreen(this.screens.revealed),this.screens={content:null,revealed:null},this.blank&&e.deleteTexture(this.blank),this.blank=null;for(let n of this.scratches.values())this.drop(n);this.scratches.clear();for(let n of[this.main,this.blur,this.copy,this.dot])e.deleteProgram(n.p);e.deleteBuffer(this.quad),e.deleteBuffer(this.dots)}};var Yr=["top","bottom","left","right","center"],Ln={look:"wave",wave:{},letGo:240,from:"top",colors:null,edge:0,tones:1,soft:0,dusk:0,wake:600,line:30,dots:.5,linger:.5,drag:.2,dragCurve:3,dragHaze:1,warm:3e3,gather:1500,hold:1.35,strike:1.8,sink:0,beat:0,snap:700,ripple:1,rippleRun:900,release:1200,run:1700,ramp:140,peek:.08,tight:15,curve:.4,alpha:1.1,brightness:1.8,dim:1.8,swell:.3,palette:{a:[.3868,.4775,.9051],b:[.3987,.2431,.0931],c:[.5,.5,.5],d:[.4333,.0268,.7671]}},Zn=`
html[data-sweep] { view-transition-name: root !important; }
html[data-sweep] [data-sweep-unnamed] { view-transition-name: none !important; }
html[data-sweep] [data-glass-gather] { view-transition-name: sweep-lean !important; }
html[data-sweep] [data-sweep-band] { view-transition-name: sweep-band !important; }
html[data-sweep] [data-sweep-kept] { view-transition-name: sweep-keep !important; }
@keyframes sweep-hold { from { opacity: 1; } to { opacity: 1; } }
html[data-sweep]::view-transition { pointer-events: none; }
html[data-sweep]::view-transition-group(*) { animation: sweep-hold 86400s linear both; }
html[data-sweep]::view-transition-image-pair(*) { isolation: auto; }
html[data-sweep]::view-transition-old(*),
html[data-sweep]::view-transition-new(*) { animation: none; mix-blend-mode: normal; opacity: 1; }
html[data-sweep]::view-transition-old(root) { z-index: 2; }
html[data-sweep]::view-transition-new(root) { z-index: 1; }
html[data-sweep]::view-transition-group(sweep-lean) { z-index: 2147483645; }
html[data-sweep]::view-transition-group(sweep-band) { z-index: 2147483646; }
html[data-sweep]::view-transition-group(sweep-keep) { z-index: 2147483647; }
html[data-sweep]::view-transition-old(sweep-lean),
html[data-sweep]::view-transition-old(sweep-band),
html[data-sweep]::view-transition-old(sweep-keep) { display: none; }
html[data-sweep]::view-transition-old(sweep-keep):only-child { display: block; }
`,Ha=200,Pn=["pointerdown","wheel","keydown"],Kr=`
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`,jr=`
precision mediump float;
uniform vec2  uRes;
uniform float uTime;
uniform float uProgress;    // 0..1 along the travel
uniform float uAlpha;
uniform float uTight;
uniform vec2  uTravel;      // where the crest starts and ends, in screens from the side it leaves
uniform float uFrom;        // 0 top, 1 bottom, 2 left, 3 right, 4 a ring from uOrigin
uniform vec2  uOrigin;      // where the ring opens, in pixels from the top left corner
uniform float uEdge;        // how far in from the edges its colour is left, in pixels (0: none)
uniform float uWake;        // how long the wake behind the front is, in pixels (0: a crest)
uniform float uLine;        // how thick the pale line at the front is, in pixels
uniform float uDots;        // how many specks of light the wake carries, 0..1
uniform float uDpr;
uniform float uLinger;      // how far past an edge the front is when its colour has gone, in screens
uniform vec4  uUnder;       // what a ring comes out from under: its centre and half size, in pixels (no size: nothing)
uniform float uUnderR;      // its corner radius, in pixels
uniform float uUnderA;      // 0..1, how much of it is still kept clear of the band
uniform float uDusk;        // 0..1, how much the page away from uOrigin darkens (while it leans in)
uniform float uTones;       // how far the colours run across the band and along it
uniform float uStops;       // 1: four colours of its own, 0: the palette
uniform vec3  uC0;
uniform vec3  uC1;
uniform vec3  uC2;
uniform vec3  uC3;
uniform float uHue;
uniform float uBrightness;
uniform float uSwell;
uniform float uCurve;       // how far the ends trail the middle, in screen heights
uniform float uCenter;      // where the curve centres, 0..1 across
uniform vec3  uPalA;
uniform vec3  uPalB;
uniform vec3  uPalC;
uniform vec3  uPalD;

#define PI 3.14159265359

vec3 pal(float t) {
  if (uStops < 0.5) return uPalA + uPalB * cos(2.0 * PI * (uPalC * t + uPalD));
  // Four colours in a ring, each run into the next.
  float f = fract(t) * 4.0;
  float k = smoothstep(0.0, 1.0, fract(f));
  if (f < 1.0) return mix(uC0, uC1, k);
  if (f < 2.0) return mix(uC1, uC2, k);
  if (f < 3.0) return mix(uC2, uC3, k);
  return mix(uC3, uC0, k);
}

// The page under the band darkens a little while it leans in, least at the point it leans towards.
vec4 dusked(vec4 c) {
  if (uDusk <= 0.0) return c;
  vec2 at = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float near = exp(-distance(at, uOrigin) / (0.45 * min(uRes.x, uRes.y)));
  return vec4(c.rgb, c.a + (1.0 - c.a) * uDusk * (1.0 - near));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 s = vec2(uv.x, 1.0 - uv.y);   // from the top left corner
  // What a ring comes out from under is left clear: the band is drawn around it, not over it.
  float clear = 1.0;
  if (uUnder.z > 0.0) {
    vec2 q = abs(s * uRes - uUnder.xy) - uUnder.zw + uUnderR;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uUnderR;
    clear = mix(1.0, smoothstep(-0.5 * uDpr, 0.5 * uDpr, edge), uUnderA);
  }
  float pos = uTravel.x + uProgress * (uTravel.y - uTravel.x);
  float cross = s.x;
  float unit = uRes.y;   // what d is measured in, in pixels
  float d;
  if (uFrom > 3.5) {
    // A ring: how far out from where it opened, in screen heights.
    d = distance(s * uRes, uOrigin) / uRes.y - pos;
  } else {
    // A band: away from the side it leaves, down the screen from the top.
    bool sideways = uFrom > 1.5;
    float axis = sideways ? s.x : s.y;
    if (sideways) cross = s.y;
    if (mod(uFrom, 2.0) > 0.5) axis = 1.0 - axis;
    float shape = sideways ? uRes.x / uRes.y : uRes.y / uRes.x;
    if (sideways) unit = uRes.x;

    // The ends trail the middle on a parabola.
    float c = (cross - uCenter) / 0.5;
    float cc = clamp(c, -1.0, 1.0);
    d = axis - pos + uCurve * cc * cc;
    // Measured square to the band, not along its travel: its slanted ends would come out thinner.
    // Past the end of the curve (a band centred on something near a side of the screen runs
    // straight from there on) the measure is let go over a quarter of the screen, not at once:
    // the band would change its width along a line.
    float bend = 2.0 * uCurve * cc / 0.5 * (1.0 - smoothstep(1.0, 1.5, abs(c))) * shape;
    d /= sqrt(1.0 + bend * bend);
  }
  if (uWake > 0.5 && uStops > 0.5) {
    // A front with a wake. From the front back: a pale line, the light colour, the vivid one,
    // then the deep one thinning out; ahead of it, a faint dark haze.
    float far = d * unit;
    vec2 at = s * uRes;
    float turn = uFrom > 3.5 ? atan(at.y - uOrigin.y, at.x - uOrigin.x) / (2.0 * PI) : cross;
    float uneven = 1.0 + uTones * (sin(turn * 2.0 * PI * 3.0 + uTime * 0.6) * 0.18 + sin(turn * 2.0 * PI * 7.0 - uTime * 0.4) * 0.08);
    float b = max(-far, 0.0) / (uWake * uneven);
    float a = max(far, 0.0) / (uWake * 0.3);
    vec3 wakeCol = b < 0.07 ? mix(uC3, uC2, b / 0.07) : b < 0.22 ? mix(uC2, uC1, (b - 0.07) / 0.15) : mix(uC1, uC0, clamp((b - 0.22) / 0.4, 0.0, 1.0));
    float wakeA = step(far, 0.0) * min(0.9 * exp(-b * 4.5) + 0.35 * (1.0 - smoothstep(0.35, 1.0, b)), 1.0);
    float hazeA = step(0.0, far) * 0.45 * exp(-a * a * 1.6);
    vec3 rgb = uC0 * 0.45 * hazeA + wakeCol * wakeA;
    float alpha = hazeA + wakeA;

    // Specks of light in the wake, each in a cell of its own, coming and going.
    vec2 cell = floor(at / (16.0 * uDpr));
    float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
    vec2 spot = (cell + 0.2 + 0.6 * vec2(fract(h * 17.0), fract(h * 71.0))) * 16.0 * uDpr;
    float speck = step(1.0 - uDots * 0.35, h) * (1.0 - smoothstep(0.5 * uDpr, 1.5 * uDpr, distance(at, spot)));
    speck *= (0.5 + 0.5 * sin(uTime * 3.0 + h * 40.0)) * step(far, 0.0) * (1.0 - smoothstep(0.1, 1.0, b));
    rgb = rgb * (1.0 - speck) + vec3(speck);
    alpha = alpha * (1.0 - speck) + speck;

    // The colour it leaves on the edges of the screen: pale as it arrives, then vivid, then deep, then gone.
    float behindIt = max(-d, 0.0);
    float inset = min(min(at.x, uRes.x - at.x), min(at.y, uRes.y - at.y)) / max(uEdge, 1.0);
    float age = clamp(behindIt / uLinger, 0.0, 1.0);
    vec3 rimCol = age < 0.12 ? mix(uC3, uC2, age / 0.12) : age < 0.4 ? mix(uC2, uC1, (age - 0.12) / 0.28) : mix(uC1, uC0, (age - 0.4) / 0.6);
    rimCol = mix(rimCol, uC0, clamp(inset * 0.6, 0.0, 1.0));
    float rimA = exp(-inset * inset) * smoothstep(0.0, 0.04, behindIt) * (1.0 - smoothstep(0.55, 1.0, age)) * step(0.5, uEdge);
    rgb = rgb * (1.0 - rimA) + rimCol * rimA;
    alpha = alpha * (1.0 - rimA) + rimA;

    // The line at the front, over all of it.
    float line = 0.85 * exp(-far * far / (uLine * uLine));
    rgb = rgb * (1.0 - line) + mix(uC3, vec3(1.0), 0.6) * line;
    alpha = alpha * (1.0 - line) + line;

    float k = min(uAlpha, 1.0);
    gl_FragColor = dusked(vec4(rgb * uBrightness * k, alpha * k) * clear);
    return;
  }

  float band = exp(-d * d * uTight);

  // The slope of the crest, as if it stood up from the page: the colours turn with it.
  float slope = -2.0 * d * uTight * band;
  vec3 N = normalize(vec3(0.0, -slope * 0.18, 1.0));

  // A short, faint wake behind the crest, and a halo while it is mid-screen.
  float behind = max(-d, 0.0);
  float trail = smoothstep(0.0, 0.08, behind) * (1.0 - smoothstep(0.12, 0.65, behind)) * 0.10;
  float halo = exp(-d * d * 2.5) * 0.05 * 4.0 * uProgress * (1.0 - uProgress);
  // The colour it leaves on the edges of the screen, where it has passed.
  vec2 px = s * uRes;
  float inset = min(min(px.x, uRes.x - px.x), min(px.y, uRes.y - px.y)) / max(uEdge, 1.0);
  float rim = exp(-inset * inset) * smoothstep(0.0, 0.12, behind) * step(0.5, uEdge);
  float intensity = clamp(max(band, trail) + halo * (1.0 - band) + rim, 0.0, 1.0);

  float ripple = sin(cross * 12.0 + uv.y * 3.0 + uTime * 0.40) * 0.015;
  float t = N.y * 0.08 + uv.y * 0.90 + cross * 0.16 + ripple + uHue + uTime * 0.04;
  // Several tones at once: the colours run across the band, front to back, and drift along it.
  float along = uFrom > 3.5 ? atan(s.y * uRes.y - uOrigin.y, s.x * uRes.x - uOrigin.x) / (2.0 * PI) : cross;
  t += uTones * (d * 2.4 + sin(along * 2.0 * PI * 2.0 + uTime * 0.30) * 0.14 + sin(along * 2.0 * PI * 5.0 - uTime * 0.22) * 0.06);
  // Neighbouring hues run into one another instead of standing in lanes (less so with tones on: they would run into one).
  float near = mix(0.18, 0.05, clamp(uTones, 0.0, 1.0));
  vec3 col = (pal(t) * 0.50 + pal(t - near) * 0.25 + pal(t + near) * 0.25) * uBrightness;

  vec3 H = normalize(normalize(vec3(0.35, 0.55, 0.9)) + vec3(0.0, 0.0, 1.0));
  float fresnel = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.0);
  float spec = pow(clamp(dot(N, H), 0.0, 1.0), 80.0);

  // Weaker as it comes on and as it leaves the screen.
  float entry = mix(0.2, 1.0, 4.0 * uProgress * (1.0 - uProgress));
  float bodyA = intensity * uAlpha * entry;
  float high = band * uAlpha * entry * uSwell;
  vec3 emit = (col * fresnel * 0.55 + vec3(spec) * 1.1) * high;
  gl_FragColor = dusked(vec4(col * bodyA + emit, min(bodyA + (fresnel * 0.4 + spec * 0.9) * high, 1.0)) * clear);
}`,Xt;function Xa(){if(Xt!==void 0)return Xt;Xt=null;let t=document.createElement("canvas"),e=t.getContext("webgl",{alpha:!0,antialias:!1,premultipliedAlpha:!0});if(!e)return null;let n=(l,c)=>{let w=e.createShader(l);return w?(e.shaderSource(w,c),e.compileShader(w),w):null},o=n(e.VERTEX_SHADER,Kr),r=n(e.FRAGMENT_SHADER,jr),s=e.createProgram();if(!o||!r||!s)return null;if(e.attachShader(s,o),e.attachShader(s,r),e.linkProgram(s),!e.getProgramParameter(s,e.LINK_STATUS))return console.warn("[sweep] the band shader failed to compile",e.getShaderInfoLog(r)),null;e.useProgram(s),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),e.STATIC_DRAW);let d=e.getAttribLocation(s,"a");e.enableVertexAttribArray(d),e.vertexAttribPointer(d,2,e.FLOAT,!1,0,0);let u={};for(let l of["uRes","uTime","uProgress","uAlpha","uTight","uTravel","uHue","uBrightness","uSwell","uCurve","uCenter","uFrom","uOrigin","uEdge","uWake","uLine","uDots","uDpr","uLinger","uUnder","uUnderR","uUnderA","uDusk","uTones","uStops","uC0","uC1","uC2","uC3","uPalA","uPalB","uPalC","uPalD"])u[l]=e.getUniformLocation(s,l);return t.setAttribute("aria-hidden","true"),t.setAttribute("data-glass-skip",""),t.setAttribute("data-sweep-band",""),t.style.cssText="position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;margin:0",t.addEventListener("webglcontextlost",()=>{t.remove(),Xt=void 0}),qa(),Xt={canvas:t,gl:e,at:u,hue:Math.random()*.4,born:performance.now()},Xt}function qa(){if(document.querySelector("style[data-sweep-css]"))return;let t=document.createElement("style");t.setAttribute("data-sweep-css",""),t.textContent=Zn,document.head.appendChild(t)}function Fn(t){let e=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_ELEMENT),n=e.nextNode();for(;n;){let o=!0;if(!t.has(n)&&!n.hasAttribute("data-glass-gather")&&!n.hasAttribute("data-sweep-band")){let r=getComputedStyle(n),s=r.getPropertyValue("view-transition-name");s&&s!=="none"&&(n.setAttribute("data-sweep-unnamed",""),t.add(n)),o=r.display!=="none"}n=o?e.nextNode():Zr(e)}}function Zr(t){do if(t.nextSibling())return t.currentNode;while(t.parentNode());return null}function $a(t){for(let e of t)e.removeAttribute("data-sweep-unnamed");t.clear()}var rn,Jr=393*852,Qr=9e6,eo={anticipation:0,pull:0,inhale:0,gatherGlow:0,gatherDots:0};function Va(){if(rn!==void 0)return rn;rn=null;let t=document.createElement("canvas"),e=new Cn(t,{alpha:!0});if(!e.ok)return null;t.setAttribute("aria-hidden","true"),t.setAttribute("data-glass-skip",""),t.setAttribute("data-sweep-band",""),t.style.cssText="position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;margin:0";let n=()=>{let r=document.createElement("canvas");return r.setAttribute("aria-hidden","true"),r.setAttribute("data-glass-skip",""),r.style.cssText="position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none",r},o={canvas:t,renderer:e,pictures:[n(),n()],cut:null};t.addEventListener("webglcontextlost",()=>{t.remove();for(let r of o.pictures)r.remove();rn=void 0}),qa();try{let r=document.createElement("style");r.setAttribute("data-sweep-cut",""),document.head.appendChild(r);let s=r.sheet;s&&(s.insertRule("html[data-sweep]::view-transition-old(root) {}",0),s.insertRule("html[data-sweep]::view-transition-new(sweep-lean) {}",1),o.cut=[s.cssRules[0],s.cssRules[1]])}catch{}return rn=o,o}var to=t=>{let[e,n,o]=Ka(t);return[e*255,n*255,o*255]},An=(t,e,n)=>[t[0]+(e[0]-t[0])*n,t[1]+(e[1]-t[1])*n,t[2]+(e[2]-t[2])*n];function no(t,e){if(t){let[o,r,s,d]=[0,1,2,3].map(u=>to(t[u%t.length]));return{colors:[r,s,o,d,r,An(s,d,.5),An(r,o,.5)],ahead:d,behind:o}}let n=o=>[0,1,2].map(r=>_(e.a[r]+e.b[r]*Math.cos(2*Math.PI*(e.c[r]*o+e.d[r])))*255);return{colors:[0,1,2,3,4,5,6].map(o=>n(o/7)),ahead:An(n(.2),[255,255,255],.45),behind:An(n(.7),[0,0,0],.3)}}function ao({point:t,keep:e,under:n,span:o,above:r,work:s,change:d,S:u,from:l,colors:c,taken:w,engine:f,w:y}){kt=!0;let T=e instanceof HTMLElement?e:null,L=T?.contains(document.activeElement)?document.activeElement:null;T&&(T.inert=!0);let D=()=>{!T||!T.inert||(T.inert=!1,L?.isConnected&&document.activeElement===document.body&&L.focus({preventScroll:!0}))},{canvas:O,renderer:F,pictures:S}=y,M=document.documentElement,R=innerWidth,p=innerHeight,N=w?.lean.canvas.isConnected?w:null,q=N?N.lean:Ja(t,o,e,r),H=N?.gather??0,j=N?.haze??0,re=Qa(e,t,u.sink,H),ge=()=>u.beat>0?qt(u.beat):void 0,U=l==="center",J=U?"center":l==="left"||l==="right"?"horizontal":"vertical",ce=l==="right",Q=l==="top",I=_(Math.sqrt(R*p/Jr),.6,2.2),oe=R/I,xe=p/I,W=Ga(J),ie=W;for(let[A,V]of Object.entries({...eo,...u.wave}))typeof V=="number"&&Number.isFinite(V)&&(ie[A]=V);W.palette=no(c,u.palette),W.cornerRadius=0,W.hairlineWidth/=Math.sqrt(I),W.particleSize/=Math.sqrt(I);let be=$n(W),Be=Na(W),B={data:new Float32Array(Be.length*3),count:0},ee=Yn(),de={x:0,y:0,a:0},x=U&&n?.isConnected?n.getBoundingClientRect():null,ne=ce?R-t.x:t.x,ye=Q?p-t.y:t.y,fe;if(U)fe=x&&x.width>0?{x:x.left,y:x.top,w:x.width,h:x.height}:{x:ne-29*I,y:ye-29*I,w:58*I,h:58*I};else if(J==="horizontal"){let A=Math.min(p*.5,240*I);fe={x:-20*I,y:ye-A/2,w:40*I,h:A}}else{let A=Math.min(R-48*I,345*I);fe={x:ne-A/2,y:p-20*I,w:A,h:40*I}}let De={x:fe.x/I,y:fe.y/I,w:fe.w/I,h:fe.h/I},me=Math.min(2,devicePixelRatio||1,Math.sqrt(Qr/(R*p))),He=Math.max(1,Math.round(R*me)),Je=Math.max(1,Math.round(p*me)),tt=A=>A.hasAttribute("data-glass-skip")||A===e,xt=(A,V)=>{let Y=S[A];Y.isConnected||document.body.appendChild(Y),(Y.width!==He||Y.height!==Je)&&(Y.width=He,Y.height=Je);let ae=Y.getContext("2d");return ae?(ae.setTransform(ce?-me:me,0,0,Q?-me:me,ce?He:0,Q?Je:0),ae.globalAlpha=1,ae.fillStyle=vn(document.body),ae.fillRect(0,0,R,p),Sn(ae,document.body,{origin:{left:0,top:0},region:{left:0,top:0,right:R,bottom:p},skip:tt}),F.setScreen(Y,oe,xe,W.blur,V),!0):!1};O.width=He,O.height=Je,O.style.width=`${R}px`,O.style.height=`${p}px`,O.style.transform=ce||Q?`scale(${ce?-1:1}, ${Q?-1:1})`:"",F.clear();let ct=(A=0,V=0)=>{let Y=ee.radius-Ht;if(Y<=0)return"none";let ae=[],ve=($,Z)=>ae.push(`${($-A).toFixed(1)}px ${(Z-V).toFixed(1)}px`);for(let[$,Z]of[[-.02,-.02],[1.02,-.02],[1.02,1.02],[-.02,1.02],[-.02,-.02]])ve($*R,Z*p);let pe=Math.cos(ee.tilt),te=Math.sin(ee.tilt);for(let $=0;$<=56;$++){let Z=$/56*Math.PI*2,Ee=((Math.cos(Z)>=0?ee.spine:-ee.spine)+Y*Math.cos(Z))/ee.squash,je=Y*Math.sin(Z),Lt=(ee.ox+pe*Ee-te*je)*I,Pt=(ee.oy+te*Ee+pe*je)*I;ve(ce?R-Lt:Lt,Q?p-Pt:Pt)}return`polygon(evenodd, ${ae.join(", ")})`},Ct=Ht+W.swell+12,se="waiting",we=performance.now(),Ne=0,Ge=0,_e=0,pt=1,Qe={gather:H,haze:j},ht=!1,ot=null,nt=null,ze=new Set,at=()=>{for(let A of y.cut??[])A.style.clipPath=""},Ie=()=>{let A=!!ot&&!ee.hasCleared;ot?.skipTransition(),q?.end(),q=null,D(),A&&ht&&(ht=!1,xt(1,"content"))},vt=A=>{Ie(),A instanceof PointerEvent&&A.isPrimary&&A.button===0&&ja(A)},dt=()=>{ot=null,nt?.cancel(),nt=null,at();for(let A of Pn)removeEventListener(A,vt,!0);M.removeAttribute("data-sweep"),$a(ze),e?.removeAttribute("data-sweep-kept"),se==="run"&&Ie()},Xe=()=>{_e=performance.now(),pt=Qe.gather,se="run"},At=A=>A.catch(()=>{}).then(()=>{Ie(),ht=!1,xt(0,"content"),requestAnimationFrame(Xe)}),yt=()=>{se="turn",q?.still(),xt(0,"content"),document.body.appendChild(O),Fn(ze),M.setAttribute("data-sweep",""),x&&e?.setAttribute("data-sweep-kept","");let A=Promise.resolve(),V=!1,Y=document.startViewTransition(async()=>{A=Promise.resolve().then(d),V=!await Promise.race([A.then(()=>!0,()=>!0),qt(Ha).then(()=>!1)]),V||(ht=xt(1,"revealed"),Fn(ze))});ot=Y,Y.finished.catch(()=>{}).then(dt),Y.ready.then(()=>{if(V){Y.skipTransition(),At(A);return}if(x)try{nt=M.animate({opacity:[1,0]},{duration:1e3,fill:"both",easing:"linear",pseudoElement:"::view-transition-old(sweep-keep)"}),nt.pause()}catch{}for(let ae of Pn)addEventListener(ae,vt,{capture:!0,passive:!0});Xe()},()=>{At(A)})},Mt=()=>{q?.end(),q=null,re.end(),ot?.skipTransition(),at(),F.lost||F.clear(),O.remove(),kt=!1,D()};Promise.all([s,qt(u.gather)]).then(ge).then(()=>{Ne=performance.now(),Ge=Qe.gather,se="snap"},Mt);let _t=x?Math.max(...[x.left,x.right].flatMap(A=>[x.top,x.bottom].map(V=>Math.hypot(A-(x.left+x.width/2),V-(x.top+x.height/2))))):0;return f.drive(()=>{if(!kt)return!1;let A=performance.now(),{gather:V,haze:Y}=Qe;if(se==="waiting"||se==="snap"){let ae=_((A-we)/(u.gather+u.beat));if(V=H+Math.max(0,u.hold-H)*ut(ae)*ae,Y=j,se==="snap"){let ve=Math.max(u.strike,Ge),pe=ve>0?u.snap*(1-Ge/ve):0,te=pe>0?_((A-Ne)/pe):1;if(V=Ge+(ve-Ge)*Ya(te),Y=j+(1-j)*ut(te),te>=1)return Qe={gather:V,haze:Y},q?.lean(V,Y),re.to(V),yt(),!0}}else if(se==="run"){if(F.lost)return Mt(),!1;let ae=A-_e,ve=_(ae/(be*1e3)),pe=Math.max(0,1-ae/Math.max(1,u.letGo))**2;if(V=pt*pe,Y=Math.min(1,pt)*pe,ve>=1)return Mt(),!1;if(_a(ve,De,oe,xe,W,null,ee),ot){if(ee.hasCleared)Ie();else if(y.cut){y.cut[0].style.clipPath=ct();let $=q?.canvas.getBoundingClientRect();y.cut[1].style.clipPath=$?ct($.left,$.top):""}nt&&(nt.currentTime=ut(_((ee.radius*I-_t-24)/(.3*p)))*1e3)}let te=0;for(let $ of Be)Ia($,ee,De,W,de),!(de.a<=.002)&&(B.data[te*3]=de.x,B.data[te*3+1]=de.y,B.data[te*3+2]=Math.floor($.size*10)+Math.min(de.a,.999),te++);B.count=te,F.setSize(oe,xe),F.setBlur(W.blur),F.render(ee,W,Ua(ve*be,oe,xe,0,W.rimPulse),B,{floor:0,gain:1,round:!0,same:!ht,release:ht?Ct:0})}return Qe={gather:V,haze:Y},q?.lean(V,Y),re.to(V),!0}),!0}var ut=t=>t*t*(3-2*t),Ya=t=>1-(1-t)**3,Ka=t=>{let e=t.replace("#",""),n=parseInt(e.length===3?e.replace(/./g,"$&$&"):e,16)||0;return[(n>>16)/255,(n>>8&255)/255,(n&255)/255]},qt=t=>new Promise(e=>setTimeout(e,t));function ja(t){let e=r=>{if(o(),r.target!==document.documentElement)return;let s=document.elementFromPoint(t.clientX,t.clientY);!(s instanceof HTMLElement)||s===document.documentElement||(r.stopImmediatePropagation(),s.closest("a[href], button, input, select, textarea, summary, [tabindex]")?.focus({preventScroll:!0}),s.click())},n=setTimeout(()=>o(),1500),o=()=>{clearTimeout(n),removeEventListener("click",e,!0)};addEventListener("click",e,!0)}function ro({zone:t,along:e,lag:n,center:o,sideways:r,far:s}){let l=n+t,c=Math.ceil((l+t+1.5*e)/4),w=c*4,f=document.createElement("canvas");f.width=r?c:96,f.height=r?96:c;let y=f.getContext("2d");if(!y)return null;let T=y.createImageData(f.width,f.height);for(let O=0;O<96;O++){let F=_(((O+.5)/96-o)/.5,-1,1),S=l-n*F*F;for(let M=0;M<c;M++){let R=_(((M+.5)*4-S+t)/(2*t)),p=s?c-1-M:M;T.data[(r?O*f.width+p:p*f.width+O)*4+3]=Math.round(255*R*R*(3-2*R))}}y.putImageData(T,0,0);let L=f.toDataURL("image/png"),D=new Image;return D.src=L,D.decode?.().catch(()=>{}),{url:L,length:w,crest:l,read:D}}var kt=!1,Za=()=>typeof document<"u"&&!document.hidden&&typeof document.startViewTransition=="function"&&!matchMedia("(prefers-reduced-motion: reduce)").matches,Ja=(t,e,n,o)=>Pa(t,{span:e??Math.min(innerWidth,innerHeight),keep:n,above:o,skip:n&&(r=>r===n)});function Qa(t,e,n,o){let r=n>0&&t instanceof HTMLElement?t:null;if(!r)return{to:u=>{},end:()=>{}};let s=r.getBoundingClientRect(),d={origin:r.style.transformOrigin,transform:r.style.transform};return r.style.transformOrigin=`${e.x-s.left}px ${e.y-s.top}px`,{to:u=>{r.style.transform=`scale(${(1/(1+n*We.pull*Math.max(0,u-o))).toFixed(4)})`},end:()=>{r.style.transformOrigin=d.origin,r.style.transform=d.transform}}}var jn=null;function Jn({at:t,keep:e,under:n=e,span:o,above:r,tune:s,work:d,change:u,...l}){let c={...Ln,...s},w=l.from??c.from,f=l.colors!==void 0?l.colors:c.colors,y=jn;jn=null;let T=Za()&&!kt?Rt():null,L=T&&c.look==="wave"?Va():null;if(T&&L)return ao({point:t,keep:e,under:n,span:o,above:r,work:d,change:u,S:c,from:w,colors:f?.length?f:null,taken:y,engine:T,w:L});let D=T&&Xa();if(!T||!D)return y?.lean.end(),!1;kt=!0;let O=e instanceof HTMLElement?e:null,F=O?.contains(document.activeElement)?document.activeElement:null;O&&(O.inert=!0);let{canvas:S,gl:M,at:R}=D,p=document.documentElement,N=innerWidth,q=innerHeight,H=Math.min(2,devicePixelRatio||1),j=y?.lean.canvas.isConnected?y:null,re=j?j.lean:Ja(t,o,e,r),ge=j?.gather??0,U=j?.haze??0,J=Qa(e,t,c.sink,ge),ce=()=>c.beat>0?qt(c.beat):void 0,Q=f?.length?f:null,I=w==="center",oe=w==="left"||w==="right",xe=w==="bottom"||w==="right",W=c.wake>0&&!!Q,ie=Math.max(.2,c.linger),be=W?ie:Math.max(.2,Math.sqrt(4.6/c.tight)),Be=Math.hypot(Math.max(t.x,N-t.x),Math.max(t.y,q-t.y))/q,B=I?{start:0,end:Be+be}:{start:-.2,end:1+be+c.curve},ee=_(oe?t.y/q:t.x/N),de=(A,V)=>{let Y=xe?1-V:V;return oe?[Y*N,A*q]:[A*N,Y*q]},x=(A,V=0,Y=0)=>{let ae=B.start+(B.end-B.start)*A,ve=[],pe=(te,$)=>ve.push(`${(te-V).toFixed(1)}px ${($-Y).toFixed(1)}px`);if(I){let te=[[-.02,-.02],[1.02,-.02],[1.02,1.02],[-.02,1.02],[-.02,-.02]];for(let[$,Z]of te)pe($*N,Z*q);for(let $=0;$<=48;$++){let Z=$/48*Math.PI*2;pe(t.x+Math.cos(Z)*ae*q,t.y+Math.sin(Z)*ae*q)}return`polygon(evenodd, ${ve.join(", ")})`}for(let te=0;te<=32;te++){let $=-.02+1.04*te/32,Z=_(($-ee)/.5,-1,1);pe(...de($,ae-c.curve*Z*Z))}return pe(...de(1.02,ae+3)),pe(...de(-.02,ae+3)),`polygon(${ve.join(", ")})`},ne=oe?N:q,ye=I?0:Math.max(0,c.soft)*.5*ne/Math.sqrt(c.tight),fe=ye>0?ro({zone:ye,along:ne,lag:c.curve*ne,center:ee,sideways:oe,far:xe}):null,De=((I?Be:1+c.curve+ye/ne)-B.start)/(B.end-B.start);S.width=Math.round(N*H),S.height=Math.round(q*H),S.style.width=`${N}px`,S.style.height=`${q}px`,M.viewport(0,0,S.width,S.height),M.uniform2f(R.uRes,S.width,S.height),M.uniform1f(R.uTight,c.tight),M.uniform2f(R.uTravel,B.start,B.end),M.uniform1f(R.uHue,D.hue),M.uniform1f(R.uBrightness,p.getAttribute("data-theme")==="dark"?c.dim:c.brightness),M.uniform1f(R.uSwell,c.swell),M.uniform1f(R.uCurve,c.curve),M.uniform1f(R.uCenter,ee),M.uniform1f(R.uFrom,Yr.indexOf(w)),M.uniform2f(R.uOrigin,t.x*H,t.y*H),M.uniform1f(R.uEdge,c.edge*H),M.uniform1f(R.uTones,c.tones),M.uniform1f(R.uWake,c.wake*H),M.uniform1f(R.uLine,Math.max(.5,c.line)*H),M.uniform1f(R.uDots,c.dots),M.uniform1f(R.uDpr,H),M.uniform1f(R.uLinger,ie);let me=I&&n?n.getBoundingClientRect():null,He=()=>{let A=n?.isConnected?n.getBoundingClientRect():null;if(!n||!A||A.width<=0)return;let V=Math.min(A.width/2,A.height/2,parseFloat(getComputedStyle(n).borderTopLeftRadius)||0);M.uniform4f(R.uUnder,(A.left+A.width/2)*H,(A.top+A.height/2)*H,A.width/2*H,A.height/2*H),M.uniform1f(R.uUnderR,V*H)};M.uniform4f(R.uUnder,0,0,0,0),me&&He();let Je=me?Math.max(Math.hypot(me.left-t.x,me.top-t.y),Math.hypot(me.right-t.x,me.top-t.y),Math.hypot(me.left-t.x,me.bottom-t.y),Math.hypot(me.right-t.x,me.bottom-t.y)):0,tt=[(Je+24)/(B.end*q),(Je+24)/(B.end*q)+.3/B.end].map(A=>_(A,0,.98)),xt=A=>1-ut(_((A-tt[0])/Math.max(.001,tt[1]-tt[0])));if(M.uniform1f(R.uStops,Q?1:0),Q)for(let A=0;A<4;A++)M.uniform3f(R[`uC${A}`],...Ka(Q[A%Q.length]));let{a:ct,b:Ct,c:se,d:we}=c.palette;M.uniform3f(R.uPalA,ct[0],ct[1],ct[2]),M.uniform3f(R.uPalB,Ct[0],Ct[1],Ct[2]),M.uniform3f(R.uPalC,se[0],se[1],se[2]),M.uniform3f(R.uPalD,we[0],we[1],we[2]),M.clearColor(0,0,0,0),M.clear(M.COLOR_BUFFER_BIT),document.body.appendChild(S);let Ne=c.hold>=c.strike,Ge="waiting",_e=performance.now(),pt=0,Qe=0,ht=0,ot=1,nt=1,ze={gather:ge,haze:U,progress:0,strength:0},at=null,Ie=[],vt=new Set,dt=()=>{at?.skipTransition(),re?.end(),re=null},Xe=A=>{dt(),A instanceof PointerEvent&&A.isPrimary&&A.button===0&&ja(A)},At=()=>{at=null;for(let A of Ie)A.cancel();Ie=[];for(let A of Pn)removeEventListener(A,Xe,!0);p.removeAttribute("data-sweep"),$a(vt),e?.removeAttribute("data-sweep-kept"),Ge==="run"&&dt()},yt=()=>{ht=performance.now(),ot=ze.strength,nt=ze.gather,Ge="run"},Mt=()=>{Ge="turn",re?.still(),Fn(vt),p.setAttribute("data-sweep",""),me&&e?.setAttribute("data-sweep-kept","");let A=Promise.resolve(),V=!1,Y=document.startViewTransition(async()=>{A=Promise.resolve().then(u),V=!await Promise.race([A.then(()=>!0,()=>!0),qt(Ha).then(()=>!1)]),V||Fn(vt)});at=Y,Y.finished.catch(()=>{}).then(At),Y.ready.then(()=>{if(V){Y.skipTransition(),A.catch(()=>{}).then(()=>{dt(),requestAnimationFrame(yt)});return}let ae=($,Z=0,Ee=0)=>{try{let je=p.animate({clipPath:[x(0,Z,Ee),x(1,Z,Ee)]},{duration:1e3,fill:"both",easing:"linear",pseudoElement:$});je.pause(),Ie.push(je)}catch{}},ve=($,Z=0,Ee=0)=>{if(!fe)return!1;try{let je=$t=>{let sn=(B.start+(B.end-B.start)*$t)*ne-fe.crest,ln=xe?ne-sn-fe.length:sn;return oe?`${(ln-Z).toFixed(1)}px ${-Ee}px`:`${-Z}px ${(ln-Ee).toFixed(1)}px`},Lt=oe?`${fe.length}px ${q}px`:`${N}px ${fe.length}px`,Pt=`url("${fe.url}")`,on=p.animate({maskImage:[Pt,Pt],maskSize:[Lt,Lt],maskRepeat:["no-repeat","no-repeat"],maskPosition:[je(0),je(1)]},{duration:1e3,fill:"both",easing:"linear",pseudoElement:$});return on.pause(),Ie.push(on),!0}catch{return!1}},pe=($,Z=0,Ee=0)=>{ve($,Z,Ee)||ae($,Z,Ee)};pe("::view-transition-old(root)");let te=re?.canvas.getBoundingClientRect();if(te&&pe("::view-transition-new(sweep-lean)",te.left,te.top),me)try{let $=p.animate({opacity:[1,1,0,0],offset:[0,tt[0],tt[1],1]},{duration:1e3,fill:"both",easing:"linear",pseudoElement:"::view-transition-old(sweep-keep)"});$.pause(),Ie.push($)}catch{}for(let $ of Pn)addEventListener($,Xe,{capture:!0,passive:!0});yt()},()=>A.catch(()=>{}).then(()=>{dt(),yt()}))},_t=()=>{re?.end(),re=null,J.end(),at?.skipTransition(),S.remove(),kt=!1,O&&(O.inert=!1,F?.isConnected&&document.activeElement===document.body&&F.focus({preventScroll:!0}))};return Promise.all([d,qt(c.gather)]).then(ce).then(()=>{pt=performance.now(),Qe=ze.gather,Ge="snap"},_t),T.drive(()=>{if(!kt)return!1;let A=performance.now(),{gather:V,haze:Y,progress:ae,strength:ve}=ze,pe={along:0,ring:0};if(Ge==="waiting"||Ge==="snap"){let te=_((A-_e)/(c.gather+c.beat));if(V=ge+Math.max(0,c.hold-ge)*ut(te)*te,Y=Ne?Math.max(U,Math.min(1,V)):U,ve=(Ne?1:.55)*ut(te),ae=c.peek*ut(te),Ge==="snap"){let $=Math.max(c.strike,Qe),Z=$>0?c.snap*(1-Qe/$):0,Ee=Z>0?_((A-pt)/Z):1;V=Qe+($-Qe)*Ya(Ee),Y=U+(1-U)*ut(Ee),ve=Math.max(ve,ut(Ee)),Ee>=1&&Mt()}}else if(Ge==="run"){let te=A-ht,$=_(te/c.run),Z=Math.max(0,1-te/c.release)**2;V=nt*Z,Y=Math.min(1,nt)*Z;let Ee=c.rippleRun>0?_(te/c.rippleRun):1;pe={along:We.peek+(1-We.peek)*(1-(1-Ee)**2.4),ring:c.ripple*(1-Ee)**1.2*ut(_(te/c.ramp))},ae=c.peek+(1-c.peek)*(1-(1-$)**2.4),ve=(W?1-ut(_(($-.7)/.3)):(1-$)**1.2)*(ot+(1-ot)*ut(_(te/c.ramp)));for(let je of Ie)je.currentTime=_(ae)*1e3;if(at&&ae>=De&&dt(),$>=1)return _t(),!1}return ze={gather:V,haze:Y,progress:ae,strength:ve},re?.lean(V,Y),J.to(V),re?.ripple(pe.along,pe.ring),M.uniform1f(R.uTime,(A-D.born)/1e3),M.uniform1f(R.uProgress,ae),M.uniform1f(R.uAlpha,_(ve*c.alpha,0,1.5)),M.uniform1f(R.uUnderA,Ge==="run"?xt(ae):1),M.uniform1f(R.uDusk,_(c.dusk)*_(V)),me&&He(),M.clear(M.COLOR_BUFFER_BIT),M.drawArrays(M.TRIANGLE_STRIP,0,4),!0}),!0}function Bn(t,e=Ln.from){let n=t.getBoundingClientRect(),o=e==="center"&&t.matches('[role="slider"]'),r={x:o?n.right-n.height/2:n.left+n.width/2,y:n.top+n.height/2},s=0;for(let w of document.querySelectorAll("[data-sweep-above]"))s=Math.max(s,w.getBoundingClientRect().bottom);let d=s<r.y?s:0,u=e==="top"?{x:r.x,y:d}:e==="bottom"?{x:r.x,y:innerHeight}:e==="left"?{x:0,y:r.y}:e==="right"?{x:innerWidth,y:r.y}:r,l=e==="center"&&s<r.y?(r.y-s)/We.reach:1/0,c=o&&t.querySelector('[data-glass-slide="disc"]')||t;return{at:u,keep:t.closest("[data-sweep-keep]")??t,under:c,span:Math.min(innerWidth,innerHeight,l),above:d,from:e}}function er(t,e=Ln.from){if(typeof window>"u")return()=>{};let n=0,o=0,r=!1,s=[()=>{if(!t?.isConnected)return;let{at:l,keep:c,span:w,above:f}=Bn(t,e);La(l,{span:w??Math.min(innerWidth,innerHeight),keep:c,above:f,skip:c&&(y=>y===c)})},()=>{Ln.look==="wave"&&Va()?null:Xa()}],d=()=>{if(r)return;let l=!kt&&!jn&&Za()&&Rt()?s.shift():void 0;if(l){try{l()}catch{}s.length&&u()}},u=()=>{typeof requestIdleCallback=="function"?o=requestIdleCallback(d,{timeout:2e3}):n=window.setTimeout(d,120)};return u(),()=>{r=!0,window.clearTimeout(n),o&&typeof cancelIdleCallback=="function"&&cancelIdleCallback(o)}}function Qn(){if(!(typeof document>"u")&&!document.getElementById("leibox-glass-css")){let t=document.createElement("style");t.id="leibox-glass-css",t.textContent=ba+`
`+Zn,document.head.appendChild(t)}}function oo(t,e){Qn();try{let n=t?Bn(t):{},o=Jn({...n,change:e});return o||e(),o}catch{return e(),!1}}typeof window<"u"&&(document.readyState==="loading"?document.addEventListener("DOMContentLoaded",Qn):Qn(),window.LeiBoxGlass={getGlassEngine:Rt,sweepPage:Jn,sweepFrom:Bn,warmSweep:er,triggerSweep:oo});})();
