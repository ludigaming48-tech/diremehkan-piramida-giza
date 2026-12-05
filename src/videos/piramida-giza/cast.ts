// Our cast as lit flat sprites in the 3D world. Each frame every character asks for a drawing (a key + a draw call);
// the pool keeps one canvas per distinct drawing, so workers hauling in step share canvases. Characters are
// yaw-only billboards shaded by cardShade() (scene tint, bright floor, side gradient toward the sun, painted
// crescent in the drawing); standing ones get a soft multiply contact blob. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
// Piramida Giza cast: Egyptian workers (bare chest + white shendyt), overseer (white + gold sash),
// archaeologist (khaki + glasses), bakers, city families. NO chains, NO whips — they were honoured workers.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, worker, WORKER, OVERSEER, ARCHAEOLOGIST, BAKER, HOLLYWOOD,
  fxBurst, fxSack, fxBread, fxBeer, fxShadow, fxContact, fxBone, fxBreadPyramid, fxQuill, fxRope,
  fxBlock, fxPuff,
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
/** a worker hauling toward +z (the sled team): side view, marching in step, leaning into the rope.
 *  §8e: mode "haul" (condong maju 12° + lengan meraih ke belakang menggenggam tali, bukan march biasa) —
 *  regu di UTARA kereta (menarik ke +z), tali fxRope menyambung grip ke muka kereta (lihat stage id 1).
 *  okey w${i%60}: outfit worker() kini periodik 60 (kulit %2, kumis %4, celup %5, selempang %3) — %4 lama
 *  akan menabrakkan kanvas pekerja dgn celup berbeda (key pool = okey + pose saja). */
const haul = (cam: CamInfo, t: number, out: Stage, i: number, x: number, z: number, expr: Expr) => {
  const ph = q(((t * 1.6 + i * 0.13) % 1), 120);
  const view = viewOf(cam, x, z, 0, 1);
  const who: Who = { i: 100 + i, o: worker(i), okey: `w${i % 60}` };
  const fo: FrontOpts = { mode: "march", phase: ph, expr, blink: lidAt(t, 100 + i), lift: 40 };
  const so: SideOpts = { mode: "haul", phase: ph, expr, stomp: 1, stride: view.fs };
  out.places.push(person(cam, who, x, D0, z, view, fo, so));
  blob(out, x, D0, z);
};
/** a worker strolling (walking off in shifts / through the city) along (dx, dz) */
const stroll = (cam: CamInfo, t: number, out: Stage, i: number, x: number, z: number, dx: number, dz: number, expr: Expr, o: Outfit = worker(i), okey = `w${i % 60}`, scale = 1) => {
  const ph = q(((t * 1.4 + i * 0.21) % 1), 120);
  const view = viewOf(cam, x, z, dx, dz);
  const who: Who = { i: 200 + i, o, okey };
  out.places.push(person(cam, who, x, D0, z, view,
    { mode: "stroll", phase: ph, expr, blink: lidAt(t, 200 + i) }, { mode: "march", phase: ph, expr, stomp: 0.5, stride: view.fs }, scale));
  blob(out, x, D0, z, scale);
};
/** v2 — a worker pushing toward (dx, dz): side view, leaning into the load, pose 0..1 (strain).
 *  `hand` = canvas target where the hands land at pose 1 (e.g. the oven mouth, low-forward). */
const pushSide = (cam: CamInfo, t: number, out: Stage, i: number, x: number, z: number, dx: number, dz: number, pose: number, expr: Expr, o: Outfit = worker(i), okey = `w${i % 60}`, hand?: [number, number]) => {
  const view = viewOf(cam, x, z, dx, dz);
  const who: Who = { i: 400 + i, o, okey };
  out.places.push(person(cam, who, x, D0, z, view,
    { mode: "stand", expr, blink: lidAt(t, 400 + i) },
    { mode: "push", pose: q(pose, 30), expr, blink: lidAt(t, 400 + i), hand }));
  blob(out, x, D0, z);
};
/** v2 — a worker striking with a hammer (front view): strike cycle k 0 (raised) .. 1 (struck), hz per second,
 *  phaseOff staggers two hammers (opposite phase = half a cycle). */
