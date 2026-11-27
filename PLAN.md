# Muse 空间提示词站 · v1 方案

> 总指挥：Claude（只做规划）。执行：DeepSeek，照本文件逐步实现。
> 项目目录：`/data/home/workspace/space-prompts-site`（下文简称「项目目录」）。

## 1. 目标与范围

v1 只做四件事：

1. 浏览提示词列表，可按分类筛选
2. 按关键词搜索（匹配标题和正文）
3. 提交一条提示词（标题、正文、分类、作者名）
4. 查看单条提示词详情

v1 不做：登录、评论、点赞、图片上传、编辑/删除他人内容、后端服务器、公网部署。

## 2. 关键约束与形态决策

约束：

- 用户马上断网，回来后在浏览器里打开。
- 云电脑闲置不到半小时自动暂停，暂停后运行中的服务全部消失。
- 选型要简单、稳定、少依赖。

决策：**做成纯静态网站，双击 `index.html` 即可在浏览器里用（`file://` 协议），不需要任何服务器进程。**

理由：

- 不依赖一直运行的服务，云电脑暂停、恢复、重启都不影响，文件在磁盘上就能打开。
- 零依赖：原生 HTML + CSS + JavaScript，不用 npm、不用构建、不用框架。没有 `node_modules`，不会因为版本或网络问题装不上。
- 整个文件夹可以拷走（下载到用户自己电脑），离线也能打开。

被否决的方案：

| 方案 | 否决原因 |
| --- | --- |
| Node/Express 或 Python 后端 + SQLite | 需要服务进程一直跑，云电脑暂停后就挂了；用户回来要先手动启动服务 |
| Next.js / Vite + React | 需要 npm 安装和构建，依赖多，v1 用不上 |
| 公网部署（Vercel/GitHub Pages 等） | 需要用户账号授权，用户断网期间无法完成，不承诺 |
| `instabox-port` 公网链接 | 真实可用，但链接只在云电脑运行时有效，暂停后打不开，只能作为可选的临时分享手段（见第 8 节） |

## 3. 技术栈

- HTML5 + CSS3（手写，无 UI 库）
- 原生 JavaScript（ES2020，普通 `<script>` 标签加载，**不用 ES Module**，因为 `file://` 下 Chrome 会拦截 module 脚本）
- 路由：URL hash（`#/`、`#/p/<id>`、`#/new`），`file://` 下也能工作
- 数据：`localStorage` + 内置种子数据文件 `data/seed.js`
- 无第三方依赖、无 CDN（离线可用）

> 注意：`file://` 下 `fetch('xxx.json')` 会被浏览器拦截，所以种子数据必须写成 JS 文件（`window.SEED_PROMPTS = [...]`），用 `<script>` 加载，不能写成 JSON 再 fetch。

## 4. 目录结构

```
space-prompts-site/
├── PLAN.md            # 本方案
├── README.md          # 给用户看的打开方式（简短）
├── index.html         # 唯一页面入口，包含三个视图容器
├── css/
│   └── style.css      # 全部样式
├── js/
│   ├── store.js       # 数据层：读写 localStorage、合并种子数据、导入导出
│   └── app.js         # 视图层：路由、渲染列表/详情/表单、事件绑定
└── data/
    └── seed.js        # 内置示例提示词（window.SEED_PROMPTS）
```

`index.html` 中脚本加载顺序固定为：`data/seed.js` → `js/store.js` → `js/app.js`，全部放在 `</body>` 前。

## 5. 数据模型

单条提示词 `Prompt`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 唯一 ID。种子数据用 `seed-001` 这类固定值；用户提交的用 `Date.now().toString(36) + Math.random().toString(36).slice(2, 6)` |
| `title` | string | 标题，必填，1–80 字 |
| `content` | string | 提示词正文，必填，1–5000 字，保留换行 |
| `category` | string | 分类，必填，取值必须在下方分类列表中 |
| `author` | string | 作者名，选填，最长 30 字；为空时显示「匿名」 |
| `createdAt` | number | 创建时间，毫秒时间戳 |
| `source` | `"seed"` \| `"local"` | 来源：内置种子 / 本机提交 |

