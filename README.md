# Muse 空间提示词 · v2

中文提示词分享站：浏览、搜索、分类、详情、提交。v2 相对 v1.3 的变化：**提交后实时共享**——任何人提交的提示词立刻出现在网站上，所有人都能看到；不再用 localStorage 存条目，也不再需要导入导出 JSON。

- 浏览：列表、关键词搜索（空格分隔多词，全部命中）、分类筛选，刷新后筛选状态保留。
- 详情：完整正文、复制提示词按钮；自己提交的条目有「我的」角标和删除按钮。
- 提交：标题、分类、正文、作者名（选填），校验规则与 v1 相同。

## 技术栈

零构建、零框架：原生 HTML + CSS + JavaScript（静态文件）+ Node Serverless 函数（`api/`）+ Vercel KV 存储。

```
space-prompts-v2/
├── index.html          # 唯一页面入口
├── css/style.css       # 全部样式（v1.3 原样）
├── js/
│   ├── store.js        # 数据层：调 /api/prompts（v2 重写）
│   └── app.js          # 视图层：路由、列表/详情/表单（v2：异步数据、去掉导入导出）
├── data/seed.js        # 18 条种子提示词（v1.3 原样，只读；服务端与前端共用同一份）
├── images/             # 18 张种子封面图
├── api/prompts.js      # GET / POST / DELETE /api/prompts
├── package.json        # 依赖只有 @vercel/kv
└── scripts/dev-server.js  # 本地开发服务器（内存存储，仅供测试）
```

## 接口

- `GET /api/prompts` → `{ prompts: [...] }`，种子 + 大家提交的，按 `createdAt` 倒序。
- `POST /api/prompts` → 201 `{ prompt, deleteToken }`；校验失败 400 `{ error, fields }`；同一 IP 一小时内超过 5 次提交 429。
  - 校验（与 v1 相同）：标题必填 1–80 字；正文必填 1–5000 字；分类必须在固定列表中；作者名选填 ≤30 字。
  - `deleteToken` 是删除凭证，只在提交成功时返回一次，浏览器存在 localStorage 里；删除时凭它校验。
- `DELETE /api/prompts?id=...`（请求头 `x-delete-token`）→ 200 `{ ok: true }`；凭证不对 403；不存在 404。

## 本地开发（不需要部署、不需要 KV）

```bash
node scripts/dev-server.js
# 打开 http://localhost:3000
```

未配 KV 时接口用内存存储（仅供测试，重启即丢）。跑测试：

```bash
node --test test/api.test.js
```

## 部署到 Vercel

1. 把本仓库导入 Vercel（Import Git Repository），框架选 Other，构建命令留空。
2. 在 Vercel 项目里创建 KV 数据库：Storage → Create Database → KV，然后把它连接到这个项目——Vercel 会自动把 `KV_REST_API_URL` 和 `KV_REST_API_TOKEN` 写进项目环境变量。
3. Deploy。部署完成后打开分配的域名即可使用；别人打开同一个域名就能浏览和提交。

注意：没有配 KV 时线上也能跑，但提交的数据只存在函数实例的内存里，重启就丢、实例之间也不共享——**务必配好 KV 再正式用**。

## 数据说明

- 18 条种子提示词来自 v1.3，一个字没改：seed-101…112 是 Meta 官方示例的中文翻译，seed-201…206 来自抖音「马丁没有早晨」翻译的 Paul J Lipsky 视频。
- 用户提交的条目存在 Vercel KV 里；删除凭证只存在提交者自己的浏览器里，换浏览器就删不了自己的条目（这是有意的：不登录，就只能凭凭证删）。
- 没有登录、评论、点赞、编辑他人内容。
