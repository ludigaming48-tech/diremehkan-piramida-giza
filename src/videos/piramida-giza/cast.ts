// Our cast as lit flat sprites in the 3D world. Each frame every character asks for a drawing (a key + a draw call);
// the pool keeps one canvas per distinct drawing, so workers hauling in step share canvases. Characters are
// yaw-only billboards shaded by cardShade() (scene tint, bright floor, side gradient toward the sun, painted
// crescent in the drawing); standing ones get a soft multiply contact blob. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
// Piramida Giza cast: Egyptian workers (bare chest + white shendyt), overseer (white + gold sash),
// archaeologist (khaki + glasses), bakers, city families. NO chains, NO whips — they were honoured workers.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, worker, WORKER, OVERSEER, ARCHAEOLOGIST, BAKER,
  fxBurst, fxSack, fxBread, fxBeer, fxShadow, fxContact,
  Outfit, Expr, FrontOpts, SideOpts,
} from "./toon";
import {
  FPS, D0, SHOTS, V3,
  clamp01,
} from "./story";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";

// ---------------- canvas pool ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { cv, tex, w, h };
};
export class Pool {
  private live = new Map<string, Entry>();
  private free: Entry[] = [];
  private reqs: Req[] = [];
  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void) {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }
  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) { const l = want.get(r.key); if (l) l.push(r); else want.set(r.key, [r]); }
    for (const [key, e] of this.live) if (!want.has(key)) { this.live.delete(key); this.free.push(e); }
    for (const [key, rs] of want) {
      let e = this.live.get(key);
      if (!e) {
        const r = rs[0], i = this.free.findIndex((x) => x.w === r.w && x.h === r.h);
        e = i >= 0 ? this.free.splice(i, 1)[0] : makeEntry(r.w, r.h);
        const g = e.cv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.w, e.h); g.setTransform(r.k, 0, 0, r.k, 0, 0);
        r.draw(new Pen(g));
        e.tex.needsUpdate = true;
        this.live.set(key, e);
      }
      for (const r of rs) r.tex = e.tex;
    }
    this.reqs = [];
  }
}

// ---------------- sprite meshes ----------------
const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();
export const SU = 0.00216; // metres per design unit: 1000 units = 2.16 m
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);
/** world roots that hold actors (to find the scene's sun when world.ts does not pass it) */
const ROOTS = new Set<THREE.Object3D>();

/** lit flat character: cardShade() material, receives shadows (dims to the bright floor only), casts its silhouette
 *  when world.ts says so (golden). Drawn after the contact blobs (renderOrder 1). */
export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false; // A2C + MSAA left 1 px sky-depth seams on blurred far cards (POST)
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    // rim width is in output pixels: tell the card shader the render height (1920 = 1080 x 1920 frame)
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}
/** unlit effect card: hard cut-out (ink drawings), soft see-through (dust, mist) or a multiply ground blob */
export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; soft: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false; // A2C + MSAA left 1 px sky-depth seams on blurred far cards (POST)
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean) { this.mesh.material = soft ? this.soft : this.mat; }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      // no mipmaps: at grazing views the mip chain averages the blob with its white surround and it fades out
      if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
      this.blob.map = t; this.mesh.material = this.blob; this.mesh.renderOrder = 0.5;
    }
    else { this.mat.map = t; this.soft.map = t; this.mesh.renderOrder = 0; }
  }
}

