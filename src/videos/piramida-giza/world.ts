// The whole place as one three.js scene: desert sky, sand, dunes, the stepped pyramid under construction
// (ramp + block yard + sled), the finished pyramids far east, the worker city Heit el-Ghurab (mud-brick rows,
// barracks, bakery + granary silos), the tomb field (mastabas + stelae + offerings) and the cast.
// update(id, f, camera) poses everything for shot `id` at frame f (pure function of id + f).
// Engine kept from the Kentang v3 kit: sky shader, camera-relative sun, fog, clouds, smoke, two-tone shade,
// flat-character billboards via cast.ts stage(). No river, no bridge, no neon — desert palette only.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { staticFile } from "remotion";
import { Batch, boxGeo, V, lam, kitClone, Kit, Ray } from "./build";
import { ctex, sandHD, stoneHD, cloudHD, beam } from "./paint";
import { Pen } from "./toon";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, D0, SHOTS, FIELD, GATE, BAKERY, camAt, V3, FOREGROUND, ShotDef } from "./story";

// ---------------- assets ----------------
const KENNEY = ["tree_oak", "tree_default", "tree_detailed", "tree_fat", "tree_cone", "tree-high-round", "tree", "plant_bushLarge", "plant_bushDetailed",
  "plant_bush", "hedge", "flower_redA", "flower_yellowA", "flower_purpleA", "lantern", "cart", "stall-red",
  "stall-green", "stall-bench", "banner-red", "banner-green"];
let kitP: Promise<Kit> | null = null;
export const loadKit = () => {
  if (!kitP) {
    const loader = new GLTFLoader();
    kitP = Promise.all(KENNEY.map((n) => loader.loadAsync(staticFile(`bridge/kenney/${n}.glb`)).then((g) => [n, g.scene] as const).catch(() => [n, null] as const)))
      .then((list) => Object.fromEntries(list.filter((e) => e[1]).map(([n, s]) => [n, s!])) as Kit);
  }
  return kitP;
};

/** sun disc (solid, soft rim) and the flat golden halo (lighting.md 6 / depth.md 6.4: r50 13-26 % of the frame width) */
const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});
/** per-shot sun override (lighting.md 9.1 notes: front-light the town wide); story.ts ShotDef sunAz/sunEl win if present */
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 2: { az: 120 } };
const smokeTex = () => ctex("smoke", 256, 256, (g) => {
  const p = new Pen(g);
  for (const [x, y, r, c] of [[90, 150, 60, "#8f8d96"], [150, 120, 70, "#a3a1aa"], [170, 165, 55, "#8f8d96"], [120, 100, 50, "#b4b2ba"]] as const) p.ell(x, y, r, r * 0.85, c, 0);
});

/** every lens position of the film looking at its subject: centre, sides and top of frame (houses there are left out) */
const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) for (let f = s.a - 8; f < s.b + 8; f += 2) {
    const c = camAt(s.id, Math.max(0, f)), o = V(...c.pos), look = V(...c.look);
    const fw = look.clone().sub(o), len = fw.length();
    fw.normalize();
    const rt = fw.clone().cross(V(0, 1, 0)).normalize(), up = rt.clone().cross(fw);
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * (9 / 16);
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]])
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
  }
  return out;
};

type Mats = Record<string, THREE.Material>;

