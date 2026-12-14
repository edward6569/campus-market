// M4 测试公共库：HTTP 客户端（手动管理 cookie、UTF-8 提交）、数据库查询、断言记录
var path = require('path');
var ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'node_modules', 'dotenv')).config({ path: path.join(ROOT, '.env'), quiet: true });
var mysql = require(path.join(ROOT, 'node_modules', 'mysql2', 'promise'));

var BASE = process.env.TEST_BASE_URL || 'http://localhost:' + (process.env.PORT || 3000);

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

Client.prototype.post = function (url, form) {
  return this.req('POST', url, form || {});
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
  createContext: createContext
};
