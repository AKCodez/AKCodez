// A GitHub calendar as a city. One building per day, one lit window per contribution.
// Every moving thing repeats after T seconds, and the camera leaves through a letter
// of the sign whose hole shows the first frame, so the film has no visible loop point.
import * as THREE from 'three';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { TexturePass } from 'three/addons/postprocessing/TexturePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const T = 16;
const W = innerWidth, H = innerHeight;
const LOT = 9, ROW = 15, ROAD = 10;
const SIGN_Z = -600;

const city = await (await fetch('/data/city.json')).json();
const load = async (family, file, weight) => document.fonts.add(await new FontFace(family, `url(/city/fonts/${file})`, { weight }).load());
await Promise.all([load('Overpass', 'overpass-900.ttf', '900'), load('Overpass', 'overpass-700.ttf', '700'), load('Geist Mono', 'geist-mono-600.ttf', '600')]);

// ---------- helpers
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const fmt = (n) => n.toLocaleString('en-US');
const compact = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace('.0', '') + 'k' : String(n));
const xOf = (d) => (d < 3 ? -(ROAD + 15 + (2 - d) * ROW) : ROAD + 15 + (d - 3) * ROW);
const zOf = (w) => -w * LOT;
const heightOf = (n) => 6 + 3.7 * Math.sqrt(n);
const LAST = zOf(Math.max(...city.days.map((d) => d.week)));

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);
const gl = renderer.getContext();
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
export const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, W / H, 0.5, 6000);
const U = { t: { value: 0 }, haze: { value: 0.001 } };

const FOG = /* glsl */ `
  float sq(float x){ return x*x; }
  uniform float haze;
  vec3 hazeCol(float y){ return mix(vec3(.030,.062,.055), vec3(.004,.011,.014), smoothstep(-20., 260., y)); }
  vec3 fogged(vec3 c, vec3 wp){ float d = distance(wp, cameraPosition); return mix(c, hazeCol(wp.y), 1. - exp(-pow(d*haze,1.35))); }`;

function shader(o) {
  return new THREE.ShaderMaterial({ ...o, uniforms: { ...U, ...(o.uniforms || {}) },
    vertexShader: o.vertexShader, fragmentShader: FOG + o.fragmentShader });
}
const INST = /* glsl */ `varying vec3 vW; varying vec2 vUv; varying vec3 vN;
  #ifdef USE_INSTANCING
  #define IM instanceMatrix
  #else
  #define IM mat4(1.)
  #endif
`;

const boardWeek = (i) => Math.round(4 + i * 3.5) + .5, LED = 35.3;
// nothing may stand between the driver and a billboard
const clear = (s, z) => city.exits.slice(0, 8).every((_, i) => { const b = zOf(boardWeek(i)); return (i % 2 ? -1 : 1) !== s || z < b - 2 || z > b + 46; }) && (s < 0 || z < zOf(LED) - 2 || z > zOf(LED) + 50);

// ---------- buildings
const reflect = new THREE.Group(); reflect.scale.y = -1; scene.add(reflect);
const both = (mesh) => { mesh.frustumCulled = false; scene.add(mesh); const m = mesh.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, mesh.material, mesh.count) : new THREE.Mesh(mesh.geometry, mesh.material);
  if (mesh.isInstancedMesh) { m.instanceMatrix = mesh.instanceMatrix; m.instanceColor = mesh.instanceColor; } else m.matrix.copy(mesh.matrix), m.position.copy(mesh.position), m.quaternion.copy(mesh.quaternion), m.scale.copy(mesh.scale);
  m.frustumCulled = false; reflect.add(m); return mesh; };

