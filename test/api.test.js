'use strict';
// v2 接口测试：启动本地开发服务器（内存存储），用 fetch 测 API 与静态页面。
// 用法：node --test test/api.test.js
// 注意：限流是按 IP 计的，本文件所有请求都来自同一 IP，测试顺序按限流额度编排。

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('path');

const PORT = 3456;
const BASE = 'http://127.0.0.1:' + PORT;
const SITE_DIR = path.join(__dirname, '..');

let server;

async function waitForServer(retries = 50) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(BASE + '/');
      if (res.ok) return;
    } catch (err) {
      // 还没起来，继续等
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('开发服务器未在 10 秒内启动');
}

before(async () => {
  server = spawn('node', ['scripts/dev-server.js'], {
    cwd: SITE_DIR,
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  await waitForServer();
});

after(() => {
  if (server) server.kill();
});

async function postPrompt(body) {
  return fetch(BASE + '/api/prompts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function postGenerate(body) {
  return fetch(BASE + '/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function listPrompts() {
  const res = await fetch(BASE + '/api/prompts');
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.prompts));
  return data.prompts;
}

test('种子数据：GET 返回 18 条 v1.3 种子，原样未动', async () => {
  const prompts = await listPrompts();
  assert.equal(prompts.length, 18);

  // 与 data/seed.js 逐条比对：id、标题、正文、分类、作者、时间戳、配图、来源全部一致。
  global.window = {};
  require(path.join(SITE_DIR, 'data', 'seed.js'));
  const seeds = global.window.SEED_PROMPTS;
  assert.equal(seeds.length, 18);
  for (const seed of seeds) {
    const found = prompts.find((p) => p.id === seed.id);
    assert.ok(found, '缺少种子 ' + seed.id);
    assert.equal(found.title, seed.title);
    assert.equal(found.content, seed.content);
    assert.equal(found.category, seed.category);
    assert.equal(found.author, seed.author);
    assert.equal(found.createdAt, seed.createdAt);
    assert.equal(found.image, seed.image);
    assert.equal(found.source, 'seed');
  }

  // 按 createdAt 倒序。
  for (let i = 1; i < prompts.length; i++) {
    assert.ok(prompts[i - 1].createdAt >= prompts[i].createdAt, '未按时间倒序');
  }
});

test('提交：合法提交 201，返回条目 + 删除凭证，列表里能看到', async () => {
  const res = await postPrompt({
    title: '测试提交',
    content: '这是一条测试提示词。',
    category: '其他',
    author: '测试员',
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.ok(data.prompt.id);
  assert.equal(data.prompt.title, '测试提交');
  assert.equal(data.prompt.source, 'local');
  assert.match(data.deleteToken, /^[0-9a-f]{32}$/);

  const prompts = await listPrompts();
  assert.equal(prompts.length, 19);
  assert.equal(prompts[0].id, data.prompt.id);

  // 留给删除测试用。
  global.__testEntry = data;
});

test('图片：合法 data URL 提交 201，列表里能看到 image；非法与超大被 400 拒绝', async () => {
  // 1x1 PNG（程序化生成的小图），远小于上限。
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const res = await postPrompt({
    title: '带图测试',
    content: '这是一条带图片的测试提示词。',
    category: '其他',
    author: '',
    image: tinyPng,
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.prompt.image, tinyPng);

  const prompts = await listPrompts();
  assert.equal(prompts.length, 20);
  const found = prompts.find((p) => p.id === data.prompt.id);
  assert.ok(found, '列表里应有带图条目');
  assert.equal(found.image, tinyPng);
  global.__testImageEntry = data;

  // 非法：不支持的 GIF、非 data URL、超大（>700KB 字符）都被拒绝，且不入库、不耗限流额度。
  const badCases = [
    [{ title: 't', content: 'x', category: '其他', author: '', image: 'data:image/gif;base64,R0lGODdhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==' }, 'image'],
    [{ title: 't', content: 'x', category: '其他', author: '', image: 'https://example.com/a.jpg' }, 'image'],
    [{ title: 't', content: 'x', category: '其他', author: '', image: 'data:image/jpeg;base64,' + 'A'.repeat(700 * 1024) }, 'image'],
  ];
  for (const [body, field] of badCases) {
    const bad = await postPrompt(body);
    assert.equal(bad.status, 400, '应拒绝：' + JSON.stringify(body).slice(0, 120));
    const badData = await bad.json();
    assert.ok(badData.fields && badData.fields[field], '应返回 ' + field + ' 字段错误');
  }
  const after = await listPrompts();
  assert.equal(after.length, 20);
});

test('校验：空标题、非法分类、超长正文、超长作者名都被 400 拒绝', async () => {
  const cases = [
    [{ title: '', content: 'x', category: '其他', author: '' }, 'title'],
    [{ title: '  ', content: 'x', category: '其他', author: '' }, 'title'],
    [{ title: 't'.repeat(81), content: 'x', category: '其他', author: '' }, 'title'],
    [{ title: 't', content: '', category: '其他', author: '' }, 'content'],
    [{ title: 't', content: 'x'.repeat(5001), category: '其他', author: '' }, 'content'],
    [{ title: 't', content: 'x', category: '不存在的分类', author: '' }, 'category'],
    [{ title: 't', content: 'x', category: '', author: '' }, 'category'],
    [{ title: 't', content: 'x', category: '其他', author: 'a'.repeat(31) }, 'author'],
  ];
  for (const [body, field] of cases) {
    const res = await postPrompt(body);
    assert.equal(res.status, 400, '应拒绝：' + JSON.stringify(body));
    const data = await res.json();
    assert.ok(data.fields && data.fields[field], '应返回 ' + field + ' 字段错误');
  }
  // 校验失败不入库。
  const prompts = await listPrompts();
  assert.equal(prompts.length, 20);
});

test('删除：错凭证 403，对凭证 200，删完列表恢复 19 条（带图条目还在），再删 404', async () => {
  const { prompt, deleteToken } = global.__testEntry;

  const wrong = await fetch(BASE + '/api/prompts?id=' + prompt.id, {
    method: 'DELETE',
    headers: { 'x-delete-token': '00000000000000000000000000000000' },
  });
  assert.equal(wrong.status, 403);

  const ok = await fetch(BASE + '/api/prompts?id=' + prompt.id, {
    method: 'DELETE',
    headers: { 'x-delete-token': deleteToken },
  });
  assert.equal(ok.status, 200);

  const prompts = await listPrompts();
  assert.equal(prompts.length, 19);
  assert.equal(prompts.find((p) => p.id === prompt.id), undefined);

  const again = await fetch(BASE + '/api/prompts?id=' + prompt.id, {
    method: 'DELETE',
    headers: { 'x-delete-token': deleteToken },
  });
  assert.equal(again.status, 404);
});

test('限流：同一 IP 一小时内第 6 次合法提交返回 429', async () => {
  // 前面已成功提交 2 次（普通提交 + 带图提交，计 2 次额度），这里再提交 3 次（共 5 次），第 6 次应被拦。
  for (let i = 0; i < 3; i++) {
    const res = await postPrompt({
      title: '限流测试 ' + i,
      content: '内容',
      category: '其他',
      author: '',
    });
    assert.equal(res.status, 201, '第 ' + (i + 3) + ' 次提交应成功');
  }
  const limited = await postPrompt({
    title: '限流测试 5',
    content: '内容',
    category: '其他',
    author: '',
  });
  assert.equal(limited.status, 429);
  const data = await limited.json();
  assert.ok(data.error);
});

test('静态页面：首页 200，含站名；种子配图能拿到', async () => {
  const page = await fetch(BASE + '/');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('Muse 空间提示词'));
  assert.ok(html.includes('js/app.js'));

  const img = await fetch(BASE + '/images/gift-tracker.jpg');
  assert.equal(img.status, 200);
  assert.match(img.headers.get('content-type') || '', /image\/jpeg/);
});

test('生成接口：仅允许 POST，空想法和超过 200 码点均返回字段错误', async () => {
  const get = await fetch(BASE + '/api/generate');
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');

  const empty = await postGenerate({ idea: '   ' });
  assert.equal(empty.status, 400);
  assert.ok((await empty.json()).fields.idea);

  const tooLong = await postGenerate({ idea: '😀'.repeat(201) });
  assert.equal(tooLong.status, 400);
  assert.ok((await tooLong.json()).fields.idea);
});

test('生成接口：无本机 API key 时返回 503', {
  skip: !!process.env.OPENAI_API_KEY && '本机 OPENAI_API_KEY 已配置，跳过缺 key 路径',
}, async () => {
  const res = await postGenerate({ idea: '做一个家庭读书计划' });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, '生成服务暂未配置，请稍后再试');
});

test('提交页脚本包含生成面板、头像分区和预览字段', async () => {
  const script = await fetch(BASE + '/js/app.js');
  assert.equal(script.status, 200);
  const source = await script.text();
  ['gen-idea', 'gen-preview', 'avatar-style', 'avatar-card', 'gen-copy-btn', 'gen-share-btn'].forEach((id) => {
    assert.ok(source.includes(id), '缺少 UI 标记 ' + id);
  });
});
