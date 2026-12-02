// Timeline of the Piramida Giza short (serial "Yang Diremehkan, Ternyata…" #8): shots timed to audio/words.json
// (171 kata, 63,376 dtk, TOTAL = 1902 frame — naskah story-first v2; 10 shot = 10 kalimat naskah),
// camera grammar from the Kentang v3 template: continuous slow
// push-ins; symmetric ease-in-out glides ~23 f; big reframes are cuts; impacts are 7-frame kicks that flip sign
// every frame; no hand-held float.
// FAKTA WAJIB (STUDY.md §c): sistemnya kerja wajib bergilir + jatah roti/bir/daging dari lumbung negara, BUKAN
// upah uang modern — kata "gaji" dalam arti modern TIDAK PERNAH dipakai di visual/teks kinetik. Isu Yahudi membangun piramida
// TIDAK disebut sama sekali. Kartu besar: HERODOTUS (sumber mitos; naskah v2 tidak menyebut tahun angka — kartu "1988" v1 dihapus).
// Reveal ("Ternyata…") di shot 8 (44,02 dtk = 69,5% durasi); punchline di shot 10 (56,68–62,30 dtk).
// Places (world coords, ground y = D0 = 6): pyramid construction site east [180, D0, 70] (stepped pyramid +
// ramp + block yard), worker city (Heit el-Ghurab) around the square [0, D0, 44] (mud-brick rows, bakery,
// granary), tomb field north-west [70, D0, -75] (stelae + offerings), city gate + GIZA sign at [150, D0, 48].
export const FPS = 30;
export const TOTAL = 1902; // ceil(63.376 * 30)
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
  { id: 1, a: 0, b: 143, light: "golden", crowd: "site", tau: (t) => t }, // HOOK (0–4,76 dtk): "Piramida ini dibuat bukan oleh budak…" — regu menyeret balok
  { id: 2, a: 143, b: 363, light: "golden", crowd: "site", tau: (t) => t }, // TARUHAN (4,76–12,10 dtk): pembuat film Hollywood bertaruh satu koper emas
  { id: 3, a: 363, b: 523, light: "day", crowd: "dig", tau: (t) => t }, // HERODOTUS (12,10–17,44 dtk): cerita lahir dari Herodotus — kartu besar HERODOTUS
  { id: 4, a: 523, b: 683, light: "day", crowd: "city", tau: (t) => t }, // PIVOT/KOTA (17,44–22,76 dtk): gali di selatan Sfinks — menemukan sebuah kota
  { id: 5, a: 683, b: 851, light: "day", crowd: "city", tau: (t) => t }, // ROTI (22,76–28,38 dtk): toko roti raksasa, ribuan roti setiap hari
  { id: 6, a: 851, b: 1131, light: "day", crowd: "tomb", tau: (t) => t }, // KUBURAN (28,38–37,70 dtk): dikubur hormat, roti+bir bekal akhirat, nama terukir
  { id: 7, a: 1131, b: 1321, light: "day", crowd: "city", tau: (t) => t }, // TULANG (37,70–44,02 dtk): dapur kota menghitung ratusan ribu potongan tulang
  { id: 8, a: 1321, b: 1534, light: "golden", crowd: "site", tau: (t) => t }, // REVEAL (44,02–51,14 dtk): "Ternyata…" rakyat Mesir sendiri, bergilir, lumbung negara
  { id: 9, a: 1534, b: 1700, light: "golden", crowd: "site", tau: (t) => t }, // KOREKSI (51,14–56,68 dtk): wajib+bergilir, bukan budak asing yang dicambuk
  { id: 10, a: 1700, b: TOTAL, light: "golden", crowd: "site", tau: (t) => t }, // PENUTUP (56,68–63,38 dtk): pulang tanpa koper emas — "meja makan, bukan cambuk"
];
/** crossfades (frames) at place/time changes; a white 4-frame flash at the start of shot 4 (the pivot: "menemukan bukan penjara budak, tapi sebuah kota") */
export const XFADE: Record<number, number> = { 3: 8, 4: 8, 5: 8, 6: 8, 7: 8, 9: 8 };
export const FLASH_AT = 523;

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
// shot 2 (taruhan, golden site): filmmaker CU-ish -> straining workers MS (cut on "dicambuk", f 258)
const S2a = (f: number) => dolly([178, D0 + 2.0, 61], [183, D0 + 1.6, 67], pushK(f, 143, 0.002), { fov: 38 });
const S2b = (f: number) => dolly([175.5, D0 + 1.7, 63.5], [179, D0 + 1.4, 69], pushK(f, 258, 0.0025), { fov: 36 });
// shot 3 (Herodotus, dig at the tomb field): high over the trench -> storyteller CU (HERODOTUS card on f 392)
const S3a = (f: number) => dolly([62, D0 + 7, -84], [70, D0 + 1, -75], pushK(f, 363, 0.002), { fov: 46 });
const S3b = (f: number) => dolly([66.5, D0 + 1.9, -79.5], [70, D0 + 1.3, -75], pushK(f, 392, 0.0025), { fov: 36 });
// shot 4 (worker city): high crane down the main street -> street level, city life
const S4a = (f: number) => zoom([0, D0 + 9, 36], [-1, D0 + 2, 54], 50, pushK(f, 523, 0.002));
const S4b = (f: number) => zoom([0, D0 + 7, 44], [-1, D0 + 3.5, 55], 44, pushK(f, 575, 0.0012)); // FIX v2: look naik (dulu menunduk ~45 drajat, f600 hanya tanah); sudut ~17 drajat
const S4c = (f: number) => dolly([0.5, D0 + 3.5, 43], [-1.5, D0 + 1.9, 52], pushK(f, 630, 0.002, 0.006, 30), { fov: 42 });
// shot 5 (bakery + granary): bakery wide (ovens + smoke) -> baker CU with bread
const S5a = (f: number) => zoom([6, D0 + 2.5, 70], [-10.9, D0 + 2.1, 70], 46, pushK(f, 683, 0.0012)); // FIX v5: dulu oblik dari selatan -> los tertutup kios (-9,64) + sudut rumah (-9,66), papan ROTI tak pernah terlihat; kini head-on dari timur di garis z=70 (jalan kosong, kios 6 m di utara garis bidik), papan ROTI tepat di tengah
const S5b = (f: number) => zoom([-2, D0 + 2.5, 58], [-10.9, D0 + 2.1, 70], 44, pushK(f, 769, 0.0012)); // FIX v6: v5 S5b CU head-on = 100% dinding (fasad rumah x=-9 menutup toko roti); kembali ke S5b v4 (oblik jalan: lampu + kios + sudut, terverifikasi bukan dinding). S5a v5 dipertahankan (cerobong + asap = memanggang).
// shot 6 (tomb field): stelae wide -> offerings CU (bread + beer before the tomb, "terukir", f 1057)
const S6a = (f: number) => dolly([62, D0 + 3.5, -84], [70, D0 + 1.2, -75], pushK(f, 851, 0.002), { fov: 44 });
const S6b = (f: number) => dolly([67, D0 + 1.7, -79], [70, D0 + 1.1, -75], pushK(f, 890, 0.0025), { fov: 36 });
const S6c = (f: number) => dolly([68.5, D0 + 1.6, -77.5], [70.5, D0 + 1.0, -74.5], pushK(f, 1057, 0.0025), { fov: 34 });
// shot 7 (tulang, city): kitchen wide -> bone-counting CU ("tulang", f 1209)
const S7a = (f: number) => dolly([170, D0 + 3.5, 56], [180, D0 + 1.2, 70], pushK(f, 1131, 0.002), { fov: 44 });
const S7b = (f: number) => dolly([176.5, D0 + 1.8, 63], [180, D0 + 1.5, 69.5], pushK(f, 1209, 0.0025), { fov: 36 });
// shot 8 (reveal, golden site): overseer + roster -> workers walking off in shifts (cut on "bergilir", f 1416)
const S8a = (f: number) => dolly([175, D0 + 1.9, 62], [180, D0 + 1.6, 69], pushK(f, 1321, 0.002), { fov: 38 });
const S8b = (f: number) => dolly([172, D0 + 2.2, 58], [178, D0 + 1.4, 66], pushK(f, 1416, 0.002), { fov: 42 });
// shot 9 (correction, golden): site framing (S8a terbukti) — piramida + pekerja dihormati, wide emas
const S9a = (f: number) => dolly([175, D0 + 1.9, 62], [180, D0 + 1.6, 69], pushK(f, 1534, 0.0016), { fov: 44 }); // FIX v2: dulu [164,18,44]->[185,7,75] = dinding bata; kini framing S8a terbukti (f1400)
// shot 10 (closing, golden): crane-out dari framing S1a — kamera menjauh pelan, piramida + site + low sun (FIX v2)
const S10a = (f: number) => dolly([171, D0 + 2.6, 57], [180, D0 + 1.6, 70], Math.exp(0.0012 * Math.max(0, f - 1700)), { fov: 46 }); // FIX v2: dulu [158,20,40]->[185,8,75] = dinding bata 202 frame; kini framing S1a terbukti + crane-out (k membesar, kamera menjauh dari look)

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 60, dur: 30, s: S1b },
  ],
  2: [
    { f: 143, s: S2a },
    { f: 258, cut: true, s: S2b }, // cut on "dicambuk"
  ],
  3: [
    { f: 363, s: S3a },
    { f: 392, dur: 24, s: S3b }, // glide on "Herodotus"
  ],
  4: [
    { f: 523, s: S4a },
    { f: 575, dur: 18, s: S4b },
    { f: 630, dur: 20, s: S4c },
  ],
  5: [
    { f: 683, s: S5a },
    { f: 769, dur: 24, s: S5b }, // glide on "roti raksasa"
  ],
  6: [
    { f: 851, s: S6a },
    { f: 890, cut: true, s: S6b }, // cut on "kuburan"
    { f: 1057, cut: true, s: S6c }, // cut on "terukir"
  ],
  7: [
    { f: 1131, s: S7a },
    { f: 1209, dur: 24, s: S7b }, // glide on "tulang"
  ],
  8: [
    { f: 1321, s: S8a },
    { f: 1416, cut: true, s: S8b }, // cut on "bergilir"
  ],
  9: [{ f: 1534, s: S9a }],
  10: [{ f: 1700, s: S10a }],
};

