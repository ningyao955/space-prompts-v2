'use strict';
// Muse 空间提示词站 v2 · 服务端接口（Vercel Serverless Function）
//
//   GET    /api/prompts            种子 + 大家提交的，createdAt 倒序
//   POST   /api/prompts            校验后写入 Vercel KV，返回条目 + 一次性删除凭证
//   DELETE /api/prompts?id=...    凭证匹配才删（凭证由 x-delete-token 请求头或 body.deleteToken 传入）
//
// 存储：Vercel KV（@vercel/kv，需配 KV_REST_API_URL / KV_REST_API_TOKEN）。
// 未配 KV 时用进程内内存存储——仅供本地开发测试（DEV-ONLY），生产环境数据不会
// 持久化、也不会跨实例共享；部署时务必创建 KV 数据库并配好环境变量。

const crypto = require('crypto');

// 与前端 js/store.js 完全一致的固定分类（v1.1 定下，v2 不变）。
const CATEGORIES = ['生活记录', '工作办公', '学习效率', '娱乐玩法', '出行规划', '其他'];

const RATE_LIMIT_PER_HOUR = 5;
const RATE_WINDOW_SECONDS = 3600;

// 封面图 data URL 长度上限（约 700KB 字符）：前端把图片压缩到 500KB 以内才放行，
// 这里留一点余量，只做兜底；超过直接 400。
const MAX_IMAGE_CHARS = 700 * 1024;
const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// ---- 种子数据：唯一来源就是 data/seed.js（v1.3 原样），服务端直接 require，
// 不在任何地方复制一份，避免两份数据漂移。 ----
let SEEDS = [];
try {
  global.window = global.window || {};
  require('../data/seed.js');
  if (Array.isArray(global.window.SEED_PROMPTS)) {
    SEEDS = global.window.SEED_PROMPTS;
  }
} catch (err) {
  console.error('种子数据加载失败', err);
}

// ---- 存储层：KV 优先，未配 KV 时内存兜底（DEV-ONLY） ----
let kv = null;
try {
  if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
    kv = require('@vercel/kv').kv;
  }
} catch (err) {
  console.error('Vercel KV 不可用，将使用内存存储', err);
}
if (!kv && process.env.VERCEL) {
  console.error('警告：生产环境未配置 KV，使用内存存储（DEV-ONLY），数据不会持久化！');
}

// 内存兜底：与 KV 相同的键结构，只活在当前进程里。
const mem = {
  entries: new Map(), // id -> entry
  tokens: new Map(), // id -> deleteToken
  rate: new Map(), // ip -> { count, resetAt }
};

function charLength(value) {
  return Array.from(value).length;
}

// 与前端 v1 校验规则、错误文案完全一致。
function validate(input) {
  const data = input && typeof input === 'object' ? input : {};
  const fields = {};
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const content = typeof data.content === 'string' ? data.content.trim() : '';
  const category = typeof data.category === 'string' ? data.category : '';
  const author = typeof data.author === 'string' ? data.author.trim() : '';
  // image 可选：data URL（JPEG / PNG / WebP）；空串、null、缺失都当作无图。
  const image = typeof data.image === 'string' ? data.image.trim() : '';

  if (!title) {
    fields.title = '请输入标题';
  } else if (charLength(title) > 80) {
    fields.title = '标题不能超过 80 字';
  }

  if (!content) {
    fields.content = '请输入提示词正文';
  } else if (charLength(content) > 5000) {
    fields.content = '正文不能超过 5000 字';
  }

  if (!category) {
    fields.category = '请选择分类';
  } else if (CATEGORIES.indexOf(category) === -1) {
    fields.category = '分类不在可选范围内';
  }

  if (charLength(author) > 30) {
    fields.author = '作者名不能超过 30 字';
  }

  if (image) {
    if (!IMAGE_DATA_URL_RE.test(image)) {
      fields.image = '图片格式不正确，仅支持 JPEG / PNG / WebP';
    } else if (image.length > MAX_IMAGE_CHARS) {
      fields.image = '图片太大，压缩后仍超过 500KB，请换一张更小的图';
    }
  }

  return { fields, values: { title, content, category, author, image } };
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function makeToken() {
  return crypto.randomBytes(16).toString('hex');
}

// 对外只暴露这几个字段（删除凭证绝不随列表返回）。
function publicEntry(entry) {
  const out = {
    id: entry.id,
    title: entry.title,
    content: entry.content,
    category: entry.category,
    author: entry.author,
    createdAt: entry.createdAt,
    source: entry.source,
  };
  if (entry.image) out.image = entry.image;
  return out;
}

async function listUserEntries() {
  if (kv) {
    const ids = await kv.smembers('prompt-ids');
    if (!ids || ids.length === 0) return [];
    const rows = await kv.mget(...ids.map((id) => 'prompt:' + id));
    return rows.filter(Boolean);
  }
  return Array.from(mem.entries.values());
}

async function getUserEntry(id) {
  if (kv) return kv.get('prompt:' + id);
  return mem.entries.get(id) || null;
}

async function saveUserEntry(entry, token) {
  if (kv) {
    await kv.set('prompt:' + entry.id, entry);
    await kv.set('prompt-token:' + entry.id, token);
    await kv.sadd('prompt-ids', entry.id);
    return;
  }
  mem.entries.set(entry.id, entry);
  mem.tokens.set(entry.id, token);
}

async function deleteUserEntry(id) {
  if (kv) {
    await kv.del('prompt:' + id);
    await kv.del('prompt-token:' + id);
    await kv.srem('prompt-ids', id);
    return;
  }
  mem.entries.delete(id);
  mem.tokens.delete(id);
}

async function getStoredToken(id) {
  if (kv) return kv.get('prompt-token:' + id);
  return mem.tokens.get(id) || null;
}

function getClientIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded) {
    return forwarded.split(',')[0].trim();
  }
  if (req.headers && req.headers['x-real-ip']) {
    return String(req.headers['x-real-ip']);
  }
  if (req.socket && req.socket.remoteAddress) {
    return req.socket.remoteAddress;
  }
  return 'unknown';
}

