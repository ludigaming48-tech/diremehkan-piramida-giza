// Timeline of the Piramida Giza short (serial "Yang Diremehkan, Ternyata…" #8): shots timed to audio/words.json
// (151 kata, 63,43 dtk, TOTAL = 1903 frame), camera grammar from the Kentang v3 template: continuous slow
// push-ins; symmetric ease-in-out glides ~23 f; big reframes are cuts; impacts are 7-frame kicks that flip sign
// every frame; no hand-held float.
// FAKTA WAJIB (STUDY.md §c): sistemnya kerja wajib bergilir + jatah roti/bir/daging dari lumbung negara, BUKAN
// upah uang modern — kata "gaji" dalam arti modern TIDAK PERNAH dipakai di visual/teks kinetik. Isu Yahudi membangun piramida
// TIDAK disebut sama sekali. Tahun kartu besar: 1988 (Heit el-Ghurab mulai digali).
// Places (world coords, ground y = D0 = 6): pyramid construction site east [180, D0, 70] (stepped pyramid +
// ramp + block yard), worker city (Heit el-Ghurab) around the square [0, D0, 44] (mud-brick rows, bakery,
// granary), tomb field north-west [70, D0, -75] (stelae + offerings), city gate + GIZA sign at [150, D0, 48].
export const FPS = 30;
export const TOTAL = 1903; // ceil(63.43 * 30)
export const D0 = 6.0; // ground height (m)
export const FIELD: V3 = [180, D0, 70]; // pyramid construction site centre
export const GATE: V3 = [150, D0, 48]; // city gate + GIZA sign
export const SQUARE: V3 = [0, D0, 44]; // worker city street
export const TOMB: V3 = [70, D0, -75]; // tomb field (dig site + workers' cemetery)
export const BAKERY: V3 = [-16, D0, 70]; // bakery + granary, west of the city street
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
const lin = (pts: [number, number][], x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
};

// ---------------- shots (frames from words.json; see research/08-piramida-giza/script.txt) ----------------
export type Light = "day" | "golden" | "night";
export type Crowd = "site" | "city" | "tomb" | "dig" | "none";
export type ShotDef = { id: number; a: number; b: number; light: Light; crowd: Crowd; tau: (t: number) => number };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 225, light: "golden", crowd: "site", tau: (t) => t }, // HOOK: mitos Hollywood — regu menyeret balok batu ke piramida
  { id: 2, a: 225, b: 343, light: "golden", crowd: "site", tau: (t) => t }, // MITOS TERTANAM: mandor + pekerja tegang, "selama puluhan tahun"
  { id: 3, a: 343, b: 459, light: "day", crowd: "dig", tau: (t) => t }, // PIVOT: "Tapi arkeologi berkata lain" — gali 1988, kartu 1988
  { id: 4, a: 459, b: 771, light: "day", crowd: "city", tau: (t) => t }, // KOTA PEKERJA: crane atas jalan kota — jalan, bengkel, rumah
  { id: 5, a: 771, b: 931, light: "day", crowd: "city", tau: (t) => t }, // LUMBUNG: toko roti raksasa + lumbung, roti/bir/daging
  { id: 6, a: 931, b: 1275, light: "day", crowd: "tomb", tau: (t) => t }, // KUBURAN: pekerja dikubur hormat, roti+bir bekal akhirat, nisan
  { id: 7, a: 1275, b: 1513, light: "day", crowd: "site", tau: (t) => t }, // REGU + JATAH: regu bernama, jatah roti/bir/daging
  { id: 8, a: 1513, b: 1742, light: "golden", crowd: "site", tau: (t) => t }, // KOREKSI: wajib+bergilir, bukan budak asing yang dicambuk
  { id: 9, a: 1742, b: 1848, light: "golden", crowd: "site", tau: (t) => t }, // TWIST: piramida + pekerja dihormati, wide emas
  { id: 10, a: 1848, b: TOTAL, light: "golden", crowd: "site", tau: (t) => t }, // PENUTUP: crane-out — "bukan budak yang dirantai"
];
/** crossfades (frames) at place/time changes; a white 4-frame flash at the start of shot 3 (the pivot + 1988 card) */
export const XFADE: Record<number, number> = { 3: 8, 4: 8, 5: 8, 6: 8, 7: 8, 9: 8 };
export const FLASH_AT = 343;

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
/** layers to draw at frame f: base shot, plus the next shot fading in during a crossfade */
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
/** reference camera ease: symmetric smootherstep (attack = release, ~10 f each on a 23 f move) */
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 40, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mix(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
const T = (f: number) => f / FPS;
/** push-in factor since f0: the subject grows ~rate per frame; `punch` raises it (with 8 f soft edges) for the first n frames */
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
/** dolly push: camera slides toward the look point by factor k */
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
/** zoom push (camera stays put, for lenses next to walls/houses): tan(fov/2) shrinks by k */
const zoom = (pos: V3, look: V3, fov: number, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos, look, fov: (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * k), ...rest });

