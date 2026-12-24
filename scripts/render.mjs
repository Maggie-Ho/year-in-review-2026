#!/usr/bin/env node
/**
 * Analog Film 2026 Year-in-Review Video Renderer (V2.2)
 * - Supports 5..50 photos with automatic dynamic timeline & full photo-wall packing
 * - Supports `--jianying-kit <dir>` to export Apple ProRes 4444 True-Alpha Overlay (.mov)
 *   + separated SFX track (for pairing with Douyin viral music in JianyingPro) + 12-month slot guide
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const { values: args } = parseArgs({
  options: {
    photos: { type: 'string' },
    plan: { type: 'string' },
    out: { type: 'string' },
    ratio: { type: 'string', default: '9:16' },
    film: { type: 'string', default: 'portra400' },
    owner: { type: 'string', default: '巴旦木' },
    year: { type: 'string', default: '2026' },
    line1: { type: 'string', default: '2026 谢谢自己' },
    line2: { type: 'string', default: '2027 尽情奔赴' },
    bgm: { type: 'string' },
    fps: { type: 'string', default: '30' },
    sheet: { type: 'string' },
    'jianying-kit': { type: 'string' },
    variant: { type: 'string', default: 'v3' },
    help: { type: 'boolean', short: 'h' },
  },
});

if (args.help) {
  console.log(`Usage:
  # Mode 1: Full MP4 Render (supports 5..50 photos, auto-scales duration & gallery wall)
  node scripts/render.mjs --photos <dir> --out <video.mp4> [--plan plan.json] [--ratio 9:16|16:9] [--film portra400|cinestill800t|fuji|hp5]

  # Mode 2: Jianying 12-Month "剪同款" True-Alpha ProRes 4444 Kit
  node scripts/render.mjs --jianying-kit <out_dir> [--film portra400] [--line1 "..."] [--line2 "..."]`);
  process.exit(0);
}

const CHROME_BIN = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));

if (!CHROME_BIN) {
  console.error('Error: Google Chrome / Chromium not found.');
  process.exit(1);
}

const FILM_LABELS = {
  portra400: 'PORTRA 400',
  cinestill800t: 'CINESTILL 800T',
  fuji: 'SUPERIA 400',
  hp5: 'ILFORD HP5',
};

function computeTimeline(photoCount) {
  const act1Dur = 4.2;
  const act2Frames = photoCount <= 10 ? 5 : photoCount <= 20 ? 7 : 9;
  const act2Seg = photoCount <= 10 ? 1.44 : photoCount <= 20 ? 1.32 : 1.24;
  const act2Dur = Number((act2Frames * act2Seg).toFixed(2));
  const act3Dur = 6.2;
  const act4Dur = photoCount <= 12 ? 5.2 : photoCount <= 24 ? 6.2 : 7.0;
  const act5Dur = 5.2;
  const act1End = act1Dur;
  const act2End = Number((act1End + act2Dur).toFixed(2));
  const act3End = Number((act2End + act3Dur).toFixed(2));
  const act4End = Number((act3End + act4Dur).toFixed(2));
  const duration = Number((act4End + act5Dur).toFixed(2));
  return { act1End, act2End, act3End, act4End, duration, act2Frames };
}

const isJianyingKit = Boolean(args['jianying-kit']);
const FPS = Number(args.fps || 30);
const film = args.film || 'portra400';

// Launch shared Chrome CDP helper
async function withChromePage(W, H, httpHandler, fn) {
  const tmpDir = `/tmp/analog-film-render-${Date.now()}`;
  fs.mkdirSync(tmpDir, { recursive: true });
  const server = http.createServer(httpHandler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const cdpPort = 9550 + Math.floor(Math.random() * 400);
  const chrome = spawn(CHROME_BIN, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${path.join(tmpDir, 'profile')}`,
    `--window-size=${W},${H}`,
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    'about:blank',
  ], { stdio: 'ignore' });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let targets = null;
  for (let i = 0; i < 50; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json();
      if (targets?.length) break;
    } catch {}
    await sleep(120);
  }
  const target = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    await send('Page.navigate', { url: `${baseUrl}/scene.html` });
    await sleep(400);
    return await fn({ send, baseUrl, tmpDir });
  } finally {
    ws.close();
    chrome.kill();
    server.close();
    await sleep(200);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

const sceneHtml = fs.readFileSync(path.join(__dirname, 'scene.html'));

if (isJianyingKit) {
  // ================= MODE 2: JIANYING 12-MONTH TRUE-ALPHA KIT (v3 clean 16s | v2b clean 28s) =================
  const kitDir = path.resolve(args['jianying-kit']);
  fs.mkdirSync(kitDir, { recursive: true });
  const variant = args.variant || 'v3';
  const W = 1080, H = 1920;

  if (variant === 'v2b' || variant === 'v2c') {
    const isV2c = variant === 'v2c';
    const DURATION = isV2c ? 25.6 : 28.0;
    const TOTAL_FRAMES = Math.round(DURATION * FPS);
    const movPath = path.join(kitDir, isV2c ? 'overlay_alpha_v2c_25s_9x16.mov' : 'overlay_alpha_v2b_clean_9x16.mov');
    if (isV2c) {
      const sfxWav = path.join(kitDir, 'sfx_only_v2c_25s.wav');
      execFileSync('python3', [path.join(__dirname, 'soundtrack.py'), '--out', sfxWav, '--duration', String(DURATION), '--mode', 'jianying12v2c', '--sfx-only'], { stdio: 'inherit' });
    }
    console.log(`[JianyingKit ${isV2c ? 'V2c' : 'V2b'}] Exporting Clean 5-Act ${DURATION}s True-Alpha ProRes 4444 overlay -> ${movPath}`);

    await withChromePage(W, H, (req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(sceneHtml);
    }, async ({ send }) => {
      const cfg = {
        width: W, height: H, fps: FPS, film,
        filmLabel: FILM_LABELS[film] || 'PORTRA 400',
        year: String(args.year || '2026'),
        owner: '',
        closingLine1: args.line1,
        closingLine2: args.line2,
        alphaOverlay: true,
        overlayVersion: isV2c ? 23 : 22,
        noBlackFadeOut: true,
        timings: { duration: DURATION },
        photos: [],
      };
      const initRes = await send('Runtime.evaluate', { expression: `window.initFilm(${JSON.stringify(cfg)})`, awaitPromise: true, returnByValue: true });
      if (initRes.exceptionDetails) throw new Error(JSON.stringify(initRes.exceptionDetails));

      const ff = spawn('ffmpeg', [
        '-y', '-f', 'image2pipe', '-vcodec', 'png', '-r', String(FPS), '-i', 'pipe:0',
        '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-qscale:v', '14', '-vendor', 'apl0',
        movPath,
      ], { stdio: ['pipe', 'ignore', 'pipe'] });
      let ffErr = '';
      ff.stderr.on('data', (d) => { ffErr += d.toString(); });

      const t0 = Date.now();
      for (let f = 0; f < TOTAL_FRAMES; f++) {
        const r = await send('Runtime.evaluate', {
          expression: `(function(){ window.renderFrame(${f}); return document.getElementById('stage').toDataURL('image/png').slice(22); })()`,
          returnByValue: true,
        });
        if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
        const buf = Buffer.from(r.result.value, 'base64');
        if (!ff.stdin.write(buf)) await new Promise((res) => ff.stdin.once('drain', res));
        if ((f + 1) % 120 === 0 || f === TOTAL_FRAMES - 1) {
          console.log(`[JianyingKit V2b] Alpha frame ${f + 1}/${TOTAL_FRAMES} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
        }
      }
      ff.stdin.end();
      const code = await new Promise((res) => ff.on('close', res));
      if (code !== 0) throw new Error('FFmpeg ProRes failed:\n' + ffErr.slice(-1200));
    });

    console.log(`[JianyingKit V2b] DONE -> ${movPath} (${(fs.statSync(movPath).size / 1024 / 1024).toFixed(2)} MB)`);
    process.exit(0);
  }

  const DURATION = 16.0;
  const TOTAL_FRAMES = Math.round(DURATION * FPS);
  const movPath = path.join(kitDir, 'overlay_alpha_v3_16s_9x16.mov');
  const sfxWav = path.join(kitDir, 'sfx_only_v3_16s.wav');
  const fullWav = path.join(kitDir, 'full_preview_audio_v3_16s.wav');

  console.log(`[JianyingKit V3] Exporting Clean Big-Photo 12-Month True-Alpha ProRes 4444 kit (${DURATION}s) -> ${kitDir}`);
  execFileSync('python3', [path.join(__dirname, 'soundtrack.py'), '--out', sfxWav, '--duration', String(DURATION), '--mode', 'jianying12v3', '--sfx-only'], { stdio: 'inherit' });
  execFileSync('python3', [path.join(__dirname, 'soundtrack.py'), '--out', fullWav, '--duration', String(DURATION), '--mode', 'jianying12v3'], { stdio: 'inherit' });

  await withChromePage(W, H, (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(sceneHtml);
  }, async ({ send }) => {
    const cfg = {
      width: W, height: H, fps: FPS, film,
      filmLabel: FILM_LABELS[film] || 'PORTRA 400',
      year: String(args.year || '2026'),
      owner: '', // Strictly zero personal watermark for Jianying template review!
      closingLine1: args.line1,
      closingLine2: args.line2,
      alphaOverlay: true,
      overlayVersion: 3,
      noBlackFadeOut: true,
      timings: { duration: DURATION },
      photos: [],
    };
    const initRes = await send('Runtime.evaluate', { expression: `window.initFilm(${JSON.stringify(cfg)})`, awaitPromise: true, returnByValue: true });
    if (initRes.exceptionDetails) throw new Error(JSON.stringify(initRes.exceptionDetails));

    const ff = spawn('ffmpeg', [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-r', String(FPS),
      '-i', 'pipe:0',
      '-c:v', 'prores_ks',
      '-profile:v', '4444',
      '-pix_fmt', 'yuva444p10le',
      '-qscale:v', '15',
      '-vendor', 'apl0',
      movPath,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffErr = '';
    ff.stderr.on('data', (d) => { ffErr += d.toString(); });

    const t0 = Date.now();
    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const r = await send('Runtime.evaluate', {
        expression: `(function(){ window.renderFrame(${f}); return document.getElementById('stage').toDataURL('image/png').slice(22); })()`,
        returnByValue: true,
      });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      const buf = Buffer.from(r.result.value, 'base64');
      if (!ff.stdin.write(buf)) await new Promise((res) => ff.stdin.once('drain', res));
      if ((f + 1) % 120 === 0 || f === TOTAL_FRAMES - 1) {
        console.log(`[JianyingKit V3] Alpha frame ${f + 1}/${TOTAL_FRAMES} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      }
    }
    ff.stdin.end();
    const code = await new Promise((res) => ff.on('close', res));
    if (code !== 0) throw new Error('FFmpeg ProRes failed:\n' + ffErr.slice(-1200));
  });

  // Write clean V3 16.0s 12-Month Jianying Assembly Guide (preserving V2 guide!)
  const guide = `# 剪映专业版「2026 十二个月极简胶片 V3 清爽版」剪同款模板指南（16.0s）

> 本版针对抖音「一键剪同款」场景彻底去繁就简：
> - **100% 纯净透明窗口**：零发黄塑料膜、零暗部颗粒雾、零大灯晃眼圆光斑；
> - **大画幅主角构图**：照片占屏 **75%–85%**，10–12 月高光拍立得首帧即清晰；
> - **严格 12 个可替换槽位 = 2026 年 01–12 月**（零照片墙穿帮，零个人水印，零黑屏尾帧）；
> - **轻量高速**：总时长 \`16.0s\` 卡准副歌高潮，ProRes 4444 文件体积大幅瘦身。

## V3 套件文件清单
1. \`overlay_alpha_v3_16s_9x16.mov\` — 纯净真 Alpha 透明前景轨（1080×1920，30fps，16.0s）
2. \`sfx_only_v3_16s.wav\` — 轻柔精准对帧的胶片走片/快门/倒卷音效（推荐音量 \`55%\`）
3. \`full_preview_audio_v3_16s.wav\` — 含怀旧模拟电钢琴的完整参考音轨（可选兜底）

## 极简 2 轨视频结构（从上到下）
- **画中画顶轨（Track 2，锁定不可替换）**：\`overlay_alpha_v3_16s_9x16.mov\`（\`00:00.00 – 00:16.00\`，缩放 \`100%\`、居中）
- **主轨道（Track 1，严格 12 张照片全部设为“可替换”）**：

| 槽位 | 对应月份 | 入点 – 出点 | 单张时长 | 缩放与位置 | 滤镜 / 转场 |
| :---: | :---: | :---: | :---: | :--- | :--- |
| **01–09** | 2026.01–09 | \`00:00.00 – 00:09.00\` | \`1.0s × 9\` | 缩放 \`118%\`，略上移 \`30px\`（对齐 3:4 巨幕窗） | **无黄滤镜、无闪光转场（干净硬切）** |
| **10–12** | 2026.10–12 | \`00:09.00 – 00:13.50\` | \`1.5s × 3\` | 缩放 \`102%\`，上移 \`116px\`（对齐大拍立得窗） | **无黄滤镜、无显影厚雾（首帧清晰）** |
| *(收官)* | 翻面+封存 | \`00:13.50 – 00:16.00\` | \`2.5s\` | 顶层前景轨自带翻面手写寄语与精致胶卷盒倒卷 | — |

- **音频轨 1（音乐）**：剪映官方音乐库温暖怀旧热歌（\`00:00.00 – 00:16.00\`，结尾淡出 \`0.8s\`）
- **音频轨 2（机械音效）**：\`sfx_only_v3_16s.wav\`（\`00:00.00 – 00:16.00\`，音量 \`55%\`）
`;
  fs.writeFileSync(path.join(kitDir, 'JIANYING_12MONTHS_V3_GUIDE.md'), guide, 'utf8');
  console.log(`[JianyingKit V3] DONE -> ${movPath} (${(fs.statSync(movPath).size / 1024 / 1024).toFixed(2)} MB)`);
  process.exit(0);
}

// ================= MODE 1: FULL MULTI-PHOTO MP4 RENDER (5..50 PHOTOS) =================
const planData = args.plan ? JSON.parse(fs.readFileSync(path.resolve(args.plan), 'utf8')) : {};
const photosDir = path.resolve(args.photos || planData.photosDir || path.join(ROOT, 'assets'));
const ratio = args.ratio || planData.ratio || '9:16';
const outMp4 = path.resolve(args.out || path.join(ROOT, 'output', `year_film_${ratio.replace(':', 'x')}.mp4`));
fs.mkdirSync(path.dirname(outMp4), { recursive: true });

const W = ratio === '16:9' ? 1920 : 1080;
const H = ratio === '16:9' ? 1080 : 1920;
const finalFilm = planData.film || film;

let photoSpecs = [];
if (Array.isArray(planData.photos) && planData.photos.length) {
  photoSpecs = planData.photos.map((p, i) => ({
    file: path.isAbsolute(p.file) ? p.file : path.resolve(photosDir, p.file),
    date: p.date || `'26 ${String((i % 12) + 1).padStart(2, '0')}`,
    caption: p.caption || '',
  }));
} else {
  const validExt = new Set(['.jpg', '.jpeg', '.png', '.webp']);
  const files = fs.readdirSync(photosDir)
    .filter((f) => validExt.has(path.extname(f).toLowerCase()) && !f.startsWith('preview_') && !f.startsWith('storyboard_') && !f.includes('_preview') && !f.startsWith('qa_'))
    .sort();
  photoSpecs = files.map((f, i) => ({
    file: path.join(photosDir, f),
    date: `'26 ${String(Math.min(12, Math.round((i / Math.max(1, files.length - 1)) * 11) + 1)).padStart(2, '0')}`,
    caption: '',
  }));
}

if (photoSpecs.length < 3) {
  console.error(`Error: Need at least 3 photos (found ${photoSpecs.length}).`);
  process.exit(1);
}
for (const ps of photoSpecs) {
  if (!fs.existsSync(ps.file)) { console.error(`Photo not found: ${ps.file}`); process.exit(1); }
}

const timings = computeTimeline(photoSpecs.length);
const DURATION = timings.duration;
const TOTAL_FRAMES = Math.round(DURATION * FPS);
console.log(`[AnalogFilm] ${photoSpecs.length} photos -> Dynamic ${DURATION}s (${TOTAL_FRAMES} frames @ ${FPS}fps, ${W}x${H}, ${finalFilm})`);
console.log('[AnalogFilm] Timings:', JSON.stringify(timings));

await withChromePage(W, H, (req, res) => {
  if (req.url === '/' || req.url === '/scene.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(sceneHtml);
    return;
  }
  const m = req.url.match(/^\/photo\/(\d+)$/);
  if (m) {
    const file = photoSpecs[Number(m[1])]?.file;
    if (file && fs.existsSync(file)) {
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg' });
      res.end(fs.readFileSync(file));
      return;
    }
  }
  res.writeHead(404); res.end('Not found');
}, async ({ send, baseUrl, tmpDir }) => {
  const synthWav = path.join(tmpDir, 'soundtrack.wav');
  const finalAudio = path.join(tmpDir, 'final_audio.wav');
  const pyArgs = [path.join(__dirname, 'soundtrack.py'), '--out', synthWav, '--duration', String(DURATION), '--timings', JSON.stringify(timings)];
  if (args.bgm) pyArgs.push('--sfx-only');
  execFileSync('python3', pyArgs, { stdio: 'inherit' });

  if (args.bgm) {
    execFileSync('ffmpeg', [
      '-y', '-i', path.resolve(args.bgm), '-i', synthWav,
      '-filter_complex', `[0:a]atrim=0:${DURATION},afade=t=in:d=0.6,afade=t=out:st=${DURATION - 1.2}:d=1.2,volume=0.55[bgm];[1:a]volume=1.0[sfx];[bgm][sfx]amix=inputs=2:duration=longest:normalize=0[out]`,
      '-map', '[out]', '-t', String(DURATION), finalAudio,
    ], { stdio: 'ignore' });
  } else {
    fs.copyFileSync(synthWav, finalAudio);
  }

  const cfg = {
    width: W, height: H, fps: FPS, film: finalFilm,
    filmLabel: FILM_LABELS[finalFilm] || 'PORTRA 400',
    owner: planData.owner ?? args.owner,
    year: String(planData.year || args.year),
    closingLine1: planData.closingLine1 || args.line1,
    closingLine2: planData.closingLine2 || args.line2,
    heroIndices: planData.heroIndices || null,
    timings,
    alphaOverlay: false,
    photos: photoSpecs.map((p, i) => ({ url: `${baseUrl}/photo/${i}`, date: p.date, caption: p.caption })),
  };
  const initRes = await send('Runtime.evaluate', { expression: `window.initFilm(${JSON.stringify(cfg)})`, awaitPromise: true, returnByValue: true });
  if (initRes.exceptionDetails) throw new Error(JSON.stringify(initRes.exceptionDetails));

  const ff = spawn('ffmpeg', [
    '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-r', String(FPS), '-i', 'pipe:0',
    '-i', finalAudio, '-c:v', 'libx264', '-preset', 'medium', '-crf', '17',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', outMp4,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });

  const t0 = Date.now();
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const r = await send('Runtime.evaluate', {
      expression: `(function(){ window.renderFrame(${f}); return document.getElementById('stage').toDataURL('image/jpeg', 0.94).slice(23); })()`,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    const buf = Buffer.from(r.result.value, 'base64');
    if (!ff.stdin.write(buf)) await new Promise((res) => ff.stdin.once('drain', res));
    if ((f + 1) % 150 === 0 || f === TOTAL_FRAMES - 1) {
      console.log(`[AnalogFilm] Rendered ${f + 1}/${TOTAL_FRAMES} frames (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    }
  }
  ff.stdin.end();
  const code = await new Promise((res) => ff.on('close', res));
  if (code !== 0) throw new Error('FFmpeg failed:\n' + ffErr.slice(-1200));
});

console.log(`[AnalogFilm] DONE -> ${outMp4} (${(fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB)`);

if (args.sheet) {
  const sheetPath = path.resolve(args.sheet);
  fs.mkdirSync(path.dirname(sheetPath), { recursive: true });
  const stamps = [
    2.1,
    timings.act1End + (timings.act2End - timings.act1End) * 0.35,
    timings.act2End + 2.4,
    timings.act2End + 5.0,
    timings.act3End + (timings.act4End - timings.act3End) * 0.72,
    timings.act4End + 3.4,
  ];
  const kfDir = `/tmp/analog-kf-${Date.now()}`;
  fs.mkdirSync(kfDir, { recursive: true });
  const inputs = [];
  stamps.forEach((sec, idx) => {
    const outKf = path.join(kfDir, `kf_${idx}.png`);
    execFileSync('ffmpeg', ['-y', '-ss', String(sec.toFixed(2)), '-i', outMp4, '-frames:v', '1', outKf], { stdio: 'ignore' });
    inputs.push('-i', outKf);
  });
  const tileW = ratio === '16:9' ? 640 : 360;
  const tileH = ratio === '16:9' ? 360 : 640;
  const fc = `[0:v]scale=${tileW}:${tileH}[a];[1:v]scale=${tileW}:${tileH}[b];[2:v]scale=${tileW}:${tileH}[c];[3:v]scale=${tileW}:${tileH}[d];[4:v]scale=${tileW}:${tileH}[e];[5:v]scale=${tileW}:${tileH}[f];[a][b][c]hstack=inputs=3[top];[d][e][f]hstack=inputs=3[bot];[top][bot]vstack=inputs=2[out]`;
  execFileSync('ffmpeg', ['-y', ...inputs, '-filter_complex', fc, '-map', '[out]', sheetPath], { stdio: 'ignore' });
  try { fs.rmSync(kfDir, { recursive: true, force: true }); } catch {}
  console.log(`[AnalogFilm] QA Contact Sheet -> ${sheetPath}`);
}
