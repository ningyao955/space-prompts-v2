'use strict';
// 本地开发服务器：静态文件 + /api/prompts（走内存存储，仅供测试）。
// 用法：node scripts/dev-server.js，然后打开 http://localhost:3000
// 不需要 npm install（未配 KV 时 api/prompts.js 会用内存兜底，不加载 @vercel/kv）。

const http = require('http');
const fs = require('fs');
const path = require('path');

const handler = require('../api/prompts');
const generateHandler = require('../api/generate');

const ROOT = path.join(__dirname, '..');
const PORT = process.env.PORT || 3000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.md': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/prompts' || url.pathname === '/api/generate') {
    const apiHandler = url.pathname === '/api/generate' ? generateHandler : handler;
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      let body;
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch (err) {
          body = raw;
        }
      }
      const mockReq = {
        method: req.method,
        headers: req.headers,
        query: Object.fromEntries(url.searchParams),
        body,
        socket: req.socket,
      };
      const mockRes = {
        statusCode: 200,
        headers: {},
        status(code) {
          this.statusCode = code;
          return this;
        },
        // 真实 res 的 setHeader 会把头带到响应里；之前这里是空实现，
        // handler 设的 Allow 头会被丢掉（GET /api/generate 的 405 测不到 Allow）。
        setHeader(name, value) {
          this.headers[name] = value;
        },
        json(obj) {
          const payload = JSON.stringify(obj);
          res.writeHead(
            this.statusCode,
            Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, this.headers)
          );
          res.end(payload);
        },
      };
      Promise.resolve(apiHandler(mockReq, mockRes)).catch((err) => {
        console.error('API 出错', err);
        if (!res.writableEnded) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '服务器内部错误' }));
        }
      });
    });
    return;
  }

  let filePath = path.join(ROOT, decodeURIComponent(url.pathname));
  if (url.pathname === '/') filePath = path.join(ROOT, 'index.html');
  // 不允许走出项目目录。
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
    });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log('本地开发服务： http://localhost:' + PORT + '（内存存储，仅供测试）');
});