/** one mud-brick house, axis-aligned, front (door + windows) facing +x (face=1) or -x (face=-1) onto the street */
const mudHouse = (b: Batch, M: Mats, x: number, z: number, w: number, d: number, h: number, face: 1 | -1) => {
  const hw = w / 2, hd = d / 2, fx = x + face * hw;
  b.add(boxGeo(V(x - hw, D0, z - hd), V(x + hw, D0 + h, z + hd), 2), M.mud);
  b.add(boxGeo(V(x - hw - 0.15, D0 + h, z - hd - 0.15), V(x + hw + 0.15, D0 + h + 0.25, z + hd + 0.15), 2), M.roof);
  // parapet: low rim on the flat roof
  b.add(boxGeo(V(x - hw, D0 + h + 0.25, z - hd), V(x + hw, D0 + h + 0.65, z - hd + 0.25), 2), M.mud);
  b.add(boxGeo(V(x - hw, D0 + h + 0.25, z + hd - 0.25), V(x + hw, D0 + h + 0.65, z + hd), 2), M.mud);
  // door + two small windows on the street face
  b.add(boxGeo(V(fx - (face < 0 ? 0.12 : 0), D0, z - 0.7), V(fx + (face > 0 ? 0.12 : 0), D0 + 2.1, z + 0.7), 2), M.door);
  for (const wz of [-d / 4, d / 4]) {
    b.add(boxGeo(V(fx - (face < 0 ? 0.1 : 0), D0 + 2.6, wz - 0.45), V(fx + (face > 0 ? 0.1 : 0), D0 + 3.4, wz + 0.45), 2), M.door);
  }
};

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight; private fill: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#e3d3ae", 60, 550);
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden" | "night", THREE.Texture[]>;
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];
  private smoke: { m: THREE.Mesh; mat: THREE.MeshLambertMaterial; top: V3; k: number }[] = [];
  private clouds: THREE.Mesh[] = [];
  private sprouts: THREE.Object3D[] = [];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit) {
    const R = this.root, M: Mats = {};
    // ---- sky + light ----
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true,
      transparent: true, blending: THREE.AdditiveBlending }));
    this.sunDisc.renderOrder = -0.5; this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    this.hemi = new THREE.HemisphereLight("#ffedd0", "#8a6a50", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.fill = new THREE.DirectionalLight("#9fb8ff", 0.35);
    R.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)), night: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.night.cloud)) };
    // 9 far ring clouds + 5 nearer, lower, larger ones so the site/city skies actually show cumulus
    const CLOUDS: [number, number, number, number][] = [
      ...Array.from({ length: 9 }, (_, i) => [(i / 9) * Math.PI * 2 + 0.3, 620 + (i % 3) * 60, 120 + (i % 4) * 38, 130 + (i % 4) * 30] as [number, number, number, number]),
      [0.15, 560, 180, 220], [0.5, 520, 200, 240], [0.85, 520, 160, 190], [1.57, 600, 190, 240], [2.6, 560, 180, 220],
    ];
    for (let i = 0; i < CLOUDS.length; i++) {
      const [a, d, y, w] = CLOUDS[i];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      m.position.set(Math.cos(a) * d, y, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- ground: desert sand everywhere + packed-earth city street ----
    const b = new Batch();
    M.sand = lam("sandHD", () => ({ map: sandHD() }));
    M.street = lam("streetHD", () => ({ map: stoneHD("streetHD", ["#cbb184", "#bfa87a", "#d6c096", "#b89a6c"], "#a8875c") }));
    M.mud = lam("mudHD", () => ({ map: stoneHD("mudHD", ["#cbb184", "#c2a878", "#d6c096", "#b89a6c"], "#a8875c") }));
    M.roof = lam("roofMud", () => ({ color: "#9a7a52" }));
    M.stone = lam("pyrStone", () => ({ map: stoneHD("pyrStone", ["#d8c49a", "#cdb488", "#e2d2ac", "#c4ab7e"], "#a8875c") }));
    M.wood = lam("wood", () => ({ map: beam() }));
    M.door = lam("door", () => ({ color: "#4a3426" }));
    M.trench = lam("trench", () => ({ color: "#6b4a2f" }));
    b.add(quadUp(-900, 900, -900, 900, 225, 225), M.sand);
    // city street: packed earth, slightly darker than the open sand
    b.add(quadUp(-6.5, 6.5, 36, 170, 3.25, 33.5, 0.012), M.street);
    // construction-site yard: trampled, darker sand around the pyramid base
    b.add(quadUp(150, 215, 48, 100, 16, 13, 0.012), M.street);
    // dunes: smooth sand hills closing every horizon (flat colour — the two-tone shade gives the relief)
    const dune = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const dm = [lam("duneA", () => ({ color: "#cbb184" })), lam("duneB", () => ({ color: "#bfa87a" })), lam("duneC", () => ({ color: "#d6c096" }))];
    ([[-360, 250, 190, 26, 120], [140, 380, 240, 32, 140], [430, 150, 170, 24, 130], [-440, -130, 190, 22, 150], [-90, -390, 250, 30, 140],
      [320, -330, 210, 28, 130], [520, -60, 160, 20, 120], [-560, 60, 200, 24, 140], [60, 480, 260, 30, 150], [-240, 420, 220, 26, 130]] as const)
      .forEach(([x, z, sx, sy, sz], i) =>
        b.add(dune, dm[i % 3], new THREE.Matrix4().compose(V(x, D0 - 2, z), new THREE.Quaternion(), V(sx, sy, sz))));
    b.build(R);

    // ---- the stepped pyramid under construction (FIELD) + ramp + block yard + sled ----
    const pb = new Batch();
    // 6 tiers, base 36 m, each tier 4.2 m high, inset 2.6 m per side — a stepped core, casing not yet on
    for (let k = 0; k < 6; k++) {
      const half = 18 - k * 2.6, y0 = D0 + k * 4.2;
      pb.add(boxGeo(V(FIELD[0] - half, y0, FIELD[2] - half), V(FIELD[0] + half, y0 + 4.2, FIELD[2] + half), 2), M.stone);
    }
    // construction ramp up the west face: from the yard (x 138) to tier 3 (x 163, y D0+12)
    {
      const ramp = new THREE.BoxGeometry(26, 0.8, 4);
      const m = new THREE.Matrix4().compose(V(150.5, D0 + 6, FIELD[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.atan2(12, 25))), V(1, 1, 1));
      pb.add(ramp, M.stone, m);
      // ramp side walls (low mud-brick parapets so the ramp reads at a glance)
      for (const dz of [-2.1, 2.1]) {
        const wall = new THREE.BoxGeometry(26, 1.0, 0.4);
        const wm = new THREE.Matrix4().compose(V(150.5, D0 + 6.6, FIELD[2] + dz),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.atan2(12, 25))), V(1, 1, 1));
        pb.add(wall, M.mud, wm);
      }
    }
    // block yard: rows of cut limestone blocks south of the pyramid
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      pb.add(boxGeo(V(162 + i * 3.2, D0, 92 + j * 2.6), V(164.4 + i * 3.2, D0 + 1.2, 93.8 + j * 2.6), 2), M.stone);
    }
    for (let i = 0; i < 3; i++) pb.add(boxGeo(V(196 + i * 0.4, D0, 90 + i * 2.4), V(198.2 + i * 0.4, D0 + 1.2, 91.6 + i * 2.4), 2), M.stone);
    // sled with a block on it, where the gang hauls (shot 1-2): flat bed + two runners
    pb.add(boxGeo(V(176.4, D0 + 0.35, 63.2), V(179.6, D0 + 0.65, 64.8), 2), M.wood);
    for (const dz of [63.35, 64.65]) pb.add(boxGeo(V(176.4, D0, dz - 0.12), V(179.6, D0 + 0.35, dz + 0.12), 2), M.wood);
    pb.add(boxGeo(V(176.9, D0 + 0.65, 63.5), V(179.1, D0 + 1.85, 64.5), 2), M.stone);
    pb.build(R);
    // finished smooth pyramids far east (in the haze — the finished Giza skyline behind the building site)
    const fin = new Batch();
    const mkPyr = (x: number, z: number, base: number, h: number) => {
      const r = base / Math.SQRT2;
      const cone = new THREE.ConeGeometry(r, h, 4, 1);
      cone.rotateY(Math.PI / 4);
      fin.add(cone, M.stone, new THREE.Matrix4().makeTranslation(x, D0 + h / 2, z));
    };
    mkPyr(330, 130, 90, 55);
    mkPyr(395, 45, 55, 32);
    mkPyr(285, 210, 40, 22);
    fin.build(R);
    // wooden fence along the site's west + south edges (kept from the Kentang kit: a work site is fenced)
    {
      const fence = new Batch();
      const post = (x: number, z: number) => fence.add(boxGeo(V(x - 0.06, D0, z - 0.06), V(x + 0.06, D0 + 1.1, z + 0.06), 1), M.wood);
      for (let z = 48; z <= 94; z += 3.25) {
        post(149.5, z);
        if (z + 3.25 <= 94.01) for (const [y0, y1] of [[0.55, 0.67], [0.9, 1.02]] as const)
          fence.add(boxGeo(V(149.45, D0 + y0, z), V(149.55, D0 + y1, z + 3.25), 1), M.wood);
      }
      for (let x = 150; x <= 208; x += 3.25) {
        post(x, 47.5);
        if (x + 3.25 <= 208.01) for (const [y0, y1] of [[0.55, 0.67], [0.9, 1.02]] as const)
          fence.add(boxGeo(V(x, D0 + y0, 47.45), V(x + 3.25, D0 + y1, 47.55), 1), M.wood);
      }
      fence.build(R);
    }
    // site scrub + sentinels (desert trees stay in every shot; nothing is "looted" here)
    const dj = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
    for (let k = 0; k < 6; k++) {
      const o = kitClone(kit, "tree_cone", 5 + dj(k + 40) * 2.5);
      if (!o) continue;
      o.position.set(214 + dj(k + 9) * 2, D0, 50 + k * 8); o.rotation.y = dj(k + 21) * 6; R.add(o);
    }
    for (const [nm, x, z, h] of [["tree_oak", 140, 104, 8], ["tree_detailed", 156, 108, 9], ["tree_fat", 172, 104, 7.5],
      ["tree_oak", 196, 108, 8.5], ["tree_default", 228, 106, 9]] as const) {
      const o = kitClone(kit, nm as string, h as number);
      if (!o) continue;
      o.position.set(x as number, D0, z as number); o.rotation.y = dj(x as number) * 6; R.add(o);
    }
    for (const [nm, x, z, h] of [["plant_bushDetailed", 147, 52, 1.3], ["plant_bushLarge", 147, 70, 1.5], ["plant_bush", 147, 88, 1.2],
      ["plant_bushDetailed", 212, 50, 1.4], ["plant_bushLarge", 212, 92, 1.6]] as const) {
      const o = kitClone(kit, nm as string, h as number);
      if (!o) continue;
      o.position.set(x as number, D0, z as number); o.rotation.y = dj(x as number + z as number) * 6; R.add(o);
    }
    // GIZA sign at the city gate (faces west, toward town) — same board as the Kentang PARIS sign, retexted
    const gizaTex = ctex("gizaSign", 700, 300, (g) => {
      g.fillStyle = "#8a5a3a"; g.fillRect(0, 0, 700, 300);
      g.fillStyle = "#f6ecd2"; g.fillRect(14, 14, 672, 272);
      g.fillStyle = "#2e2a36"; g.font = "bold 150px serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("GIZA", 350, 158);
    });
    const gizaBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.73),
      new THREE.MeshBasicMaterial({ map: gizaTex, color: 0xe6e6e6 }));
    gizaBoard.layers.set(NOINK);
    gizaBoard.position.set(GATE[0], D0 + 1.9, GATE[2]); gizaBoard.rotation.y = -Math.PI / 2;
    const gizaBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.79, 1.76), M.wood);
    gizaBack.position.set(GATE[0] + 0.04, D0 + 1.9, GATE[2]);
    const gizaPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.3, 0.12), M.wood);
    gizaPost.position.set(GATE[0], D0 + 1.15, GATE[2]);
    R.add(gizaBoard, gizaBack, gizaPost);

    // ---- worker city Heit el-Ghurab (SQUARE): mud-brick rows on the street, barracks, bakery + granary ----
    const cb = new Batch();
    // street rows: houses face the street (west row faces +x, east row faces -x)
    for (const [x, face] of [[-13, 1], [13, -1]] as const) {
      let z = 48;
      while (z < 148) {
        const w = 7 + ((z * 7) % 3), h = 4.5 + ((z * 13) % 20) / 10;
        mudHouse(cb, M, x, z + w / 2, w, 8, h, face as 1 | -1);
        z += w + 1.5;
      }
    }
    // back rows (quieter, further from the street)
    for (const zf of [62, 80, 98, 116]) for (const sx of [-1, 1]) {
      let x = 22 + ((zf * 3) % 5);
      while (x < 60) {
        const w = 7 + ((x * 5) % 3), h = 4.5 + ((x * 11) % 15) / 10;
        mudHouse(cb, M, sx * x, zf, w, 8, h, (-sx) as 1 | -1);
        x += w + 2;
      }
    }
    // barracks: long low blocks where the rotating gangs sleep (two rows, north end of the city)
    for (const [x, z] of [[-24, 132], [-24, 144], [24, 132], [24, 144]] as const) {
      cb.add(boxGeo(V(x - 10, D0, z - 3), V(x + 10, D0 + 3.6, z + 3), 2), M.mud);
      cb.add(boxGeo(V(x - 10.15, D0 + 3.6, z - 3.15), V(x + 10.15, D0 + 3.85, z + 3.15), 2), M.roof);
      for (let k = -2; k <= 2; k++) cb.add(boxGeo(V(x + k * 4 - 0.45, D0 + 1.8, z + 3), V(x + k * 4 + 0.45, D0 + 2.5, z + 3.1), 2), M.door);
    }
    // bakery (BAKERY): oven house + dome oven + chimney; granary silos beside it
    cb.add(boxGeo(V(BAKERY[0] - 5, D0, BAKERY[2] - 4), V(BAKERY[0] + 5, D0 + 5, BAKERY[2] + 4), 2), M.mud);
    cb.add(boxGeo(V(BAKERY[0] - 5.15, D0 + 5, BAKERY[2] - 4.15), V(BAKERY[0] + 5.15, D0 + 5.25, BAKERY[2] + 4.15), 2), M.roof);
    const dome = new THREE.SphereGeometry(2.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    cb.add(dome, M.mud, new THREE.Matrix4().makeTranslation(BAKERY[0] + 2.5, D0 + 5.25, BAKERY[2]));
    const chim = new THREE.CylinderGeometry(0.7, 0.95, 5, 12);
    cb.add(chim, M.mud, new THREE.Matrix4().makeTranslation(BAKERY[0] - 3, D0 + 7.5, BAKERY[2] - 2));
    // granary silos: 4 mud cylinders + cone caps, the state's bread/beer/meat stores
    for (let k = 0; k < 4; k++) {
      const sx = BAKERY[0] - 12 - (k % 2) * 5.5, sz = BAKERY[2] - 6 + Math.floor(k / 2) * 6;
      const cyl = new THREE.CylinderGeometry(2.2, 2.4, 6, 14);
      cb.add(cyl, M.mud, new THREE.Matrix4().makeTranslation(sx, D0 + 3, sz));
      const cap = new THREE.ConeGeometry(2.5, 1.8, 14);
      cb.add(cap, M.roof, new THREE.Matrix4().makeTranslation(sx, D0 + 6.9, sz));
    }
    cb.build(R);
    // bakery sign: "ROTI" board on posts at the bakery front (faces the street cameras)
    const rotiTex = ctex("rotiSign", 700, 300, (g) => {
      g.fillStyle = "#8a5a3a"; g.fillRect(0, 0, 700, 300);
      g.fillStyle = "#f6ecd2"; g.fillRect(14, 14, 672, 272);
      g.fillStyle = "#2e2a36"; g.font = "bold 130px serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("ROTI", 350, 158);
    });
    const rotiBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.73),
      new THREE.MeshBasicMaterial({ map: rotiTex, color: 0xe6e6e6 }));
    rotiBoard.layers.set(NOINK);
    rotiBoard.position.set(BAKERY[0] + 5.1, D0 + 2.1, BAKERY[2]); rotiBoard.rotation.y = Math.PI / 2;
    const rotiBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.79, 1.76), M.wood);
    rotiBack.position.set(BAKERY[0] + 5.14, D0 + 2.1, BAKERY[2]);
    for (const s of [-1, 1]) {
      const pp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), M.wood);
      pp.position.set(BAKERY[0] + 5.1, D0 + 1.1, BAKERY[2] + s * 0.52); R.add(pp);
    }
    R.add(rotiBoard, rotiBack);
    // market dressing on the city street: stalls, cart, banners, lanterns, acacia trees
    for (const [nm, x, z, h, yaw] of [
      ["stall-red", -9, 56, 3.2, 1.57], ["stall-green", -9, 64, 3.2, 1.57], ["stall-bench", -8.6, 60, 1.0, 1.57],
      ["stall-green", 9, 58, 3.2, -1.57], ["stall-red", 9, 66, 3.2, -1.57],
      ["cart", -8, 74, 2.2, 1.2], ["cart", 8, 82, 2.2, 2.4],
      ["tree_default", -18, 52, 8, 0], ["tree_oak", 18, 56, 9, 1], ["tree_default", -18, 96, 8.5, 2], ["tree_oak", 18, 100, 8, 3],
      ["tree_cone", -16, 44, 6, 0], ["tree_cone", 16, 44, 6, 1],
    ] as const) {
      const o = kitClone(kit, nm as string, h as number);
      if (!o) continue;
      o.position.set(x as number, D0, z as number); o.rotation.y = yaw as number; R.add(o);
    }
    for (let z = 50; z <= 140; z += 18) for (const sx of [-1, 1]) {
      const o = kitClone(kit, "lantern", 2.8);
      if (!o) continue;
      o.position.set(sx * 7.2, D0, z); R.add(o);
    }
    for (const sx of [-1, 1]) {
      const o = kitClone(kit, sx < 0 ? "banner-red" : "banner-green", 3.6);
      if (!o) continue;
      o.position.set(sx * 7.0, D0, 48); o.rotation.y = sx < 0 ? Math.PI : 0; R.add(o);
    }
    // flowers/bushes near the city houses — visible only in shot 10 (the twist: the city thrives)
    for (const [x, z] of [[-8, 46], [8, 47], [-12, 52], [12, 50], [6, 54], [-6, 55]] as const) {
      const o = kitClone(kit, "plant_bush", 0.45);
      if (!o) continue;
      o.position.set(x, D0, z); o.visible = false; this.sprouts.push(o); R.add(o);
    }
    void sightLines; // sight-line culling lives in buildTown (not used for Giza); kept for the next pass

    // ---- tomb field (TOMB): mastabas + stelae + dig trench + spoil heap ----
    const tb = new Batch();
    // two low mastaba tombs (flat-topped, sloping sides approximated by stacked boxes)
    for (const [x, z] of [[64, -70], [76, -80]] as const) {
      tb.add(boxGeo(V(x - 4, D0, z - 2.5), V(x + 4, D0 + 2.2, z + 2.5), 2), M.stone);
      tb.add(boxGeo(V(x - 3.2, D0 + 2.2, z - 1.9), V(x + 3.2, D0 + 3.0, z + 1.9), 2), M.stone);
    }
    // stelae rows (small inscribed slabs)
    for (let k = 0; k < 6; k++) {
      const x = 66 + (k % 3) * 3.2, z = -72 - Math.floor(k / 3) * 3.0;
      tb.add(boxGeo(V(x - 0.4, D0, z - 0.12), V(x + 0.4, D0 + 1.7, z + 0.12), 2), M.stone);
      tb.add(boxGeo(V(x - 0.55, D0, z - 0.3), V(x + 0.55, D0 + 0.25, z + 0.3), 2), M.stone);
    }
    // dig trench (shot 3): dark open cut + spoil heap beside it
    tb.add(quadUp(67, 70, -78, -76, 1.5, 1, 0.02), M.trench);
    const heap = new THREE.ConeGeometry(1.6, 1.1, 10);
    tb.add(heap, M.sand, new THREE.Matrix4().makeTranslation(71.5, D0 + 0.55, -77));
    // offering table before the main mastaba (bread + beer go here in shot 6, via cast fx)
    tb.add(boxGeo(V(69.4, D0, -74.2), V(71.4, D0 + 0.9, -73.4), 2), M.stone);
    tb.build(R);
    for (const [nm, x, z] of [["flower_redA", 68, -73], ["flower_yellowA", 72, -72], ["flower_purpleA", 70, -71]] as const) {
      const o = kitClone(kit, nm as string, 0.5);
      if (!o) continue;
      o.position.set(x as number, D0, z as number); R.add(o);
    }

    // bakery smoke (chimney tops; drift handled in update)
    const smokeT = smokeTex();
    for (const [top, n] of [[[BAKERY[0] - 3, D0 + 10, BAKERY[2] - 2], 7], [[BAKERY[0] + 2.5, D0 + 8.2, BAKERY[2]], 5]] as const)
      for (let k = 0; k < n; k++) {
        const mat = new THREE.MeshLambertMaterial({ map: smokeT, transparent: true, depthWrite: false });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        m.layers.set(NOINK);
        this.smoke.push({ m, mat, top: top as unknown as V3, k: k / n }); R.add(m);
      }
    // the CAM agent's near framing objects: built once, never passed through the sight-line filter, toggled per frame
    for (const fg of FOREGROUND) {
      const o = kitClone(kit, fg.kit, fg.s ?? 1);
      if (!o) continue;
      o.position.set(...fg.pos); o.rotation.y = fg.yaw ?? 0; o.visible = false;
      this.fgs.push({ o, a: fg.a, b: fg.b }); R.add(o);
    }
  }

  /** camera-relative sun, frozen per shot: the shot's mean view direction turned by az toward screen right, lifted by el */
  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const ss = s as ShotDef & { sunAz?: number; sunEl?: number };
    const az = THREE.MathUtils.degToRad(ss.sunAz ?? SUN_SHOT[id]?.az ?? L.az), el = THREE.MathUtils.degToRad(ss.sunEl ?? SUN_SHOT[id]?.el ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az); // screen right = (-fz, fx)
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], tau = s.tau(t), L = LIGHTS[s.light];
    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK); // sky, clouds, smoke and sun sprites live on the no-ink layer but are still rendered
    // ---- light rig (lighting.md 9.4): camera-relative sun frozen per shot, two-tone uniforms, shadow fit ----
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30); // el 7: 2 m cards throw ~16 m shadows, houses much longer
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0; // not used by the two-tone shading
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    // ---- sky, fog (colour = horizon colour, linear fogNear -> fogFar), sun disc + halo, clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showSun = s.light === "golden";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.visible = s.light !== "night";
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }
    // ---- foreground framing objects: inside their frames AND their own shot (so a crossfade layer never shows them) ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;
    // sprouts near the city houses appear only in shot 10 (the twist: the city thrives)
    for (const o of this.sprouts) o.visible = id === 10;
    for (const sm of this.smoke) {
      const u = (t * 0.11 + sm.k) % 1, sz = 3 + u * 9;
      sm.m.position.set(sm.top[0] - u * 18, sm.top[1] + u * 13 + u * u * 4, sm.top[2] + u * 3);
      sm.m.scale.set(sz, sz, 1); sm.m.quaternion.copy(cam.quaternion);
      sm.mat.opacity = 0.85 * (1 - u) ** 1.2;
    }
    // ---- cast + effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const tint = s.light === "golden" ? "#ffcf9e" : "#ffffff";
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (p.geo !== "swing" && !this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
      if (a.mat.emissiveMap) a.mat.emissive.set(tint); // legacy emissive card until the CHAR agent's cardShade lands
      a.mesh.castShadow = L.actorShadow;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const p of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y, p.z), Math.max(p.w, p.h)))) continue;
      const e = this.fx(fi++);
      e.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      e.use(!!p.soft);
      e.mesh.visible = true;
      e.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) e.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else { e.mesh.quaternion.copy(cam.quaternion); e.mesh.rotateZ(p.rot ?? 0); }
      e.mesh.scale.set(p.w, p.h, 1);
      fused.push(e);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e of fused) e.bind();
    return focus;
  }
}

/** horizontal quad facing up at height D0 + dy covering x0..x1, z0..z1 (z0 < z1) */
function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const y = D0 + dy, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
