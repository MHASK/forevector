import { BUCKETS, TILE } from '#gpu-renderer/layout'

// The WebGL2 twin of `wgsl.ts`, the same math. Instances come in as four integer attributes per
// instance, tables as RGBA32F textures read with texelFetch, TABLE_W texels a row.

export const TABLE_W = 2048

const COMMON = `
const uint NB = ${BUCKETS}u;
vec4 fetch(sampler2D t, uint i) { return texelFetch(t, ivec2(int(i % ${TABLE_W}u), int(i / ${TABLE_W}u)), 0); }
`

export const UBER_VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
layout(location=0) in uvec4 a0; layout(location=1) in uvec4 a1; layout(location=2) in uvec4 a2; layout(location=3) in uvec4 a3;
uniform vec4 uView; // scale, panX, panY, glyphMin
uniform vec4 uSize; // width, height, offscreen, gamma
uniform sampler2D tGroups, tClips, tMasks, tImages, tIslands;
out vec2 vLocal;
flat out vec2 vSize;
flat out vec4 vFill, vStroke, vRadii, vWeights, vParams, vClipRect, vClipRadii, vClipOuter, vUvr;
flat out uvec4 vKind;
${COMMON}
uint bucketOf(float px) {
  if (px < 48.5) return uint(clamp(round(px) - 1.0, 0.0, 47.0));
  return min(NB - 1u, 47u + max(1u, uint(round(log2(px / 48.0) * 8.0))));
}
vec4 unpackColor(uint c) {
  vec4 v = vec4(float(c & 255u), float((c >> 8u) & 255u), float((c >> 16u) & 255u), float(c >> 24u)) / 255.0;
  return vec4(v.rgb * v.a, v.a);
}
vec4 clipDevice(uint i) {
  vec4 cr = fetch(tClips, i * 3u);
  uint cg = uint(fetch(tClips, i * 3u + 1u).x);
  vec4 n0 = fetch(tGroups, cg * 2u), n1 = fetch(tGroups, cg * 2u + 1u);
  vec2 pan = uView.yz;
  vec2 p0 = vec2(n0.x * cr.x + n0.y * cr.y + n1.x, n0.z * cr.x + n0.w * cr.y + n1.y) * uView.x + pan;
  vec2 p1 = vec2(n0.x * cr.z + n0.y * cr.w + n1.x, n0.z * cr.z + n0.w * cr.w + n1.y) * uView.x + pan;
  return vec4(min(p0, p1), max(p0, p1));
}
void cull() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
void main() {
  float x = uintBitsToFloat(a0.x), y = uintBitsToFloat(a0.y), w = uintBitsToFloat(a0.z), h = uintBitsToFloat(a0.w);
  vec4 radii = vec4(unpackHalf2x16(a1.x), unpackHalf2x16(a1.y));
  uint kind = a1.z & 15u, align = (a1.z >> 4u) & 3u, flags = a1.z >> 8u, g = a1.w;
  vec4 fill = unpackColor(a2.x), stroke = unpackColor(a2.y);
  uint clipIdx = a2.z;
  vec4 weights = vec4(unpackHalf2x16(a2.w), unpackHalf2x16(a3.w));
  uint key = a3.x; float extra = uintBitsToFloat(a3.y);
  vec4 m0 = fetch(tGroups, g * 2u), m1 = fetch(tGroups, g * 2u + 1u);
  float S = uView.x; vec2 pan = uView.yz;
  float unit = sqrt(abs(m0.x * m0.w - m0.y * m0.z)) * S;
  int vi = gl_VertexID;
  vec2 corner = vec2(vi == 1 || vi == 3 || vi == 4 ? 1.0 : 0.0, vi == 2 || vi == 4 || vi == 5 ? 1.0 : 0.0);
  float share = align == 1u ? 0.5 : align == 2u ? 1.0 : 0.0;
  vKind = uvec4(kind, 0u, flags, 0u);
  vFill = fill; vStroke = stroke; vSize = vec2(w, h);
  vRadii = radii; vWeights = weights;
  vParams = vec4(share, unit, 0.0, 0.0);
  vUvr = vec4(0.0);
  vClipRect = vec4(-1e9, -1e9, 1e9, 1e9);
  vClipRadii = vec4(0.0);
  vClipOuter = vec4(-1e9, -1e9, 1e9, 1e9);
  if (clipIdx != 0u) {
    vClipRect = clipDevice(clipIdx);
    vec4 c1 = fetch(tClips, clipIdx * 3u + 1u);
    vec4 n0 = fetch(tGroups, uint(c1.x) * 2u);
    vClipRadii = fetch(tClips, clipIdx * 3u + 2u) * sqrt(abs(n0.x * n0.w - n0.y * n0.z)) * S;
    uint p = uint(c1.y);
    for (int k = 0; k < 8; k++) {
      if (p == 0u) break;
      vec4 r = clipDevice(p);
      vClipOuter = vec4(max(vClipOuter.xy, r.xy), min(vClipOuter.zw, r.zw));
      p = uint(fetch(tClips, p * 3u + 1u).y);
    }
  }
  vec2 dev;
  if (kind == 5u) {
    float px = w * unit;
    if (px < uView.w || px < 0.5) { cull(); return; }
    uint slot = key * NB + bucketOf(px);
    vec4 e0 = fetch(tMasks, slot * 2u), e1 = fetch(tMasks, slot * 2u + 1u);
    uint code = uint(e1.w);
    if (code == 0u) { cull(); return; }
    float slotW = float(code / 4096u); uint rem = code % 4096u; uint variants = rem / 64u; uint page = rem % 64u - 1u;
    float q = px / e1.z;
    vec2 origin = vec2(m0.x * x + m0.y * y + m1.x, m0.z * x + m0.w * y + m1.y) * S + pan;
    float variant = 0.0;
    if (variants > 1u && abs(q - 1.0) < 0.02) {
      float fx = origin.x - floor(origin.x);
      variant = floor(fx * float(variants) + 0.5);
      origin = vec2(floor(origin.x), round(origin.y));
      if (variant >= float(variants)) { variant = 0.0; origin.x += 1.0; }
    }
    vLocal = vec2(e0.x + variant * slotW, e0.y) + corner * e0.zw;
    dev = origin + (e1.xy + corner * e0.zw) * q;
    vKind = uvec4(kind, page, flags, 0u);
  } else {
    float outset = 1.0 / max(unit, 1e-6);
    if (kind == 6u) {
      if (extra * unit >= uView.w) { cull(); return; }
      vFill = fill * 0.4;
    }
    if (kind == 1u || kind == 2u) outset += max(max(weights.x, weights.y), max(weights.z, weights.w)) * share;
    vec2 lp = vec2(-outset) + corner * (vec2(w, h) + vec2(2.0 * outset));
    vLocal = lp;
    vec2 wp = vec2(m0.x * (x + lp.x) + m0.y * (y + lp.y) + m1.x, m0.z * (x + lp.x) + m0.w * (y + lp.y) + m1.y);
    dev = wp * S + pan;
    if (kind == 3u) {
      vec4 ie = fetch(tImages, key * 3u), ie1 = fetch(tImages, key * 3u + 1u), ie2 = fetch(tImages, key * 3u + 2u);
      float na = w / max(h, 1e-6), ia = ie2.z;
      float drawnW = ((flags & 1u) != 0u && ia < na) ? h * ia : w;
      bool wantFull = ie2.y > 0.0 && drawnW * unit > ie.z * 1.25;
      vec4 r = wantFull ? ie1 : ie;
      float page = wantFull ? ie2.y : ie2.x;
      if (page <= 0.0) { cull(); return; }
      if ((flags & 1u) != 0u) {
        vec4 fit;
        if (ia > na) { float ch = w / ia; fit = vec4(0.0, (h - ch) * 0.5, w, (h + ch) * 0.5); }
        else { float cw = h * ia; fit = vec4((w - cw) * 0.5, 0.0, (w + cw) * 0.5, h); }
        vWeights = fit;
        vUvr = r;
      } else {
        vec4 crop = ia > na ? vec4(0.5 - na / ia * 0.5, 0.0, na / ia, 1.0) : vec4(0.0, 0.5 - ia / na * 0.5, 1.0, ia / na);
        vUvr = vec4(r.x + crop.x * r.z, r.y + crop.y * r.w, crop.z * r.z, crop.w * r.w);
      }
      vKind = uvec4(kind, uint(page) - 1u, flags, wantFull ? 1u : 0u);
    } else if (kind == 7u) {
      vec4 ir = fetch(tIslands, key * 2u), ip = fetch(tIslands, key * 2u + 1u);
      if (ip.x <= 0.0) { cull(); return; }
      vUvr = ir;
      vKind = uvec4(kind, uint(ip.x) - 1u, flags, 0u);
    }
  }
  gl_Position = vec4(dev.x / uSize.x * 2.0 - 1.0, 1.0 - dev.y / uSize.y * 2.0, 0.0, 1.0);
  // Offscreen targets: GL's origin is bottom-left, so they are drawn upside down to read top down.
  if (uSize.z > 0.5) gl_Position.y = -gl_Position.y;
}`

export const UBER_FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
in vec2 vLocal;
flat in vec2 vSize;
flat in vec4 vFill, vStroke, vRadii, vWeights, vParams, vClipRect, vClipRadii, vClipOuter, vUvr;
flat in uvec4 vKind;
uniform sampler2DArray tMaskTex, tThumb, tFull, tIslandTex;
uniform vec4 uSize;
out vec4 o;
float sdEllipse(vec2 p, vec2 ab) { float k0 = length(p / ab); float k1 = length(p / (ab * ab)); return k0 * (k0 - 1.0) / max(k1, 1e-6); }
float sdRRect(vec2 p, vec2 halfSize, float rx, float ry) {
  vec2 q = abs(p) - halfSize + vec2(rx, ry);
  if (q.x > 0.0 && q.y > 0.0 && rx > 0.0 && ry > 0.0) return sdEllipse(q, vec2(rx, ry));
  vec2 e = q - vec2(rx, ry);
  return min(max(e.x, e.y), 0.0) + length(max(e, vec2(0.0)));
}
float cornerOf(vec2 p, vec4 r) { return p.y < 0.0 ? (p.x > 0.0 ? r.y : r.x) : (p.x > 0.0 ? r.z : r.w); }
float boxCoverage(vec2 local, vec2 lo, vec2 hi, vec4 rx, vec4 ry, float unit) {
  if (hi.x <= lo.x || hi.y <= lo.y) return 0.0;
  vec2 halfSize = (hi - lo) * 0.5;
  vec2 p = local - lo - halfSize;
  return clamp(0.5 - sdRRect(p, halfSize, cornerOf(p, rx), cornerOf(p, ry)) * unit, 0.0, 1.0);
}
vec4 sampleArray(sampler2DArray t, vec2 texel, uint page) {
  return textureLod(t, vec3(texel / vec2(textureSize(t, 0).xy), float(page)), 0.0);
}
void main() {
  uint kind = vKind.x;
  vec2 dp = vec2(gl_FragCoord.x, uSize.z > 0.5 ? gl_FragCoord.y : uSize.y - gl_FragCoord.y);
  vec4 outer = vClipOuter;
  float cc = clamp(min(min(dp.x - outer.x, dp.y - outer.y), min(outer.z - dp.x, outer.w - dp.y)) + 0.5, 0.0, 1.0);
  vec2 ch = (vClipRect.zw - vClipRect.xy) * 0.5;
  vec2 cp = dp - vClipRect.xy - ch;
  float cr = cornerOf(cp, vClipRadii);
  cc *= clamp(0.5 - sdRRect(cp, ch, cr, cr), 0.0, 1.0);
  if (kind == 5u) {
    float cov = sampleArray(tMaskTex, vLocal, vKind.y).r;
    if (uSize.w != 1.0) {
      float l = dot(vFill.rgb / max(vFill.a, 1e-4), vec3(0.2126, 0.7152, 0.0722));
      cov = pow(cov, mix(uSize.w, 1.0 / uSize.w, l));
    }
    o = vFill * cov * cc; return;
  }
  vec2 size = vSize;
  float unit = vParams.y;
  if (kind == 7u) {
    vec2 uv = vUvr.xy + vLocal * (vUvr.zw / max(size, vec2(1e-6)));
    o = sampleArray(tIslandTex, uv, vKind.y) * vFill.a * cc; return;
  }
  vec2 halfSize = size * 0.5;
  vec2 p = vLocal - halfSize;
  float fillCov = kind == 2u
    ? clamp(0.5 - sdEllipse(p, max(halfSize, vec2(1e-4))) * unit, 0.0, 1.0)
    : boxCoverage(vLocal, vec2(0.0), size, vRadii, vRadii, unit);
  if (kind == 3u) {
    vec2 uv;
    float fitCov = 1.0;
    if ((vKind.z & 1u) != 0u) {
      vec4 f = vWeights;
      fitCov = clamp(min(min(vLocal.x - f.x, vLocal.y - f.y), min(f.z - vLocal.x, f.w - vLocal.y)) * unit + 0.5, 0.0, 1.0);
      uv = vUvr.xy + clamp((vLocal - f.xy) / max(f.zw - f.xy, vec2(1e-6)), vec2(0.0), vec2(1.0)) * vUvr.zw;
    } else {
      uv = vUvr.xy + clamp(vLocal / size, vec2(0.0), vec2(1.0)) * vUvr.zw;
    }
    vec4 t = vKind.w == 1u ? sampleArray(tFull, uv, vKind.y) : sampleArray(tThumb, uv, vKind.y);
    o = t * vFill.a * fillCov * fitCov * cc; return;
  }
  vec4 color = vFill * fillCov;
  vec4 wt = vWeights;
  if (vStroke.a > 0.0 && max(max(wt.x, wt.y), max(wt.z, wt.w)) > 0.0) {
    float s = vParams.x;
    float sc;
    if (kind == 2u) {
      float sw = wt.x;
      float outerD = sdEllipse(p, max(halfSize + vec2(sw * s), vec2(1e-4)));
      vec2 innerHalf = halfSize - vec2(sw * (1.0 - s));
      float innerCov = innerHalf.x > 0.0 && innerHalf.y > 0.0 ? clamp(0.5 - sdEllipse(p, innerHalf) * unit, 0.0, 1.0) : 0.0;
      sc = clamp(0.5 - outerD * unit, 0.0, 1.0) - innerCov;
    } else {
      vec4 out4 = wt * s;
      vec4 in4 = wt * (1.0 - s);
      vec2 lo = vec2(-out4.w, -out4.x);
      vec2 hi = size + vec2(out4.y, out4.z);
      vec4 r = vRadii;
      float gT = wt.x > 0.0 ? out4.x : 1e9, gR = wt.y > 0.0 ? out4.y : 1e9;
      float gB = wt.z > 0.0 ? out4.z : 1e9, gL = wt.w > 0.0 ? out4.w : 1e9;
      vec4 grown = vec4(min(gT, gL), min(gT, gR), min(gB, gR), min(gB, gL));
      grown = mix(grown, vec4(0.0), greaterThan(grown, vec4(1e8)));
      vec4 ro = mix(vec4(0.0), r + grown, greaterThan(r, vec4(0.0)));
      float outerCov = boxCoverage(vLocal, lo, hi, ro, ro, unit);
      vec2 ilo = vec2(in4.w, in4.x);
      vec2 ihi = size - vec2(in4.y, in4.z);
      vec4 rx = max(vec4(r.x - in4.w, r.y - in4.y, r.z - in4.y, r.w - in4.w), vec4(0.0));
      vec4 ry = max(vec4(r.x - in4.x, r.y - in4.x, r.z - in4.z, r.w - in4.z), vec4(0.0));
      sc = outerCov - boxCoverage(vLocal, ilo, ihi, rx, ry, unit);
    }
    sc = max(sc, 0.0);
    color = vStroke * sc + color * (1.0 - vStroke.a * sc);
  }
  o = color * cc;
}`