分类固定列表（写成 `store.js` 里的常量 `CATEGORIES`）：

```js
const CATEGORIES = ['角色设定', '场景氛围', '写作创作', '学习效率', '工作办公', '娱乐玩法', '其他'];
```

存储：

- `localStorage` 键名：`space-prompts:v1`，值为 `JSON.stringify(Prompt[])`，**只存用户本机提交的条目**（`source: "local"`）。
- 种子数据只读，来自 `data/seed.js`，不写入 localStorage。
- 读取全部 = 种子数据 + localStorage 数据，按 `createdAt` 倒序。
- localStorage 读取失败或 JSON 解析失败时，当作空数组，并在控制台 `console.warn`，不能让页面白屏。

### 数据存储方案对比（为什么选 localStorage + 种子文件）

| 方案 | 优点 | 缺点 |
| --- | --- | --- |
| **浏览器 localStorage（选用）** | 零服务器、零依赖、`file://` 下可用、即时读写 | 数据只在「这台电脑的这个浏览器」里；换浏览器/清缓存会丢；容量约 5MB（够存几千条） |
| 内置 `data/seed.js` 文件（选用，作补充） | 随文件夹一起走，任何人打开都能看到；可用 git 管理 | 只读，网页无法写回文件；新增要手改文件 |
| 后端 + 数据库 | 真正多人共享 | 要一直运行服务，与「云电脑会暂停」冲突，v1 不做 |

**如实说明**：v1 没有服务器，所以「浏览别人发的提示词」靠两条路实现：

1. 种子数据（`data/seed.js`）里放一批示例/收集来的提示词，所有人打开都能看到。
2. 页面提供「导出 JSON」和「导入 JSON」按钮：A 导出自己提交的条目发给 B，B 导入后就能看到。想让条目永久公开，可以把导出的 JSON 内容合并进 `data/seed.js`。

真正的多人实时共享留到 v2（届时再上后端或托管数据库）。

## 6. 页面与功能清单

单页应用，一个 `index.html`，按 hash 切换三个视图。顶部导航栏始终显示：站名「Muse 空间提示词」（点击回 `#/`）+ 「提交提示词」按钮（跳 `#/new`）。

### 6.1 列表页 `#/`（也是默认页，空 hash 等同 `#/`）

- 搜索框：输入即过滤（`input` 事件，防抖 200ms），对 `title` 和 `content` 做不区分大小写的包含匹配；多个关键词用空格分隔时，要求**全部**命中（AND）。
- 分类筛选：一排按钮/标签，「全部」+ `CATEGORIES` 各项，单选，当前项高亮。
- 搜索和分类同时生效（取交集）。
- 搜索词和分类写回 hash 的查询参数，如 `#/?q=猫&c=角色设定`，刷新后保留状态。用 `URLSearchParams` 解析 `#/` 后面的部分。
- 结果区：卡片网格（宽屏 3 列、中屏 2 列、手机 1 列）。每张卡片显示：标题、分类标签、作者（空则「匿名」）、日期（`YYYY-MM-DD`）、正文前 100 字摘要（超出加「…」）。本机提交的卡片加小角标「我的」。
- 点击卡片跳 `#/p/<id>`。
- 显示结果数「共 N 条」。
- 无结果时显示「没有找到匹配的提示词」和「清空筛选」按钮。
- 页面底部：「导出我的提示词」「导入提示词」两个按钮（见 6.4）。

### 6.2 详情页 `#/p/<id>`

- 显示：标题、分类、作者、完整日期时间、正文（保留换行，用 `white-space: pre-wrap`）。
- 「复制提示词」按钮：用 `navigator.clipboard.writeText`；失败（`file://` 下部分浏览器不允许）时退回到「创建隐藏 textarea + `document.execCommand('copy')`」。成功后按钮文字变「已复制 ✓」，2 秒后恢复。
- 「返回列表」链接：回到上一次的列表 hash（含搜索/分类条件），没有就回 `#/`。
- 仅当 `source === "local"` 时显示「删除」按钮，`confirm()` 确认后删除并回列表。（种子条目不可删。）
- id 不存在时显示「这条提示词不存在」+ 返回链接。

