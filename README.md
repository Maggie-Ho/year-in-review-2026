# 2026 复古胶片年度大片（开源视频 Skill · `year-in-review-2026`）

丢进一堆 2026 年的手机照片（支持 **5–50 张**），纯本地零 API 费自动渲染出一条 **电影级复古 35mm 胶片年度回忆 MP4 视频**（支持 **9:16 竖屏** 与 **16:9 横屏**），同时支持一键导出 **12 个月剪映模板真 Alpha 透明通道套件**：

![24 张照片完整成片 6 帧预览](docs/preview_24photos.jpg)

> 📺 完整实测演示视频（含 24 张开源 Skill 版 & 12 个月剪映适配版一刀未剪对比）：https://youtu.be/ImGoT6FOyJY

- **第 1 幕**：左侧 `2026` 金属胶卷筒横向拉出 35mm 发光齿孔胶片，高速过片后快门急刹；
- **第 2 幕**：3D 景深穿梭在不同照片之间，自带真实虚化、漏光融切与发光橙红石英日期印；
- **第 3 幕**：俯拍暗房木桌，复古相机伴随快门与电机声连续吐出 3 张高光拍立得并化学显影；
- **第 4 幕**：副歌三轨胶片错位快闪，镜头拉远汇聚成一整面发光的 **2026 记忆照片墙**；
- **第 5 幕**：主拍立得 3D 翻面浮现手写寄语（`2026 谢谢自己 / 2027 尽情奔赴`），紧接着胶片电动倒卷收回 `2026` 胶卷筒封存。

---

## 快速上手（无需 `npm install`，零付费 API）

### 环境要求
- Node.js 20+、Python 3、Google Chrome（或 Chromium）、FFmpeg

### 获取仓库
```bash
git clone https://github.com/Maggie-Ho/year-in-review-2026.git
cd year-in-review-2026
```

### 方式 1｜直接交给你的 AI Agent（最省事）
把本仓库交给支持 `SKILL.md` 的桌面 AI 工具（如 Antigravity / Claude Code / Codex），说一句：
> “用 `year-in-review-2026` Skill，把我 `/path/to/2026照片` 里的照片做成一条 9:16 复古胶片年度总结视频，风格选 Portra 400。”

AI 会自动看图排序、为每张照片配一句克制的电影短文案，并直接跑出带音效的 1080p MP4 成片。

### 方式 2｜命令行一行直接渲染
```bash
# 竖屏 9:16 多图自适应渲染（支持 5–50 张照片，如 24 张自动扩展为 33 秒满墙成片）
node scripts/render.mjs --photos ./assets --plan ./examples/demo_24photos.json --out ./output/demo_24photos_9x16.mp4

# 横屏 16:9 + Cinestill 800T 夜景胶卷 + 自定义 BGM
node scripts/render.mjs --photos ./assets --ratio 16:9 --film cinestill800t --bgm ./my_song.mp3 --out ./output/demo_2026_16x9.mp4

# 一键导出剪映专业版「12个月剪同款」真透明 ProRes 4444 套件（可自由搭配剪映热歌）
node scripts/render.mjs --jianying-kit ./output/jianying_kit_12months
```

支持 4 套像素级复古胶卷滤镜：`portra400`（暖调默认）、`cinestill800t`（暗夜光晕）、`fuji`（日系青绿）、`hp5`（高反差黑白颗粒）。