// ---- framings (f -> camera); each pushes in from the frame its key starts ----
// shot 1 (hook, golden site): wide of the hauling gang + stepped pyramid -> MS of the gang + overseer
const S1a = (f: number) => dolly([171, D0 + 2.6, 57], [180, D0 + 1.6, 70], pushK(f, 0, 0.0025), { fov: 44 });
const S1b = (f: number) => dolly([176, D0 + 1.8, 62], [180, D0 + 1.5, 70], pushK(f, 60, 0.002), { fov: 40, roll: -0.03 });
// shot 2 (myth, golden site): overseer CU-ish -> straining workers MS (cut on "tertanam", f ~262)
const S2a = (f: number) => dolly([178, D0 + 2.0, 61], [183, D0 + 1.6, 67], pushK(f, 225, 0.002), { fov: 38 });
const S2b = (f: number) => dolly([175.5, D0 + 1.7, 63.5], [179, D0 + 1.4, 69], pushK(f, 262, 0.0025), { fov: 36 });
// shot 3 (pivot, dig at the tomb field): high over the trench -> archaeologist CU (1988 card on f 437)
const S3a = (f: number) => dolly([62, D0 + 7, -84], [70, D0 + 1, -75], pushK(f, 343, 0.002), { fov: 46 });
const S3b = (f: number) => dolly([66.5, D0 + 1.9, -79.5], [70, D0 + 1.3, -75], pushK(f, 400, 0.0025), { fov: 36 });
// shot 4 (worker city): high crane down the main street -> street level, city life
const S4a = (f: number) => zoom([0, D0 + 9, 36], [-1, D0 + 2, 54], 50, pushK(f, 459, 0.002));
const S4b = (f: number) => zoom([0, D0 + 5.5, 45], [-1, D0 + 1.5, 51], 40, pushK(f, 560, 0.002));
const S4c = (f: number) => dolly([0.5, D0 + 3.5, 43], [-1.5, D0 + 1.9, 52], pushK(f, 660, 0.002, 0.006, 30), { fov: 42 });
// shot 5 (bakery + granary): bakery wide (ovens + smoke) -> baker CU with bread
const S5a = (f: number) => dolly([-10, D0 + 2.4, 60], [-16, D0 + 1.5, 70], pushK(f, 771, 0.002), { fov: 44 });
const S5b = (f: number) => dolly([-13.5, D0 + 1.8, 65.5], [-16, D0 + 1.6, 70], pushK(f, 850, 0.0025), { fov: 36 });
// shot 6 (tomb field): stelae wide -> offerings CU (bread + beer before the tomb, "lengkap", f ~1124)
const S6a = (f: number) => dolly([62, D0 + 3.5, -84], [70, D0 + 1.2, -75], pushK(f, 931, 0.002), { fov: 44 });
const S6b = (f: number) => dolly([67, D0 + 1.7, -79], [70, D0 + 1.1, -75], pushK(f, 1050, 0.0025), { fov: 36 });
const S6c = (f: number) => dolly([68.5, D0 + 1.6, -77.5], [70.5, D0 + 1.0, -74.5], pushK(f, 1150, 0.0025), { fov: 34 });
// shot 7 (rations at the site): gangs standing in rows -> ration hand-over CU ("roti, bir, daging", f ~1440)
const S7a = (f: number) => dolly([170, D0 + 3.5, 56], [180, D0 + 1.2, 70], pushK(f, 1275, 0.002), { fov: 44 });
const S7b = (f: number) => dolly([176.5, D0 + 1.8, 63], [180, D0 + 1.5, 69.5], pushK(f, 1400, 0.0025), { fov: 36 });
// shot 8 (correction, golden site): overseer + roster -> workers walking off in shifts (cut on "bukan budak", f 1687)
const S8a = (f: number) => dolly([175, D0 + 1.9, 62], [180, D0 + 1.6, 69], pushK(f, 1513, 0.002), { fov: 38 });
const S8b = (f: number) => dolly([172, D0 + 2.2, 58], [178, D0 + 1.4, 66], pushK(f, 1620, 0.002), { fov: 42 });
// shot 9 (twist, golden): high wide over site + pyramid, honoured workers in frame
const S9a = (f: number) => dolly([164, D0 + 12, 44], [185, D0 + 1, 75], pushK(f, 1742, 0.0016), { fov: 44 });
// shot 10 (closing, golden): crane-out wide, pyramid + city + low sun
const S10a = (f: number) => dolly([158, D0 + 14, 40], [185, D0 + 2, 75], pushK(f, 1848, 0.0016), { fov: 46 });

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 60, dur: 30, s: S1b },
  ],
  2: [
    { f: 225, s: S2a },
    { f: 262, cut: true, s: S2b }, // cut on "tertanam"
  ],
  3: [
    { f: 343, s: S3a },
    { f: 400, dur: 24, s: S3b },
  ],
  4: [
    { f: 459, s: S4a },
    { f: 560, dur: 18, s: S4b },
    { f: 660, dur: 20, s: S4c },
  ],
  5: [
    { f: 771, s: S5a },
    { f: 850, dur: 24, s: S5b },
  ],
  6: [
    { f: 931, s: S6a },
    { f: 1050, cut: true, s: S6b }, // cut on "kuburan"
    { f: 1150, cut: true, s: S6c }, // cut on "lengkap"
  ],
  7: [
    { f: 1275, s: S7a },
    { f: 1400, dur: 24, s: S7b },
  ],
  8: [
    { f: 1513, s: S8a },
    { f: 1620, cut: true, s: S8b }, // cut on "wajib dan bergilir"
  ],
  9: [{ f: 1742, s: S9a }],
  10: [{ f: 1848, s: S10a }],
};