// impact kicks: the image offset flips sign every frame, decays to 0 in 7 f; they start on the first frame
// at/after the event. One kick: "bukan budak" (55,62 dtk, f 1669) — the correction lands.
export const KICK_T = 55.62;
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
  { f: 143, cInf: 12, focus: eyesAt(183, 67) }, // filmmaker
  { f: 258, cInf: 14, focus: eyesAt(179, 69) }, // straining workers
  { f: 363, cInf: 0 }, // dig aerial (establishing)
  { f: 392, dur: 24, cInf: 12, focus: eyesAt(70, -75) }, // storyteller CU (HERODOTUS card)
  { f: 523, cInf: 0 }, // city crane (establishing)
  { f: 630, dur: 20, cInf: 10, focus: eyesAt(-1.5, 52) }, // street level
  { f: 683, cInf: 0 }, // bakery wide
  { f: 769, dur: 24, cInf: 12, focus: eyesAt(-16, 70) }, // baker CU
  { f: 851, cInf: 0 }, // tomb wide
  { f: 890, cInf: 12, focus: eyesAt(70, -75) }, // stelae
  { f: 1057, cInf: 14, focus: () => [70.5, D0 + 1.0, -74.5] }, // offerings CU
  { f: 1131, cInf: 0 }, // kitchen wide
  { f: 1209, dur: 24, cInf: 12, focus: eyesAt(180, 69.5) }, // bone-counting CU
  { f: 1321, cInf: 12, focus: eyesAt(180, 69) }, // overseer + roster
  { f: 1416, cInf: 10, focus: eyesAt(178, 66) }, // shifts walking off
  { f: 1534, cInf: 0 }, // correction wide
  { f: 1700, cInf: 0 }, // closing wide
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
