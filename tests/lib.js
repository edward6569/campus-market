// M4 测试公共库：HTTP 客户端（手动管理 cookie、UTF-8 提交）、数据库查询、断言记录
var path = require('path');
var ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'node_modules', 'dotenv')).config({ path: path.join(ROOT, '.env'), quiet: true });
var mysql = require(path.join(ROOT, 'node_modules', 'mysql2', 'promise'));

var BASE = process.env.TEST_BASE_URL || 'http://localhost:' + (process.env.PORT || 3000);

// 测试用的数据库连接，createContext 时设置；取验证码时用来读出本会话的验证码
var sharedDb = null;

// 从 cookie（connect.sid=s:会话id.签名）中取出会话 id
function sessionId(cookie) {
  var value = decodeURIComponent((cookie || '').split('=')[1] || '');
  return value.slice(2).split('.')[0];
}

// 一个 Client 相当于一个浏览器：各自保存自己的登录 cookie
function Client(name) {
  this.name = name || 'guest';
  this.cookie = '';
}

Client.prototype.req = async function (method, url, form) {
  var opts = { method: method, redirect: 'manual', headers: {} };
  if (this.cookie) {
    opts.headers.cookie = this.cookie;
  }
  if (form) {
    opts.headers['content-type'] = 'application/x-www-form-urlencoded';
    opts.body = new URLSearchParams(form).toString();
  }
  var r = await fetch(BASE + url, opts);
  var setCookies = r.headers.getSetCookie();
  if (setCookies.length) {
    this.cookie = setCookies[0].split(';')[0];
  }
  var text = await r.text();
  var location = r.headers.get('location') || '';
  return {
    status: r.status,
    location: location,
    text: text,
    line: r.status + ' ' + location,
    headers: r.headers
  };
};

Client.prototype.get = function (url) {
  return this.req('GET', url);
};

// 登录、注册表单没有写 captcha 字段时，自动取一张验证码并填上（像用户看图填写一样）；
// 专门测试验证码的用例自己写 captcha 字段（可以是空、错误或过期的验证码）
Client.prototype.post = async function (url, form) {
  form = form || {};
  var scene = url === '/login' ? 'login' : url === '/register' ? 'register' : null;
  if (scene && !Object.prototype.hasOwnProperty.call(form, 'captcha')) {
    form = Object.assign({}, form, { captcha: await this.captcha(scene) });
  }
  return this.req('POST', url, form);
};

// 打开验证码图片（GET /captcha/:scene），再从数据库读出本会话的验证码
Client.prototype.captcha = async function (scene) {
  await this.get('/captcha/' + scene);
  var res = await sharedDb.query('SELECT code FROM captchas WHERE session_id = ? AND scene = ?', [sessionId(this.cookie), scene]);
  return res[0].length ? res[0][0].code : '';
};

// 以 multipart/form-data 提交（带图片的发布、编辑表单、修改资料、名单导入）。
// fields 的值可以是数组（同名字段提交多个，如 removeImages）；
// file 为 { buf, type, name, field } 或它们的数组；field 默认：商品表单（/items…）为 images，其他为 image；不传则不带文件
Client.prototype.upload = async function (url, fields, file) {
  var fd = new FormData();
  Object.keys(fields || {}).forEach(function (k) {
    [].concat(fields[k]).forEach(function (v) {
      fd.append(k, v);
    });
  });
  var defaultField = url.indexOf('/items') === 0 ? 'images' : 'image';
  [].concat(file || []).forEach(function (f) {
    fd.append(f.field || defaultField, new Blob([f.buf], { type: f.type }), f.name);
  });
  var opts = { method: 'POST', redirect: 'manual', headers: {}, body: fd };
  if (this.cookie) {
    opts.headers.cookie = this.cookie;
  }
  var r = await fetch(BASE + url, opts);
  var text = await r.text();
  var location = r.headers.get('location') || '';
  return { status: r.status, location: location, text: text, line: r.status + ' ' + location, headers: r.headers };
};