// impact kicks: the image offset flips sign every frame, decays to 0 in 7 f; they start on the first frame
// at/after the event. One kick: "bukan budak" (56,24 dtk, f 1687) — the correction lands.
export const KICK_T = 56.24;
const KICKS: [number, number][] = [[KICK_T, 1.2]];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const c = run(CAMS[id], f), a = kickAt(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};
/** frame at which the current key's move has finished (for picking billboard views per key, not per frame) */
export const keyEnd = (id: number, f: number) => {
  let e = 0;
  for (const k of CAMS[id]) if (f >= k.f) e = k.f + (k.cut ? 0 : k.dur ?? 24);
  return Math.max(f, e);
};

// ---------------- lens: depth of field + foreground framing ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const eyesAt = (x: number, z: number) => (f: number): V3 => [x, D0 + 1.6, z];
export const DOF: Dof[] = [
  { f: 0, cInf: 12, focus: eyesAt(180, 70) }, // hook: gang sharp, pyramid soft
  { f: 60, dur: 30, cInf: 14, focus: eyesAt(180, 70) },
  { f: 225, cInf: 12, focus: eyesAt(183, 67) }, // overseer
  { f: 262, cInf: 14, focus: eyesAt(179, 69) }, // straining workers
  { f: 343, cInf: 0 }, // dig aerial (establishing)
  { f: 400, dur: 24, cInf: 12, focus: eyesAt(70, -75) }, // archaeologist CU
  { f: 459, cInf: 0 }, // city crane (establishing)
  { f: 660, dur: 20, cInf: 10, focus: eyesAt(-1.5, 52) }, // street level
  { f: 771, cInf: 0 }, // bakery wide
  { f: 850, dur: 24, cInf: 12, focus: eyesAt(-16, 70) }, // baker CU
  { f: 931, cInf: 0 }, // tomb wide
  { f: 1050, cInf: 12, focus: eyesAt(70, -75) }, // stelae
  { f: 1150, cInf: 14, focus: () => [70.5, D0 + 1.0, -74.5] }, // offerings CU
  { f: 1275, cInf: 0 }, // gangs wide
  { f: 1400, dur: 24, cInf: 12, focus: eyesAt(180, 69.5) }, // ration hand-over
  { f: 1513, cInf: 12, focus: eyesAt(180, 69) }, // overseer + roster
  { f: 1620, cInf: 10, focus: eyesAt(178, 66) }, // shifts walking off
  { f: 1742, cInf: 0 }, // twist wide
  { f: 1848, cInf: 0 }, // closing wide
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
/** what the lens focuses on (DOF): the DOF table's focus point, else the camera look point */
export const focusAt = (id: number, f: number): V3 => {
  const d = dofAt(f);
  return d.focus ? d.focus(f) : camAt(id, f).look;
};

/** near framing objects: none in v1 (site/city framings are kept clear of the lens) */
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [];