### 6.3 提交页 `#/new`

表单字段：

| 字段 | 控件 | 校验 |
| --- | --- | --- |
| 标题 | `<input>` | 必填，去首尾空格后 1–80 字 |
| 分类 | `<select>`，选项为 `CATEGORIES`，默认提示「请选择分类」 | 必填 |
| 提示词正文 | `<textarea rows="10">` | 必填，去首尾空格后 1–5000 字；下方实时显示「已输入 N / 5000」 |
| 作者名 | `<input>` | 选填，≤30 字；上次填过的作者名记在 `localStorage` 键 `space-prompts:author`，下次自动填入 |

- 校验失败：在对应字段下方显示红色错误文字，不提交。
- 提交成功：存入 localStorage，跳转到新条目的详情页 `#/p/<id>`，顶部短暂提示「提交成功」。
- 「取消」按钮回列表。
- 提示文案：表单上方一行灰字「提交的内容保存在当前浏览器中，可通过列表页底部『导出』分享给别人。」

### 6.4 导入 / 导出

- 导出：把 localStorage 里的条目生成 `space-prompts-YYYYMMDD.json` 下载（`Blob` + `URL.createObjectURL` + 临时 `<a download>`）。没有本机条目时 `alert('还没有你提交的提示词')`。
- 导入：隐藏的 `<input type="file" accept=".json">`。读取后校验：必须是数组，每项须有非空 `title`、`content`，`category` 不在列表中则改为「其他」。按 `id` 去重（已存在的跳过，与种子 id 冲突的也跳过），导入的条目统一设 `source: "local"`。完成后 `alert('导入 X 条，跳过 Y 条')` 并刷新列表。

### 6.5 安全与健壮性

- 所有用户内容渲染时**必须转义**：统一用 `textContent` 或一个 `escapeHtml()` 函数，禁止把用户输入直接拼进 `innerHTML`（防 XSS，导入的 JSON 也是不可信数据）。
- 不引入任何外部网络请求（字体、CDN、统计都不要）。

### 6.6 视觉

- 简洁卡片风格，浅色背景 `#f6f7fb`，卡片白底、圆角 12px、浅阴影；主色 `#6c5ce7`（紫色，对应 Muse 的感觉）。
- 字体用系统字体栈：`-apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`。
- 内容区最大宽度 1100px 居中；移动端（<640px）可用。

## 7. 用户回来后怎么打开

网站就是磁盘上的几个文件，不需要启动任何服务。云电脑暂停后文件仍在（`/data` 盘在停机和暂停时都保留），恢复后直接打开即可。

### 方式 A（推荐）：在云电脑桌面的浏览器里打开

1. 打开 instabox 网页控制台，进入这台机器（ningyao），切到 **Computer** 标签页（机器若已暂停，会被唤醒/恢复）。
2. 在桌面上打开 Chromium，地址栏输入：
   ```
   file:///data/home/workspace/space-prompts-site/index.html
   ```
   或者在控制台的 **Terminal** 标签页里运行：
   ```bash
   ~/workspace/space-prompts-site/open.sh
   ```
   这个脚本会在桌面上用 Chromium 打开网站（由 DeepSeek 在任务 T7 中创建）。

### 方式 B：下载到自己电脑，离线打开

1. 下载压缩包 `~/workspace/space-prompts-site.zip`（任务 T7 生成）：用控制台的文件浏览，或在自己电脑上运行 `instabox files m_agq4jw3uv6fklxohvqw3t4kyvm /data/home/workspace` 找到并下载。
2. 解压，双击 `index.html`，用 Chrome / Edge / Firefox / Safari 打开即可，完全离线可用。

### 方式 C（可选，临时）：生成公网链接给别人看