const boxes = [], lit = [], beacons = [];
const r0 = rng(7);
const PALETTE = [[1, .74, .42], [1, .82, .58], [1, .9, .74], [.80, .93, 1], [.36, 1, .70]];
for (const day of city.days) {
  if (!day.count) continue;
  const n = day.count, x = xOf(day.weekday), z = zOf(day.week);
  const h = heightOf(n);
  const wx = Math.min(12.5, 8 + r0() * 2.4 + n / 160), wz = Math.min(7.9, 6 + r0() * 1.2 + n / 300);
  const tiers = h > 46 ? [[1, .62], [.8, .86], [.56, 1]] : h > 28 ? [[1, .74], [.74, 1]] : [[1, 1]];
  const faces = [];
  let y0 = 0;
  for (const [s, top] of tiers) {
    const y1 = h * top, a = wx * s, b = wz * s;
    boxes.push([x, (y0 + y1) / 2, z, a, y1 - y0, b]);
    // the side facing the freeway and the side facing the driver come first
    const side = Math.sign(-x);
    faces.push([a, y0, y1, 0, b / 2 + .03, 0, 1], [b, y0, y1, side * (a / 2 + .03), 0, side * Math.PI / 2, 1],
      [b, y0, y1, -side * (a / 2 + .03), 0, -side * Math.PI / 2, .35], [a, y0, y1, 0, -b / 2 - .03, Math.PI, .2]);
    y0 = y1;
  }
  // a window grid with room for every contribution, then light exactly that many
  let pitch = 1.75, slots = [];
  while (true) {
    slots = [];
    for (const [w, a, b, ox, oz, ry, weight] of faces) {
      const cols = Math.max(1, Math.floor((w - .7) / (pitch * .82))), rows = Math.max(1, Math.floor((b - a - .9) / pitch));
      for (let c = 0; c < cols; c++) for (let q = 0; q < rows; q++) slots.push([ox + Math.cos(ry) * (c - (cols - 1) / 2) * pitch * .82, a + 1.1 + q * pitch, oz - Math.sin(ry) * (c - (cols - 1) / 2) * pitch * .82, ry, weight, pitch]);
    }
    if (slots.length >= n * 1.5) break;
    pitch *= .93;
  }
  const keyed = slots.map((s) => [Math.pow(r0(), 1 / s[4]), s]).sort((p, q) => q[0] - p[0]).slice(0, n);
  const mood = r0();
  for (const [, s] of keyed) {
    const c = PALETTE[mood < .16 ? 4 : r0() < .12 ? 3 : Math.floor(r0() * 3)];
    lit.push([x + s[0], s[1], z + s[2], s[3], s[5], c, 1.5 + r0() * 2]);
  }
  boxes.push([x + (r0() - .5) * 1.6, h + .5, z + (r0() - .5) * 1.4, 1.8, 1, 1.6]);
  if (h > 38) { boxes.push([x, h + 5, z, .22, 10, .22]); beacons.push([x, h + 10.2, z]); }
}
export const windows = lit.length;
if (windows !== city.total) throw new Error(`${windows} windows for ${city.total} contributions`);

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
function instanced(geo, mat, list, put) {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((d, i) => { E.set(0, 0, 0); S.set(1, 1, 1); C.setRGB(1, 1, 1); put(d, i); Q.setFromEuler(E); m.setMatrixAt(i, M.compose(P, Q, S)); m.setColorAt(i, C); });
  m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.frustumCulled = false; return m;
}
const bodyMat = shader({
  vertexShader: INST + `varying vec3 vL; varying vec3 vS;
    void main(){ vL = position; vS = vec3(length(IM[0].xyz), length(IM[1].xyz), length(IM[2].xyz)); vN = normalize(mat3(IM)*normal/ (vS*vS)); vec4 w = modelMatrix*IM*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec3 vS;
    void main(){
      vec3 n = normalize(vN); float y = abs(vW.y);
      vec3 base = vec3(.0075,.0105,.0135);
      float side = 1. - abs(n.y);
      vec2 g = vec2(abs(n.x)>.5 ? vL.z*vS.z : vL.x*vS.x, y);
      vec2 f = abs(fract(g/vec2(1.43,1.75)) - .5);
      float mull = smoothstep(.40,.44,f.x) + smoothstep(.36,.42,f.y);
      float glass = side*(1.-clamp(mull,0.,1.)); base = mix(base*1.35, base*.45, glass);
      vec3 v = normalize(cameraPosition - vW);
      float fr = pow(1.-max(dot(v,n),0.),4.);
      base += fr*vec3(.030,.058,.054);
      base += side*vec3(.115,.058,.021)*exp(-y/3.2)*(.3+.7*step(.5,abs(n.x)))*(1.-.6*glass); base += glass*fr*vec3(.02,.05,.045);
      base += max(n.z,0.)*vec3(.004,.010,.008);
      base += max(n.y,0.)*vec3(.006,.012,.012);
      gl_FragColor = vec4(fogged(base, vW),1.);
    }`,
});
both(instanced(new THREE.BoxGeometry(1, 1, 1), bodyMat, boxes, (b) => { P.set(b[0], b[1], b[2]); S.set(b[3], b[4], b[5]); }));

const glowMat = shader({
  vertexShader: INST + `varying vec3 vC; void main(){ vUv=uv; vC=instanceColor; vec4 w = modelMatrix*IM*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `varying vec3 vW; varying vec2 vUv; varying vec3 vC; void main(){ float s = .8 + .35*vUv.y; gl_FragColor = vec4(fogged(vC*s, vW),1.); }`,
  side: THREE.DoubleSide,
});
both(instanced(new THREE.PlaneGeometry(1, 1), glowMat, lit, (w) => { P.set(w[0], w[1], w[2]); E.set(0, w[3], 0); S.set(w[4] * .46, w[4] * .56, 1); C.setRGB(...w[5].map((c) => c * w[6])); }));

// ---------- ground, freeway, street lights
const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), shader({
  transparent: true,
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `varying vec3 vW;
    float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
    void main(){
      float x = vW.x, z = vW.z, ax = abs(x);
      float inCity = step(${(LAST - 14).toFixed(1)}, z);
      float road = smoothstep(${ROAD}.2, ${ROAD - 0.2}, ax)*inCity;
      vec3 c = vec3(.007,.010,.011);
      float wet = .25 + .75*smoothstep(.35,.7, vn(vec2(x*.35, z*.06))*.7 + vn(vec2(x*1.7,z*.3))*.3);
      vec3 asphalt = vec3(.013,.016,.018)*(.8+.4*vn(vW.xz*3.));
      float aa = fwidth(x)*1.2;
      float lane = 0.;
      for(int i=1;i<3;i++){ float lx = float(i)*3.2+.6; lane += smoothstep(.10+aa,.10,abs(ax-lx)); }
      lane *= step(.45, fract(z/9.));
      float edge = smoothstep(.12+aa,.12,abs(ax-9.6)) + smoothstep(.12+aa,.12,abs(ax-.55));
      asphalt += lane*vec3(.30,.32,.32) + edge*mix(vec3(.42,.26,.04),vec3(.30),step(5.,ax));
      float pool = exp(-sq(mod(z+18.,36.)-18.)/70.)*exp(-sq(ax-8.)/30.);
      asphalt += pool*vec3(.10,.058,.022)*(.6+.8*wet);
      c = mix(c, asphalt, road);
      float walk = step(z,70.)*smoothstep(${ROAD}., ${ROAD}.4, ax)*smoothstep(${ROAD + 12}., ${ROAD + 2}., ax)*inCity;
      c += walk*(vec3(.008,.009,.009) + vec3(.05,.03,.012)*exp(-sq(mod(z+18.,36.)-18.)/60.));
      gl_FragColor = vec4(fogged(c,vW), mix(1., mix(.93,.52,wet), road));
    }`,
}));
ground.rotation.x = -Math.PI / 2; ground.renderOrder = 1; scene.add(ground);

const poles = [], lamps = [];
for (let z = 270; z > LAST - 10; z -= 36) for (const s of [-1, 1]) if (clear(s, z)) { poles.push([s * (ROAD + 1.2), 4.5, z, .16, 9, .16], [s * (ROAD - .2), 9, z, 3, .12, .16]); lamps.push([s * (ROAD - 1.5), 8.9, z]); }
both(instanced(new THREE.BoxGeometry(1, 1, 1), bodyMat, poles, (b) => { P.set(b[0], b[1], b[2]); S.set(b[3], b[4], b[5]); }));
both(instanced(new THREE.BoxGeometry(1.1, .14, .5), glowMat, lamps, (b) => { P.set(...b); C.setRGB(5, 3.1, 1.35); }));

// a soft additive dot for lamps, beacons and the lights of the valley
const dotMat = shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute vec4 tint; attribute float size; varying vec4 vT; varying vec3 vW; uniform float px;
    void main(){ vT=tint; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 v=viewMatrix*w; gl_Position=projectionMatrix*v; float s=size*px*projectionMatrix[1][1]/-v.z; vT.a*=clamp(s/1.6,0.12,1.); gl_PointSize=clamp(s,1.6,90.); }`,
  fragmentShader: `varying vec4 vT; varying vec3 vW; uniform float t;
    void main(){ float d=length(gl_PointCoord-.5)*2.; float a=exp(-d*d*5.)*(1.-smoothstep(.8,1.,d));
      float f=exp(-pow(distance(vW,cameraPosition)*haze,1.35)); gl_FragColor=vec4(vT.rgb*vT.a*a*f,1.); }`,
  uniforms: { px: { value: H / 2 } } });