// ---------------- placements ----------------
export type Place = {
  key: string; draw: (p: Pen) => void; x: number; y: number; z: number;
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing"; roll?: number; size?: [number, number, number];
};
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean };
/** sun = world direction TOWARD the sun (optional: when absent the scene's shadow-casting light is used) */
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3 };

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const q = (v: number, n = 120) => Math.round(v * n) / n;
/** head-shape seed: 7 shapes, so workers hauling in step still share canvases */
const seedOf = (i: number) => ((i * 5 + 3) % 7) + 1;
/** drawing resolution by distance: [canvas w, h, scale from the 600 x 1000 design]; sized for the 1440 x 2560 final */
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4];

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.66, 0.53, -0.53).normalize(); // el ~32 deg, matches LIGHTS day el (long shadows, photo-like)
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" | "night" = "day";
const sunOf = (root: THREE.Object3D) => {
  let s: THREE.DirectionalLight | null = null;
  root.traverse((o) => { if (!s && o instanceof THREE.DirectionalLight && o.castShadow) s = o; });
  return s as THREE.DirectionalLight | null;
};
/** the sun of the world that is calling: the attached root whose sun target sits on this camera's view axis */
const findSun = (cam: CamInfo, out: THREE.Vector3) => {
  if (cam.sun) return out.copy(cam.sun).normalize();
  let best: THREE.DirectionalLight | null = null, err = Infinity;
  for (const r of ROOTS) {
    if (!r.parent) continue;
    const s = sunOf(r);
    if (!s) continue;
    const d = tmp.copy(s.target.position).sub(cam.pos), e = Math.abs(d.dot(cam.right)) / (d.length() || 1);
    if (e < err) { err = e; best = s; }
  }
  return best ? out.copy(best.position).sub(best.target.position).normalize() : out;
};
/** canvas angle the sun comes FROM on an upright card facing the camera, in 45-degree steps (small texture cache) */
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1), sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};

/** front / side view and mirroring for someone at (x, z) walking along (dx, dz); fs = foreshortening of the walk */
const viewOf = (cam: CamInfo, x: number, z: number, dx: number, dz: number) => {
  const tx = cam.pos.x - x, tz = cam.pos.z - z, tl = Math.hypot(tx, tz) || 1;
  const c = (tx * dx + tz * dz) / tl;
  return { side: c < 0.57, mirror: dx * cam.right.x + dz * cam.right.z < 0, fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20 };
};

// ---------------- life: blinks and reaction timing ----------------
/** reference expression and action changes land 0-3 f before the word onset */
const LEAD = 2 / FPS;
/** eyelid 0 open .. 1 shut. Reference: gaps 0.5-2.3 s, 4-frame blink half / shut / shut / half, plus a blink across
 *  every expression swap (the shut frames hide the swap) */
const LID = [0.5, 1, 1, 0.5];
const lidAt = (t: number, i: number, swaps: number[] = []) => {
  const f = Math.round(t * FPS);
  for (const ts of swaps) { const k = f - Math.round((ts - LEAD) * FPS) + 1; if (k >= 0 && k < 4) return LID[k]; }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(15 + 54 * hh(i * 31 + n, 13)); // next blink 0.5-2.3 s later
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

type Who = { i: number; o: Outfit; okey: string };
/** one character drawing in the 600 x 1000 design space, sized by distance, lit from the scene's sun */
const person = (cam: CamInfo, who: Who, x: number, y: number, z: number, view: { side: boolean; mirror: boolean }, fo: FrontOpts, so: SideOpts, scale = 1): Place & { tierKey: string } => {
  const d = cam.pos.distanceTo(tmp.set(x, y + 1.2, z)) / scale;
  const [w, h, k] = tier(d);
  const mirror = view.side && view.mirror, light = light2D(cam, mirror), seed = seedOf(who.i);
  const f2: FrontOpts = { ...fo, light, seed }, s2: SideOpts = { ...so, light, seed };
  const key = view.side ? `S|${who.okey}|${fkey(s2)}` : `F|${who.okey}|${fkey(f2)}`;
  return {
    key, x, y, z, scale, mirror, tierKey: `${w}`,
    draw: (p) => (view.side ? bodySide(p, who.o, s2) : bodyFront(p, who.o, f2)),
    size: [w, h, k],
  };
};

/** ground shadow under a standing / sitting card (review rounds 2-4), multiply, blue-violet: a TIGHT contact pool right under
 *  the feet (~.5 on screen at the core) so nobody floats, plus by day (cards cast no real shadow) a lighter soft tail
 *  stretched AWAY from the sun, length ~1.6 m / tan(sun elevation), capped. Golden: world.ts casts real card shadows. */
const CONTACT: Record<"day" | "golden" | "night", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33], night: [0.12, 0.13, 0.25] };
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h; // feet at v = .2 of the card
    const tc = hexOf(TAIL, k);
    out.fx.push({ key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc), x: x + ox * c, y: y + 0.018, z: z + oz * c,
      w: 0.72 * sc, h, flat: true, rot });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), x: x + ox * 0.03 * sc, y: y + 0.022, z: z + oz * 0.03 * sc,
    w: 0.62 * sc, h: 0.48 * sc, flat: true, rot }); // was 0.52 x 0.40: contact pool too small to ground the feet (bridge element-100)
};

