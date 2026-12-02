# piramida-giza — serial "Yang Diremehkan, Ternyata…"

Komposisi: `PiramidaShort` (Remotion 4 + Three.js, 1080×1920, 30 fps, 1875 frame = 62.500 dtk).
Dibuat dari template Kentang v3 (`../template/`, lihat `../SETUP.md`).

- Dunia 3D: `src/videos/piramida-giza/` (world/paint/build/cast/lights/grade/story/words/Bridge).
- Audio: `../audio/mix.wav` — TIDAK ikut di repo ini; mux di VM setelah render.

## Cara render

1. Tab **Actions** > **Render PiramidaShort chunks** > **Run workflow** > mode `test`
   (30 frame pertama — validasi pipeline: npm ci + Chrome + PiramidaShort jalan).
2. Kalau test lolos, Run workflow > mode `full` (10 job paralel).
3. Download 10 artifact `piramida-giza-p*.zip`, taruh di `out/piramida-giza/frames-*/`,
   rakit mp4 bisu, lalu mux `../audio/mix.wav` di VM:
   `ffmpeg -framerate 30 -i out/piramida-giza/frames-%04d.jpg -i ../audio/mix.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest piramida-giza-final.mp4`
   (lalu loudnorm -14 LUFS seperti Kentang v3 bila perlu).

## Rentang chunk (dihitung dari TOTAL=1875, bukan copy-paste Kentang)

| chunk | range |
|-------|-------|
| | p01 0-187 |
| | p02 188-375 |
| | p03 376-563 |
| | p04 564-751 |
| | p05 752-939 |
| | p06 940-1127 |
| | p07 1128-1315 |
| | p08 1316-1503 |
| | p09 1504-1691 |
| | p10 1692-1874 |

Tidak ada mining / crypto — ini render video biasa (Remotion + Three.js).
