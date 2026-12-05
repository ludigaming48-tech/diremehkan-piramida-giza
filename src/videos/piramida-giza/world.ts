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
import { ctex, sandHD, stoneHD, cloudHD, beam, roofHD } from "./paint";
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
    M.street = lam("streetHD", () => ({ map: stoneHD("streetHD", ["#cbb184", "#bfa87a", "#d6c096", "#b89a6c"], "#6b4f33") })); // §8: mortar #7d6242 -> #6b4f33 (lebih gelap — langkah luminance di sambungan tembus Sobel T=120)
    M.mud = lam("mudHD", () => ({ map: stoneHD("mudHD", ["#cbb184", "#c2a878", "#d6c096", "#b89a6c"], "#6b4f33") })); // §8: mortar #7d6242 -> #6b4f33 (sama — dinding bata lumpur harus terbaca kursusnya)
    M.roof = lam("roofMud", () => ({ map: roofHD("#9a7a52") })); // v2 §8: dulu flat color #9a7a52 (atap kota = bidang datar di wides) — kini roofHD (kursus genteng + bayangan, sudah ada di paint.ts)
    M.stone = lam("pyrStone", () => ({ map: stoneHD("pyrStone", ["#d8c49a", "#cdb488", "#e2d2ac", "#c4ab7e"], "#6b4f33") })); // §8: mortar #7d6242 -> #6b4f33 (sambungan batu piramida tak terbaca, bidang datar raksasa)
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
    // §8: 6 cone lollipop -> campuran oak/detailed/fat/default (siluet kanopi beda-beda, hijau gelap = piksel
    // gelap + tepi; cone identik = "pohon lollipop" di f100/f1350)
    const SCRUB_TREES = ["tree_oak", "tree_detailed", "tree_fat", "tree_default", "tree_oak", "tree_detailed"] as const;
    for (let k = 0; k < 6; k++) {
      const o = kitClone(kit, SCRUB_TREES[k], 5 + dj(k + 40) * 2.5);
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
    // §8: gerbang utara di ujung jalan (0,152) — penanda vanishing point S7a/S4a; memecah pita dune datar
    // di horizon (f1180: 20% atas = dune polos) + spanduk merah = keluarga hue baru di frame tulang/kota
    cb.add(boxGeo(V(-5.2, D0, 151.2), V(-3.7, D0 + 6.5, 152.8), 2), M.mud);
    cb.add(boxGeo(V(3.7, D0, 151.2), V(5.2, D0 + 6.5, 152.8), 2), M.mud);
    cb.add(boxGeo(V(-5.2, D0 + 5.6, 151.2), V(5.2, D0 + 6.4, 152.8), 2), M.mud);
    // batu-batu di kaki dune, tepi jalan utara (bayangan keras = piksel gelap di horizon)
    for (const [bx, bz, bs] of [[-8, 158, 1.1], [7, 160, 0.9], [-12, 162, 1.3]] as const)
      cb.add(boxGeo(V(bx - bs / 2, D0, bz - bs / 2), V(bx + bs / 2, D0 + bs * 0.7, bz + bs / 2), 2), M.stone);
    cb.build(R);
    // spanduk merah di muka selatan gerbang + 2 palem mengapit (siluet gelap di horizon)
    {
      const bn = kitClone(kit, "banner-red", 3.6);
      if (bn) { bn.position.set(0, D0, 150.9); bn.rotation.y = Math.PI; R.add(bn); }
      for (const [px, pz] of [[-10, 156], [10, 156]] as const) {
        const pl = kitClone(kit, "tree_default", 9);
        if (!pl) continue;
        pl.position.set(px, D0, pz); R.add(pl);
      }
    }
    // v2: papan ROTI v1 DIHAPUS (still f720/f800) — rotiBack kayu (0,06 tebal, LEBIH BESAR dari plane) diletakkan di TIMUR
    // plane (x -10,86 vs -10,9) sehingga MENUTUPI muka "ROTI" dari kamera jalan: yang terlihat papan cokelat kosong
    // + tiangnya menutupi huruf "I" papan v2 "ROTI + BIR SETIAP HARI". Papan v2 signRotiBir (di bawah) menggantikannya.
    // market dressing on the city street: stalls, cart, banners, lanterns, acacia trees
    for (const [nm, x, z, h, yaw] of [
      ["stall-red", -9, 56, 3.2, 1.57], ["stall-green", -9, 64, 3.2, 1.57], ["stall-bench", -8.6, 60, 1.0, 1.57],
      ["stall-green", 9, 58, 3.2, -1.57], ["stall-red", 9, 66, 3.2, -1.57],
      ["cart", -8, 74, 2.2, 1.2], ["cart", 8, 82, 2.2, 2.4],
      ["tree_default", -18, 52, 8, 0], ["tree_oak", 18, 56, 9, 1], ["tree_default", -18, 96, 8.5, 2], ["tree_oak", 18, 100, 8, 3],
      ["tree_oak", -16, 36, 7, 0], ["tree_default", 16, 44, 7, 1], // §8: cone lollipop -> oak/default (v2: cone (-16,44) PINDAH ke (-16,36) — di lokasi lama toko roti kini berdiri (BAKERY z=44))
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
    // ---- v2 DENSITAS (DESIGN-V2.md §2; L 05:32 tekstur per objek) ----
    // Papan bertulis (pola ROTI sign): teks = tepi padat + konten diegetik. Kain kotak-kotak + papan
    // hieroglif + karung/pot + meja + koper emas = tiap frame punya prop detail bertekstur.
    const signTex = (key: string, lines: string[], fontPx: number) => ctex(key, 700, 300, (g) => {
      g.fillStyle = "#8a5a3a"; g.fillRect(0, 0, 700, 300);
      g.fillStyle = "#f6ecd2"; g.fillRect(14, 14, 672, 272);
      g.fillStyle = "#2e2a36"; g.font = `bold ${fontPx}px serif`; g.textAlign = "center"; g.textBaseline = "middle";
      lines.forEach((ln, i) => g.fillText(ln, 350, 158 + (i - (lines.length - 1) / 2) * (fontPx + 10)));
    });
    const board = (key: string, lines: string[], fontPx: number, x: number, y: number, z: number, w: number, h: number, rotY: number, posts = true) => {
      const tex = signTex(key, lines, fontPx);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: 0xe6e6e6 }));
      m.layers.set(NOINK); m.position.set(x, y, z); m.rotation.y = rotY; R.add(m);
      const nx = Math.sin(rotY), nz = Math.cos(rotY), lx = Math.cos(rotY), lz = -Math.sin(rotY);
      const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.06), M.wood);
      back.position.set(x - nx * 0.05, y, z - nz * 0.05); back.rotation.y = rotY; R.add(back);
      const postH = y - h / 2 - D0;
      if (posts && postH > 0.2) for (const s of [-1, 1]) {
        const pp = new THREE.Mesh(new THREE.BoxGeometry(0.12, postH, 0.12), M.wood);
        pp.position.set(x + lx * s * (w / 2 - 0.15), D0 + postH / 2, z + lz * s * (w / 2 - 0.15)); R.add(pp);
      }
    };
    // stakes diegetik: "20.000 PEKERJA" di tepi utara site (menghadap tenggara, ke kamera S8b + pekerja);
    // "100.000+ TULANG" di ujung utara jalan (menghadap selatan, ke kamera S7); "ROTI + BIR" di fasad toko.
    board("sign20000", ["20.000 PEKERJA"], 85, 162, D0 + 2.0, 47.5, 3.4, 1.5, Math.PI / 4);
    board("signTulang", ["100.000+ TULANG"], 70, 0, D0 + 1.8, 118, 3.0, 1.2, Math.PI); // v2 FIX (still f1180): dulu rotY 0 = muka ke +z (utara, MEMBELAKANGI kamera S7 di selatan) — yang terlihat punggung kayu kosong; kini rotY PI = muka ke selatan, ke kamera S7
    board("signRotiBir", ["ROTI + BIR", "SETIAP HARI"], 75, -10.9, D0 + 2.6, 45.5, 2.2, 1.0, Math.PI / 2);
    // papan kios bertulis (menempel di depan kios, tanpa tiang)
    board("signGandum", ["GANDUM"], 130, -8.3, D0 + 2.0, 64, 0.9, 0.4, Math.PI / 2, false);
    board("signBir", ["BIR"], 130, 8.3, D0 + 2.0, 58, 0.9, 0.4, -Math.PI / 2, false);
    board("signDaging", ["DAGING"], 130, 8.3, D0 + 2.0, 66, 0.9, 0.4, -Math.PI / 2, false);
    // §8e fix2 — gantungan dinding tenun di fasad timur toko (di atas papan ROTI signRotiBir,
    // x -10,9 y D0+2,6 z 45,5 2,2x1,0 rotY PI/2): SATU tuas warna permukaan BESAR untuk jreng
    // (kilts §8e terlalu kecil di frame — colours +381 saja). Pita indigo/madder/oker/malachite
    // (palet celup §8e, redup) + border oker + rombus krem = pola tenun Mesir, "masuk akal".
    // Terlihat di f720 (x 8–44%, y 28–41%) + f800 (x 39–74%, y 2–24%), dihitung proyeksi —
    // di atas papan ROTI (celah ~1–2%), di bawah atap (y D0+4,7 < D0+5), tak sentuh oven/karakter.
    // Permukaan total 3,08 m² — tuas jreng terbesar di 6 frame §8.
    const tapestryTex = ctex("tapestryBakery", 512, 320, (g) => {
      const bands = ["#41597a", "#9e4a38", "#a8823c", "#5f6b4a"];
      bands.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 80, 512, 80); });
      for (let x = 0; x < 512; x++) { // lipatan halus (seperti bannerTex)
        const s = Math.sin((x / 512) * Math.PI * 8);
        g.fillStyle = s > 0 ? `rgba(255,235,215,${0.06 * s})` : `rgba(40,20,20,${-0.08 * s})`;
        g.fillRect(x, 0, 1, 320);
      }
      g.fillStyle = "#efe2c2"; // garis pemisah antar pita
      for (let i = 1; i < 4; i++) g.fillRect(0, i * 80 - 3, 512, 6);
      g.strokeStyle = "#d1aa5c"; g.lineWidth = 10; g.strokeRect(8, 8, 496, 304); // border oker
      const diamond = (cx: number, cy: number, r: number) => {
        g.fillStyle = "#efe2c2"; g.beginPath();
        g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy);
        g.closePath(); g.fill();
      };
      for (let k = 0; k < 5; k++) { diamond(64 + k * 96, 40, 22); diamond(64 + k * 96, 280, 22); }
    });
    const tapestry = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.4), lam("tapestryBakery", () => ({ map: tapestryTex })));
    tapestry.layers.set(NOINK); tapestry.position.set(-10.95, D0 + 4.0, 45.5); tapestry.rotation.y = Math.PI / 2; R.add(tapestry);
    // nisan berukir: papan hieroglif di muka selatan stela utama (69.2,-75), dekat meja sesaji
    const glyphTex = ctex("glyphV2", 256, 512, (g) => {
      g.fillStyle = "#e2d5bc"; g.fillRect(0, 0, 256, 512);
      g.fillStyle = "#5a4632";
      for (let row = 0; row < 6; row++) for (let col = 0; col < 3; col++) {
        const x = 20 + col * 75, y = 20 + row * 80, k = (row * 3 + col) % 4;
        if (k === 0) g.fillRect(x, y, 36, 50);
        else if (k === 1) { g.beginPath(); g.arc(x + 18, y + 25, 18, 0, Math.PI * 2); g.fill(); }
        else if (k === 2) { g.fillRect(x + 14, y, 8, 50); g.fillRect(x, y + 20, 36, 8); }
        else { g.beginPath(); g.arc(x + 18, y + 12, 12, 0, Math.PI * 2); g.fill(); g.fillRect(x + 14, y + 24, 8, 26); }
      }
    });
    const glyph = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.5), lam("glyphV2", () => ({ map: glyphTex })));
    glyph.layers.set(NOINK); glyph.position.set(69.2, D0 + 0.9, -74.84); R.add(glyph);
    // taplak meja kotak-kotak (merah-putih) di meja makan S8 — tepi padat di frame reveal
    const clothTex = ctex("clothCheckV2", 512, 256, (g) => {
      for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? "#b03a2e" : "#f6ecd2"; g.fillRect(i * 64, j * 64, 64, 64);
      }
    });
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.3), lam("clothV2", () => ({ map: clothTex })));
    cloth.layers.set(NOINK); cloth.rotation.x = -Math.PI / 2; cloth.position.set(170, D0 + 0.87, 62); R.add(cloth);
    // §8: api oven — dulu 1 bidang oranye DATAR (0.6x0.8, #ff7a1a) = persegi terang tanpa detail (f720).
    // Kini 3 lidah api berlapis (merah/oranye/kuning/putih, siluet keras = tepi Sobel) + bara + jelaga di dinding.
    const flameTex = () => ctex("flameV2", 128, 160, (g) => {
      const tongue = (cx: number, w: number, h: number, col: string) => {
        g.fillStyle = col; g.beginPath();
        g.moveTo(cx - w / 2, 160);
        g.bezierCurveTo(cx - w * 0.7, 160 - h * 0.5, cx - w * 0.25, 160 - h * 0.85, cx, 160 - h);
        g.bezierCurveTo(cx + w * 0.25, 160 - h * 0.85, cx + w * 0.7, 160 - h * 0.5, cx + w / 2, 160);
        g.closePath(); g.fill();
      };
      tongue(64, 110, 130, "#d9381e"); tongue(64, 78, 105, "#ff7a1a");
      tongue(64, 44, 72, "#ffd23e"); tongue(64, 20, 42, "#fff6c8");
    });
    const flame = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.0),
      new THREE.MeshBasicMaterial({ map: flameTex(), transparent: true }));
    flame.layers.set(NOINK); flame.position.set(-10.82, D0 + 0.75, 44); flame.rotation.y = Math.PI / 2; R.add(flame);
    // bara di dasar mulut oven (titik terang di depan bukaan gelap)
    for (const [ex, ey, ez, ec] of [[-10.86, D0 + 0.28, 43.7, 0xff5a00], [-10.86, D0 + 0.26, 43.95, 0xffb347],
      [-10.86, D0 + 0.3, 44.2, 0xff5a00], [-10.86, D0 + 0.25, 44.35, 0xffb347]] as const) {
      const em = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: ec }));
      em.layers.set(NOINK); em.position.set(ex, ey, ez); R.add(em);
    }
    // jelaga di dinding di atas mulut oven (noda gelap = piksel gelap + kontras dgn dinding terang)
    const sootTex = () => ctex("sootV2", 256, 256, (g) => {
      const gr = g.createRadialGradient(128, 200, 10, 128, 200, 130);
      gr.addColorStop(0, "rgba(20,12,8,0.85)"); gr.addColorStop(0.6, "rgba(20,12,8,0.45)"); gr.addColorStop(1, "rgba(20,12,8,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    });
    const soot = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4),
      new THREE.MeshBasicMaterial({ map: sootTex(), transparent: true, depthWrite: false }));
    soot.layers.set(NOINK); soot.position.set(-10.88, D0 + 2.3, 44); soot.rotation.y = Math.PI / 2; R.add(soot);
    // adonan + penggiling di meja adonan; gulungan + tempat tinta di meja gulungan
    const dough = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), lam("doughV2", () => ({ color: "#e8d5a8" })));
    dough.scale.y = 0.45; dough.position.set(-8.5, D0 + 0.55, 44.0); R.add(dough); // §8e fix1 (B): dulu (-9.15,45.1) di tepi selatan meja — GAGAL (f800 §8e adonan tak tersentuh tangan, tangan di balik meja); kini di BANGKU RENDAH (-8,5,44,0; atas 0,5 m) SEBARIS BIDIK melalui tangan pengulen (-9,0,44,5): tangan sh+0,15*HH (~0,48 m) mendarat DI ATAS adonan (0,44-0,66 m) (dihitung proyeksi)
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8), M.wood);
    pin.rotation.z = Math.PI / 2; pin.position.set(-9.2, D0 + 0.95, 45.25); R.add(pin);
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.6, 10), lam("papyrusV2", () => ({ color: "#f2e8c8" })));
    scroll.rotation.z = Math.PI / 2; scroll.position.set(67.6, D0 + 0.92, -76.6); R.add(scroll); // §8b: dulu panjang 0,9 m di tengah (67.8) = bentang 90% frame, menutup mulut/dagu Herodotus; kini 0,6 m geser barat (67.3..67.9) — mulut bebas, pena (67.55) di atas gulungan
    const ink = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.12, 8), M.door);
    ink.position.set(67.95, D0 + 0.92, -76.4); R.add(ink); // §8b: dulu (68.2) = tepi kiri frame; kini di ujung timur gulungan
    // koper emas (taruhan S2 + tertinggal S10) di (183,75)
    const gold = lam("goldV2", () => ({ color: "#d9a441" }));
    const sc = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.25), gold);
    sc.position.set(183, D0 + 0.22, 75); sc.rotation.y = 0.4; R.add(sc);
    const scLid = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.06, 0.27), lam("goldDarkV2", () => ({ color: "#b8862e" })));
    scLid.position.set(183, D0 + 0.47, 75); scLid.rotation.y = 0.4; R.add(scLid);
    const scHandle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), M.door);
    scHandle.position.set(183, D0 + 0.53, 75); scHandle.rotation.y = 0.4; R.add(scHandle);
    // --- batch: meja + rak + mulut oven + karung + pot + sled kedua + blok + kerangka-A ---
    const v2b = new Batch();
    // mulut oven (bukaan gelap di fasad timur toko, x=-11) + lengkung batu di atasnya
    v2b.add(boxGeo(V(-11.2, D0 + 0.2, 43.5), V(-10.9, D0 + 1.4, 44.5), 2), M.door);
    v2b.add(boxGeo(V(-11.25, D0 + 1.4, 43.4), V(-10.85, D0 + 1.6, 44.6), 2), M.stone);
    // meja adonan (-10,45.5) + kaki
    v2b.add(boxGeo(V(-10.8, D0 + 0.8, 45.0), V(-9.2, D0 + 0.9, 46.0), 2), M.wood);
    for (const [lx, lz] of [[-10.7, 45.1], [-9.3, 45.1], [-10.7, 45.9], [-9.3, 45.9]] as const)
      v2b.add(boxGeo(V(lx, D0, lz), V(lx + 0.1, D0 + 0.8, lz + 0.1), 2), M.wood);
    // bangku rendah uleni (-8.5,44.0) + kaki — §8e fix1 (B): adonan di atasnya (bukan di meja utama 0,9 m —
    // tangan pengulen duduk tak sampai); atas 0,5 m < bahu duduk 0,59 m, jadi bangku tak menutupi badan.
    v2b.add(boxGeo(V(-9.1, D0 + 0.45, 43.7), V(-7.9, D0 + 0.5, 44.3), 2), M.wood);
    for (const [lx, lz] of [[-9.0, 43.8], [-8.0, 43.8], [-9.0, 44.2], [-8.0, 44.2]] as const)
      v2b.add(boxGeo(V(lx, D0, lz), V(lx + 0.1, D0 + 0.45, lz + 0.1), 2), M.wood);
    // rak roti di fasad (x -11..-10.4, z 47..48) + roti di rak bawah
    v2b.add(boxGeo(V(-10.9, D0, 47.1), V(-10.8, D0 + 1.6, 47.2), 2), M.wood);
    v2b.add(boxGeo(V(-10.9, D0, 47.9), V(-10.8, D0 + 1.6, 48.0), 2), M.wood);
    v2b.add(boxGeo(V(-11.0, D0 + 0.7, 47.0), V(-10.4, D0 + 0.75, 48.0), 2), M.wood);
    v2b.add(boxGeo(V(-11.0, D0 + 1.3, 47.0), V(-10.4, D0 + 1.35, 48.0), 2), M.wood);
    for (const lz of [47.25, 47.5, 47.75] as const)
      v2b.add(boxGeo(V(-10.75, D0 + 0.75, lz), V(-10.45, D0 + 0.95, lz + 0.2), 2), gold);
    // meja makan (170,62) + kaki + 2 bangku
    v2b.add(boxGeo(V(168.9, D0 + 0.75, 61.4), V(171.1, D0 + 0.85, 62.6), 2), M.wood);
    for (const [lx, lz] of [[169.1, 61.6], [170.9, 61.6], [169.1, 62.4], [170.9, 62.4]] as const)
      v2b.add(boxGeo(V(lx, D0, lz), V(lx + 0.12, D0 + 0.75, lz + 0.12), 2), M.wood);
    v2b.add(boxGeo(V(168.9, D0 + 0.4, 60.9), V(171.1, D0 + 0.5, 61.2), 2), M.wood);
    v2b.add(boxGeo(V(168.9, D0 + 0.4, 62.8), V(171.1, D0 + 0.5, 63.1), 2), M.wood);
    // meja tulang (0,110) + kaki
    v2b.add(boxGeo(V(-0.9, D0 + 0.8, 109.5), V(0.9, D0 + 0.9, 110.5), 2), M.stone);
    for (const [lx, lz] of [[-0.8, 109.6], [0.7, 109.6], [-0.8, 110.4], [0.7, 110.4]] as const)
      v2b.add(boxGeo(V(lx, D0, lz), V(lx + 0.12, D0 + 0.8, lz + 0.12), 2), M.stone);
    // meja gulungan (67.8,-76.6) + kaki — §8: PINDAH ke SELATAN Herodotus (antara dia dan kamera S3b),
    // jadi foreground ledge bawah frame; dulu (-73.9..-73.1) = di utara = di belakang punggungnya
    v2b.add(boxGeo(V(67.2, D0 + 0.75, -77.0), V(68.4, D0 + 0.85, -76.2), 2), M.wood);
    for (const [lx, lz] of [[67.3, -76.9], [68.2, -76.9], [67.3, -76.3], [68.2, -76.3]] as const)
      v2b.add(boxGeo(V(lx, D0, lz), V(lx + 0.1, D0 + 0.75, lz + 0.1), 2), M.wood);
    // karung gandum di jalan + pot tanah di depan rumah
    const sackM = lam("sackV2", () => ({ color: "#a8744a" }));
    for (const [x, z] of [[-8, 57], [-8, 63], [8, 59], [8, 65], [-9, 46], [-6, 48]] as const) // §8b: karung (-8,43) = kubus cokelat raksasa di TENGAH foreground S5b, menutup pengulen + meja adonan (still f800 §8); kini (-6,48) = tepi kanan frame, di luar sumbu bidik S5b
      v2b.add(boxGeo(V(x - 0.3, D0, z - 0.3), V(x + 0.3, D0 + 0.5, z + 0.3), 2), sackM);
    const potM = lam("potV2", () => ({ color: "#b5793a" }));
    for (const [x, z] of [[-11, 50], [11, 52], [-11, 60], [11, 62]] as const)
      v2b.add(new THREE.CylinderGeometry(0.32, 0.24, 0.65, 10), potM, new THREE.Matrix4().makeTranslation(x, D0 + 0.32, z));
    // sled kedua kosong (190,58) + blok tambahan tersebar di block yard
    v2b.add(boxGeo(V(188.4, D0 + 0.35, 57.2), V(191.6, D0 + 0.65, 58.8), 2), M.wood);
    for (const dz of [57.35, 58.65]) v2b.add(boxGeo(V(188.4, D0, dz - 0.12), V(191.6, D0 + 0.35, dz + 0.12), 2), M.wood);
    for (const [x, z] of [[176, 96], [179.5, 94.5], [164, 100.5]] as const)
      v2b.add(boxGeo(V(x, D0, z), V(x + 2.4, D0 + 1.2, z + 1.8), 2), M.stone);
    // kerangka-A kayu di samping ramp (145,72) — alat pengungkit balok
    const af = (cx: number, ang: number) => new THREE.Matrix4().compose(V(cx, D0 + 1.75, 72),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, ang)), V(1, 1, 1));
    v2b.add(new THREE.BoxGeometry(0.3, 4, 0.3), M.wood, af(144.25, 0.35));
    v2b.add(new THREE.BoxGeometry(0.3, 4, 0.3), M.wood, af(145.75, -0.35));
    v2b.add(boxGeo(V(144, D0 + 2.5, 71.85), V(146, D0 + 2.8, 72.15), 2), M.wood);
    // blok kerja yang dipalu di S4c (4.2,57.5) — di depan pekerja palu, di jalan kota
    v2b.add(boxGeo(V(3.9, D0, 57.2), V(4.5, D0 + 0.5, 57.8), 2), M.stone);
    v2b.build(R);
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