const hammerStand = (cam: CamInfo, t: number, out: Stage, i: number, x: number, z: number, hz = 1.2, expr: Expr = "stern", phaseOff = 0) => {
  const k = q((Math.sin((t + phaseOff) * Math.PI * 2 * hz) + 1) / 2, 30);
  const who: Who = { i: 500 + i, o: worker(i), okey: `w${i % 60}` };
  out.places.push(person(cam, who, x, D0, z, { side: false, mirror: false },
    { mode: "stand", expr, blink: lidAt(t, 500 + i), prop: ["hammer", k] }, {}, 1));
  blob(out, x, D0, z);
};
/** v2 — a character pointing with a raised arm (front view, wave=1; the raised arm reads as pointing
 *  toward the camera's right). */
const pointStand = (cam: CamInfo, t: number, out: Stage, who: Who, x: number, z: number, expr: Expr, wave = 1) => {
  out.places.push(person(cam, who, x, D0, z, { side: false, mirror: false },
    { mode: "stand", expr, blink: lidAt(t, who.i), wave }, {}, 1));
  blob(out, x, D0, z);
};
/** v2 — a worker sitting and eating: head bobs (eating), grin/laugh. Sits at bench height (hip ~D0+0.5). */
const eatSit = (cam: CamInfo, t: number, out: Stage, i: number, x: number, z: number, expr: Expr) => {
  const who: Who = { i: 600 + i, o: worker(i), okey: `w${i % 60}` };
  out.places.push(person(cam, who, x, D0, z, { side: false, mirror: false },
    { mode: "sit", expr, blink: lidAt(t, 600 + i), headTilt: q(Math.sin(t * Math.PI * 2 * 1.5 + i * 1.7) * 0.15, 30) }, {}, 1));
  blob(out, x, D0, z);
};
/** v2 — a worker strolling with a block on the shoulder: the fxBlock rides at shoulder height, offset
 *  perpendicular to the walk direction (billboard di offset bahu — bukan pikul 3D benar, dicatat di laporan). */
const carryStroll = (cam: CamInfo, t: number, out: Stage, i: number, x: number, z: number, dx: number, dz: number, expr: Expr) => {
  stroll(cam, t, out, i, x, z, dx, dz, expr);
  out.fx.push({ key: "block-shoulder", cw: 300, ch: 200, draw: fxBlock, x: x - dz * 0.25, y: D0 + 1.75, z: z + dx * 0.25, w: 0.5, h: 0.33 });
};

