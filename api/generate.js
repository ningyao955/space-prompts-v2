'use strict';

const CATEGORIES = ['生活记录', '工作办公', '学习效率', '娱乐玩法', '出行规划', '其他'];
const RATE_LIMIT_PER_HOUR = 10;
const DAILY_LIMIT = 300;
const RATE_WINDOW_SECONDS = 3600;
const mem = { rate: new Map(), daily: new Map(), count: 0 };
const SYSTEM_PROMPT = [
  '你是一名 Muse 空间提示词撰写助手。用户用一句话说想做的空间，你把它写成一条结构完整、可直接拿去用的 Muse 空间提示词。',
  '',
  '写作要求：',
  '- 只用中文写提示词正文。',
  '- 分 2–4 块，每块先写块名，再写这块里要有的字段和做法。',
  '- 需要用户自己填的东西（人名、金额、日期、名单）不要编，写“等我填”或“留空问我”。',
  '- 不要编数据、日期、价格和不存在的功能；不确定的就写“以实际为准，别自己猜”。',
  '- 只返回 JSON，不要解释、不要代码块标记。',
  '',
  '输出格式（严格遵守，只返回这一行 JSON）：',
  '{"title":"不超过 80 字的标题","content":"提示词正文，不超过 5000 字","category":"6 个分类里的一个"}',
  '',
  '分类只能是：生活记录、工作办公、学习效率、娱乐玩法、出行规划、其他。用户指定了分类就尽量用指定的，不合适再换；没指定就按内容选一个。',
].join('\n');
const FEW_SHOTS = [
  ['想做的空间（一句话）：帮我管 10 个人的节日礼物', '{"title":"节日礼物追踪","content":"做一个节日礼物追踪空间，管 10 个人的礼物。\\n\\n分三块：礼物清单（每人一行：姓名、关系、预算、想法、状态：没买／已买／已包装／已送出，可直接勾选改状态）；预算总览（每人预算 vs 实际花费，超了标红，底部算总账）；节日倒计时（按日期排，临近的在前）。\\n\\n不要编人名和礼物，等我填；打开先显示还没买完的。","category":"生活记录"}'],
  ['想做的空间（一句话）：学校发来的活动邮件太多，我想盯着', '{"title":"学校仪表盘","content":"做一个学校仪表盘，帮我盯学校的事。\\n\\n从 Gmail 里找学校发来的活动邮件，抽出活动名、时间、地点，列成这个月的日程；点一条能看到原文；重要的活动自动加到我的 Google 日历上，并提前一天提醒我。\\n\\n只读学校相关的邮件，别的不用管；日期拿不准的标出来问我，别自己猜。","category":"学习效率"}'],
  ['想做的空间（一句话）：给我的 Muse 设计一个头像，圆脸毛绒玩偶，戴红色圣诞帽', '{"title":"毛绒玩偶头像","content":"给我的 Muse 设计一个头像：一个圆脸毛绒玩偶，戴红色圣诞帽，圆眼睛、暖色调，看起来亲切爱笑。\\n\\n分两块：形象（主体、配色、风格：3D 公仔风，圆润比例、柔和光线）；性格（按这个形象定一个名字，再定说话方式：温暖、简短、爱用表情符号）。\\n\\n先给 3 个候选版本让我挑，确认后再定下来，不要直接套用。","category":"娱乐玩法"}'],
];