云电脑运行时，在 Terminal 里执行：
```bash
cd ~/workspace/space-prompts-site && instabox-port serve .
```
会打印一个公网 URL。**这个链接只在云电脑运行期间有效**，闲置暂停后就打不开，适合临时演示，不适合长期使用。

### 关于数据的提醒

- 提交的提示词存在「当前打开它的那个浏览器」里。方式 A、B、C 是三个不同的浏览器/来源，数据互不相通。
- 要换地方使用，先在旧处「导出我的提示词」，再到新处「导入提示词」。

## 8. 给 DeepSeek 的执行任务（按顺序做，每步做完自检再进下一步）

通用规则：

- 只用原生 HTML/CSS/JS，不运行 `npm install`，不引入任何库或 CDN。
- 不用 `import`/`export`，不用 `<script type="module">`。模块之间通过全局对象通信：`store.js` 暴露 `window.Store`，`app.js` 使用它。
- 代码注释用中文，变量名用英文。
- 每完成一个任务，按该任务的「验收」逐项检查。

### T1：骨架

- 创建第 4 节的目录和空文件。
- `index.html`：`<!DOCTYPE html>`、`<html lang="zh-CN">`、`<meta charset="utf-8">`、`<meta name="viewport" content="width=device-width, initial-scale=1">`、`<title>Muse 空间提示词</title>`、引入 `css/style.css`。
- `<body>` 内：`<header>`（站名链接 + 「提交提示词」按钮）、`<main id="app"></main>`、`<div id="toast" hidden></div>`，然后按顺序引入三个脚本。
- 验收：`chromium` 打开 `file://.../index.html` 无报错，能看到顶部栏。

### T2：种子数据 `data/seed.js`

- 写 `window.SEED_PROMPTS = [ ... ];`，至少 12 条，覆盖全部 7 个分类，每个分类至少 1 条。
- 字段齐全，`id` 为 `seed-001` 起递增，`source: "seed"`，`createdAt` 用 2026 年 10–11 月内不同的固定时间戳，作者名随意（如「小鹿」「阿屿」，至少 1 条作者为空字符串用于测试「匿名」）。
- 内容写成真正能用的空间/角色/氛围类中文提示词，正文 100–400 字，至少 2 条含多段换行。
- 验收：`node -e "global.window={};require('./data/seed.js');console.log(window.SEED_PROMPTS.length)"` 输出 ≥ 12。

### T3：数据层 `js/store.js`

用 IIFE 包裹，最后 `window.Store = { ... }`。必须实现以下函数：

| 函数 | 行为 |
| --- | --- |
| `CATEGORIES` | 第 5 节的分类常量数组 |
| `getAll()` | 返回种子 + 本地条目，按 `createdAt` 倒序，返回新数组 |
| `getById(id)` | 找不到返回 `null` |
| `query({ q, category })` | `q` 按空格拆成关键词，全部命中 `title`/`content`（不区分大小写）；`category` 为空或 `"全部"` 时不过滤 |
| `add({ title, content, category, author })` | 校验（同 6.3），失败抛 `Error`，`error.fields = { title: '…' }` 形式带字段错误；成功生成 id/createdAt/source，写入 localStorage，返回新条目 |
| `remove(id)` | 只删本地条目，返回 `true/false` |
| `exportLocal()` | 返回本地条目数组 |
| `importItems(arr)` | 按 6.4 规则导入，返回 `{ added, skipped }` |
| `getLastAuthor()` / `setLastAuthor(name)` | 读写 `space-prompts:author` |

- 内部 `loadLocal()` 用 `try/catch` 包裹 `JSON.parse`；`saveLocal()` 写入失败（容量满）时抛出带中文信息的错误。
- 验收：在 Chromium 控制台执行 `Store.add({title:'t',content:'c',category:'其他',author:''})` 后 `Store.getAll().length` 加 1；刷新后仍在；`Store.query({q:'t c'})` 能查到它。

### T4：路由与列表页 `js/app.js`