// ---------------- crowd by shot ----------------
export type Stage = { places: Place[]; fx: FxPlace[] };

/** Egyptian woman: linen dress + black hair (no bonnet/tophat — those are French) */
const WOMAN: Outfit = { jacket: "#e8ddc0", pants: "#f2ead8", boots: "#8a6a4a", hat: "hair", hair: "#1a1512", dress: "#e8ddc0", skin: "#c99067" };

/** a standing character helper: front view, timed expression */
const stand = (cam: CamInfo, t: number, out: Stage, who: Who, x: number, z: number, expr: Expr, scale = 1, y = D0, wave?: number) => {
  out.places.push(person(cam, who, x, y, z, { side: false, mirror: false },
    { mode: "stand", expr, blink: lidAt(t, who.i), wave }, {}, scale));
  blob(out, x, y, z, scale);
};
/** a worker hauling toward +z (the sled team): side view, marching in step, leaning into the rope */
const haul = (cam: CamInfo, t: number, out: Stage, i: number, x: number, z: number, expr: Expr) => {
  const ph = q(((t * 1.6 + i * 0.13) % 1), 120);
  const view = viewOf(cam, x, z, 0, 1);
  const who: Who = { i: 100 + i, o: worker(i), okey: `w${i % 4}` };
  const fo: FrontOpts = { mode: "march", phase: ph, expr, blink: lidAt(t, 100 + i), lift: 40 };
  const so: SideOpts = { mode: "march", phase: ph, expr, stomp: 1, stride: view.fs };
  out.places.push(person(cam, who, x, D0, z, view, fo, so));
  blob(out, x, D0, z);
};
/** a worker strolling (walking off in shifts / through the city) along (dx, dz) */
const stroll = (cam: CamInfo, t: number, out: Stage, i: number, x: number, z: number, dx: number, dz: number, expr: Expr, o: Outfit = worker(i), okey = `w${i % 4}`) => {
  const ph = q(((t * 1.4 + i * 0.21) % 1), 120);
  const view = viewOf(cam, x, z, dx, dz);
  const who: Who = { i: 200 + i, o, okey };
  out.places.push(person(cam, who, x, D0, z, view,
    { mode: "stroll", phase: ph, expr, blink: lidAt(t, 200 + i) }, { mode: "march", phase: ph, expr, stomp: 0.5, stride: view.fs }));
  blob(out, x, D0, z);
};