function charLength(value) { return Array.from(value).length; }
function beijingDate() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = {};
  parts.forEach(function (part) { values[part.type] = part.value; });
  return values.year + '-' + values.month + '-' + values.day;
}
function getClientIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded) return forwarded.split(',')[0].trim();
  if (req.headers && req.headers['x-real-ip']) return String(req.headers['x-real-ip']);
  if (req.socket && req.socket.remoteAddress) return req.socket.remoteAddress;
  return 'unknown';
}
function rateAllowed(map, key, limit, windowMs) {
  const now = Date.now();
  const record = map.get(key);
  if (!record || now >= record.resetAt) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  record.count += 1;
  return record.count <= limit;
}
async function checkLimits(ip, date) {
  let kv = null;
  try {
    if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) kv = require('@vercel/kv').kv;
  } catch (err) { kv = null; }
  if (kv) {
    const rateKey = 'gen-rl:' + ip;
    const rateCount = await kv.incr(rateKey);
    if (rateCount === 1) await kv.expire(rateKey, RATE_WINDOW_SECONDS);
    if (rateCount > RATE_LIMIT_PER_HOUR) return 'rate';
    return (await kv.incr('gen-day:' + date)) > DAILY_LIMIT ? 'daily' : '';
  }
  if (!rateAllowed(mem.rate, ip, RATE_LIMIT_PER_HOUR, RATE_WINDOW_SECONDS * 1000)) return 'rate';
  if (!rateAllowed(mem.daily, date, DAILY_LIMIT, 24 * 60 * 60 * 1000)) return 'daily';
  return '';
}
function parseResult(text) {
  let source = String(text || '').trim();
  source = source.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  let data;
  try { data = JSON.parse(source); } catch (err) { return null; }
  if (!data || typeof data !== 'object') return null;
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const content = typeof data.content === 'string' ? data.content.trim() : '';
  const category = CATEGORIES.indexOf(data.category) === -1 ? '其他' : data.category;
  if (!title || charLength(title) > 80 || !content || charLength(content) > 5000) return null;
  return { title: title, content: content, category: category };
}
async function handlePost(req, res) {
  const input = req.body && typeof req.body === 'object' ? req.body : {};
  const idea = typeof input.idea === 'string' ? input.idea.trim() : '';
  const category = typeof input.category === 'string' ? input.category.trim() : '';
  const fields = {};
  if (!idea) fields.idea = '请用一句话描述你想做的空间';
  else if (charLength(idea) > 200) fields.idea = '一句话描述不能超过 200 字';
  if (Object.keys(fields).length) return res.status(400).json({ error: '请检查输入内容', fields: fields });
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: '生成服务暂未配置，请稍后再试' });
  const limited = await checkLimits(getClientIp(req), beijingDate());
  if (limited === 'rate') return res.status(429).json({ error: '生成太频繁了，请一小时后再试' });
  if (limited === 'daily') return res.status(429).json({ error: '今天生成次数已用完，请明天再试' });
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://wawazz.xyz/v1').replace(/\/$/, '');
  const messages = [{ role: 'system', content: SYSTEM_PROMPT }];
  FEW_SHOTS.forEach(function (pair) {
    messages.push({ role: 'user', content: pair[0] });
    messages.push({ role: 'assistant', content: pair[1] });
  });
  messages.push({
    role: 'user',
    content: '想做的空间（一句话）：' + idea +
      (category ? '\n希望的分类：' + category + '（如果不合适可改成 6 个分类里的一个）' : ''),
  });
  // 6.3 优先；wawazz 的 /chat/completions 若还没接 6.3（400/404），自动退到 6.2 再试一次。
  const models = ['gpt-6.3-astra', 'gpt-6-astra'];
  const controller = new AbortController();
  const timeout = setTimeout(function () { controller.abort(); }, 12000);
  try {
    let data = null;
    let lastStatus = 0;
    for (let i = 0; i < models.length; i++) {
      const response = await fetch(baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: models[i], messages: messages, temperature: 0.7, max_tokens: 1200 }),
        signal: controller.signal,
      });
      lastStatus = response.status;
      if (response.ok) { data = await response.json(); break; }
      if ((response.status === 400 || response.status === 404) && i === 0) continue;
      return res.status(502).json({ error: '生成失败，请重试', upstream: lastStatus, model: models[i] });
    }
    const result = parseResult(data && data.choices && data.choices[0] &&
      data.choices[0].message && data.choices[0].message.content);
    if (!result) return res.status(502).json({ error: '生成结果异常，请再试一次', upstream: lastStatus });
    try {
      const kv = process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN
        ? require('@vercel/kv').kv : null;
      if (kv) await kv.incr('gen-count');
      else mem.count += 1;
    } catch (err) { mem.count += 1; }
    return res.status(200).json(result);
  } catch (err) {
    return res.status(502).json({ error: '生成失败，请重试', upstream: lastStatus });
  } finally { clearTimeout(timeout); }
}
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: '不支持的请求方法' });
  }
  try { return await handlePost(req, res); }
  catch (err) { return res.status(502).json({ error: '生成失败，请重试' }); }
};
