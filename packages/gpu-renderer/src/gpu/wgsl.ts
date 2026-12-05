import { BUCKETS, TILE } from '#gpu-renderer/layout'

// One uber shader for every instance kind, so any range of a chunk draws in painter order with
// one instanced draw. The GLSL version in `glsl.ts` does the same math.

export const UBER_WGSL = /* wgsl */ `
const NB: u32 = ${BUCKETS}u;
struct View { scale: f32, panX: f32, panY: f32, glyphMin: f32, width: f32, height: f32, flags: f32, gamma: f32 };
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> inst: array<vec4u>;
@group(0) @binding(2) var<storage, read> groups: array<vec4f>;
@group(0) @binding(3) var<storage, read> clips: array<vec4f>;
@group(0) @binding(4) var<storage, read> masks: array<vec4f>;
@group(0) @binding(5) var<storage, read> images: array<vec4f>;
@group(0) @binding(6) var<storage, read> islands: array<vec4f>;
@group(0) @binding(7) var maskTex: texture_2d_array<f32>;
@group(0) @binding(8) var thumbTex: texture_2d_array<f32>;
@group(0) @binding(9) var fullTex: texture_2d_array<f32>;
@group(0) @binding(10) var islandTex: texture_2d_array<f32>;
@group(0) @binding(11) var samp: sampler;

fn bucketOf(px: f32) -> u32 {
  if (px < 48.5) { return u32(clamp(round(px) - 1.0, 0.0, 47.0)); }
  return min(NB - 1u, 47u + max(1u, u32(round(log2(px / 48.0) * 8.0))));
}
fn unpackColor(c: u32) -> vec4f {
  let v = vec4f(f32(c & 255u), f32((c >> 8u) & 255u), f32((c >> 16u) & 255u), f32(c >> 24u)) / 255.0;
  return vec4f(v.rgb * v.a, v.a);
}
fn clipDevice(i: u32) -> vec4f {
  let cr = clips[i * 3u];
  let cg = u32(clips[i * 3u + 1u].x);
  let n0 = groups[cg * 2u]; let n1 = groups[cg * 2u + 1u];
  let pan = vec2f(view.panX, view.panY);
  let p0 = vec2f(n0.x * cr.x + n0.y * cr.y + n1.x, n0.z * cr.x + n0.w * cr.y + n1.y) * view.scale + pan;
  let p1 = vec2f(n0.x * cr.z + n0.y * cr.w + n1.x, n0.z * cr.z + n0.w * cr.w + n1.y) * view.scale + pan;
  return vec4f(min(p0, p1), max(p0, p1));
}

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) size: vec2f,
  @location(2) @interpolate(flat) fill: vec4f,
  @location(3) @interpolate(flat) stroke: vec4f,
  @location(4) @interpolate(flat) radii: vec4f,
  @location(5) @interpolate(flat) weights: vec4f,
  @location(6) @interpolate(flat) params: vec4f,
  @location(7) @interpolate(flat) clipRect: vec4f,
  @location(8) @interpolate(flat) clipRadii: vec4f,
  @location(9) @interpolate(flat) clipOuter: vec4f,
  @location(10) @interpolate(flat) kind: vec4u,
  @location(11) @interpolate(flat) uvr: vec4f,
};

fn culled() -> VOut {
  var o: VOut;
  o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  return o;
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var o: VOut;
  let a = inst[ii * 4u]; let b = inst[ii * 4u + 1u]; let c = inst[ii * 4u + 2u]; let d = inst[ii * 4u + 3u];
  let x = bitcast<f32>(a.x); let y = bitcast<f32>(a.y); let w = bitcast<f32>(a.z); let h = bitcast<f32>(a.w);
  let radii = vec4f(unpack2x16float(b.x), unpack2x16float(b.y));
  let kind = b.z & 15u; let align = (b.z >> 4u) & 3u; let flags = b.z >> 8u; let g = b.w;
  let fill = unpackColor(c.x); let stroke = unpackColor(c.y); let clipIdx = c.z;
  let weights = vec4f(unpack2x16float(c.w), unpack2x16float(d.w));
  let key = d.x; let extra = bitcast<f32>(d.y);
  let m0 = groups[g * 2u]; let m1 = groups[g * 2u + 1u];
  let S = view.scale;
  let pan = vec2f(view.panX, view.panY);
  let unit = sqrt(abs(m0.x * m0.w - m0.y * m0.z)) * S;
  var corners = array<vec2f, 6>(vec2f(0., 0.), vec2f(1., 0.), vec2f(0., 1.), vec2f(1., 0.), vec2f(1., 1.), vec2f(0., 1.));
  let corner = corners[vi];
  var share = 0.0;
  if (align == 1u) { share = 0.5; } else if (align == 2u) { share = 1.0; }
  o.kind = vec4u(kind, 0u, flags, 0u);
  o.fill = fill; o.stroke = stroke; o.size = vec2f(w, h);
  o.radii = radii; o.weights = weights;
  o.params = vec4f(share, unit, 0.0, 0.0);
  o.uvr = vec4f(0.0);
  o.clipRect = vec4f(-1e9, -1e9, 1e9, 1e9);
  o.clipRadii = vec4f(0.0);
  o.clipOuter = vec4f(-1e9, -1e9, 1e9, 1e9);
  if (clipIdx != 0u) {
    o.clipRect = clipDevice(clipIdx);
    let c1 = clips[clipIdx * 3u + 1u];
    let n0 = groups[u32(c1.x) * 2u];
    o.clipRadii = clips[clipIdx * 3u + 2u] * sqrt(abs(n0.x * n0.w - n0.y * n0.z)) * S;
    var p = u32(c1.y);
    for (var k = 0u; k < 8u; k++) {
      if (p == 0u) { break; }
      let r = clipDevice(p);
      o.clipOuter = vec4f(max(o.clipOuter.xy, r.xy), min(o.clipOuter.zw, r.zw));
      p = u32(clips[p * 3u + 1u].y);
    }
  }
  var dev: vec2f;
  if (kind == 5u) {
    // A glyph: x, y its baseline origin, w its size.
    let px = w * unit;
    if (px < view.glyphMin || px < 0.5) { return culled(); }
    let slot = key * NB + bucketOf(px);
    let e0 = masks[slot * 2u]; let e1 = masks[slot * 2u + 1u];
    let code = u32(e1.w);
    if (code == 0u) { return culled(); }
    let slotW = f32(code / 4096u); let rem = code % 4096u; let variants = rem / 64u; let page = rem % 64u - 1u;
    let q = px / e1.z;
    var origin = vec2f(m0.x * x + m0.y * y + m1.x, m0.z * x + m0.w * y + m1.y) * S + pan;
    var variant = 0.0;
    if (variants > 1u && abs(q - 1.0) < 0.02) {
      // Subpixel x in 4 variants on a whole-pixel baseline, as Skia draws small text.
      let fx = origin.x - floor(origin.x);
      variant = floor(fx * f32(variants) + 0.5);
      origin = vec2f(floor(origin.x), round(origin.y));
      if (variant >= f32(variants)) { variant = 0.0; origin.x = origin.x + 1.0; }
    }
    o.local = vec2f(e0.x + variant * slotW, e0.y) + corner * vec2f(e0.z, e0.w);
    dev = origin + (vec2f(e1.x, e1.y) + corner * vec2f(e0.z, e0.w)) * q;
    o.kind = vec4u(kind, page, flags, 0u);
  } else {
    var outset = 1.0 / max(unit, 1e-6);
    if (kind == 6u) {
      // A greek bar, only while its text is too small for glyphs.
      if (extra * unit >= view.glyphMin) { return culled(); }
      o.fill = fill * 0.4;
    }
    if (kind == 1u || kind == 2u) {
      outset = outset + max(max(weights.x, weights.y), max(weights.z, weights.w)) * share;
    }
    let lp = vec2f(-outset) + corner * (vec2f(w, h) + vec2f(2.0 * outset));
    o.local = lp;
    let wp = vec2f(m0.x * (x + lp.x) + m0.y * (y + lp.y) + m1.x, m0.z * (x + lp.x) + m0.w * (y + lp.y) + m1.y);
    dev = wp * S + pan;
    if (kind == 3u) {
      let ie = images[key * 3u]; let ie1 = images[key * 3u + 1u]; let ie2 = images[key * 3u + 2u];
      let na = w / max(h, 1e-6); let ia = ie2.z;
      var drawnW = w;
      if ((flags & 1u) != 0u && ia < na) { drawnW = h * ia; }
      // The full copy when it is resident and drawn larger than the thumbnail.
      let wantFull = ie2.y > 0.0 && drawnW * unit > ie.z * 1.25;
      let r = select(ie, ie1, wantFull);
      let page = select(ie2.x, ie2.y, wantFull);
      if (page <= 0.0) { return culled(); }
      if ((flags & 1u) != 0u) {
        // Fit: the whole image, centred, letterboxed in the layer's box.
        var fit = vec4f(0.0, 0.0, w, h);
        if (ia > na) { let ch = w / ia; fit = vec4f(0.0, (h - ch) * 0.5, w, (h + ch) * 0.5); }
        else { let cw = h * ia; fit = vec4f((w - cw) * 0.5, 0.0, (w + cw) * 0.5, h); }
        o.weights = fit;
        o.uvr = r;
      } else {
        // Fill: covers the box, centred, cropping the rest.
        var crop = vec4f(0.0, 0.0, 1.0, 1.0);
        if (ia > na) { let s = na / ia; crop = vec4f(0.5 - s * 0.5, 0.0, s, 1.0); }
        else { let s = ia / na; crop = vec4f(0.0, 0.5 - s * 0.5, 1.0, s); }
        o.uvr = vec4f(r.x + crop.x * r.z, r.y + crop.y * r.w, crop.z * r.z, crop.w * r.w);
      }
      o.kind = vec4u(kind, u32(page) - 1u, flags, select(0u, 1u, wantFull));
    } else if (kind == 7u) {
      let ir = islands[key * 2u]; let ip = islands[key * 2u + 1u];
      if (ip.x <= 0.0) { return culled(); }
      o.uvr = ir;
      o.kind = vec4u(kind, u32(ip.x) - 1u, flags, 0u);
    }
  }
  o.pos = vec4f(dev.x / view.width * 2.0 - 1.0, 1.0 - dev.y / view.height * 2.0, 0.0, 1.0);
  return o;
}

fn sdEllipse(p: vec2f, ab: vec2f) -> f32 {
  // The gradient-normalised implicit, good to about a pixel at AA scale.
  let k0 = length(p / ab); let k1 = length(p / (ab * ab));
  return k0 * (k0 - 1.0) / max(k1, 1e-6);
}
/** A box's signed distance with the corner in p's quadrant rounded by an rx × ry ellipse. */
fn sdRRect(p: vec2f, half: vec2f, rx: f32, ry: f32) -> f32 {
  let q = abs(p) - half + vec2f(rx, ry);
  if (q.x > 0.0 && q.y > 0.0 && rx > 0.0 && ry > 0.0) { return sdEllipse(q, vec2f(rx, ry)); }
  let e = q - vec2f(rx, ry);
  return min(max(e.x, e.y), 0.0) + length(max(e, vec2f(0.0)));
}
/** Radii tl, tr, br, bl: the one for p's quadrant (y down). */
fn cornerOf(p: vec2f, r: vec4f) -> f32 {
  if (p.y < 0.0) { return select(r.x, r.y, p.x > 0.0); }
  return select(r.w, r.z, p.x > 0.0);
}
/** Coverage of the box lo..hi with corners rx × ry, in units of 1/unit device pixels. */
fn boxCoverage(local: vec2f, lo: vec2f, hi: vec2f, rx: vec4f, ry: vec4f, unit: f32) -> f32 {
  if (hi.x <= lo.x || hi.y <= lo.y) { return 0.0; }
  let half = (hi - lo) * 0.5;
  let p = local - lo - half;
  let d = sdRRect(p, half, cornerOf(p, rx), cornerOf(p, ry));
  return clamp(0.5 - d * unit, 0.0, 1.0);
}

@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let kind = i.kind.x;
  let dp = i.pos.xy;
  let outer = i.clipOuter;
  var cc = clamp(min(min(dp.x - outer.x, dp.y - outer.y), min(outer.z - dp.x, outer.w - dp.y)) + 0.5, 0.0, 1.0);
  let ch = (i.clipRect.zw - i.clipRect.xy) * 0.5;
  let cp = dp - i.clipRect.xy - ch;
  let cr = cornerOf(cp, i.clipRadii);
  cc = cc * clamp(0.5 - sdRRect(cp, ch, cr, cr), 0.0, 1.0);
  if (kind == 5u) {
    let dims = vec2f(textureDimensions(maskTex));
    var cov = textureSampleLevel(maskTex, samp, i.local / dims, i32(i.kind.y), 0.0).r;
    if (view.gamma != 1.0) {
      // Text contrast as Skia's mask gamma gives it: dark text thinner, light text bolder.
      let l = dot(i.fill.rgb / max(i.fill.a, 1e-4), vec3f(0.2126, 0.7152, 0.0722));
      cov = pow(cov, mix(view.gamma, 1.0 / view.gamma, l));
    }
    return i.fill * cov * cc;
  }
  let size = i.size;
  let unit = i.params.y;
  if (kind == 7u) {
    let dims = vec2f(textureDimensions(islandTex));
    let uv = i.uvr.xy + i.local * (i.uvr.zw / max(size, vec2f(1e-6)));
    return textureSampleLevel(islandTex, samp, uv / dims, i32(i.kind.y), 0.0) * i.fill.a * cc;
  }
  let half = size * 0.5;
  let p = i.local - half;
  var fillCov: f32;
  if (kind == 2u) {
    fillCov = clamp(0.5 - sdEllipse(p, max(half, vec2f(1e-4))) * unit, 0.0, 1.0);
  } else {
    fillCov = boxCoverage(i.local, vec2f(0.0), size, i.radii, i.radii, unit);
  }
  var color: vec4f;
  if (kind == 3u) {
    var uv: vec2f;
    var fitCov = 1.0;
    if ((i.kind.z & 1u) != 0u) {
      let f = i.weights;
      fitCov = clamp(min(min(i.local.x - f.x, i.local.y - f.y), min(f.z - i.local.x, f.w - i.local.y)) * unit + 0.5, 0.0, 1.0);
      uv = i.uvr.xy + clamp((i.local - f.xy) / max(f.zw - f.xy, vec2f(1e-6)), vec2f(0.0), vec2f(1.0)) * i.uvr.zw;
    } else {
      uv = i.uvr.xy + clamp(i.local / size, vec2f(0.0), vec2f(1.0)) * i.uvr.zw;
    }
    var t: vec4f;
    if (i.kind.w == 1u) { t = textureSampleLevel(fullTex, samp, uv / vec2f(textureDimensions(fullTex)), i32(i.kind.y), 0.0); }
    else { t = textureSampleLevel(thumbTex, samp, uv / vec2f(textureDimensions(thumbTex)), i32(i.kind.y), 0.0); }
    return t * i.fill.a * fillCov * fitCov * cc;
  }
  color = i.fill * fillCov;
  let wt = i.weights;
  if (i.stroke.a > 0.0 && max(max(wt.x, wt.y), max(wt.z, wt.w)) > 0.0) {
    let s = i.params.x;
    var sc: f32;
    if (kind == 2u) {
      let sw = wt.x;
      let outerD = sdEllipse(p, max(half + vec2f(sw * s), vec2f(1e-4)));
      let innerHalf = half - vec2f(sw * (1.0 - s));
      var innerCov = 0.0;
      if (innerHalf.x > 0.0 && innerHalf.y > 0.0) { innerCov = clamp(0.5 - sdEllipse(p, innerHalf) * unit, 0.0, 1.0); }
      sc = clamp(0.5 - outerD * unit, 0.0, 1.0) - innerCov;
    } else {
      // A ring of four side weights, as Figma strokes one: inner corners shrink by each side's
      // own width, outer corners grow by the narrower stroked side.
      let out4 = wt * s;
      let in4 = wt * (1.0 - s);
      let lo = vec2f(-out4.w, -out4.x);
      let hi = size + vec2f(out4.y, out4.z);
      let r = i.radii;
      let grownT = select(1e9, out4.x, wt.x > 0.0); let grownR = select(1e9, out4.y, wt.y > 0.0);
      let grownB = select(1e9, out4.z, wt.z > 0.0); let grownL = select(1e9, out4.w, wt.w > 0.0);
      let gTL = min(grownT, grownL); let gTR = min(grownT, grownR);
      let gBR = min(grownB, grownR); let gBL = min(grownB, grownL);
      let ro = vec4f(
        select(0.0, r.x + select(gTL, 0.0, gTL > 1e8), r.x > 0.0),
        select(0.0, r.y + select(gTR, 0.0, gTR > 1e8), r.y > 0.0),
        select(0.0, r.z + select(gBR, 0.0, gBR > 1e8), r.z > 0.0),
        select(0.0, r.w + select(gBL, 0.0, gBL > 1e8), r.w > 0.0));
      let outerCov = boxCoverage(i.local, lo, hi, ro, ro, unit);
      let ilo = vec2f(in4.w, in4.x);
      let ihi = size - vec2f(in4.y, in4.z);
      let rx = max(vec4f(r.x - in4.w, r.y - in4.y, r.z - in4.y, r.w - in4.w), vec4f(0.0));
      let ry = max(vec4f(r.x - in4.x, r.y - in4.x, r.z - in4.z, r.w - in4.z), vec4f(0.0));
      sc = outerCov - boxCoverage(i.local, ilo, ihi, rx, ry, unit);
    }
    sc = max(sc, 0.0);
    color = i.stroke * sc + color * (1.0 - i.stroke.a * sc);
  }
  return color * cc;
}
`