- `window.addEventListener('hashchange', render)` 和 `DOMContentLoaded` 时调用 `render()`。
- `parseHash()`：返回 `{ view: 'list'|'detail'|'new', id, params }`。规则：`''`、`'#'`、`'#/'`、`'#/?...'` → list；`'#/p/<id>'` → detail（id 用 `decodeURIComponent`）；`'#/new'` → new；其他 → list。
- 实现 6.1 全部内容。搜索框输入时用 `history.replaceState(null, '', newHash)` 更新 hash，**不要**触发整页重渲染（否则输入框会失去焦点），只重渲染结果区。
- 每次进入列表时把当前 hash 存到变量 `lastListHash`，供详情页「返回列表」使用。
- 提供 `escapeHtml(str)`，所有拼接进 `innerHTML` 的用户数据都必须经过它。
- 验收：分类按钮切换、搜索、组合筛选都正确；刷新后筛选状态保留；无结果提示正常；中文输入法输入过程中不会丢焦点。

### T5：详情页和提交页

- 按 6.2、6.3 实现。
- 提交页错误提示显示在对应字段下方；提交成功调用 `showToast('提交成功')`（`#toast` 显示 2 秒后隐藏）。
- 验收：提交一条带 `<script>alert(1)</script>` 标题的提示词，列表和详情都按原文显示、不弹窗；复制按钮在 `file://` 下可用；删除本地条目成功，种子条目没有删除按钮；访问 `#/p/not-exist` 显示不存在提示。

### T6：导入导出 + 样式

- 按 6.4 实现导入导出，按 6.6 写 `style.css`（含 `@media (max-width: 640px)` 和 `(max-width: 960px)` 两档）。
- 验收：导出文件能被再次导入（全部跳过，提示「导入 0 条，跳过 N 条」）；清空 localStorage 后导入，条目恢复；把窗口缩到 375px 宽，布局不溢出。

### T7：打开脚本、打包、说明文档

1. 创建 `open.sh` 并 `chmod +x`：
   ```bash
   #!/usr/bin/env bash
   DIR="$(cd "$(dirname "$0")" && pwd)"
   DISPLAY="${DISPLAY:-:1}" nohup chromium "file://$DIR/index.html" >/dev/null 2>&1 &
   echo "已在桌面打开：file://$DIR/index.html"
   ```
2. 生成压缩包（不含 PLAN.md 也可以，含也无妨）：
   ```bash
   cd ~/workspace && rm -f space-prompts-site.zip && python3 -m zipfile -c space-prompts-site.zip space-prompts-site
   ```
   以后每次改代码都要重新执行这一步。
3. 写 `README.md`（≤ 30 行）：一句话介绍、第 7 节的方式 A/B/C 简版、数据保存位置提醒。
4. 验收：在 Terminal 运行 `./open.sh`，桌面上 Chromium 打开了网站；解压 zip 到 `/tmp/test` 后打开其中 `index.html` 功能正常。

### T8：整体自测（用无头浏览器截图确认）

- 用 Chromium 无头模式截图检查三个页面渲染无误：
  ```bash
  cd ~/workspace/space-prompts-site
  chromium --headless --disable-gpu --screenshot=/tmp/list.png --window-size=1280,900 "file://$PWD/index.html"
  chromium --headless --disable-gpu --screenshot=/tmp/detail.png --window-size=1280,900 "file://$PWD/index.html#/p/seed-001"
  chromium --headless --disable-gpu --screenshot=/tmp/new.png --window-size=390,844 "file://$PWD/index.html#/new"
  ```
  查看截图，确认列表有卡片、详情有正文、手机宽度表单正常。
- 逐项回看第 6 节清单，全部满足后在 README 末尾写「v1 完成于 YYYY-MM-DD」。
- 不要启动任何长期运行的服务，不要做公网部署。

## 9. v2 备忘（本期不做）

- 真正的多人共享：上轻量后端（如 Node + SQLite）或托管数据库，并部署到常驻平台。
- 编辑、点赞、标签、排序方式。