function dots(list) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((d) => d.p), 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap((d) => d.c), 4));
  g.setAttribute('size', new THREE.Float32BufferAttribute(list.map((d) => d.s), 1));
  const m = new THREE.Points(g, dotMat); m.frustumCulled = false; m.renderOrder = 4; return m;
}
scene.add(dots(lamps.map((p) => ({ p, c: [1, .56, .2, .55], s: 5 }))));
const beaconDots = dots(beacons.map((p) => ({ p, c: [1, .08, .05, 2.2], s: 3.2 }))); scene.add(beaconDots);

// the valley: street lights on a grid, all the way to the hills
const r1 = rng(21), valley = [];
const edgeX = xOf(6) + 16;
for (let i = 0; i < 15000; i++) {
  const along = r1() < .5, gx = 46, gz = 60;
  let x = (r1() - .5) * 2600, z = 420 - Math.pow(r1(), .8) * 960;
  if (along) x = Math.round(x / gx) * gx + (r1() - .5) * 2; else z = Math.round(z / gz) * gz + (r1() - .5) * 2;
  if (Math.abs(x) < edgeX && z < 70 && z > LAST - 16) continue;
  if (Math.abs(x) < 22 && z > 60) continue;
  const w = r1();
  valley.push({ p: [x, 1 + r1() * 3, z], c: w < .74 ? [1, .55, .2, .5 + r1() * .6] : w < .94 ? [.9, .95, 1, .4 + r1() * .5] : [.1, 1, .6, .7], s: 1.5 + r1() * 1.6 });
}
scene.add(dots(valley));