/** everything with a face in shot `id` at time t — Piramida Giza v2 (10 scenes, research/08-piramida-giza/script.txt).
 *  Times below are GLOBAL VO seconds from audio/words.json (t = f / FPS, bukan waktu lokal shot).
 *  v2 (DESIGN-V2.md): tiap shot dipecah per sub-shot (CUT di story.ts) — stage() bercabang pada `t` global
 *  supaya tokoh/aksi beda per sub-shot. Tiga hukum: densitas (kerumunan + prop) + setup beda + akting per beat.
 *  Yang TIDAK bisa kit (dicatat jujur): jari berartikulasi; uleni dua tangan penuh (didekati sit + tilt berayun);
 *  menulis dgn pena bergerak (didekati sit + quill fx bergetar); keringat (strain via expr + lean);
 *  pikul balok benar di bahu (fxBlock billboard di offset bahu). */
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  const ARCH: Who = { i: 1, o: ARCHAEOLOGIST, okey: "arch" };
  const OVER: Who = { i: 2, o: OVERSEER, okey: "over" };
  const SINEAS: Who = { i: 3, o: HOLLYWOOD, okey: "holly" };
  const W = (i: number): Who => ({ i: 10 + i, o: worker(i), okey: `w${i % 60}` });
  if (id === 1) { // HOOK (0-4,77 dtk): S1a lifter ECU (angkat balok, berkeringat) -> S1b regu 6 haul (low-angle wide)
    if (t < 2.0) { // S1a f0-60: lifter side-PUSH di block yard, pose 0->1 (angkat 1,2 dtk), fxBlock naik
      // HANYA lifter (pekerja kedua DIBATALKAN — di (168,93) dia 1,58 m dari kamera ECU dan menutupi frame, still f30 v2)
      // v2 FIX2 (still f30 kedua): lifter PINDAH (169.5,94.5)->(176,94.5) — di 169.5 dia berdiri di celah baris blok
      // tapi baris blok j=0 (x 168.4-170.8, z 92-93.8, atas D0+1.2) tepat di antara kamera dan dia: badan tertutup blok,
      // hanya kepala mengintip. Di x=176 garis bidik bersih; yard jadi latar kiri frame.
      const pose = clamp01(t / 1.2);
      pushSide(cam, t, out, 0, 176, 94.5, 1, 0, pose, t >= 1.6 ? "grin" : "nervous");
      out.fx.push({ key: "block-lift", cw: 300, ch: 200, draw: fxBlock, x: 176.6, y: D0 + 0.3 + pose * 0.7, z: 94.5, w: 0.45, h: 0.3 });
    } else { // S1b f60-143: regu 6 haul + overseer (sled merayap ~4 m sepanjang shot)
      // §8e (D): regu PINDAH ke UTARA kereta — dulu z0=60+t*0,55 (regu 61,8-64,4 MENYTRADLE kereta 63,2-64,8
      // = "berdiri di sekitar kotak/panggung", f100 §8d); kini z0=66,5+t*0,55 (f100: 68,33/69,63/70,93 —
      // regu di DEPAN kereta, menarik ke +z). Tali fxRope (2, satu per kolom) dari grip regu paling belakang
      // (x kolom, ~0,50 m, z0-0,26) ke muka utara kereta (x kolom, 0,55 m, 64,8); tengah + w mengikuti z0
      // (tali 2,8 m f60 → 3,5 m f100 → 4,3 m f143). Kamera S1b §8e fix1 (166,53) bidik (178,66) — (169,49)
      // GAGAL (dinding tier-0); regu + kereta + mandor seframe (dihitung proyeksi f100: regu 54-88% x,
      // kereta 30-51% x, mandor 19,3%, kerucut 67,7%).
      const z0 = 66.5 + t * 0.55;
      for (let i = 0; i < 6; i++) haul(cam, t, out, i, i % 2 ? 179.6 : 176.8, z0 + Math.floor(i / 2) * 1.3, i % 3 === 0 ? "nervous" : "stern");
      for (const xc of [176.8, 179.6]) {
        // §8e fix2: tali DIPANJANGKAN ke pengangkut PALING DEPAN — dulu tali berakhir di regu
        // belakang (z0) sehingga 4 pengangkut depan menggenggam udara; kini tali kereta (64,8)
        // -> grip depan (z0+2,34) melewati SEMUA tangan (regu kolinear di layar — dihitung
        // proyeksi f60/f100/f143: jarak tali-tangan <=0,7% di f100). Billboard TIPIS (h 0,15) +
        // w = ropeLen2*0,70, pusat digeser (a=-0,1, b=-0,4) = koreksi perspektif (kalibrasi f100).
        const ropeLen2 = (z0 + 2.34) - 64.8;
        out.fx.push({ key: `rope-haul|${xc}`, cw: 400, ch: 60, draw: fxRope, x: xc - 0.1, y: D0 + 0.53, z: (64.8 + (z0 + 2.34)) / 2 - 0.4, w: ropeLen2 * 0.70, h: 0.15 });
      }
      stand(cam, t, out, OVER, 181.5, 65, "stern"); // v2 FIX2: dulu (183.2,67) = 22° dari sumbu bidik S1b baru, di luar tepi kanan; kini (181.5,65) masuk frame
    }
  } else if (id === 2) { // TARUHAN (4,77-12,10): S2a sineas HOLLYWOOD (tertawa + menunjuk koper emas) -> S2b gang PUSH
    if (t < 8.6) { // S2a f143-258: sineas + 1 pekerja menonton (nervous); koper emas = prop dunia (183,75)
      stand(cam, t, out, SINEAS, 183.5, 73.5, "laugh", 1, D0, 1);
      stand(cam, t, out, W(6), 181, 76, "nervous");
    } else { // S2b f258-363: 3 hauler PUSH berdenyut (strain) + overseer — kamera TIMUR (profil push terbaca), regu menghadap UTARA (0,1, arah jalan)
      for (let i = 0; i < 3; i++) pushSide(cam, t, out, i, 178 + i * 1.6, 67 + i * 0.9, 0, 1, 0.7 + 0.3 * Math.sin(t * Math.PI * 2 * 0.8 + i * 2.1), i % 2 ? "stern" : "nervous"); // v2 FIX2: jarak z 1,2->0,9 m agar ke-3 hauler muat dalam hfov dari (190,68)
      stand(cam, t, out, OVER, 176, 69, "stern"); // v2 FIX3: dulu (180,69) = segaris dgn hauler3 dari kamera (190,68) — kepala overseer mengintip di balik hauler3 (still f300); kini (176,69) di belakang regu (14 m, ~28% tinggi), terpisah jelas, mengawasi dari barat
    }
  } else if (id === 3) { // HERODOTUS (12,10-17,43): S3a parit tinggi -> S3b ECU tulis (Herodotus SIT + quill)
    if (t < 13.07) { // S3a f363-392: penggali di parit — ARCH duduk di tepi parit, 1 memalu tanah, 1 menonton
      out.places.push(person(cam, ARCH, 70, D0, -75.5, { side: false, mirror: false },
        { mode: "sit", expr: "neutral", blink: lidAt(t, 1) }, {}, 1));
      blob(out, 70, D0, -75.5);
      hammerStand(cam, t, out, 0, 72.5, -73, 1.2, "neutral");
      stand(cam, t, out, W(1), 67.5, -73.5, "neutral");
    } else { // S3b f392-523: Herodotus SIT di meja gulungan (67.8,-75.8) — meja kini di SELATAN (foreground ledge), quill di tangan kanan di atas gulungan
      out.places.push(person(cam, ARCH, 67.8, D0, -75.8, { side: false, mirror: false },
        { mode: "sit", expr: t >= 14.5 ? "grin" : "neutral", blink: lidAt(t, 1), reach: "write" }, {}, 1));
      blob(out, 67.8, D0, -75.8);
      out.fx.push({ key: "quill-write", cw: 300, ch: 300, draw: fxQuill,
        x: 67.55 + Math.sin(t * Math.PI * 2 * 2) * 0.02, y: D0 + 1.0, z: -76.4 + Math.cos(t * Math.PI * 2 * 2) * 0.02, w: 0.28, h: 0.28, rot: -0.5 }); // §8c (still f400 §8b): pena TEGAK seperti bendera di atas gulungan = tak terbaca menulis; kini miring -0.5 rad (ujung ke kertas, bulu ke kanan-atas, gaya pena tangan kanan) + ujung menyentuh gulungan. Tangan tak bisa terlihat (torso tertutup gulungan — batas kit, cast.ts:297)
      stand(cam, t, out, W(1), 72, -72.5, "neutral"); // pekerja di latar mastaba
    }
  } else if (id === 4) { // KOTA (17,43-22,77): S4a crane jalan hidup -> S4b ARCH menunjuk utara -> S4c palu CU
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
    // kerumunan latar v2: 2 mengobrol + 1 memikul karung + 1 pekerja bergegas
    stand(cam, t, out, W(20), -8, 58, "grin");
    stand(cam, t, out, W(21), -7, 58.5, "smile");
    stroll(cam, t, out, 22, -6, 60 + ((t * 0.5) % 10), 0, 1, "neutral");
    out.fx.push({ key: "sack-carry", cw: 300, ch: 300, draw: fxSack, x: -6, y: D0 + 1.6, z: 60 + ((t * 0.5) % 10), w: 0.4, h: 0.4 });
    stroll(cam, t, out, 23, 6, 55 + ((t * 0.8) % 12), 0, 1, "laugh", worker(3), "w3", 0.72); // anak berlari kecil
    // S4a SAJA (t<19,17, kamera street-level): klaster tengah jalan — kerumunan tepi (x±8,5) tak terbaca dari tengah jalan
    // (still f560: jalan kosong, orang jadi titik); 4 pejalan + 2 pengobrol di tengah (x -3..3, z 58-70) agar "jalan hidup" terbaca.
    if (t < 19.17) {
      stroll(cam, t, out, 40, -1, 54 + ((t * 0.5) % 8), 0, 1, "smile", worker(0), "w0");
      stroll(cam, t, out, 41, 1, 56 + ((t * 0.5) % 8), 0, 1, "grin", worker(1), "w1");
      stroll(cam, t, out, 42, -2, 60 + ((t * 0.5) % 8), 0, 1, "smile", worker(2), "w2");
      stroll(cam, t, out, 43, 2, 62 + ((t * 0.5) % 8), 0, 1, "neutral", worker(3), "w3");
      stand(cam, t, out, W(44), -1, 57, "grin");
      stand(cam, t, out, W(45), 2, 61, "smile"); // v2 FIX3 (still f560): klaster dirapatkan ke sumbu jalan (|x|≤2) — pejalan dekat (-3,54) 26° di luar hfov ±15° (kamera 6 m), terpotong tepi; kini yang dekat di tengah (|x|≤1), yang jauh boleh melebar
    }
    if (t >= 19.17 && t < 21.37) pointStand(cam, t, out, ARCH, -2, 50, t >= 19.48 ? "grin" : "shock"); // S4b: ARCH menunjuk utara
    if (t >= 21.37) hammerStand(cam, t, out, 30, 4.2, 58.5, 1.2, "stern"); // S4c: palu CU (blok dunia di 4.2,57.5)
  } else if (id === 5) { // ROTI (22,77-28,37): toko PINDAH ke z=44 — pengulen SIT + pemuat PUSH ke mulut oven
    // pengulen SIT di SELATAN meja adonan (depan meja, menghadap kamera + meja) — §8e fix1 (B): restage §8e
    // (pengulen ke UTARA meja (-10,0,46,2)) GAGAL: meja 0,9 m > bahu duduk 0,59 m → tangan 0,88 m DI BAWAH atas
    // meja (teroklusi; f800 §8e hanya kepala di atas meja) + MERUSAK S5a (f720 §8e pengulen kecil di tepi kiri).
    // Kini kembali ke (-9,0,44,5) (posisi §8d, badan penuh terlihat) + adonan di BANGKU RENDAH (-8,5,44,0)
    // sebaris bidik melalui tangan: tangan reach knead (sh+0,15*HH, ~0,48 m, di pangkuan) mendarat DI ATAS
    // adonan (0,44-0,66 m) + lolos tepi bangku +0,085 m (dihitung proyeksi). expr smile: mata neutral = lid/lid
    // (selalu terpejam di f800 §8d); smile = dot/dot terbuka.
    out.places.push(person(cam, { i: 40, o: BAKER, okey: "bake" }, -9.0, D0, 44.5, { side: false, mirror: false },
      { mode: "sit", expr: "smile", blink: lidAt(t, 40), tilt: q(Math.sin(t * Math.PI * 2 * 1.2) * 6, 30), reach: "knead" }, {}, 1)); // §8: reach "knead" — dua lengan depan ke adonan di bangku rendah (dulu tangan menggantung di sisi, adonan 1 m di utara)
    blob(out, -9.0, D0, 44.5);
    // pemuat side-PUSH ke mulut oven (-11,44), tangan ke mulut oven (rendah-depan)
    pushSide(cam, t, out, 41, -10.5, 43.5, -1, 0, 0.8, "stern", BAKER, "bake", [500, 750]);
    // fxBread: roti dari tangan pemuat -> mulut oven, 26.28-26.8 dtk ("memanggang")
    if (t >= 26.28 && t < 26.8) {
      const u = (t - 26.28) / 0.52;
      out.fx.push({ key: "bread-oven", cw: 300, ch: 300, draw: fxBread, x: -10.8 - u * 0.3, y: D0 + 1.0 - u * 0.3, z: 44, w: 0.4, h: 0.4 });
    }
    stand(cam, t, out, W(7), -7.3, 43.5, "smile"); // pekerja ketiga membawa karung ke toko (v2 FIX2: dulu (-8,43) — berdiri TEPAT di atas karung (world prop (-8,43)) di still f800, tampak berdiri di atas kotak; kini (-7.3,43.5) di samping karung)
    if (t >= 26.0) out.fx.push({ key: "sack-bakery", cw: 300, ch: 300, draw: fxSack, x: -6.9, y: D0 + 1.0, z: 43.9, w: 0.4, h: 0.4 }); // v2 FIX5 (still f800 FIX4): dulu D0+1.5 — karung (billboard, alas di y) menjulang ke 1,9 m = setinggi dahi W(7), menempel di kepalanya; kini D0+1.0 = setinggi pinggang, di samping tubuh = karung dipikul di sisi badan
  } else if (id === 6) { // KUBURAN (28,37-37,70): S6a tomb wide -> S6b mastaba (letakkan sesaji) -> S6c placing CU (nisan)
    if (t < 29.66) { // S6a f851-890: tomb wide — ARCH + 3 pekerja di lapangan
      stand(cam, t, out, ARCH, 68, -73, "neutral");
      stand(cam, t, out, W(8), 71, -73.5, "neutral");
      stand(cam, t, out, W(9), 66, -78, "neutral");
      stand(cam, t, out, W(10), 72, -77, "neutral"); // v2 FIX (still f900): dulu (74,-78) = 45° dari sumbu bidik S6a baru, di tepi luar; kini (72,-77) masuk frame
    } else if (t < 35.23) { // S6b f890-1057: ARCH di meja sesaji — roti (33.1) + bir (33.5) bergerak dari tangan ke meja
      stand(cam, t, out, ARCH, 69.5, -74.5, t >= 33.5 ? "smile" : "neutral");
      stand(cam, t, out, W(8), 71, -73.5, "neutral");
      stand(cam, t, out, W(9), 66, -78, "neutral");
      if (t >= 33.1 && t < 33.9) {
        const u = (t - 33.1) / 0.8;
        out.fx.push({ key: "bread-offer", cw: 300, ch: 300, draw: fxBread, x: 69.5 + u * 0.9, y: D0 + 1.2 - u * 0.2, z: -74.5 + u * 0.7, w: 0.4, h: 0.4 });
      } else if (t >= 33.9) out.fx.push({ key: "bread-offer", cw: 300, ch: 300, draw: fxBread, x: 70.4, y: D0 + 1.0, z: -73.8, w: 0.4, h: 0.4 });
      if (t >= 33.5 && t < 34.3) {
        const u = (t - 33.5) / 0.8;
        out.fx.push({ key: "beer-offer", cw: 300, ch: 300, draw: fxBeer, x: 69.5 + u * 0.1, y: D0 + 1.2 - u * 0.2, z: -74.5 + u * 0.7, w: 0.36, h: 0.36 });
      } else if (t >= 34.3) out.fx.push({ key: "beer-offer", cw: 300, ch: 300, draw: fxBeer, x: 69.6, y: D0 + 1.0, z: -73.8, w: 0.36, h: 0.36 });
    } else { // S6c f1057-1131: placing CU — ARCH di meja sesaji + pekerja membersihkan nisan (fxPuff 35.38 "terukir")
      stand(cam, t, out, ARCH, 69.5, -74.5, "smile");
      out.fx.push({ key: "bread-offer", cw: 300, ch: 300, draw: fxBread, x: 70.4, y: D0 + 1.0, z: -73.8, w: 0.4, h: 0.4 });
      out.fx.push({ key: "beer-offer", cw: 300, ch: 300, draw: fxBeer, x: 69.6, y: D0 + 1.0, z: -73.8, w: 0.36, h: 0.36 });
      out.places.push(person(cam, W(9), 69.2, D0, -74.2, { side: false, mirror: false },
        { mode: "stand", expr: "neutral", blink: lidAt(t, 19), headTilt: q(Math.sin(t * Math.PI * 2 * 1.0) * 0.2, 30) }, {}, 1));
      blob(out, 69.2, D0, -74.2);
      if (t >= 35.38 && t < 36.5) {
        const u = (t - 35.38) / 1.12;
        out.fx.push({ key: "puff-glyph", cw: 300, ch: 300, draw: (p) => fxPuff(p, u), x: 69.2, y: D0 + 1.0, z: -74.8, w: 0.5, h: 0.5 });
      }
    }
  } else if (id === 7) { // TULANG (37,70-44,03): S7a bone wide (jalan + meja tulang) -> S7b bone ECU (tumpukan tulang)
    if (t < 40.3) { // S7a f1131-1209: ARCH menunjuk meja tulang + 2 pekerja pasar (menimbang + menunjuk)
      pointStand(cam, t, out, ARCH, 1.5, 108, "neutral"); // v2 FIX (still f1180): dulu (-1.5,108) — meja di KIRI layar ARCH, tapi lengan wave menunjuk KANAN layar (salah arah); kini (1.5,108) di timur meja, meja di kanan layar = arah tunjuk benar
      stand(cam, t, out, W(0), 3.5, 112, "neutral"); // v2 FIX: dulu (2,112) segaris dgn ARCH baru dari kamera (0,96) — tertutup; kini (3.5,112) terpisah
      out.fx.push({ key: "sack-bone", cw: 300, ch: 300, draw: fxSack, x: 3.5, y: D0 + 1.0, z: 112, w: 0.45, h: 0.45 });
      stand(cam, t, out, W(1), -1.5, 112, "smile"); // v2 FIX2 (still f1180): dulu (-2.5,112) — terpotong tepi kiri frame; kini (-1.5,112) masuk penuh
      // v2 FIX (still f1180): meja tulang KOSONG di S7a — tulang hanya muncul di S7b; padahal beat-nya "menunjuk tumpukan
      // tulang". Tumpukan statis yang sama diletakkan di sini (tanpa tulang terangkat — itu aksi S7b).
      out.fx.push({ key: "bone-s7a1", cw: 300, ch: 300, draw: fxBone, x: -0.3, y: D0 + 1.0, z: 110, w: 0.4, h: 0.4 });
      out.fx.push({ key: "bone-s7a2", cw: 300, ch: 300, draw: fxBone, x: 0.3, y: D0 + 1.0, z: 110.2, w: 0.4, h: 0.4 });
      out.fx.push({ key: "bone-s7a3", cw: 300, ch: 300, draw: fxBone, x: 0, y: D0 + 1.15, z: 110.1, w: 0.35, h: 0.35 });
    } else { // S7b f1209-1321: bone ECU — tumpukan tulang di meja + 1 tulang diangkat (40.3-41.0).
      // ECU terlalu ketat untuk tokoh utuh (fov 32, 2.5 m) — aksi "mengangkat" dibaca lewat tulang yang naik
      // dari tumpukan (tangan di luar frame); penunjuk + pekerja ada di S7a (wide).
      out.fx.push({ key: "bone-pile1", cw: 300, ch: 300, draw: fxBone, x: -0.3, y: D0 + 1.0, z: 110, w: 0.4, h: 0.4 });
      out.fx.push({ key: "bone-pile2", cw: 300, ch: 300, draw: fxBone, x: 0.3, y: D0 + 1.0, z: 110.2, w: 0.4, h: 0.4 });
      out.fx.push({ key: "bone-pile3", cw: 300, ch: 300, draw: fxBone, x: 0, y: D0 + 1.15, z: 110.1, w: 0.35, h: 0.35 });
      // v2 FIX4 (still f1260): dulu u naik 0→1 lalu MENETAP di 1,5 m — tulang melayang di udara 3 dtk (t>41.0); kini segitiga: naik 40.3–41.0 lalu TURUN kembali 41.0–41.5 ke meja (aksi "angkat" sesaat, bukan levitasi)
      const u = t < 41.0 ? clamp01((t - 40.3) / 0.7) : 1 - clamp01((t - 41.0) / 0.5);
      out.fx.push({ key: "bone-lift", cw: 300, ch: 300, draw: fxBone, x: 0.5, y: D0 + 1.0 + u * 0.5, z: 109.8, w: 0.4, h: 0.4 }); // v2 FIX5 (still f1260): dulu (0.8,109.5) = sudut meja terdekat kamera — tulang ke-4 terpotong tepi kiri frame; kini (0.5,109.8) 0,4 m ke dalam meja, masuk penuh
    }
  } else if (id === 8) { // REVEAL (44,03-51,13): S8a meal wide (5 pemakan) -> S8a2 loaf ECU -> S8b walking-off
    if (t < 46.0) { // S8a f1321-1380: 5 pekerja SIT makan di meja (170,62) + overseer menyajikan
      eatSit(cam, t, out, 0, 169.3, 61.05, "grin");
      eatSit(cam, t, out, 1, 170.2, 61.05, "laugh");
      eatSit(cam, t, out, 2, 171, 61.05, "grin");
      eatSit(cam, t, out, 3, 169.5, 62.95, "laugh");
      eatSit(cam, t, out, 4, 170.8, 62.95, "grin");
      stand(cam, t, out, OVER, 172.5, 62, "relief");
      out.fx.push({ key: "bread-pyramid", cw: 300, ch: 300, draw: fxBreadPyramid, x: 170, y: D0 + 1.15, z: 62, w: 0.5, h: 0.5 });
      out.fx.push({ key: "bread-meal1", cw: 300, ch: 300, draw: fxBread, x: 169.3, y: D0 + 1.05, z: 62, w: 0.35, h: 0.35 });
      out.fx.push({ key: "beer-meal1", cw: 300, ch: 300, draw: fxBeer, x: 170.7, y: D0 + 1.05, z: 62, w: 0.3, h: 0.3 });
      if (t >= 44.02 && t < 44.9) { // burst di balik roti piramida ("Ternyata")
        const u = q((t - 44.02) / 0.88, 30);
        out.fx.push({ key: `burst-reveal${u}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, u), x: 170, y: D0 + 1.6, z: 62, w: 0.7, h: 0.7 });
      }
      if (t >= 48.68 && t < 49.2) { // overseer menyajikan roti (48.68-49.2)
        const u = (t - 48.68) / 0.52;
        out.fx.push({ key: "bread-serve", cw: 300, ch: 300, draw: fxBread, x: 172.5 - u * 2.0, y: D0 + 1.4 - u * 0.3, z: 62, w: 0.4, h: 0.4 });
      }
    } else if (t < 47.2) { // S8a2 f1380-1416: loaf ECU — roti piramida + roti + bir saja (tanpa tokoh)
      out.fx.push({ key: "bread-pyramid", cw: 300, ch: 300, draw: fxBreadPyramid, x: 170, y: D0 + 1.15, z: 62, w: 0.5, h: 0.5 });
      out.fx.push({ key: "bread-meal1", cw: 300, ch: 300, draw: fxBread, x: 169.3, y: D0 + 1.05, z: 62, w: 0.35, h: 0.35 });
      out.fx.push({ key: "beer-meal1", cw: 300, ch: 300, draw: fxBeer, x: 170.7, y: D0 + 1.05, z: 62, w: 0.3, h: 0.3 });
      out.fx.push({ key: "bread-meal2", cw: 300, ch: 300, draw: fxBread, x: 170.9, y: D0 + 1.05, z: 61.6, w: 0.3, h: 0.3 });
    } else { // S8b f1416-1534: walking-off — 4 pekerja stroll barat-daya (mulai 47.2), overseer stern + 2 di pagar
      stand(cam, t, out, OVER, 174, 60, "stern");
      for (let i = 0; i < 4; i++) {
        const dt = t - 47.2;
        const x = Math.max(170, 176 - i * 1.5 - dt * 0.7), z = Math.max(56, 68 - dt * 1.4 - i * 1.6);
        stroll(cam, t, out, i, x, z, -0.5, -1, "neutral");
      }
      stand(cam, t, out, W(10), 172, 58, "neutral");
      stand(cam, t, out, W(11), 170, 57, "neutral");
    }
  } else if (id === 9) { // KOREKSI (51,13-56,67): S9a hammer CU -> S9b carrying (pikul balok) -> S9c overseer ECU (kick)
    if (t < 53.53) { // S9a f1534-1606: 2 pekerja palu berlawanan fase (offset setengah siklus)
      hammerStand(cam, t, out, 0, 168, 92.5, 1.2, "stern", 0);
      hammerStand(cam, t, out, 1, 170, 94.2, 1.2, "stern", 0.42); // v2 FIX4 (hitung sudut): dulu (170,93.5) — BERDIRI DI DALAM blok yard (168.4–170.8 × 92–93.8) + 12,2° di luar sumbu bidik S9a lama (hfov ±10,4°); kini (170,94.2) di celah antar-baris blok (93.8–94.6), memalu sisi utara blok j=0
    } else if (t < 55.63) { // S9b f1606-1669: 2 pembawa pikul balok (stroll utara, 1.4 m/dtk) + overseer stern
      const dt = t - 53.53;
      // v2 FIX6 (still f1650): dulu jalur (169,94)/(171,94.5) — TEPAT di baris blok yard (x 168.4-170.8/171.6-174 × z 92-93.8): pembawa BERJALAN DI DALAM BLOK, hanya kepala mengintip; kini jalur TIMUR yard (176,94)/(177,94.5) — bersih dari blok (yard berakhir x=174), berjalan ke utara menuju overseer
      carryStroll(cam, t, out, 0, 176 + dt * 0.3, 94 - dt * 1.4, 0.3, -1, "stern");
      carryStroll(cam, t, out, 1, 177 + dt * 0.3, 94.5 - dt * 1.4, 0.3, -1, "neutral");
      stand(cam, t, out, OVER, 174, 90, "stern"); // v2 FIX6: dulu (174,88) — 29,8° di luar sumbu kamera S9b baru; kini (174,90) di ujung jalur pembawa, mandor menunggu (loncatan 2 m ke S9c (174,88) diterima — CUT beda setup)
    } else { // S9c f1669-1700: overseer ECU (kick "bukan budak", 55.62 dtk)
      stand(cam, t, out, OVER, 174, 88, "relief");
    }
  } else if (id === 10) { // PENUTUP (56,67-63,40): crane-out — 2 pelambai + ARCH + sineas HOLLYWOOD pulang TANPA koper
    stand(cam, t, out, W(0), 177, 68.5, "laugh", 1, D0, q(Math.sin(t * 9), 30));
    stand(cam, t, out, W(1), 180, 69.5, "grin", 1, D0, q(Math.sin(t * 9 + 1), 30));
    stand(cam, t, out, ARCH, 179, 66.5, "smile");
    const u = clamp01((t - 56.67) / 6.7); // sineas stroll barat-daya (184,67)->(177,62.6); koper tertinggal di (183,75) — prop dunia
    stroll(cam, t, out, 3, 184 - u * 7, 67 - u * 4.4, -0.8, -0.5, "relief", HOLLYWOOD, "holly");
  }
  return out;
};

export { FPS };
