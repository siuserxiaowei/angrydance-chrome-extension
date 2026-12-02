# Angry Dance AI v1.2.0 — Browser Extension (MV3), 72-Cluster Trend Radar & Dec 2026 Prompt Pack

[![Release v1.2.0](https://img.shields.io/badge/release-v1.2.0-d1360d)](https://github.com/siuserxiaowei/angrydance-chrome-extension/releases/tag/v1.2.0)
[![Manifest V3](https://img.shields.io/badge/MV3-Chrome%20%7C%20Edge%20%7C%20Firefox-1e2340)](https://siuserxiaowei.github.io/angrydance-chrome-extension/)
[![6 Locales](https://img.shields.io/badge/locales-en%20%7C%20zh__CN%20%7C%20ja%20%7C%20ko%20%7C%20es%20%7C%20pt__BR-b92e09)](https://siuserxiaowei.github.io/angrydance-chrome-extension/)
[![Dataset License: CC BY 4.0](https://img.shields.io/badge/Dataset-CC%20BY%204.0-2d6a4f)](https://siuserxiaowei.github.io/angrydance-chrome-extension/snapshots/2026-11/)
[![Code License: MIT](https://img.shields.io/badge/Code-MIT-3a506b)](./LICENSE)

Official open-source **Manifest V3** browser companion (`v1.2.0`) and public **CC BY 4.0** short-form AI video trend dataset for **[Angry Dance](https://angrydance.com/)** ([中文工作台](https://angrydance.com/zh) · [Español](https://angrydance.com/es) · [Português](https://angrydance.com/pt)) — turn any single portrait, duo photo, or pet photo into watermark-free AI dance, holiday, and photo-to-video clips.

- **Interactive Trend Radar & Dec 2026 Prompt Explorer (GitHub Pages v2.0):** <https://siuserxiaowei.github.io/angrydance-chrome-extension/>
- **Immutable Nov 18, 2026 Dataset Citation Page (72 Clusters · CC BY 4.0):** <https://siuserxiaowei.github.io/angrydance-chrome-extension/snapshots/2026-11/>
- **Studio URL Handoff Engineering Contract:** [`docs/integration/studio-handoff.md`](./docs/integration/studio-handoff.md)
- **Angry Dance Web Studio & Seasonal Hub:** <https://angrydance.com/> · <https://angrydance.com/seasonal/christmas-dance> · <https://angrydance.com/chrome-extension>
- **Live Interactive AI Trend Radar:** <https://angrydance.com/trends>

---

## 1. What's Inside This Repository

| Directory / File | Contents | License |
| :--- | :--- | :--- |
| [`extension/`](./extension) | Store-compliant **Manifest V3** extension (`v1.2.0`) for Chrome, Edge, Firefox, Brave, and Arc: `permissions: ["contextMenus"]` only + browser-local IndexedDB, zero host permissions, cascading multi-effect right-click menu, 3-tab offline popup, and **6 UI locales** (`en`, `zh_CN`, `ja`, `ko`, `es`, `pt_BR`). | MIT |
| [`dataset/public-trends-2026-11.json`](./dataset/public-trends-2026-11.json) | Sanitized Nov 18, 2026 snapshot of **72 ranked single-photo AI video & restyle clusters** distilled from **573** scanned formats (**396** single-photo eligible, **+8,060,223** 24h delta, **386,196,564** cumulative views, **2,554** cluster-account entries). | CC BY 4.0 |
| [`docs/`](./docs) | Interactive GitHub Pages v2.0 Trend Radar & Dec 2026 / New Year 2027 Prompt Explorer (zero-JS accessible SSR + progressive JSON enhancement), immutable Nov 18 citation snapshot (`docs/snapshots/2026-11/`), and Studio Handoff spec. | MIT |

---

## 2. Browser Extension `v1.2.0` Highlights (`extension/`)

1. **Zero-Host-Permission Privacy Architecture (`contextMenus` Only + Local IndexedDB):**
   - Requests **only** `"permissions": ["contextMenus"]`.
   - Uses browser-local **IndexedDB** to store your saved favorite templates, recent launches, and custom prompt presets completely offline.
   - Zero `<all_urls>` host permissions, zero injected content scripts, zero background browsing telemetry, and zero remote code execution.
   - Privacy-preserving `#image=` hash-fragment handoff keeps third-party image URLs out of HTTP server logs and `Referer` headers (see [`docs/integration/studio-handoff.md`](./docs/integration/studio-handoff.md)).
2. **Cascading Multi-Effect Right-Click Context Menu:**
   - Right-click any web image to choose a specific workflow directly from a cascading submenu — including [Angry Dance AI](https://angrydance.com/effects/angry-dance), [Christmas Dance AI](https://angrydance.com/effects/christmas-dance-ai), [Jingle Bell Rock Dance AI](https://angrydance.com/effects/jingle-bell-rock-dance-ai), [Climb 2027 AI Video](https://angrydance.com/effects/climb-2027-ai-video), [Dog & Cat Dance AI](https://angrydance.com/effects/dog-dance-ai), [AI Hug Video](https://angrydance.com/effects/ai-hug-video), and [Image-to-Video Studio](https://angrydance.com/tools/image-to-video).
3. **3-Tab Offline Popup & 6 Built-In UI Locales:**
   - **Tab 1 — Studio & Quick Image Launch:** Paste any `http://` or `https://` image URL or jump into curated studio workflows and [AI Models](https://angrydance.com/models) / [Model Comparison](https://angrydance.com/compare).
   - **Tab 2 — Seasonal Dec 2026 & NYE 2027 Prompt Pack:** 12 curated editorial holiday and countdown templates with 1-click copy and direct Studio prompt prefill.
   - **Tab 3 — Offline Trend Radar & Saved Favorites:** Browse top single-photo formats and pin your personal favorites/recents locally in IndexedDB.
   - **6 Extension UI Locales:** `en`, `zh_CN`, `ja`, `ko`, `es`, `pt_BR` — mapping cleanly to the 4 canonical 200-status web studio locales (`en`, `es`, `pt`, `zh`) with zero redirect hops.
4. **Free Browser Creator Tools & Credits:**
   - Direct access to $0 client-side utilities: [BPM Beat-Sync Calculator](https://angrydance.com/tools/bpm-beat-sync-calculator), [Video-to-GIF Converter](https://angrydance.com/tools/video-to-gif-converter), [Free Credits](https://angrydance.com/free), and [Creator Rewards & Affiliates](https://angrydance.com/earn).

### Install `v1.2.0` (Chrome, Edge, Brave, Arc & Firefox)

Download the pre-packaged release ZIPs from **[GitHub Releases `v1.2.0`](https://github.com/siuserxiaowei/angrydance-chrome-extension/releases/tag/v1.2.0)**:

#### Chrome / Edge / Brave / Arc (Chromium)
1. Download `angrydance-chrome-extension-v1.2.0.zip` from [Release v1.2.0](https://github.com/siuserxiaowei/angrydance-chrome-extension/releases/tag/v1.2.0) and unzip it (or clone this repo and use `extension/`).
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder.

#### Firefox (MV3)
1. Download `angrydance-firefox-extension-v1.2.0.zip` from [Release v1.2.0](https://github.com/siuserxiaowei/angrydance-chrome-extension/releases/tag/v1.2.0).
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `manifest.json` inside the extracted Firefox package (or install the signed `.xpi` when published on AMO).

---

## 3. Nov 18, 2026 Viral AI Photo-to-Video Trend Dataset (`CC BY 4.0`) + Dec 2026 Prompt Pack

Observed: **`2026-11-18T00:00:00Z`** · Formats scanned: **`573`** · Single-photo eligible: **`396`** · Ranked clusters: **`72`** (`34` photo-to-video, `21` photo-restyle, `17` dance-motion) · Combined 24h view delta: **`+8,060,223`** · Cumulative views: **`386,196,564`** · Cluster-account entries: **`2,554`**

Ranking formula: **`momentumScore = delta24h + 3000 * creatorAccounts`**

| Rank | Format Cluster | Category | 24h Delta | Total Views | Creators | Momentum Score | Workflow |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| #1 | Gothic Vampire Chapel Transformation (`#vampirediaries`) | `photo-to-video` | +470,057 | 29,660,000 | 156 | 938,057 | [Image to Video](https://angrydance.com/tools/image-to-video) |
| #2 | Surreal Miniature & Blister-Box Entrance Clips (`#creercette`) | `photo-to-video` | +851,624 | 8,660,000 | 28 | 935,624 | [Action Figure AI](https://angrydance.com/effects/ai-action-figure-video) |
| #3 | Hibidi Skibidi Beat-Sync Meme Clip (`#hibidiskibidi`) | `photo-to-video` | +829,751 | 2,450,000 | 25 | 904,751 | [Angry Dance AI](https://angrydance.com/effects/angry-dance) |
| #4 | Open-World Action Loading Screen Intro (`#grandtheftauto6`) | `photo-to-video` | +734,134 | 734,000 | 4 | 746,134 | [Image to Video](https://angrydance.com/tools/image-to-video) |
| #5 | Wassup Bass-Drop Groove Transition (`#minutewassup`) | `photo-to-video` | +702,747 | 2,960,000 | 8 | 726,747 | [Give It All to Me AI](https://angrydance.com/effects/give-it-all-to-me-ai) |
| #6 | Savanna Lion Riding Video (`#lionriding`) | `photo-to-video` | +592,875 | 3,310,000 | 35 | 697,875 | [Lion Riding AI](https://angrydance.com/effects/lion-riding-ai) |
| #7 | Stadium Goal Celebration Highlight (`#football`) | `photo-to-video` | +237,082 | 36,500,000 | 139 | 654,082 | [Image to Video](https://angrydance.com/tools/image-to-video) |
| #8 | Colored Sweater B&W Portrait (`#coloredsweater`) | `photo-restyle` | +537,179 | 1,950,000 | 20 | 597,179 | [Colored Sweater AI](https://angrydance.com/effects/colored-sweater-ai) |
| #9 | Self-Embrace Healing Sketch (Abrazo Propio) (`#timismo`) | `photo-restyle` | +401,050 | 3,390,000 | 58 | 575,050 | [Self Hug Sketch AI](https://angrydance.com/effects/self-hug-sketch-ai) |
| #10 | Holiday Sweater & Tangled-Lights Pet Portrait (`#christmas`) | `dance-motion` | +243,790 | 2,410,000 | 103 | 552,790 | [Christmas Pet AI](https://angrydance.com/effects/christmas-pet-ai) |

> Search, filter, and sort **all 72 ranked clusters** plus **12 December 2026 & New Year 2027 editorial seasonal prompt templates** (strictly separated from the Nov 18 measured view counts) on the **[Interactive GitHub Pages Explorer](https://siuserxiaowei.github.io/angrydance-chrome-extension/)** or view the **[Immutable Nov 18 Snapshot](https://siuserxiaowei.github.io/angrydance-chrome-extension/snapshots/2026-11/)**.

### December 2026 & New Year 2027 Editorial Seasonal Workflows
- **Holiday Dance Hub:** [Seasonal Christmas Dance Hub](https://angrydance.com/seasonal/christmas-dance) · [Jingle Bell Rock Dance AI](https://angrydance.com/effects/jingle-bell-rock-dance-ai) · [Christmas Dance AI](https://angrydance.com/effects/christmas-dance-ai)
- **New Year 2027 Reveal:** [Climb 2027 AI Video](https://angrydance.com/effects/climb-2027-ai-video)
- **Model Selection & Free Creator Tools:** [AI Video Models](https://angrydance.com/models) · [Compare AI Models](https://angrydance.com/compare) · [BPM Beat-Sync Calculator](https://angrydance.com/tools/bpm-beat-sync-calculator) · [Video-to-GIF Converter](https://angrydance.com/tools/video-to-gif-converter) · [Free Credits](https://angrydance.com/free) · [Earn & Creator Affiliates](https://angrydance.com/earn)

### Citation (CC BY 4.0)

**Markdown:**
```markdown
Source: [Angry Dance 2026 Viral AI Photo-to-Video Trend Dataset (72 ranked clusters, observed Nov 18, 2026)](https://siuserxiaowei.github.io/angrydance-chrome-extension/snapshots/2026-11/) by [Angry Dance](https://angrydance.com/trends) (CC BY 4.0).
```

**APA 7th:**
```text
Angry Dance. (2026, November 18). Angry Dance 2026 Viral AI Photo-to-Video & Dance Trend Dataset (Version 2026-11-18, 72 ranked clusters) [Data set]. CC BY 4.0. https://siuserxiaowei.github.io/angrydance-chrome-extension/snapshots/2026-11/
```

**BibTeX:**
```bibtex
@dataset{angrydance_trends_2026_11,
  author       = {{Angry Dance}},
  title        = {{Angry Dance 2026 Viral AI Photo-to-Video \& Dance Trend Dataset (Nov 18, 2026 Snapshot)}},
  year         = {2026},
  month        = nov,
  version      = {2026-11-18},
  publisher    = {Angry Dance Open Ecosystem},
  license      = {CC BY 4.0},
  url          = {https://siuserxiaowei.github.io/angrydance-chrome-extension/snapshots/2026-11/}
}
```

---

## 4. 中文简介（Angry Dance v1.2.0 官方开源扩展、72 榜单与 2026 圣诞/2027 跨年提示词库）

本仓库包含 **[Angry Dance（愤怒之舞 AI）](https://angrydance.com/zh)** 的开源 **Manifest V3** 浏览器扩展 `v1.2.0`（支持 Chrome / Edge / Firefox / Brave / Arc，**零网页主机权限**，仅申请 `contextMenus` 并采用浏览器本地 IndexedDB 存储收藏与最近记录，支持多级右键菜单、3 标签离线弹窗与 `en / zh_CN / ja / ko / es / pt_BR` 6 种界面语言），以及遵循 **CC BY 4.0** 协议公开的 2026 年 11 月 18 日 AI 图生视频热梗快照数据集（`dataset/public-trends-2026-11.json`）。

- **交互式 GitHub Pages v2.0 趋势雷达与提示词浏览器：** <https://siuserxiaowei.github.io/angrydance-chrome-extension/>
- **11 月 18 日不可变数据集引用页（72 个实测集群 · 573 扫描格式 · 3.86 亿累计播放）：** <https://siuserxiaowei.github.io/angrydance-chrome-extension/snapshots/2026-11/>
- **Studio URL 传递与隐私脱敏规范：** [`docs/integration/studio-handoff.md`](./docs/integration/studio-handoff.md)
- **2026 圣诞与 2027 跨年专题：** [圣诞热舞合集](https://angrydance.com/seasonal/christmas-dance) · [Jingle Bell Rock 圣诞舞](https://angrydance.com/effects/jingle-bell-rock-dance-ai) · [AI 圣诞热舞](https://angrydance.com/effects/christmas-dance-ai) · [攀登 2027 跨年视频](https://angrydance.com/effects/climb-2027-ai-video)
- **在线中文创作台与模型对比：** [中文工作台](https://angrydance.com/zh) · [全部 AI 模型](https://angrydance.com/models) · [模型横向对比](https://angrydance.com/compare) · [扩展安装指南](https://angrydance.com/chrome-extension)
- **免费浏览器创作者工具与奖励计划：** [BPM 卡点计算器](https://angrydance.com/tools/bpm-beat-sync-calculator) · [视频转 GIF 转换器](https://angrydance.com/tools/video-to-gif-converter) · [免费积分](https://angrydance.com/free) · [创作者激励与推广分成](https://angrydance.com/earn)
- **每日实时 AI 热梗雷达：** <https://angrydance.com/trends>