// ---------- palms
{
  const pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c);
  const bend = (y) => .5 * Math.pow(y, 2);
  for (let i = 0; i < 8; i++) for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283, b = (k + 1) / 5 * 6.283, y = i / 8, Y = (i + 1) / 8, r = .24 - .1 * y, R = .24 - .1 * Y, f = (u, v, w) => [Math.cos(u) * w + bend(v), v * 11, Math.sin(u) * w]; tri(f(a, y, r), f(a, Y, R), f(b, y, r)); tri(f(b, y, r), f(a, Y, R), f(b, Y, R)); }
  const r = rng(5);
  for (let k = 0; k < 15; k++) {
    const a = k / 15 * 6.283 + r() * .3, L = 3 + r() * .9, up = .6 + r() * 1.1;
    const at = (u, side) => { const q = u * L, w = Math.sin(Math.min(1, u * 1.15) * Math.PI) * .42 * side; return [.5 + Math.cos(a) * q - Math.sin(a) * w, 11 + up * u * 1.7 - 3.3 * u * u - Math.abs(side) * .16, Math.sin(a) * q + Math.cos(a) * w]; };
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { tri(at(i / 6, 0), at((i + 1) / 6, 0), at(i / 6 + .06, s)); tri(at((i + 1) / 6, 0), at((i + 1) / 6 + .03, s), at(i / 6 + .06, s)); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const mat = shader({ side: THREE.DoubleSide,
    vertexShader: INST + `varying float vH; uniform float t; void main(){ vH=position.y; vec4 w=modelMatrix*IM*vec4(position,1.); float s=smoothstep(8.,12.,position.y); w.x+=s*.18*sin(6.28318*(t/${T}.*4.)+w.z); vN=normalize(mat3(IM)*normal); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW; varying vec3 vN; varying float vH; void main(){ vec3 c=vec3(.004,.009,.006)+vec3(.13,.072,.024)*smoothstep(11.,2.,vH)*.6+vec3(.055,.085,.035)*smoothstep(8.,11.5,vH)*(.25+.75*abs(vN.y)); gl_FragColor=vec4(fogged(c,vW),1.); }` });
  const list = []; for (let z = 40; z > LAST - 8; z -= 18) for (const s of [-1, 1]) { const q = [s * (ROAD + 4.2 + r() * 1.4), z + r() * 4, .85 + r() * .4, r() * 6.283]; if (clear(s, q[1])) list.push(q); }
  both(instanced(g, mat, list, (p) => { P.set(p[0], 0, p[1]); S.setScalar(p[2]); E.set(0, p[3], 0); }));
}

// ---------- traffic
const cars = [];
{
  const r = rng(99), LP = 120;
  for (const dir of [-1, 1]) for (let lane = 0; lane < 3; lane++) { let z = r() * 12; while (z < LP - 7) { for (let k = 0; k < 8; k++) cars.push({ x: -dir * (2.2 + lane * 3.2), z0: z, k, v: dir * LP * (dir < 0 ? 3 : 5) / T, dir, LP }); z += 13 + r() * 26; } }
}
const carBody = both(instanced(new THREE.BoxGeometry(1.8, 1.05, 4.2), bodyMat, cars, () => P.set(0, -50, 0)));
const carLamp = both(instanced(new THREE.BoxGeometry(.42, .2, .1), glowMat, [...cars, ...cars], (c) => { P.set(0, -50, 0); if (c.dir < 0) C.setRGB(7, .22, .1); else C.setRGB(6.5, 6.2, 5.4); }));
function moveCars(t) {
  cars.forEach((c, i) => {
    const q = (((c.z0 + c.v * t) % c.LP) + c.LP) % c.LP, z = 422 - 120 * c.k - 120 + q;
    const gone = z < LAST - 10 ? 0 : 1;
    Q.identity(); S.setScalar(gone);
    carBody.setMatrixAt(i, M.compose(P.set(c.x, .75, z), Q, S));
    for (const s of [0, 1]) carLamp.setMatrixAt(i + s * cars.length, M.compose(P.set(c.x + (s ? .62 : -.62), .78, z + 2.13), Q, S));
  });
  carBody.instanceMatrix.needsUpdate = true; carLamp.instanceMatrix.needsUpdate = true;
}

// ---------- signs
function panel(w, h, px, draw, gain = 1) {
  const c = document.createElement('canvas'); c.width = Math.round(w * px); c.height = Math.round(h * px);
  const g = c.getContext('2d'); g.textBaseline = 'alphabetic'; draw(g, c.width, c.height);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), shader({ uniforms: { map: { value: map }, gain: { value: gain } }, side: THREE.DoubleSide,
    vertexShader: INST + `void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D map; uniform float gain; varying vec3 vW; varying vec2 vUv; void main(){ vec4 m=texture2D(map,vUv); if(m.a<.5) discard; if(!gl_FrontFacing && vW.y>0.) m.rgb=vec3(.02); gl_FragColor=vec4(fogged(m.rgb*gain,vW),1.); }` }));
  return mesh;
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
function fit(g, s, max, size, weight = 900) { do { g.font = `${weight} ${size}px Overpass`; size -= 2; } while (g.measureText(s).width > max && size > 10); return size + 2; }
function star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .42 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); }
function freewaySign(g, w, h) {
  rr(g, 0, 0, w, h, h * .09); g.fillStyle = '#e9fff4'; g.fill();
  rr(g, h * .035, h * .035, w - h * .07, h - h * .07, h * .07); g.fillStyle = '#006a48'; g.fill();
}
const struct = [];
const months = [];
for (const d of city.days) { const key = d.date.slice(0, 7); let m = months.find((q) => q.key === key); if (!m) months.push(m = { key, week: d.week, total: 0 }); m.total += d.count; }
const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
months.forEach((m, i) => {
  if (i === 0 && months[1].week - m.week < 3) return;
  const z = zOf(m.week) + 4.5, name = names[+m.key.slice(5) - 1];
  const p = panel(17, 5.6, 60, (g, w, h) => {
    freewaySign(g, w, h);
    g.fillStyle = '#fff'; g.textAlign = 'left'; fit(g, name, w * .62, h * .47); g.fillText(name, w * .05, h * .50);
    g.font = `700 ${h * .235}px Overpass`; g.fillText(`${fmt(m.total)} contributions`, w * .052, h * .82);
    g.textAlign = 'right'; g.font = `900 ${h * .25}px Overpass`; g.fillText(m.key.slice(0, 4), w * .95, h * .33);
    g.translate(w * .885, h * .66); g.beginPath(); for (const [a, b] of [[-.055, -.17], [.055, -.17], [.055, .02], [.13, .02], [0, .2], [-.13, .02], [-.055, .02]]) g.lineTo(a * h * 1.25, b * h * 1.05); g.fill();
  }, 1.1);
  p.position.set(0, 16.6, z); both(p);
  for (const s of clear(1, z) === clear(-1, z) ? [-1, 1] : clear(1, z) ? [1] : [-1]) struct.push([s * 11.4, 9.5, z - .4, .5, 19, .5]);
  struct.push([0, 18.6, z - .4, 23, .35, .35], [0, 14.6, z - .4, 23, .35, .35]);
});

// city limit
{
  const p = panel(11, 6.2, 70, (g, w, h) => {
    freewaySign(g, w, h); g.fillStyle = '#fff'; g.textAlign = 'center';
    fit(g, city.sign, w * .86, h * .34); g.fillText(city.sign, w / 2, h * .37);
    g.font = `700 ${h * .17}px Overpass`; g.fillText('CITY LIMIT', w / 2, h * .585);
    g.font = `900 ${h * .185}px Overpass`; g.fillText(`POP ${fmt(city.total)}`, w * .5, h * .85);
  }, 1.35);
  p.position.set(14.6, 6.4, 44); p.rotation.y = -.16; both(p);
  struct.push([11, 2, 43.6, .3, 4, .3], [18, 2, 44.2, .3, 4, .3]);
}