// 测试用图片：真实的最小图片文件，以及伪装成图片的其他内容
var PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
var IMAGES = {
  png: { buf: PNG, type: 'image/png', name: 'desk.png' },
  png2: { buf: Buffer.concat([PNG, Buffer.from('second')]), type: 'image/png', name: 'desk2.png' },
  jpg: { buf: Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex'), type: 'image/jpeg', name: 'book.jpg' },
  gif: { buf: Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'), type: 'image/gif', name: 'a.gif' },
  webp: { buf: Buffer.from('524946461a000000574542505650384c0d0000002f0000001007101111888808', 'hex'), type: 'image/webp', name: 'a.webp' },
  // 扩展名和类型都写 png，内容其实是 SVG 脚本
  fakeSvg: { buf: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'), type: 'image/png', name: 'evil.png' },
  text: { buf: Buffer.from('这不是图片，只是一段文字内容。'), type: 'text/plain', name: 'note.txt' },
  // 合法 PNG 开头，总大小超过 2MB
  big: { buf: Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]), type: 'image/png', name: 'big.png' },
  // 文件名带路径，服务器不能使用原文件名
  pathName: { buf: PNG, type: 'image/png', name: '../../app.js.png' }
};

Client.prototype.login = function (username, password) {
  return this.post('/login', { username: username, password: password || '123456' });
};

async function connectDb() {
  return mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: true, // 原因见 config/db.js
    dateStrings: true
  });
}

function show(value) {
  if (value instanceof RegExp) {
    return String(value);
  }
  var s = typeof value === 'string' ? value : JSON.stringify(value);
  return s.length > 120 ? s.slice(0, 120) + '…' : s;
}

// 创建一组用例的上下文：clients、q、rows、check
async function createContext(results) {
  var db = await connectDb();
  sharedDb = db;
  var ctx = {};

  // 第一行的各列用制表符连接；没有结果时返回 ''；NULL 显示为 ''
  ctx.q = async function (sql, params) {
    var res = await db.query(sql, params || []);
    var rows = res[0];
    if (!rows.length) {
      return '';
    }
    return Object.values(rows[0]).map(function (v) {
      return v === null ? '' : String(v);
    }).join('\t');
  };

  ctx.rows = async function (sql, params) {
    var res = await db.query(sql, params || []);
    return res[0];
  };

  // 记录一个检查点：caseId 为 T-F5-01 之类；expected 为正则或具体值
  ctx.check = function (caseId, step, actual, expected) {
    var ok = expected instanceof RegExp ? expected.test(String(actual)) : String(actual) === String(expected);
    if (!results[caseId]) {
      results[caseId] = { checks: [] };
    }
    var shown = typeof actual === 'string' && actual.indexOf('<!DOCTYPE') !== -1 ? '(页面 HTML，' + actual.length + ' 字符)' : show(actual);
    results[caseId].checks.push({ step: step, ok: ok, actual: shown, expected: show(expected) });
    return ok;
  };

  ctx.images = IMAGES;

  // public/uploads 中已上传的图片文件
  ctx.uploads = function () {
    var dir = path.join(ROOT, 'public', 'uploads');
    return require('fs').readdirSync(dir).filter(function (n) { return n !== '.gitkeep'; });
  };
  ctx.uploadExists = function (url) {
    return !!url && require('fs').existsSync(path.join(ROOT, 'public', url));
  };

  // 客户端当前会话 id，以及它在数据库中的验证码（没有时为 ''）
  ctx.sessionId = function (client) {
    return sessionId(client.cookie);
  };
  ctx.captchaCode = function (client, scene) {
    return ctx.q('SELECT code FROM captchas WHERE session_id = ? AND scene = ?', [sessionId(client.cookie), scene]);
  };

  ctx.newClient = function (name) {
    return new Client(name);
  };

  // 页面中商品卡片的数量
  ctx.cardCount = function (html) {
    return (html.match(/class="card"/g) || []).length;
  };

  // 去掉顶部导航后的页面主体，避免导航里的昵称干扰断言
  ctx.body = function (html) {
    return html.replace(/<header[\s\S]*?<\/header>/, '');
  };

  // 预先登录好的客户端（数据库刚重置为 seed 数据）
  ctx.guest = new Client('guest');
  ctx.A = new Client('zhangsan');
  ctx.B = new Client('lisi');
  ctx.W = new Client('wangwu');
  ctx.admin = new Client('admin');
  await ctx.A.login('zhangsan');
  await ctx.B.login('lisi');
  await ctx.W.login('wangwu');
  await ctx.admin.login('admin');

  ctx.close = function () {
    return db.end();
  };
  return ctx;
}

module.exports = {
  BASE: BASE,
  ROOT: ROOT,
  Client: Client,
  IMAGES: IMAGES,
  createContext: createContext
};
