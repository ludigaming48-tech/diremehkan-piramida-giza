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
export const BAKERY: V3 = [-16, D0, 44]; // v2: bakery + granary, SOUTH end of the city street (was z=70, buried behind the west house row — the ROTI sign was never visible from the street; at z=44 the east facade + ROTI sign face the open street, clear sightline from the east)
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
// v2 (DESIGN-V2.md): 17 framings, one per sub-shot; sub-shots that are genuinely different setups
// (komposisi + aksi + konten terlihat beda) CUT hard — no more "same wide, camera glides" (L 05:18).
// The dolly keeps the camera near its start pos (pushK ~0.002 moves it only ~15% toward the look),
// so pos = the framing distance, look = the subject. fov 30-36 = CU/ECU, 38-44 = medium, 46-50 = wide.
// shot 1 (hook, golden site): lifter ECU (angkat balok, berkeringat) -> low-angle wide (regu 6 haul + overseer)
const S1a = (f: number) => dolly([176, D0 + 1.3, 91.7], [176.4, D0 + 1.15, 94.5], pushK(f, 0, 0.0025), { fov: 34 }); // v2 FIX3 (still f30 ketiga): blok di tepi kiri terpotong — look x 176.2->176.4 agar blok (176.6) masuk penuh
const S1b = (f: number) => dolly([172, D0 + 1.2, 53], [181, D0 + 2.2, 67], pushK(f, 60, 0.002), { fov: 52 }); // v2 FIX4 (still f100 keempat): dulu look (182,66) — bidik 37,5°; regu 22,8-40,8° seharusnya muat, TAPI layar terbalik arah: saat menghadap +z, +x = KIRI layar, jadi kolom barat (176.8) jatuh di tepi KANAN (98%, terpotong) — koreksi: bidik 31,8° (tengah regu) agar regu 21-79% + overseer 28% + kerucut jadi (285,210) 37% + sled 64%; z=53 di dalam tapak tier 0 (>52) agar regu terlihat
// shot 2 (taruhan, golden site): filmmaker HOLLYWOOD CU (tertawa + menunjuk koper emas) -> gang PUSH MS
const S2a = (f: number) => dolly([187, D0 + 2.0, 70], [183.5, D0 + 1.5, 74], pushK(f, 143, 0.002), { fov: 36 });
const S2b = (f: number) => dolly([190, D0 + 1.8, 68], [179, D0 + 1.2, 68], pushK(f, 258, 0.0025), { fov: 38 }); // v2 FIX2 (still f300 kedua): dulu kamera (186,68) — hauler ke-3 (16° utara barat) di luar hfov ±11° + overseer tak muat; kini kamera mundur ke (190,68) — regu (jarak 9-12 m) + overseer (180,69) muat dalam ±11°, jarak z regu dirapatkan 1,2->0,9 m
// shot 3 (Herodotus, dig at the tomb field): high over the trench -> ECU tulis (Herodotus SIT + quill + gulungan)
const S3a = (f: number) => dolly([62, D0 + 7, -84], [70, D0 + 1, -75], pushK(f, 363, 0.002), { fov: 46 });
const S3b = (f: number) => dolly([67.8, D0 + 1.7, -79.0], [67.8, D0 + 1.0, -75.0], pushK(f, 392, 0.0025), { fov: 40 }); // v2 FIX (still f400/f450): dulu 2,7 m fov 36 — wajah raksasa 70% frame terpotong + quill terbaca bulu di topi + kartu HERODOTUS menimpa wajah; kini 4 m fov 40 — wajah ~35%, torso + tangan + quill + meja gulungan masuk frame (kamera di selatan parit, garis bidik bersih)
// shot 4 (worker city): high crane down the main street -> pointer medium (ARCH menunjuk utara) -> hammer CU
const S4a = (f: number) => dolly([0, D0 + 3.5, 48], [0, D0 + 1.2, 60], pushK(f, 523, 0.002), { fov: 52 }); // v2 FIX2 (still f560 kedua): dulu kamera z=44 — klaster z 58-70 (14-26 m) masih kecil 8-10% + berbaris rapi; kini kamera z=48 + klaster dirapatkan z 54-62 + posisi zigzag agar orang 15-25% dan tak berbaris
const S4b = (f: number) => dolly([3, D0 + 1.8, 50], [-2, D0 + 1.3, 50], pushK(f, 575, 0.002), { fov: 38 }); // v2 FIX (still f600): dulu 8 m fov 40 — ARCH kecil 25% + dinding abu dominan 60%; kini 5 m fov 38 — ARCH ~60% (medium benar) + dinding jadi latar (abu diperbaiki via preset day, lights.ts)
const S4c = (f: number) => dolly([4.2, D0 + 1.5, 54.5], [4.2, D0 + 1.1, 58.5], pushK(f, 641, 0.0025), { fov: 36 });
// shot 5 (bakery + granary, BAKERY now at z=44): bakery wide (toko + ROTI + silo + asap) -> bakery medium (uleni + masuk oven)
const S5a = (f: number) => zoom([2, D0 + 2.5, 44], [-11.5, D0 + 2.2, 44], 46, pushK(f, 683, 0.0012)); // v2: toko PINDAH ke z=44 — fasad timur + papan ROTI head-on dari jalan, garis bidik bersih (v1: toko di z=70 terkubur di belakang baris rumah barat, papan tak pernah terlihat)
const S5b = (f: number) => dolly([-4, D0 + 1.5, 39], [-10.1, D0 + 1.0, 45], pushK(f, 769, 0.002), { fov: 48 }); // v2 FIX5 (still f800 FIX4): bidik (-10.5,45) menempatkan pengulen (-9.0,45.8) di 11,8° (84% dari tengah, terpotong tepi kiri) sementara oven di ~0° — komposisi tidak seimbang; kini bidik (-10.1,45.0) = titik tengah antara oven (-11,44) dan pengulen: oven 10,0° + pengulen 9,7° + papan ROTI 2,1° + W(7) 10,2° + pemuat 10,7° + karung 2,8° — SEMUA ≤10,7° < hfov ±14,0° (dihitung sudut)
// shot 6 (tomb field): tomb wide (mastaba + stelae + parit + piramida jauh) -> mastaba medium -> placing CU (sesaji)
const S6a = (f: number) => dolly([58, D0 + 4, -94], [70, D0 + 1.5, -76], pushK(f, 851, 0.002), { fov: 52 }); // v2 FIX (still f900): dulu kamera (56,-90) fov 46 — mastaba (76,-80) dominan 40% kanan + hanya 1/4 orang terlihat; kini kamera mundur-barat (58,-94) fov 52 — mastaba ke tepi kanan, regu 4 orang + stelae + parit + piramida jauh seframe
const S6b = (f: number) => dolly([70, D0 + 2.5, -67], [70, D0 + 0.9, -74.5], pushK(f, 890, 0.001), { fov: 44 }); // v2 FIX2 (still f900/f1050): dulu kamera (70,-71) fov 36 + pushK 0.0025 — di f1050 pushK 33% mendekatkan kamera ke 1,65 m dari meja: meja penuhi 45% bawah + bir (D0+1.35, melayang 0,45 m di atas meja D0+0.9) menutup wajah ARCH; kini kamera mundur (70,-67) fov 44 + pushK 0.001 (di f1050 jarak ~5,5 m: ARCH ~43%, meja ~20% bawah sebagai foreground ledge) — sesaji di foreground, ARCH di belakangnya, stela latar (CUT dari S6a = sudut beda)
const S6c = (f: number) => dolly([68.5, D0 + 1.6, -77.5], [70.5, D0 + 1.0, -74.5], pushK(f, 1057, 0.0025), { fov: 34 });
// shot 7 (tulang, city street): bone wide (jalan + meja tulang + rumah membingkai) -> bone ECU (tumpukan + tangan)
const S7a = (f: number) => dolly([0, D0 + 4.5, 96], [0, D0 + 1.0, 110], pushK(f, 1131, 0.002), { fov: 46 });
const S7b = (f: number) => dolly([1.5, D0 + 2.2, 107], [0, D0 + 0.9, 110], pushK(f, 1209, 0.001), { fov: 36 }); // v2 FIX4 (still f1260): dulu kamera (1.5, D0+1.3, 108) fov 32 — 2,4 m dari tulang, hampir seleve l meja (0,35 m di atasnya) = tulang 0,4 m tampak raksasa 29% + melayang di atas permukaan meja yang menyempit; kini kamera naik (D0+2.2) + mundur (107) fov 36 — bidik turun ~21°: meja terbaca sebagai permukaan, tulang DUDUK di atasnya (18% tinggi frame, ECU tetap)
// shot 8 (reveal, golden site): meal wide (meja makan + 5 pemakan + piramida) -> loaf ECU (roti piramida, klaster cepat 1) -> walking-off (papan 20.000 PEKERJA)
const S8a = (f: number) => dolly([164, D0 + 2.4, 57.5], [170.5, D0 + 1.1, 62.5], pushK(f, 1321, 0.002), { fov: 44 });
const S8a2 = (f: number) => dolly([168.5, D0 + 1.3, 61], [170.5, D0 + 0.9, 62.5], pushK(f, 1380, 0.0025), { fov: 30 });
const S8b = (f: number) => dolly([185, D0 + 3, 72], [170, D0 + 1.3, 58], pushK(f, 1416, 0.002), { fov: 52 }); // v2 FIX5 (still f1470): dulu kamera (180,62) bidik (168,55) fov 42 — ke-4 pejalan (170–175, 60–65) berada 26–76° di luar sumbu (kamera memandang barat-daya, pejalan di barat-laut) = AKSI JALAN TAK TERLIHAT SAMA SEKALI, hanya W(10)/W(11) di pagar + papan terpotong tepi; kini kamera timur-laut tinggi (185,72) bidik (170,58) fov 52 (hfov ±15,1°): pejalan 6,2–12,9° + overseer 4,9° + W(10) 4,6° + W(11) 1,8° + papan "20.000 PEKERJA" 4,0° — SEMUA seframe, pejalan berjalan MENJAUH ke arah papan (dihitung sudut di t=49)
// shot 9 (correction, golden): hammer CU (2 pekerja palu berlawanan fase) -> carrying medium (pikul balok, piramida di latar) -> overseer ECU (kick "bukan budak")
const S9a = (f: number) => dolly([165, D0 + 3.5, 88.5], [169, D0 + 1.1, 93], pushK(f, 1534, 0.002), { fov: 40 }); // v2 FIX5 (still f1580): dulu kamera (165,88.5) D0+1.8 — baris blok j=0 (atas D0+1.2) menutup badan bawah kedua pekerja + palu tak terlihat; kini kamera NAIK (D0+3.5) bidik turun ~30°: pekerja-1 5,4° + pekerja-2 1,3° seframe, badan + palu terlihat DI ATAS blok (blok jadi foreground ledge, bukan penghalang)
const S9b = (f: number) => dolly([168, D0 + 1.8, 91], [177, D0 + 1.2, 91], pushK(f, 1606, 0.002), { fov: 44 }); // v2 FIX6 (still f1650 + jalur baru): dulu kamera (161,93) bidik (170,92) — pembawa di jalur lama (169,94) sudah di luar frame; kini kamera BARAT jalur (168,91) bidik timur (177,91) fov 44 (hfov ±12,8°): pembawa-1 7,0° + pembawa-2 8,9° + overseer (174,90) 10,6° — ketiganya seframe, pejalan bergerak LATERAL (utara = kanan layar) di depan kamera (dihitung sudut di t=55)
const S9c = (f: number) => dolly([176, D0 + 1.8, 84], [174, D0 + 1.4, 88], pushK(f, 1669, 0.0025), { fov: 32 });
// shot 10 (closing, golden): crane-out dari framing S1a — kamera menjauh pelan, piramida + site + low sun (FIX v2)
const S10a = (f: number) => dolly([171, D0 + 2.6, 57], [180, D0 + 1.6, 70], Math.exp(0.0012 * Math.max(0, f - 1700)), { fov: 50 }); // FIX v2: dulu [158,20,40]->[185,8,75] = dinding bata 202 frame; kini framing S1a terbukti + crane-out (k membesar, kamera menjauh dari look). v2 FIX6 (still f1800): fov 46→50 — sineas HOLLYWOOD (stroll (184,67)→(177,62.6)) di 14,3° di luar hfov ±13,6° (tak terlihat); kini hfov ±14,7° > 14,3° — sineas masuk frame tepi kiri (gag "pulang TANPA koper" terbaca)

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 60, cut: true, s: S1b }, // v2: CUT — ECU angkat vs low-angle wide = setup beda (bukan glide "kamera gerak")
  ],
  2: [
    { f: 143, s: S2a },
    { f: 258, cut: true, s: S2b }, // cut on "dicambuk"
  ],
  3: [
    { f: 363, s: S3a },
    { f: 392, cut: true, s: S3b }, // v2: CUT on "Herodotus" — high parit vs ECU tulis = setup beda
  ],
  4: [
    { f: 523, s: S4a },
    { f: 575, cut: true, s: S4b }, // v2: CUT — crane vs pointer medium
    { f: 641, cut: true, s: S4c }, // v2: CUT on "kota." — pointer vs palu CU
  ],
  5: [
    { f: 683, s: S5a },
    { f: 769, cut: true, s: S5b }, // v2: CUT on "roti" — bakery wide vs bakery medium (tangan + oven)
  ],
  6: [
    { f: 851, s: S6a },
    { f: 890, cut: true, s: S6b }, // cut on "kuburan"
    { f: 1057, cut: true, s: S6c }, // cut on "terukir"
  ],
  7: [
    { f: 1131, s: S7a },
    { f: 1209, cut: true, s: S7b }, // v2: CUT on "tulang" — bone wide vs bone ECU
  ],
  8: [
    { f: 1321, s: S8a },
    { f: 1380, cut: true, s: S8a2 }, // v2: CUT — meal wide vs loaf ECU (klaster cepat 1)
    { f: 1416, cut: true, s: S8b }, // cut on "bergilir"
  ],
  9: [
    { f: 1534, s: S9a },
    { f: 1606, cut: true, s: S9b }, // v2: CUT on "bukan" — hammer CU vs carrying medium
    { f: 1669, cut: true, s: S9c }, // v2: CUT on kick "bukan budak" — carrying vs overseer ECU (klaster cepat 2)
  ],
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
  // v2: satu fokus per sub-shot (17 framing) — fokus snap di CUT, cInf transisi lewat dur.
  { f: 0, cInf: 12, focus: eyesAt(176, 94.5) }, // S1a ECU angkat (lifter)
  { f: 60, dur: 24, cInf: 14, focus: eyesAt(178, 63) }, // S1b low-angle wide (regu + piramida)
  { f: 143, cInf: 12, focus: eyesAt(183.5, 73.5) }, // S2a sineas HOLLYWOOD + koper emas
  { f: 258, dur: 24, cInf: 14, focus: eyesAt(179.5, 68.5) }, // S2b gang PUSH
  { f: 363, cInf: 0 }, // S3a dig aerial (establishing)
  { f: 392, dur: 24, cInf: 12, focus: eyesAt(67.8, -74.5) }, // S3b ECU tulis (Herodotus + gulungan)
  { f: 523, cInf: 0 }, // S4a city crane (establishing)
  { f: 575, dur: 20, cInf: 10, focus: eyesAt(-2, 50) }, // S4b pointer medium (ARCH)
  { f: 641, dur: 20, cInf: 12, focus: eyesAt(4.2, 58.5) }, // S4c palu CU
  { f: 683, cInf: 0 }, // S5a bakery wide
  { f: 769, dur: 24, cInf: 12, focus: eyesAt(-10.5, 45.5) }, // S5b bakery medium (oven + adonan)
  { f: 851, cInf: 0 }, // S6a tomb wide
  { f: 890, cInf: 12, focus: eyesAt(70, -75) }, // S6b mastaba medium
  { f: 1057, cInf: 14, focus: () => [70.5, D0 + 1.0, -74] }, // S6c placing CU (sesaji)
  { f: 1131, cInf: 0 }, // S7a bone wide
  { f: 1209, dur: 24, cInf: 12, focus: eyesAt(0, 110) }, // S7b bone ECU
  { f: 1321, cInf: 12, focus: eyesAt(170.5, 62.5) }, // S8a meal wide
  { f: 1380, dur: 18, cInf: 12, focus: () => [170.5, D0 + 0.9, 62.5] }, // S8a2 loaf ECU (roti piramida)
  { f: 1416, cInf: 10, focus: eyesAt(172, 62) }, // S8b walking-off (v2 FIX5: dulu (168,55) — 3,6 m di barat-daya pejalan; kini (172,62) = tengah rombongan pejalan, mereka yang tajam)
  { f: 1534, cInf: 12, focus: eyesAt(169, 93.5) }, // S9a hammer CU
  { f: 1606, dur: 20, cInf: 12, focus: eyesAt(177, 92) }, // S9b carrying medium (v2 FIX6: dulu (170,92) — jalur lama; kini (177,92) = tengah jalur baru timur yard)
  { f: 1669, dur: 12, cInf: 12, focus: eyesAt(174, 88) }, // S9c overseer ECU (kick)
  { f: 1700, cInf: 0 }, // S10a closing crane-out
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