// billboards: the repos, with their real star counts
const looks = [['#0a0d0c', '#00dc82', '#ffffff'], ['#d9d3c4', '#101312', '#c22d18'], ['#ffc52e', '#141005', '#141005'], ['#00dc82', '#04140d', '#04140d'], ['#e7402b', '#fff6ee', '#ffe0a8'], ['#1b3cff', '#ffffff', '#b9f7dc'], ['#d9d3c4', '#0b3d2a', '#0b3d2a'], ['#0a0d0c', '#7fe9ff', '#ffffff']];
city.exits.slice(0, 8).forEach((e, i) => {
  const s = i % 2 ? -1 : 1, z = zOf(boardWeek(i));
  const [bg, fg, sub] = looks[i % looks.length];
  const p = panel(15.5, 8.8, 60, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const words = e.sign.split(' '), lines = ['']; const max = e.sign.length > 21 ? 13 : 11;
    for (const q of words) if ((lines.at(-1) + ' ' + q).trim().length > max && lines.at(-1)) lines.push(q); else lines[lines.length - 1] = (lines.at(-1) + ' ' + q).trim();
    let size = h * .3; for (const l of lines) size = Math.min(size, fit(g, l, w * .88, h * .3)); size = Math.min(size, h * .66 / lines.length);
    g.font = `900 ${size}px Overpass`; g.fillStyle = fg; g.textAlign = 'left';
    lines.forEach((l, k) => g.fillText(l, w * .06, h * .09 + size * .76 + k * size * .98));
    g.fillStyle = sub; g.font = `600 ${h * .078}px "Geist Mono"`; g.fillText(e.repo, w * .062, h * .925);
    g.textAlign = 'right'; g.font = `900 ${h * .12}px Overpass`; const n = compact(e.stars); g.fillText(n, w * .945, h * .935); star(g, w * .945 - g.measureText(n).width - h * .085, h * .888, h * .062);
  }, .95);
  p.position.set(s * 14.6, 13, z); p.rotation.y = -s * .16; both(p);
  struct.push([s * 15.4, 6, z - 1.6, .8, 12, .8]);
});

// the screen: the hacker GIF, running
const sheet = await new THREE.TextureLoader().loadAsync('/city/assets/hackerman-sheet.jpg'); sheet.colorSpace = THREE.SRGBColorSpace; sheet.magFilter = THREE.LinearFilter;
const FRAMES = 34, LOOPS = Math.round(T * 20 / FRAMES);
const ledMat = shader({ uniforms: { map: { value: sheet }, frame: { value: 0 } },
  vertexShader: INST + `void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform sampler2D map; uniform float frame; varying vec3 vW; varying vec2 vUv;
    void main(){ vec2 u=vec2(vUv.x*.98+.01, vUv.y*.98+.01); vec2 c=vec2(mod(frame,6.), 5.-floor(frame/6.)); vec3 m=texture2D(map,(c+u)/6.).rgb;
      vec2 q=fract(vUv*vec2(120.,113.))-.5; float led=1.-smoothstep(.25,.75,length(q))*.35; gl_FragColor=vec4(fogged(m*m*1.9*led,vW),1.); }` });
{
  const wk = LED, led = new THREE.Mesh(new THREE.PlaneGeometry(21, 19.7), ledMat);
  led.position.set(16.4, 26.2, zOf(wk)); led.rotation.y = -.22; both(led);
  const url = panel(15.4, 3.6, 60, (g, w, h) => { g.fillStyle = '#04140d'; g.fillRect(0, 0, w, h); g.fillStyle = '#00dc82'; g.textAlign = 'center'; fit(g, city.site, w * .9, h * .8); g.fillText(city.site, w / 2, h * .70); }, 2.1);
  url.position.set(10.9, 14.2, zOf(wk) + .1); url.rotation.y = -.22; both(url);
  struct.push([12, 7, zOf(wk) - 2.4, .8, 14, .8], [23, 7, zOf(wk) - .4, .8, 14, .8]);
}