// 每 IP 每小时最多提交 5 条。返回 true 表示未超限。
async function checkRateLimit(ip) {
  if (kv) {
    const count = await kv.incr('rl:' + ip);
    if (count === 1) {
      await kv.expire('rl:' + ip, RATE_WINDOW_SECONDS);
    }
    return count <= RATE_LIMIT_PER_HOUR;
  }
  const now = Date.now();
  const record = mem.rate.get(ip);
  if (!record || now >= record.resetAt) {
    mem.rate.set(ip, { count: 1, resetAt: now + RATE_WINDOW_SECONDS * 1000 });
    return true;
  }
  record.count += 1;
  return record.count <= RATE_LIMIT_PER_HOUR;
}

function tokensEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Vercel 会自动解析 JSON 请求体；本地测试可能传字符串，这里都兼容。
function readBody(req) {
  const body = req.body;
  if (body === undefined || body === null) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch (err) {
      return {};
    }
  }
  return body;
}

async function handleGet(req, res) {
  const userEntries = await listUserEntries();
  const all = SEEDS.concat(userEntries)
    .map(publicEntry)
    .sort((a, b) => b.createdAt - a.createdAt);
  return res.status(200).json({ prompts: all });
}

async function handlePost(req, res) {
  const input = readBody(req);
  const check = validate(input);
  if (Object.keys(check.fields).length > 0) {
    return res.status(400).json({ error: '请检查表单内容', fields: check.fields });
  }

  const allowed = await checkRateLimit(getClientIp(req));
  if (!allowed) {
    return res.status(429).json({ error: '提交太频繁了，请一小时后再试' });
  }

  const entry = {
    id: makeId(),
    title: check.values.title,
    content: check.values.content,
    category: check.values.category,
    author: check.values.author,
    createdAt: Date.now(),
    source: input.source === 'ai' ? 'ai' : 'local',
  };
  if (check.values.image) entry.image = check.values.image;
  const token = makeToken();
  await saveUserEntry(entry, token);
  return res.status(201).json({ prompt: publicEntry(entry), deleteToken: token });
}

async function handleDelete(req, res) {
  const id = req.query && typeof req.query.id === 'string' ? req.query.id : '';
  if (!id) {
    return res.status(400).json({ error: '缺少 id 参数' });
  }
  const entry = await getUserEntry(id);
  if (!entry) {
    return res.status(404).json({ error: '条目不存在' });
  }
  const body = readBody(req);
  const supplied =
    (req.headers && req.headers['x-delete-token']) || body.deleteToken || '';
  const stored = await getStoredToken(id);
  if (!tokensEqual(supplied, stored)) {
    return res.status(403).json({ error: '无权删除这条提示词' });
  }
  await deleteUserEntry(id);
  return res.status(200).json({ ok: true });
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') return handleGet(req, res);
    if (req.method === 'POST') return handlePost(req, res);
    if (req.method === 'DELETE') return handleDelete(req, res);
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: '不支持的请求方法' });
  } catch (err) {
    console.error('API 出错', err);
    return res.status(500).json({ error: '服务器内部错误，请稍后重试' });
  }
};