/** Textured quads: cached tiles and frozen frames, sampling the cache pages. */
export const BLIT_WGSL = /* wgsl */ `
struct View { scale: f32, panX: f32, panY: f32, glyphMin: f32, width: f32, height: f32, flags: f32, gamma: f32 };
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> quads: array<vec4f>;
@group(0) @binding(2) var cacheTex: texture_2d_array<f32>;
@group(0) @binding(3) var samp: sampler;
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) page: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var o: VOut;
  let r = quads[ii * 3u]; let t = quads[ii * 3u + 1u]; let e = quads[ii * 3u + 2u];
  var corners = array<vec2f, 6>(vec2f(0., 0.), vec2f(1., 0.), vec2f(0., 1.), vec2f(1., 0.), vec2f(1., 1.), vec2f(0., 1.));
  let corner = corners[vi];
  let wp = r.xy + corner * (r.zw - r.xy);
  let dev = wp * view.scale + vec2f(view.panX, view.panY);
  o.pos = vec4f(dev.x / view.width * 2.0 - 1.0, 1.0 - dev.y / view.height * 2.0, 0.0, 1.0);
  o.uv = (t.xy + corner * t.zw) / ${TILE}.0;
  o.page = u32(e.x);
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  return textureSampleLevel(cacheTex, samp, i.uv, i32(i.page), 0.0);
}
`