// the tallest day gets its number on the roof
{
  const d = city.best, h = heightOf(d.count), date = new Date(d.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toUpperCase();
  const p = panel(15, 8.4, 60, (g, w, h2) => { g.fillStyle = '#00dc82'; g.textAlign = 'center'; fit(g, fmt(d.count), w * .96, h2 * .84); g.fillText(fmt(d.count), w / 2, h2 * .62); g.fillStyle = '#fff'; g.font = `900 ${h2 * .25}px Overpass`; g.fillText(date, w / 2, h2 * .92); }, 2.3);
  p.position.set(xOf(d.weekday), h + 6.4, zOf(d.week) + 1.6); both(p);
}
both(instanced(new THREE.BoxGeometry(1, 1, 1), bodyMat, struct, (b) => { P.set(b[0], b[1], b[2]); S.set(b[3], b[4], b[5]); }));

// ---------- hills and the big sign
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
const hill = (x, z) => {
  const ramp = smooth(-505, -640, z), ridge = 1 - Math.abs(noise(x * .009 + 4, z * .009) * 2 - 1), fine = noise(x * .035, z * .035) + .5 * noise(x * .09, z * .09);
  const near = Math.exp(-Math.pow(x / 470, 6));
  return ramp * (54 + 34 * near + ridge * 34 * (1 - near * .8) + fine * (11 - near * 6)) + smooth(-680, -900, z) * (18 + ridge * 40) - 1;
};
{
  const g = new THREE.PlaneGeometry(3200, 640, 420, 110); g.rotateX(-Math.PI / 2); g.translate(0, 0, -810);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, hill(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, shader({
    vertexShader: `varying vec3 vW; varying vec3 vN; void main(){ vN=normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW; varying vec3 vN; void main(){ vec3 n=normalize(vN); float d=max(dot(n,normalize(vec3(-.4,.6,.7))),0.);
      vec3 c=vec3(.004,.008,.007)+d*vec3(.006,.015,.013);
      float up=exp(-sq(sq(vW.x/300.)))*exp(-sq((vW.z+${-(SIGN_Z + 22)}.)/26.)); c+=up*vec3(.006,.050,.030)*(.35+d);
      gl_FragColor=vec4(fogged(c,vW),1.); }` })));
  const r = rng(3), homes = []; for (let i = 0; i < 700; i++) { const x = (r() - .5) * 2200, z = -525 - Math.pow(r(), 1.6) * 210; if (Math.abs(x) < 300 && z < -560) continue; homes.push({ p: [x, hill(x, z) + 2, z], c: [1, .68, .36, .35 + r() * .5], s: 2 }); }
  scene.add(dots(homes));
}
const buf = await (await fetch('/city/fonts/overpass-900.ttf')).arrayBuffer();
const font = new Font(new TTFLoader().parse(buf));
const SIZE = Math.min(96, 860 / city.sign.length), letters = [], CAP = SIZE;
let hole = null;
{
  const mat = shader({
    vertexShader: INST + `varying vec3 vL; void main(){ vL=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW; varying vec3 vN; varying vec3 vL;
      void main(){ float y=clamp(vL.y/${(CAP * .75).toFixed(1)},0.,1.); float front=smoothstep(.5,.9,vN.z);
        vec3 face=mix(vec3(1.02,1.16,1.08),vec3(.46,.74,.62),y);
        float seam=smoothstep(.46,.5,abs(fract(vL.x/9.)-.5))*.22+smoothstep(.46,.5,abs(fract(vL.y/12.)-.5))*.22;
        vec3 c=mix(vec3(.0,.42,.25)*(1.25-y), face*(1.-seam), front); gl_FragColor=vec4(mix(c,fogged(c,vW),.35),1.); }` });
  const glyphs = [...city.sign].map((ch) => { const shapes = font.generateShapes(ch, SIZE); const g = new THREE.ExtrudeGeometry(shapes, { depth: 9, bevelEnabled: false, curveSegments: 14 }); g.computeBoundingBox(); return { ch, g, shapes, b: g.boundingBox }; });
  const gap = SIZE * .13, total = glyphs.reduce((n, q) => n + (q.b.max.x - q.b.min.x) + gap, -gap);
  let x = -total / 2; const r = rng(12);
  for (const q of glyphs) {
    const w = q.b.max.x - q.b.min.x, cx = x + w / 2, base = hill(cx, SIGN_Z) + 6 + (r() - .5) * 2;
    q.g.translate(-q.b.min.x, -q.b.min.y, 0);
    const m = new THREE.Mesh(q.g, mat); m.position.set(x, base, SIGN_Z); m.frustumCulled = false; scene.add(m); letters.push(m);
    for (const s of q.shapes) for (const hp of s.holes) {
      const b = new THREE.Box2().setFromPoints(hp.getPoints(20)), sz = b.getSize(new THREE.Vector2()), area = sz.x * sz.y;
      if (!hole || area > hole.area) hole = { area, path: hp, w: sz.x, h: sz.y, cx: x - q.b.min.x + (b.min.x + b.max.x) / 2, cy: base - q.b.min.y + (b.min.y + b.max.y) / 2, ox: x - q.b.min.x, oy: base - q.b.min.y };
    }
    for (const f of [.2, .8]) { const px = x + w * f; const pole = new THREE.Mesh(new THREE.BoxGeometry(1.2, 34, 1.2), bodyMat); pole.position.set(px, base - 14, SIGN_Z - 3); scene.add(pole); }
    x += w + gap;
  }
}

if (!hole) {
  const R = 26, y = Math.max(...letters.map((m) => m.position.y)) + CAP + R, path = new THREE.Path().absarc(0, 0, R, 0, Math.PI * 2);
  hole = { path, w: R * 2, h: R * 2, cx: 0, cy: y, ox: 0, oy: y };
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 3, 4, 20, 80), letters[0].material); ring.position.set(0, y, SIGN_Z + 2); scene.add(ring);
}

// the way out: a screen-space window onto the first frame, set in that letter
const portalRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const portalMat = new THREE.ShaderMaterial({ transparent: true, uniforms: { map: { value: portalRT.texture }, res: { value: new THREE.Vector2(W, H) }, mid: { value: new THREE.Vector2(.5, .5) }, zoom: { value: 1 }, on: { value: 0 } },
  vertexShader: `void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D map; uniform vec2 res, mid; uniform float zoom,on; void main(){ vec2 u=vec2(.5)+(gl_FragCoord.xy/res-mid)*zoom; gl_FragColor=vec4(texture2D(map,clamp(u,0.,1.)).rgb,on); }` });
const portal = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(hole.path.getPoints(40)), 1), portalMat);
portalMat.side = THREE.DoubleSide; portal.position.set(hole.ox, hole.oy, SIGN_Z + 1); portal.frustumCulled = false; portal.renderOrder = 20; scene.add(portal);

// ---------- sky
const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
  vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
  fragmentShader: `varying vec3 vD; float sq(float x){ return x*x; }
    void main(){ vec3 d=normalize(vD); float e=d.y;
      vec3 c=mix(vec3(.017,.042,.036),vec3(.0024,.0075,.0115),smoothstep(-.02,.13,e)); c=mix(c,vec3(.0012,.003,.006),smoothstep(.15,.7,e));
      c+=vec3(.060,.034,.014)*exp(-sq((e-.01)/.04))*.5;
      gl_FragColor=vec4(c,1.); }` }));
sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