/** everything with a face in shot `id` at time t — Piramida Giza (10 scenes, research/08-piramida-giza/script.txt).
 *  Times below are VO seconds from audio/words.json. */
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  const ARCH: Who = { i: 1, o: ARCHAEOLOGIST, okey: "arch" };
  const OVER: Who = { i: 2, o: OVERSEER, okey: "over" };
  const W = (i: number): Who => ({ i: 10 + i, o: worker(i), okey: `w${i % 4}` });
  if (id === 1) { // HOOK: golden site — the gang hauls the sled block toward the stepped pyramid, overseer watches
    const z0 = 60 + t * 0.55; // the sled creeps forward ~4 m across the shot
    for (let i = 0; i < 6; i++) haul(cam, t, out, i, i % 2 ? 179.6 : 176.8, z0 + Math.floor(i / 2) * 1.3, i % 3 === 0 ? "nervous" : "stern");
    stand(cam, t, out, OVER, 183.2, 67, "stern");
  } else if (id === 2) { // MITOS TERTANAM: overseer + straining workers, "selama puluhan tahun"
    stand(cam, t, out, OVER, 183, 67, "stern");
    for (let i = 0; i < 3; i++) haul(cam, t, out, i, 178 + i * 1.6, 66.5 + i * 1.2, "nervous");
    stand(cam, t, out, W(6), 181.5, 69.5, "nervous");
  } else if (id === 3) { // PIVOT: dig at the tomb field — archaeologist crouches at the trench, "1988" burst on the year
    out.places.push(person(cam, ARCH, 70, D0, -75.5, { side: false, mirror: false },
      { mode: "sit", expr: t >= 12.74 ? "grin" : "neutral", blink: lidAt(t, 1) }, {}, 1));
    blob(out, 70, D0, -75.5);
    stand(cam, t, out, W(0), 72.5, -73, "neutral");
    stand(cam, t, out, W(1), 67.5, -73.5, "neutral");
    if (t >= 15.3 - 0.4) out.fx.push({ key: "sack-dig", cw: 300, ch: 300, draw: fxSack, x: 72.5, y: D0 + 1.0, z: -73, w: 0.42, h: 0.42 });
    if (t >= 14.56 && t < 15.3) { // the 1988 find lands
      const u = q((t - 14.56) / 0.74, 30);
      out.fx.push({ key: `burst88${u}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, u), x: 70, y: D0 + 2.2, z: -75.5, w: 0.8, h: 0.8 });
    }
  } else if (id === 4) { // KOTA PEKERJA: the city street — families, workers, kids; grain sacks after "proyek raksasa"
    const spots: [number, number, Outfit, string, number][] = [
      [-8.5, 52, WOMAN, "mom1", 1], [8.8, 55, worker(2), "w2", 1], [-9, 62, worker(3), "w3", 1],
      [9, 68, WOMAN, "mom2", 1], [-8.6, 74, worker(4), "w0", 1], [8.8, 80, worker(5), "w1", 1],
      [-9, 88, WOMAN, "mom3", 1], [9, 92, worker(6), "w2", 1],
    ];
    spots.forEach(([x, z, o, key, sc], i) => {
      const who: Who = { i: 300 + i, o, okey: key };
      if (i % 3 === 0) stroll(cam, t, out, i, x, z + ((t * 0.5) % 6), 0, 1, "smile", o, key);
      else stand(cam, t, out, who, x, z, i % 2 ? "smile" : "grin", sc);
    });
    stand(cam, t, out, { i: 330, o: WORKER, okey: "w0" }, -8.5, 58, "grin", 0.72); // kid
    stand(cam, t, out, { i: 331, o: WORKER, okey: "w1" }, 8.8, 86, "smile", 0.72); // kid
    if (t >= 24.46) { // "proyek raksasa ini" — grain sacks by the street stalls
      out.fx.push({ key: "sack-city1", cw: 300, ch: 300, draw: fxSack, x: -8.6, y: D0 + 0.6, z: 60, w: 0.5, h: 0.5 });
      out.fx.push({ key: "sack-city2", cw: 300, ch: 300, draw: fxSack, x: 8.8, y: D0 + 0.6, z: 66, w: 0.5, h: 0.5 });
    }
  } else if (id === 5) { // LUMBUNG: bakery — bakers at the ovens, bread on "memanggang", beer on "setiap hari"
    stand(cam, t, out, { i: 40, o: BAKER, okey: "bake" }, -14, 68, t >= 29.22 ? "grin" : "neutral");
    stand(cam, t, out, { i: 41, o: BAKER, okey: "bake" }, -18, 72, "neutral");
    stand(cam, t, out, W(7), -12, 74, "smile");
    if (t >= 28.9) out.fx.push({ key: "bread-bake", cw: 300, ch: 300, draw: fxBread, x: -16, y: D0 + 2.2, z: 70, w: 0.55, h: 0.55 });
    if (t >= 29.64) out.fx.push({ key: "sack-granary", cw: 300, ch: 300, draw: fxSack, x: -22, y: D0 + 0.8, z: 64, w: 0.55, h: 0.55 });
    if (t >= 30.26) out.fx.push({ key: "beer-bake", cw: 300, ch: 300, draw: fxBeer, x: -14, y: D0 + 1.8, z: 71.5, w: 0.45, h: 0.45 });
  } else if (id === 6) { // KUBURAN: mastaba + stelae — archaeologist + workers, bread+beer offerings on "lengkap"
    stand(cam, t, out, ARCH, 68, -73, t >= 36.14 ? "smile" : "neutral");
    stand(cam, t, out, W(8), 71, -73.5, "neutral");
    stand(cam, t, out, W(9), 66, -78, "neutral");
    stand(cam, t, out, W(10), 74, -78, "neutral");
    if (t >= 37.48) {
      out.fx.push({ key: "bread-offer", cw: 300, ch: 300, draw: fxBread, x: 70.4, y: D0 + 1.35, z: -73.8, w: 0.4, h: 0.4 });
      out.fx.push({ key: "beer-offer", cw: 300, ch: 300, draw: fxBeer, x: 69.6, y: D0 + 1.35, z: -73.8, w: 0.36, h: 0.36 });
    }
  } else if (id === 7) { // REGU + JATAH: the gangs stand in rows at the site, overseer hands out rations
    for (let i = 0; i < 5; i++) stand(cam, t, out, W(i), 176.5 + i * 1.8, 68.5 + (i % 2) * 1.2, i % 2 ? "grin" : "smile");
    stand(cam, t, out, OVER, 180, 66, "neutral");
    if (t >= 48.08 && t < 48.76) out.fx.push({ key: "bread-ration", cw: 300, ch: 300, draw: fxBread, x: 179, y: D0 + 2.0, z: 69, w: 0.45, h: 0.45 });
    if (t >= 48.64 && t < 49.02) out.fx.push({ key: "beer-ration", cw: 300, ch: 300, draw: fxBeer, x: 179.5, y: D0 + 2.0, z: 69.2, w: 0.4, h: 0.4 });
    if (t >= 49.2 && t < 50.1) out.fx.push({ key: "sack-ration", cw: 300, ch: 300, draw: fxSack, x: 180.5, y: D0 + 1.2, z: 69, w: 0.5, h: 0.5 });
  } else if (id === 8) { // KOREKSI: wajib+bergilir — shifts walk off toward the city; "bukan budak" lands with relief
    stand(cam, t, out, OVER, 180, 69, "stern");
    const relief = t >= 56.24;
    for (let i = 0; i < 4; i++) {
      const z = Math.max(56, 68 - (t - 51) * 1.4 - i * 1.6);
      stroll(cam, t, out, i, 176 + i * 2, z, 0, -1, relief ? "relief" : "neutral");
    }
    if (relief && t < 57.1) { // the correction lands
      const u = q((t - 56.24) / 0.86, 30);
      out.fx.push({ key: `burst-corr${u}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, u), x: 180, y: D0 + 2.4, z: 69, w: 0.9, h: 0.9 });
    }
  } else if (id === 9) { // TWIST: honoured workers stand proud at the pyramid base, golden hour
    stand(cam, t, out, W(0), 177, 68.5, "laugh");
    stand(cam, t, out, W(1), 180, 69.5, "grin");
    stand(cam, t, out, W(2), 183, 68, "laugh");
    stand(cam, t, out, ARCH, 179, 66.5, "smile");
    stand(cam, t, out, OVER, 185.5, 67, "smile");
  } else if (id === 10) { // PENUTUP: the same group waves as the camera cranes out — "bukan budak yang dirantai"
    stand(cam, t, out, W(0), 177, 68.5, "laugh", 1, D0, q(Math.sin(t * 9), 30));
    stand(cam, t, out, W(1), 180, 69.5, "grin", 1, D0, q(Math.sin(t * 9 + 1), 30));
    stand(cam, t, out, ARCH, 179, 66.5, "smile");
  }
  return out;
};

export { FPS };