export const BLIT_VS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec4 uView; uniform vec4 uSize; uniform sampler2D tQuads;
out vec2 vUv; flat out float vPage;
void main() {
  int q = gl_InstanceID + int(uSize.w);
  vec4 r = texelFetch(tQuads, ivec2(q * 3, 0), 0);
  vec4 t = texelFetch(tQuads, ivec2(q * 3 + 1, 0), 0);
  vec4 e = texelFetch(tQuads, ivec2(q * 3 + 2, 0), 0);
  int vi = gl_VertexID;
  vec2 corner = vec2(vi == 1 || vi == 3 || vi == 4 ? 1.0 : 0.0, vi == 2 || vi == 4 || vi == 5 ? 1.0 : 0.0);
  vec2 dev = (r.xy + corner * (r.zw - r.xy)) * uView.x + uView.yz;
  gl_Position = vec4(dev.x / uSize.x * 2.0 - 1.0, 1.0 - dev.y / uSize.y * 2.0, 0.0, 1.0);
  vUv = (t.xy + corner * t.zw) / ${TILE}.0;
  vPage = e.x;
}`

export const BLIT_FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 vUv; flat in float vPage; uniform sampler2DArray tCache; out vec4 o;
void main() { o = textureLod(tCache, vec3(vUv, vPage), 0.0); }`