// One star per person who starred the repo. Star n keeps its place for good, and the newest hangs in green left of the sign.
const starCount = city.stars || 0;
if (starCount) {
  const pos = [], tint = [], big = Math.max(3.4, 8 - Math.log10(starCount) * 1.3);
  for (let i = 0; i < starCount; i++) {
    const fresh = i === starCount - 1, az = fresh ? -23.5 : ((i * .7548777 + .31) % 1 - .5) * 112, el = fresh ? 7 : 5.6 + 34 * ((i * .5698403 + .17) % 1) ** 2.1;
    const a = az * Math.PI / 180, e = el * Math.PI / 180; pos.push(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    const b = .55 + .45 * ((i * .3819660) % 1); tint.push(...(fresh ? [.05, 2.1, .85] : [.95 * b, 1.1 * b, 1.15 * b]), fresh ? big * 2.5 : big * (.7 + .5 * b));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 4));
  const stars = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { px: dotMat.uniforms.px, t: U.t },
    vertexShader: `attribute vec4 tint; varying vec3 vT; uniform float px; uniform float t; void main(){ float k=float(gl_VertexID); float w=6.2831853/${T.toFixed(1)}; vT=tint.rgb*(.8+.2*sin(t*w*(3.+mod(k,4.))+k*2.4)); vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*1000.,1.); gl_Position=p.xyww; gl_PointSize=tint.a*max(px/320.,.6)*3.3; }`,
    fragmentShader: `varying vec3 vT; void main(){ vec2 q=abs(gl_PointCoord-.5)*2.; float d=length(q); float a=exp(-d*d*60.)*2.2+exp(-d*d*9.)*.16+exp(-min(q.x,q.y)*34.-max(q.x,q.y)*5.)*.9; gl_FragColor=vec4(vT*a*(1.-smoothstep(.75,1.,d)),1.); }` }));
  stars.renderOrder = -9; stars.frustumCulled = false; scene.add(stars);
}

const beams = [];
for (const [x, a, k] of [[-330, .30, 1], [-250, -.34, 2], [330, -.28, 1], [262, .36, 2]]) {
  const g = new THREE.CylinderGeometry(34, 2.4, 620, 28, 1, true); g.translate(0, 310, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY=uv.y; vN=normalMatrix*normal; vec4 v=modelViewMatrix*vec4(position,1.); vV=-v.xyz; gl_Position=projectionMatrix*v; }`,
    fragmentShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),2.2); gl_FragColor=vec4(vec3(.32,.9,.66)*f*pow(clamp(1.-vY,0.,1.),1.7)*.085,1.); }` }));
  m.position.set(x, 60, -760); m.frustumCulled = false; m.renderOrder = 3; scene.add(m); beams.push([m, a, k]);
}

// ---------- it never rains in Los Angeles. here it rains code
let rainMat;
{
  const chars = [...'01{}[]<>/=;+*#$&%?!ARIACODEZfnifforletconst'], n = 64, c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#fff'; g.font = '600 54px "Geist Mono"'; g.textAlign = 'center';
  for (let i = 0; i < n; i++) g.fillText(chars[i % chars.length], (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 50);
  const map = new THREE.CanvasTexture(c); map.anisotropy = 8;
  const r = rng(77), list = [];
  for (let i = 0; i < 560; i++) { let x = (r() - .5) * 380; if (Math.abs(x) < 7) x += Math.sign(x || 1) * 7; list.push([x, 70 - r() * 620, 26 + r() * 30, r(), 2 + Math.floor(r() * 3), .3 + r() * .7]); }
  const geo = new THREE.PlaneGeometry(1, 1); const m = new THREE.InstancedMesh(geo, null, list.length);
  const A = new Float32Array(list.length * 4); list.forEach((q, i) => { A.set([q[2], q[3], q[4], q[5]], i * 4); m.setMatrixAt(i, M.makeTranslation(q[0], 0, q[1])); });
  geo.setAttribute('col', new THREE.InstancedBufferAttribute(A, 4));
  rainMat = shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { map: { value: map }, amount: { value: 1 } },
    vertexShader: `attribute vec4 col; varying vec2 vUv; varying vec4 vC; varying vec3 vW; uniform float t;
      void main(){ vUv=uv; vC=col; vec3 o=instanceMatrix[3].xyz; float y=150.-fract(col.y+col.z*t/${T}.)*(150.+col.x+4.); vec3 w=o+vec3(position.x*1.15,y+(position.y+.5)*col.x,0.); vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `uniform sampler2D map; uniform float t,amount; varying vec2 vUv; varying vec4 vC; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
      void main(){ if(vW.y<0.) discard; float n=floor(vC.x/1.5); float cell=clamp(floor(vUv.y*n),0.,n-1.); float tick=mod(floor(t*5.+vC.w*7.),${T * 5}.);
        float k=floor(h(vec2(cell+vC.w*91., floor(tick/(2.+floor(h(vec2(cell,vC.w))*5.)))))*64.);
        vec2 c=vec2(mod(k,8.),floor(k/8.)); vec2 u=vec2(vUv.x,fract(vUv.y*n)); vec2 q=vec2(vUv.x,vUv.y*n)/8.; float g=textureGrad(map,(vec2(c.x,7.-c.y)+u)/8.,dFdx(q),dFdy(q)).r;
        float head=step(cell,.5); float trail=pow(clamp(1.-vUv.y,0.,1.),1.6);
        float d=distance(vW,cameraPosition); float f=exp(-pow(d*haze,1.35))*smoothstep(5.,16.,d)*mix(1.,.30,smoothstep(140.,480.,d));
        gl_FragColor=vec4(mix(vec3(.0,.62,.25)*trail,vec3(.22,1.05,.42),head)*g*f*amount*vC.w,1.); }` });
  m.material = rainMat; m.frustumCulled = false; m.renderOrder = 6; scene.add(m);
}

// ---------- camera: [time, x, y, z, look x, look y, look z, fov, haze]
const bestZ = zOf(city.best.week), bestX = xOf(city.best.weekday), bestH = heightOf(city.best.count);
const roof = bestH + 7, mixTo = (a, b, k) => a + (b - a) * k;
const keys = [
  [0, 0, 134, 428, 0, 57, SIGN_Z, 27, .00040],
  [2.0, 0, 112, 318, 0, 48, -470, 30, .0005],
  [3.3, 2.4, 38, 160, 1.5, 12, -60, 45, .0012],
  [4.2, 3.6, 8.6, 88, 4.6, 7.6, 0, 58, .0024],
  [5.0, 1.4, 7.4, 34, .8, 9, -66, 62, .0029],
  [6.1, 0, 7.2, zOf(6), 0, 9.6, zOf(17), 62, .0030],
  [8.4, -.8, 7.2, zOf(21.5), .2, 9.8, zOf(32), 62, .0030],
  [9.9, -2.6, 7.8, zOf(29.8), 4.5, 13.5, zOf(37.5), 60, .0028],
  [10.8, -3.6, 8.6, zOf(34), bestX * .2, 27, zOf(46), 60, .0026],
  [11.3, -4.4, 11.6, zOf(36.3), bestX * .36, 46, zOf(47), 60, .0024],
  [12.1, -5, 36, Math.min(bestZ + 92, zOf(36)), bestX * .54, roof * .72, bestZ - 20, 60, .0022],
  [13.2, -3, 78, bestZ + 40, mixTo(bestX, hole.cx, .5) * .8, mixTo(roof, hole.cy, .5) - 4, bestZ - 110, 58, .0017],
  [14.6, hole.cx * .82, hole.cy - 8, SIGN_Z + 78, hole.cx, hole.cy, SIGN_Z - 20, 50, .0012],
  [T, hole.cx, hole.cy, SIGN_Z + 3.4, hole.cx, hole.cy, SIGN_Z - 40, 50, .0012],
];
function sample(t) {
  if (t < 0) { const a = sample(0), b = sample(.05); return a.map((v, i) => v + (b[i] - v) * t / .05); }
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], p = keys[i - 1], n = keys[i + 2], h = b[0] - a[0], u = clamp((t - a[0]) / h);
  const out = [];
  for (let k = 1; k < a.length; k++) {
    const d = (b[k] - a[k]) / h;
    const tan = (l, m, r) => { if (!l) return (r[k] - m[k]) / (r[0] - m[0]); if (!r) return (m[k] - l[k]) / (m[0] - l[0]); const s0 = (m[k] - l[k]) / (m[0] - l[0]), s1 = (r[k] - m[k]) / (r[0] - m[0]); if (s0 * s1 <= 0) return 0; const h0 = m[0] - l[0], h1 = r[0] - m[0]; return 3 * (h0 + h1) / ((2 * h1 + h0) / s0 + (h1 + 2 * h0) / s1); };
    const m0 = i === 0 ? d * .55 : tan(p, a, b), m1 = n ? tan(a, b, n) : d * .8;
    const u2 = u * u, u3 = u2 * u;
    out.push((2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * b[k] + (u3 - u2) * h * m1);
  }
  return out;
}
function aim(t) {
  const [x, y, z, lx, ly, lz, fov, haze] = sample(t);
  camera.position.set(x, y, z); camera.up.set(0, 1, 0); camera.lookAt(lx, ly, lz); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); U.haze.value = haze;
}
function world(t) {
  U.t.value = ((t % T) + T) % T;
  moveCars(U.t.value);
  ledMat.uniforms.frame.value = Math.floor(U.t.value / T * FRAMES * LOOPS) % FRAMES;
  beams.forEach(([m, a, k]) => { m.rotation.z = a + Math.sin(U.t.value / T * 6.28318 * k) * .16; });
  beaconDots.visible = (U.t.value * 10 / T) % 1 < .6;
}

// ---------- frame: motion blur in linear light, then bloom, then tone mapping
const rtScene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const rtSum = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType });
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadScene = new THREE.Scene();
const addMat = new THREE.ShaderMaterial({ uniforms: { map: { value: rtScene.texture }, k: { value: 1 } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true,
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`, fragmentShader: `uniform sampler2D map; uniform float k; varying vec2 vUv; void main(){ gl_FragColor=vec4(min(texture2D(map,vUv).rgb,vec3(14.))*k,1.); }` });
quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), addMat));
const composer = new EffectComposer(renderer);
composer.addPass(new TexturePass(rtSum.texture));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), .42, .55, .78));
composer.addPass(new OutputPass());
gl.getExtension('EXT_float_blend');

const v = new THREE.Vector3();
export function renderFrame(t, sub = 8, shutter = .32 / 24) {
  renderer.setRenderTarget(rtSum); renderer.setClearColor(0x000000, 1); renderer.clear();
  for (let i = 0; i < sub; i++) {
    const s = t + ((i + .5) / sub - .5) * shutter;
    world(s);
    const on = smooth(T - 2.7, T - 1.8, s);
    if (on > 0) {
      portal.visible = false; aim(s - T); renderer.setRenderTarget(portalRT); renderer.clear(); renderer.render(scene, camera); portal.visible = true;
    } else portal.visible = false;
    aim(s);
    if (on > 0) {
      v.set(hole.cx, hole.cy, SIGN_Z + 1); const d = v.distanceTo(camera.position), frac = hole.h / (2 * d * Math.tan(camera.fov * Math.PI / 360)); v.project(camera);
      const zoom = Math.max(1, .92 / frac), full = smooth(1.6, 1, zoom);
      portalMat.uniforms.on.value = on; portalMat.uniforms.zoom.value = zoom; portalMat.uniforms.mid.value.set(v.x * .5 + .5, v.y * .5 + .5).lerp(new THREE.Vector2(.5, .5), full);
    }
    renderer.setRenderTarget(rtScene); renderer.clear(); renderer.render(scene, camera);
    addMat.uniforms.k.value = 1 / sub; renderer.autoClear = false; renderer.setRenderTarget(rtSum); renderer.render(quadScene, quadCam); renderer.autoClear = true;
  }
  renderer.setRenderTarget(null);
  composer.render();
}
export const facts = { windows, stars: starCount, buildings: city.days.filter((d) => d.count).length, hole: [hole.w, hole.h, hole.cx, hole.cy].map((n) => +n.toFixed(1)) };
