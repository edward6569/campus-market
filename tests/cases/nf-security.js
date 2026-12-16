// M4 测试用例：非功能与安全回归（NF2、NF3、NF4、NF6、NF7、NF8、NF9；审查记录 R-01、R-02、R-03、R-11）
// 组内用例按顺序执行、共享状态，每个用例需要的数据尽量在用例内自己准备或现查
var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');
var lib = require('../lib');

var ROOT = lib.ROOT;

// 页面里出现这些内容，说明把程序错误信息暴露给了用户
var STACK_RE = /at [\w.<>$]+ \(|node_modules|\.js:\d+|PayloadTooLargeError|URIError|SyntaxError|ER_[A-Z_]+|Access denied/;

// 合法的商品表单
function itemForm(title, description) {
  return {
    title: title,
    categoryId: '1',
    price: '10',
    conditionLevel: '2',
    description: description
  };
}

// 数据库关键数据的快照：用于确认越权请求“数据不变”
async function snapshot(ctx) {
  return ctx.q(
    'SELECT (SELECT COUNT(*) FROM items),' +
    " (SELECT GROUP_CONCAT(CONCAT(id, ':', status, ':', title) ORDER BY id) FROM items)," +
    ' (SELECT COUNT(*) FROM messages), (SELECT COUNT(*) FROM favorites),' +
    ' (SELECT COUNT(*) FROM conversations), (SELECT COUNT(*) FROM private_messages),' +
    " (SELECT GROUP_CONCAT(CONCAT(id, ':', name, ':', is_enabled, ':', sort_order) ORDER BY id) FROM categories)," +
    " (SELECT GROUP_CONCAT(CONCAT(id, ':', status, ':', role) ORDER BY id) FROM users)," +
    ' (SELECT COUNT(*) FROM admin_logs)'
  );
}

// 用另一个端口单独启动一份 app.js，等它“已启动”或退出（最多 10 秒）
function startApp(extraEnv, cwd) {
  return new Promise(function (resolve) {
    var env = Object.assign({}, process.env);
    Object.keys(extraEnv).forEach(function (k) {
      if (extraEnv[k] === null) {
        delete env[k];
      } else {
        env[k] = extraEnv[k];
      }
    });
    var child = childProcess.spawn(process.execPath, [path.join(ROOT, 'app.js')], { cwd: cwd || ROOT, env: env });
    var result = { started: false, timeout: false, code: null, stdout: '', stderr: '', child: child };
    var done = false;
    var timer = null;
    function finish() {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(result);
      }
    }
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', function (d) {
      result.stdout += d;
      if (result.stdout.indexOf('已启动') !== -1) {
        result.started = true;
        finish();
      }
    });
    child.stderr.on('data', function (d) {
      result.stderr += d;
    });
    child.on('exit', function (code) {
      result.code = code;
      finish();
    });
    timer = setTimeout(function () {
      result.timeout = true;
      finish();
    }, 10000);
  });
}

// 结束单独启动的进程，并等它真正退出
function stopApp(result) {
  return new Promise(function (resolve) {
    var child = result.child;
    if (child.exitCode !== null || child.signalCode !== null) {
      return resolve();
    }
    child.once('exit', function () {
      resolve();
    });
    child.kill();
  });
}

async function fetchText(url) {
  var r = await fetch(url, { redirect: 'manual' });
  var text = await r.text();
  return { status: r.status, text: text };
}

// 复制一个客户端（相同 cookie），用来模拟“拿着旧 cookie 的另一个人”
function cloneClient(ctx, client, name) {
  var c = ctx.newClient(name);
  c.cookie = client.cookie;
  return c;
}

async function loginMs(client, username, password) {
  var t0 = process.hrtime.bigint();
  var r = await client.login(username, password);
  var t1 = process.hrtime.bigint();
  return { ms: Number(t1 - t0) / 1e6, res: r };
}

function avg(list) {
  return list.reduce(function (s, x) { return s + x; }, 0) / list.length;
}

// ---------- 真实浏览器（无界面 Chrome / Edge，经 DevTools 协议控制），用于 NF8 与 T-NF4-08 ----------

function delay(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

var BROWSER_PATHS = {
  chrome: [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome'
  ],
  edge: [
    process.env.EDGE_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/microsoft-edge'
  ]
};

function findBrowser(kind) {
  var list = BROWSER_PATHS[kind].filter(function (p) {
    return p && fs.existsSync(p);
  });
  return list[0] || '';
}

// 连接一个页面的调试 WebSocket，返回 { send, waitEvent }
function connectCdp(url) {
  return new Promise(function (resolve, reject) {
    var ws = new WebSocket(url);
    var page = { ws: ws, seq: 0, pending: {}, waiters: [] };
    page.send = function (method, params) {
      return new Promise(function (res, rej) {
        var id = ++page.seq;
        var timer = setTimeout(function () {
          delete page.pending[id];
          rej(new Error('浏览器无响应：' + method));
        }, 20000);
        page.pending[id] = { res: res, rej: rej, timer: timer };
        ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
      });
    };
    page.waitEvent = function (name, ms) {
      return new Promise(function (res, rej) {
        var w = { name: name, res: res };
        w.timer = setTimeout(function () {
          page.waiters.splice(page.waiters.indexOf(w), 1);
          rej(new Error('等待 ' + name + ' 超时'));
        }, ms || 20000);
        page.waiters.push(w);
      });
    };
    ws.onmessage = function (ev) {
      var msg = JSON.parse(String(ev.data));
      if (msg.id && page.pending[msg.id]) {
        var p = page.pending[msg.id];
        delete page.pending[msg.id];
        clearTimeout(p.timer);
        if (msg.error) {
          p.rej(new Error(msg.error.message));
        } else {
          p.res(msg.result);
        }
      } else if (msg.method) {
        page.waiters.slice().forEach(function (w) {
          if (w.name === msg.method) {
            clearTimeout(w.timer);
            page.waiters.splice(page.waiters.indexOf(w), 1);
            w.res(msg.params);
          }
        });
      }
    };
    ws.onclose = function () {
      page.closed = true;
      if (page.onClosed) {
        page.onClosed();
      }
      Object.keys(page.pending).forEach(function (id) {
        clearTimeout(page.pending[id].timer);
        page.pending[id].rej(new Error('浏览器已关闭'));
      });
      page.pending = {};
      page.waiters.forEach(function (w) {
        clearTimeout(w.timer);
      });
      page.waiters = [];
    };
    ws.onopen = function () {
      resolve(page);
    };
    ws.onerror = function () {
      reject(new Error('无法连接浏览器调试端口'));
    };
  });
}

// 用指定的用户资料目录启动无界面浏览器，返回第一个页面
async function launchBrowser(exe, userDir) {
  var portFile = path.join(userDir, 'DevToolsActivePort');
  try {
    fs.unlinkSync(portFile);
  } catch (e) {
    // 没有旧文件
  }
  var proc = childProcess.spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + userDir,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
    '--disable-background-networking', '--disable-gpu', 'about:blank'
  ], { stdio: 'ignore' });
  var port = 0;
  var k;
  // Edge 更新后 msedge.exe 只是启动器：把浏览器交给新版本的进程后立即以 0 退出（第 10 轮发现），
  // 所以启动器正常退出时继续等端口文件，只有异常退出（退出码不为 0）才算没启动
  for (k = 0; k < 150 && !port && (proc.exitCode === null || proc.exitCode === 0); k++) {
    await delay(100);
    if (fs.existsSync(portFile)) {
      port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]) || 0;
    }
  }
  if (!port) {
    proc.kill();
    killByUserDir(userDir);
    throw new Error('浏览器没有启动：' + exe);
  }
  var targets = [];
  for (k = 0; k < 50 && !targets.length; k++) {
    targets = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).filter(function (t) {
      return t.type === 'page';
    });
    if (!targets.length) {
      await delay(100);
    }
  }
  var page = await connectCdp(targets[0].webSocketDebuggerUrl);
  page.proc = proc;
  page.userDir = userDir;
  await page.send('Page.enable');
  await page.send('Network.enable');
  return page;
}

// 正常关闭浏览器（相当于用户点了关闭），等进程退出
async function closeBrowser(page) {
  if (!page) {
    return;
  }
  var proc = page.proc;
  var launcherExited = new Promise(function (resolve) {
    if (proc.exitCode !== null || proc.signalCode !== null) {
      return resolve();
    }
    proc.once('exit', function () {
      resolve();
    });
  });
  // 调试连接断开说明浏览器本身已经退出（启动器可能早就退出了）
  var disconnected = new Promise(function (resolve) {
    if (page.closed) {
      return resolve();
    }
    page.onClosed = resolve;
  });
  page.send('Browser.close').catch(function () {});
  var how = await Promise.race([
    Promise.all([launcherExited, disconnected]).then(function () { return 'exit'; }),
    delay(10000).then(function () { return 'timeout'; })
  ]);
  if (how === 'timeout') {
    proc.kill();
    killByUserDir(page.userDir);
  }
  try {
    page.ws.close();
  } catch (e) {
    // 已关闭
  }
}

// 超时或启动失败时，按本次测试创建的临时用户资料目录结束残留的浏览器进程（不会影响用户自己打开的浏览器）
function killByUserDir(userDir) {
  if (process.platform !== 'win32' || !userDir || !/^(nf8-chrome|nf8-edge|f4-13)-/.test(path.basename(userDir))) {
    return;
  }
  var needle = path.basename(userDir).replace(/'/g, '');
  try {
    childProcess.execFileSync('powershell', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*" + needle + "*' -and $_.ProcessId -ne $PID } | " +
      'ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }'], { stdio: 'ignore', timeout: 20000 });
  } catch (e) {
    // 结束不了也不影响结果
  }
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (e) {
    // 临时目录删不掉不影响结果
  }
}

async function evalJs(page, expr) {
  var r = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) {
    throw new Error('页面脚本出错：' + (r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text));
  }
  return r.result.value;
}

// 在页面里执行一个函数（函数体在浏览器中运行），arg 会以 JSON 传入
function callInPage(page, fn, arg) {
  return evalJs(page, '(' + fn.toString() + ')(' + JSON.stringify(arg === undefined ? null : arg) + ')');
}

async function gotoPage(page, url) {
  var loaded = page.waitEvent('Page.loadEventFired', 20000);
  await page.send('Page.navigate', { url: lib.BASE + url });
  await loaded;
}

// 页面里执行会引起跳转的脚本（提交表单、点链接），等新页面加载完
async function actAndWait(page, expr) {
  var loaded = page.waitEvent('Page.loadEventFired', 20000);
  await evalJs(page, expr);
  await loaded;
}

// 手机：375×812，按移动设备处理 viewport meta；电脑：1280×800
async function setViewport(page, kind) {
  if (kind === 'phone') {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  } else {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  }
}

// 让浏览器使用某个测试客户端的登录 cookie（client 为 null 时清空，即游客）
async function useSession(page, client) {
  await page.send('Network.clearBrowserCookies');
  if (client && client.cookie) {
    var eq = client.cookie.indexOf('=');
    await page.send('Network.setCookie', {
      name: client.cookie.slice(0, eq), value: client.cookie.slice(eq + 1), url: lib.BASE, httpOnly: true
    });
  }
}

// 以下两个函数在浏览器中执行
function pageLayout() {
  var cards = Array.prototype.slice.call(document.querySelectorAll('.grid .card'));
  var top0 = cards.length ? cards[0].getBoundingClientRect().top : 0;
  var nav = document.querySelector('.nav');
  var label = document.querySelector('.nav-toggle-label');
  return {
    path: location.pathname + location.search,
    innerWidth: window.innerWidth,
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    cards: cards.length,
    perRow: cards.filter(function (c) { return Math.abs(c.getBoundingClientRect().top - top0) < 2; }).length,
    navDisplay: nav ? getComputedStyle(nav).display : '',
    labelDisplay: label ? getComputedStyle(label).display : '',
    navLinks: nav ? Array.prototype.slice.call(nav.querySelectorAll('a')).filter(function (a) {
      return a.getBoundingClientRect().width > 0;
    }).map(function (a) { return a.textContent.trim(); }).join(',') : '',
    text: document.body.innerText,
    ua: navigator.userAgent
  };
}

function formWidths() {
  var form = document.querySelector('form.form') || document.querySelector('form.chat-form');
  if (!form) {
    return { count: 0, notFull: '没有表单', right: 0 };
  }
  var cs = getComputedStyle(form);
  var inner = form.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  var els = Array.prototype.slice.call(form.querySelectorAll(
    'input[type=text], input[type=password], input[type=url], input[type=number], select, textarea, .btn-block, .form-actions, .chat-form > button, .captcha-row'
  )).filter(function (el) {
    // 验证码输入框与图片、“换一张”同在一行，检查整行（.captcha-row）占满宽度
    return el.name !== 'captcha';
  });
  var notFull = els.filter(function (el) {
    return Math.abs(el.getBoundingClientRect().width - inner) > 1.5;
  }).map(function (el) {
    return el.name || el.className || el.tagName;
  });
  return { count: els.length, inner: Math.round(inner), notFull: notFull.join(',') || '无', right: Math.round(form.getBoundingClientRect().right) };
}

// 打开页面并返回布局信息
async function layoutOf(page, url) {
  await gotoPage(page, url);
  return callInPage(page, pageLayout);
}

// 前台需要登录的路由（R08–R10、R12–R21）
var MEMBER_GETS = ['/items/publish', '/items/my', '/items/1/edit', '/chats', '/chats/1'];
function memberPosts(messageId) {
  return [
    ['R09', '/items', itemForm('越权发布的商品', '这是一条越权发布测试')],
    ['R13', '/items/1/edit', itemForm('越权改标题', '这是一条越权编辑测试')],
    ['R14', '/items/1/status', { action: 'off' }],
    ['R15', '/items/1/messages', { content: '越权留言测试' }],
    ['R16', '/messages/' + messageId + '/delete', {}],
    ['R17', '/items/5/favorite', {}],
    ['R18', '/items/5/chat', {}],
    ['R21', '/chats/1/messages', { content: '越权私信测试' }]
  ];
}

// 管理后台（A01–A13）
var ADMIN_GETS = [
  ['A01', '/admin'],
  ['A02', '/admin/categories'],
  ['A07', '/admin/users'],
  ['A08', '/admin/users/3'],
  ['A11', '/admin/items']
];
var ADMIN_POSTS = [
  ['A03', '/admin/categories', { name: '越权分类', sortOrder: '1' }],
  ['A04', '/admin/categories/7/edit', { name: '越权改名', sortOrder: '1' }],
  ['A05', '/admin/categories/8/toggle', {}],
  ['A06', '/admin/categories/8/delete', {}],
  ['A09', '/admin/users/3/ban', { reason: '越权封禁测试' }],
  ['A10', '/admin/users/5/unban', {}],
  ['A12', '/admin/items/5/takedown', { reason: '越权下架测试' }],
  ['A13', '/admin/items/14/restore', {}]
];

module.exports = {
  title: '非功能与安全回归（NF、审查记录）',
  run: async function (ctx) {
    var r, html, before, after, id, i, c;

    // ================= NF2 参数化 SQL =================

    // T-NF2-01 正常：含单引号的正常文本原样保存，并能被搜索到
    r = await ctx.A.post('/items', itemForm("Tom's 吉他", '琴颈笔直，音色很好，送琴包'));
    ctx.check('T-NF2-01', '发布标题含单引号的商品', r.line, '302 /items/my');
    ctx.check('T-NF2-01', 'items 表原样保存标题，状态在售', await ctx.q("SELECT title, status, user_id FROM items WHERE title = ?", ["Tom's 吉他"]), "Tom's 吉他\t1\t2");
    r = await ctx.newClient().get('/?q=' + encodeURIComponent("Tom's"));
    ctx.check('T-NF2-01', '搜索 Tom\'s 状态码', r.status, 200);
    ctx.check('T-NF2-01', '搜索结果只有 1 张卡片', ctx.cardCount(r.text), 1);
    ctx.check('T-NF2-01', '卡片显示转义后的标题', r.text, /Tom&#39;s 吉他/);
    r = await ctx.newClient().get('/?q=' + encodeURIComponent('鼠标'));
    ctx.check('T-NF2-01', '普通关键字搜索“鼠标”找到罗技鼠标', r.text, /罗技/);

    // T-NF2-02 异常：首页搜索框提交 SQL 注入载荷
    var homeAll = ctx.cardCount((await ctx.newClient().get('/')).text);
    var payloads = ["' OR 1=1 -- ", '1; DROP TABLE users;', '\\', "' UNION SELECT 1,2,3 -- ", '" OR ""="'];
    for (i = 0; i < payloads.length; i++) {
      r = await ctx.newClient().get('/?q=' + encodeURIComponent(payloads[i]));
      ctx.check('T-NF2-02', '搜索 ' + payloads[i] + ' 状态码', r.status, 200);
      ctx.check('T-NF2-02', '搜索 ' + payloads[i] + ' 没有结果', ctx.cardCount(r.text), 0);
      ctx.check('T-NF2-02', '搜索 ' + payloads[i] + ' 显示“没有找到相关闲置”', r.text, /没有找到相关闲置/);
    }
    r = await ctx.newClient().get('/?category=' + encodeURIComponent('1 OR 1=1'));
    ctx.check('T-NF2-02', '分类参数 1 OR 1=1 状态码', r.status, 200);
    ctx.check('T-NF2-02', '非法分类参数按“全部”处理，卡片数与首页相同', ctx.cardCount(r.text), homeAll);
    ctx.check('T-NF2-02', 'users 表仍存在且有 5 个用户', await ctx.q('SELECT COUNT(*) FROM users'), '5');

    // T-NF2-03 异常：登录框提交 SQL 注入载荷
    var loginPayloads = [["' OR 1=1 -- ", 'x'], ["admin' -- ", 'x'], ["zhangsan' #", 'x'], ['admin', "' OR '1'='1"]];
    for (i = 0; i < loginPayloads.length; i++) {
      c = ctx.newClient();
      r = await c.login(loginPayloads[i][0], loginPayloads[i][1]);
      ctx.check('T-NF2-03', '用户名 ' + loginPayloads[i][0] + ' / 密码 ' + loginPayloads[i][1] + ' 状态码', r.status, 200);
      ctx.check('T-NF2-03', '用户名 ' + loginPayloads[i][0] + ' 提示错误', r.text, /用户名或密码错误/);
      r = await c.get('/items/my');
      ctx.check('T-NF2-03', '用户名 ' + loginPayloads[i][0] + ' 之后仍未登录', r.line, '302 /login?next=%2Fitems%2Fmy');
    }
    ctx.check('T-NF2-03', 'users 表仍存在', await ctx.q("SHOW TABLES LIKE 'users'"), 'users');

    // T-NF2-04 异常：后台用户搜索、分类名提交 SQL 注入载荷
    var adminPayloads = ["' OR '1'='1", '1; DROP TABLE users;', '\\', '%'];
    for (i = 0; i < adminPayloads.length; i++) {
      r = await ctx.admin.get('/admin/users?q=' + encodeURIComponent(adminPayloads[i]));
      ctx.check('T-NF2-04', '后台搜索 ' + adminPayloads[i] + ' 状态码', r.status, 200);
      ctx.check('T-NF2-04', '后台搜索 ' + adminPayloads[i] + ' 显示“没有找到相关用户”', r.text, /没有找到相关用户/);
    }
    r = await ctx.admin.post('/admin/categories', { name: "' OR 1=1--", sortOrder: '99' });
    ctx.check('T-NF2-04', '新增名为 \' OR 1=1-- 的分类', r.line, '302 /admin/categories');
    ctx.check('T-NF2-04', 'categories 表原样保存名称', await ctx.q('SELECT name, sort_order FROM categories WHERE name = ?', ["' OR 1=1--"]), "' OR 1=1--\t99");
    ctx.check('T-NF2-04', 'categories 表共 9 条', await ctx.q('SELECT COUNT(*) FROM categories'), '9');

    // T-NF2-05 异常：注册表单提交 SQL 注入载荷
    r = await ctx.newClient().post('/register', { phone: '13970000001',
      studentNo: "1' OR '1'='1", realName: '孙七', username: 'sunqi_nf2', nickname: '孙七', password: 'Abc12345', password2: 'Abc12345'
    });
    ctx.check('T-NF2-05', '学号注入：状态码', r.status, 200);
    ctx.check('T-NF2-05', '学号注入：提示学号与姓名不匹配', r.text, /学号与姓名不匹配/);
    r = await ctx.newClient().post('/register', { phone: '13970000002',
      studentNo: '2023001005', realName: '孙七', username: "a' OR '1'='1", nickname: '孙七', password: 'Abc12345', password2: 'Abc12345'
    });
    ctx.check('T-NF2-05', '用户名注入：提示用户名格式', r.text, /用户名需要 4–20 位/);
    ctx.check('T-NF2-05', '以上两次都没有新增用户', await ctx.q('SELECT COUNT(*) FROM users'), '5');
    r = await ctx.newClient().post('/register', { phone: '13970000003',
      studentNo: '2023001005', realName: '孙七', username: 'sunqi_nf2', nickname: "' OR 1=1 --", password: 'Abc12345', password2: 'Abc12345'
    });
    ctx.check('T-NF2-05', '昵称为注入载荷的合法注册', r.line, '302 /login');
    ctx.check('T-NF2-05', 'users 表多一条，昵称原样保存', await ctx.q('SELECT nickname, role, status FROM users WHERE username = ?', ['sunqi_nf2']), "' OR 1=1 --\t0\t1");
    ctx.check('T-NF2-05', 'users 表共 6 条', await ctx.q('SELECT COUNT(*) FROM users'), '6');

    // T-NF2-06 异常：发布表单提交 SQL 注入载荷与反斜杠
    var injDesc = "' OR 1=1 -- 以及反斜杠 \\ 测试";
    r = await ctx.B.post('/items', itemForm('1; DROP TABLE users;', injDesc));
    ctx.check('T-NF2-06', '发布标题为 1; DROP TABLE users; 的商品', r.line, '302 /items/my');
    ctx.check('T-NF2-06', 'items 表原样保存标题、描述，状态在售', await ctx.q('SELECT description, status, user_id FROM items WHERE title = ?', ['1; DROP TABLE users;']), injDesc + '\t1\t3');
    ctx.check('T-NF2-06', 'users 表仍存在且为 6 条', await ctx.q('SELECT COUNT(*) FROM users'), '6');
    r = await ctx.newClient().get('/?q=' + encodeURIComponent('\\'));
    ctx.check('T-NF2-06', '搜索反斜杠只找到这一件', ctx.cardCount(r.text), 1);

    // T-NF2-07 异常：留言、私信提交 SQL 注入载荷
    var msgPayload = "'); DELETE FROM messages; --";
    r = await ctx.W.post('/items/1/messages', { content: msgPayload });
    ctx.check('T-NF2-07', '留言注入载荷', r.line, '302 /items/1#messages');
    ctx.check('T-NF2-07', 'messages 表原样保存', await ctx.q('SELECT content FROM messages WHERE item_id = 1 AND user_id = 4'), msgPayload);
    ctx.check('T-NF2-07', 'messages 表共 6 条（seed 5 条 + 1）', await ctx.q('SELECT COUNT(*) FROM messages'), '6');
    r = await ctx.newClient().get('/items/1');
    ctx.check('T-NF2-07', '详情页显示转义后的留言', r.text, /&#39;\); DELETE FROM messages; --/);
    var pmPayload = "\\'; UPDATE users SET role = 1; --";
    r = await ctx.B.post('/chats/1/messages', { content: pmPayload });
    ctx.check('T-NF2-07', '私信注入载荷', r.line, /^302 \/chats\/1(#bottom)?$/);
    ctx.check('T-NF2-07', 'private_messages 原样保存', await ctx.q('SELECT content FROM private_messages WHERE conversation_id = 1 ORDER BY id DESC LIMIT 1'), pmPayload);
    ctx.check('T-NF2-07', '管理员仍只有 1 个，lisi 仍是普通用户', await ctx.q('SELECT (SELECT COUNT(*) FROM users WHERE role = 1), (SELECT role FROM users WHERE id = 3)'), '1\t0');

    // T-NF2-08 异常：路径参数中的注入载荷，最后确认 15 张表都在
    r = await ctx.newClient().get('/items/' + encodeURIComponent('1 OR 1=1'));
    ctx.check('T-NF2-08', '/items/1 OR 1=1 返回 404', r.status, 404);
    r = await ctx.newClient().get('/items/1;DROP%20TABLE%20items');
    ctx.check('T-NF2-08', '/items/1;DROP TABLE items 返回 404', r.status, 404);
    r = await ctx.newClient().get('/users/' + encodeURIComponent("2'"));
    ctx.check('T-NF2-08', "/users/2' 返回 404", r.status, 404);
    r = await ctx.admin.post('/admin/users/' + encodeURIComponent('3 OR 1=1') + '/ban', { reason: '注入测试封禁' });
    ctx.check('T-NF2-08', '/admin/users/3 OR 1=1/ban 返回 404', r.status, 404);
    ctx.check('T-NF2-08', '没有任何普通用户被新封禁（只有 zhaoliu）', await ctx.q('SELECT GROUP_CONCAT(id) FROM users WHERE status = 0'), '5');
    ctx.check('T-NF2-08', '数据库 15 张表都在（含 F22 的 reports、F24 的 password_resets、V1.9 的 item_images、captchas，F26、F27 的 orders、reviews）', (await ctx.rows('SHOW TABLES')).length, 15);

    // ================= NF3 归属校验（汇总） =================

    // T-NF3-01 正常：本人操作自己的数据
    r = await ctx.A.post('/items/7/status', { action: 'off' });
    ctx.check('T-NF3-01', 'A 下架自己的商品 7', r.line, '302 /items/my');
    ctx.check('T-NF3-01', '商品 7 状态变为 3 已下架', await ctx.q('SELECT status FROM items WHERE id = 7'), '3');
    r = await ctx.A.post('/items/7/status', { action: 'on' });
    ctx.check('T-NF3-01', 'A 重新上架商品 7', r.line, '302 /items/my');
    ctx.check('T-NF3-01', '商品 7 状态恢复为 1 在售', await ctx.q('SELECT status FROM items WHERE id = 7'), '1');
    var item1 = (await ctx.rows('SELECT category_id, price, condition_level, image_url, description FROM items WHERE id = 1'))[0];
    r = await ctx.A.post('/items/1/edit', {
      title: '高等数学 同济第七版 上下册',
      categoryId: String(item1.category_id),
      price: String(item1.price),
      conditionLevel: String(item1.condition_level),
      description: item1.description
    });
    ctx.check('T-NF3-01', 'A 编辑自己的商品 1', r.line, '302 /items/1');
    ctx.check('T-NF3-01', '商品 1 标题已更新', await ctx.q('SELECT title FROM items WHERE id = 1'), '高等数学 同济第七版 上下册');
    var ownMsgId = await ctx.q('SELECT id FROM messages WHERE item_id = 1 AND user_id = 2 ORDER BY id LIMIT 1');
    r = await ctx.A.post('/messages/' + ownMsgId + '/delete');
    ctx.check('T-NF3-01', 'A 删除自己的留言', r.line, '302 /items/1#messages');
    ctx.check('T-NF3-01', '这条留言已从 messages 表删除', await ctx.q('SELECT COUNT(*) FROM messages WHERE id = ?', [ownMsgId]), '0');
    r = await ctx.B.get('/chats/1');
    ctx.check('T-NF3-01', 'B 查看自己的对话 1', r.status, 200);
    ctx.check('T-NF3-01', '对话页显示历史消息', r.text, /图书馆正门/);

    // T-NF3-02 异常：B 修改 A 商品的状态
    var actions = ['sold', 'off', 'on'];
    for (i = 0; i < actions.length; i++) {
      r = await ctx.B.post('/items/1/status', { action: actions[i] });
      ctx.check('T-NF3-02', 'B 对 A 的商品 1 执行 ' + actions[i], r.status, 403);
    }
    ctx.check('T-NF3-02', '403 页面中文提示', r.text, /只能修改自己发布的商品/);
    ctx.check('T-NF3-02', '商品 1 状态仍为 1 在售', await ctx.q('SELECT status FROM items WHERE id = 1'), '1');

    // T-NF3-03 异常：B 编辑 A 的商品
    r = await ctx.B.get('/items/1/edit');
    ctx.check('T-NF3-03', 'B 打开 A 商品 1 的编辑页', r.status, 403);
    ctx.check('T-NF3-03', '403 页面中文提示', r.text, /只能编辑自己发布的商品/);
    r = await ctx.B.post('/items/1/edit', itemForm('被别人改掉的标题', '被别人改掉的描述内容'));
    ctx.check('T-NF3-03', 'B 提交 A 商品 1 的编辑', r.status, 403);
    ctx.check('T-NF3-03', '商品 1 标题不变', await ctx.q('SELECT title FROM items WHERE id = 1'), '高等数学 同济第七版 上下册');

    // T-NF3-04 异常：W 删除 B 的留言
    var bMsgId = await ctx.q('SELECT id FROM messages WHERE item_id = 1 AND user_id = 3 ORDER BY id LIMIT 1');
    r = await ctx.W.post('/messages/' + bMsgId + '/delete');
    ctx.check('T-NF3-04', 'W 删除 B 在商品 1 下的留言', r.status, 403);
    ctx.check('T-NF3-04', '403 页面中文提示', r.text, /只能删除自己的留言/);
    ctx.check('T-NF3-04', '留言仍在 messages 表中', await ctx.q('SELECT COUNT(*) FROM messages WHERE id = ?', [bMsgId]), '1');

    // T-NF3-05 异常：W 查看、发送 B 与 A 的对话
    before = await ctx.q('SELECT (SELECT COUNT(*) FROM private_messages WHERE conversation_id = 1), buyer_unread, seller_unread FROM conversations WHERE id = 1');
    r = await ctx.W.get('/chats/1');
    ctx.check('T-NF3-05', 'W 查看对话 1', r.status, 403);
    ctx.check('T-NF3-05', '403 页面中文提示', r.text, /只能查看自己的私信/);
    ctx.check('T-NF3-05', '403 页面不显示对话内容', /图书馆正门/.test(r.text), false);
    r = await ctx.W.post('/chats/1/messages', { content: '第三人插话' });
    ctx.check('T-NF3-05', 'W 往对话 1 发消息', r.status, 403);
    ctx.check('T-NF3-05', '对话 1 的消息数和未读数不变', await ctx.q('SELECT (SELECT COUNT(*) FROM private_messages WHERE conversation_id = 1), buyer_unread, seller_unread FROM conversations WHERE id = 1'), before);

    // T-NF3-06 异常：操作不存在的资源
    r = await ctx.A.post('/items/9999/status', { action: 'off' });
    ctx.check('T-NF3-06', '修改不存在的商品 9999 状态', r.status, 404);
    r = await ctx.A.get('/items/9999/edit');
    ctx.check('T-NF3-06', '编辑不存在的商品 9999', r.status, 404);
    r = await ctx.A.post('/messages/9999/delete');
    ctx.check('T-NF3-06', '删除不存在的留言 9999', r.status, 404);
    r = await ctx.A.get('/chats/9999');
    ctx.check('T-NF3-06', '查看不存在的对话 9999', r.status, 404);
    r = await ctx.A.post('/chats/9999/messages', { content: '你好' });
    ctx.check('T-NF3-06', '往不存在的对话 9999 发消息', r.status, 404);

    // T-NF3-07 异常：本人操作，但状态不允许或操作不合法
    r = await ctx.A.post('/items/10/status', { action: 'off' });
    ctx.check('T-NF3-07', 'A 下架自己已售出的商品 10', r.line, '302 /items/my');
    r = await ctx.A.get('/items/my');
    ctx.check('T-NF3-07', '提示“已售出”的商品不能执行这个操作', r.text, /“已售出”的商品不能执行这个操作/);
    ctx.check('T-NF3-07', '商品 10 状态仍为 2', await ctx.q('SELECT status FROM items WHERE id = 10'), '2');
    r = await ctx.A.post('/items/1/status', { action: 'delete' });
    ctx.check('T-NF3-07', 'action=delete', r.line, '302 /items/my');
    r = await ctx.A.get('/items/my');
    ctx.check('T-NF3-07', '提示“不支持的操作”', r.text, /不支持的操作/);
    ctx.check('T-NF3-07', '商品 1 状态仍为 1', await ctx.q('SELECT status FROM items WHERE id = 1'), '1');

    // ================= NF4 登录守卫 =================

    // T-NF4-01 正常：普通用户访问前台会员路由、管理员访问后台路由
    for (i = 0; i < MEMBER_GETS.length; i++) {
      r = await ctx.A.get(MEMBER_GETS[i]);
      ctx.check('T-NF4-01', 'A 访问 ' + MEMBER_GETS[i], r.status, 200);
    }
    for (i = 0; i < ADMIN_GETS.length; i++) {
      r = await ctx.admin.get(ADMIN_GETS[i][1]);
      if (ADMIN_GETS[i][0] === 'A01') {
        ctx.check('T-NF4-01', '管理员访问 /admin 跳到分类管理', r.line, '302 /admin/categories');
      } else {
        ctx.check('T-NF4-01', '管理员访问 ' + ADMIN_GETS[i][1], r.status, 200);
      }
    }

    // T-NF4-02 异常：游客访问需要登录的页面（GET）
    for (i = 0; i < MEMBER_GETS.length; i++) {
      r = await ctx.newClient().get(MEMBER_GETS[i]);
      ctx.check('T-NF4-02', '游客 GET ' + MEMBER_GETS[i], r.line, '302 /login?next=' + encodeURIComponent(MEMBER_GETS[i]));
    }
    r = await ctx.newClient().get('/login?next=' + encodeURIComponent('/items/publish'));
    ctx.check('T-NF4-02', '登录页带上 next 隐藏字段', r.text, /name="next" value="\/items\/publish"/);

    // T-NF4-03 异常：游客提交需要登录的操作（POST），数据不变
    var anyMsgId = await ctx.q('SELECT id FROM messages ORDER BY id LIMIT 1');
    var posts = memberPosts(anyMsgId);
    before = await snapshot(ctx);
    for (i = 0; i < posts.length; i++) {
      r = await ctx.newClient().post(posts[i][1], posts[i][2]);
      ctx.check('T-NF4-03', '游客 ' + posts[i][0] + ' POST ' + posts[i][1], r.line, '302 /login?next=%2F');
    }
    ctx.check('T-NF4-03', '数据库数据不变', await snapshot(ctx), before);

    // T-NF4-04 异常：游客访问管理后台
    before = await snapshot(ctx);
    for (i = 0; i < ADMIN_GETS.length; i++) {
      r = await ctx.newClient().get(ADMIN_GETS[i][1]);
      ctx.check('T-NF4-04', '游客 ' + ADMIN_GETS[i][0] + ' GET ' + ADMIN_GETS[i][1], r.line, '302 /login?next=' + encodeURIComponent(ADMIN_GETS[i][1]));
    }
    for (i = 0; i < ADMIN_POSTS.length; i++) {
      r = await ctx.newClient().post(ADMIN_POSTS[i][1], ADMIN_POSTS[i][2]);
      ctx.check('T-NF4-04', '游客 ' + ADMIN_POSTS[i][0] + ' POST ' + ADMIN_POSTS[i][1], r.line, '302 /login?next=%2F');
    }
    ctx.check('T-NF4-04', '数据库数据不变', await snapshot(ctx), before);

    // T-NF4-05 异常：普通用户访问管理后台
    before = await snapshot(ctx);
    for (i = 0; i < ADMIN_GETS.length; i++) {
      r = await ctx.A.get(ADMIN_GETS[i][1]);
      ctx.check('T-NF4-05', 'A ' + ADMIN_GETS[i][0] + ' GET ' + ADMIN_GETS[i][1], r.status, 403);
    }
    ctx.check('T-NF4-05', '403 页面提示“只有管理员可以访问管理后台”', r.text, /只有管理员可以访问管理后台/);
    for (i = 0; i < ADMIN_POSTS.length; i++) {
      r = await ctx.A.post(ADMIN_POSTS[i][1], ADMIN_POSTS[i][2]);
      ctx.check('T-NF4-05', 'A ' + ADMIN_POSTS[i][0] + ' POST ' + ADMIN_POSTS[i][1], r.status, 403);
    }
    ctx.check('T-NF4-05', '数据库数据不变（分类、用户状态、商品状态、操作记录）', await snapshot(ctx), before);

    // T-NF4-06 异常：管理员使用前台会员功能
    before = await snapshot(ctx);
    for (i = 0; i < MEMBER_GETS.length; i++) {
      r = await ctx.admin.get(MEMBER_GETS[i]);
      ctx.check('T-NF4-06', '管理员 GET ' + MEMBER_GETS[i], r.status, 403);
    }
    ctx.check('T-NF4-06', '403 页面提示“管理员账号只用于管理后台”', r.text, /管理员账号只用于管理后台/);
    for (i = 0; i < posts.length; i++) {
      r = await ctx.admin.post(posts[i][1], posts[i][2]);
      ctx.check('T-NF4-06', '管理员 ' + posts[i][0] + ' POST ' + posts[i][1], r.status, 403);
    }
    ctx.check('T-NF4-06', '数据库数据不变', await snapshot(ctx), before);

    // T-NF4-07 正常：游客被拦下后登录，回到原来要访问的页面
    c = ctx.newClient();
    r = await c.get('/chats');
    ctx.check('T-NF4-07', '游客访问 /chats', r.line, '302 /login?next=%2Fchats');
    r = await c.post('/login', { username: 'lisi', password: '123456', next: '/chats' });
    ctx.check('T-NF4-07', '登录后跳回 /chats', r.line, '302 /chats');
    r = await c.get('/chats');
    ctx.check('T-NF4-07', '登录后访问 /chats', r.status, 200);
    ctx.check('T-NF4-07', '页面显示我的私信', r.text, /我的私信/);

    // ================= NF6 中文提示与回显 =================

    // T-NF6-01 正常：操作成功后显示中文提示
    c = ctx.newClient();
    r = await c.post('/register', { phone: '13970000004',
      studentNo: '2023001006', realName: '周八', username: 'zhouba_nf6', nickname: '小周', password: 'Abc12345', password2: 'Abc12345'
    });
    ctx.check('T-NF6-01', '注册成功跳到登录页', r.line, '302 /login');
    r = await c.get('/login');
    ctx.check('T-NF6-01', '登录页显示“注册成功，请登录”', r.text, /注册成功，请登录/);
    r = await ctx.W.post('/items', itemForm('九成新电风扇', '宿舍用了一个夏天，风力三档'));
    ctx.check('T-NF6-01', '发布成功跳到我的发布', r.line, '302 /items/my');
    r = await ctx.W.get('/items/my');
    ctx.check('T-NF6-01', '我的发布显示“发布成功”', r.text, /发布成功/);

    // T-NF6-02 异常：注册失败时中文提示，保留除密码外的内容
    before = await ctx.q('SELECT COUNT(*) FROM users');
    r = await ctx.newClient().post('/register', { phone: '13970000005',
      studentNo: '2023001008', realName: '郑十', username: 'ab', nickname: '小郑', password: 'Pw654321', password2: 'Pw654321'
    });
    ctx.check('T-NF6-02', '用户名太短：状态码', r.status, 200);
    ctx.check('T-NF6-02', '提示“用户名需要 4–20 位，只能是字母、数字、下划线”', r.text, /用户名需要 4–20 位，只能是字母、数字、下划线/);
    ctx.check('T-NF6-02', '保留学号', r.text, /value="2023001008"/);
    ctx.check('T-NF6-02', '保留真实姓名', r.text, /value="郑十"/);
    ctx.check('T-NF6-02', '保留用户名', r.text, /value="ab"/);
    ctx.check('T-NF6-02', '保留昵称', r.text, /value="小郑"/);
    ctx.check('T-NF6-02', '不回显密码', /pw654321/.test(r.text), false);
    r = await ctx.newClient().post('/register', { phone: '13970000006',
      studentNo: '2023001008', realName: '郑十', username: 'zhengshi', nickname: '小郑', password: 'Pw654321', password2: 'Pw000000'
    });
    ctx.check('T-NF6-02', '提示“两次输入的密码不一致”', r.text, /两次输入的密码不一致/);
    ctx.check('T-NF6-02', '密码不一致时也保留用户名', r.text, /value="zhengshi"/);
    r = await ctx.newClient().post('/register', { phone: '13970000007',
      studentNo: '2023001008', realName: '张三', username: 'zhengshi', nickname: '小郑', password: 'Pw654321', password2: 'Pw654321'
    });
    ctx.check('T-NF6-02', '提示“学号与姓名不匹配”', r.text, /学号与姓名不匹配，只有本校在校学生可以注册/);
    ctx.check('T-NF6-02', 'users 表没有新增', await ctx.q('SELECT COUNT(*) FROM users'), before);

    // T-NF6-03 异常：发布失败时逐项中文提示并保留已填内容
    before = await ctx.q('SELECT COUNT(*) FROM items');
    r = await ctx.A.upload('/items', {
      title: 'x', categoryId: '', price: 'abc', conditionLevel: '', description: '短'
    }, ctx.images.text);
    ctx.check('T-NF6-03', '状态码', r.status, 200);
    ctx.check('T-NF6-03', '标题提示', r.text, /标题需要 2–30 个字/);
    ctx.check('T-NF6-03', '分类提示', r.text, /请选择分类/);
    ctx.check('T-NF6-03', '价格提示', r.text, /价格需为 0–99999.99 之间的数字，最多两位小数/);
    ctx.check('T-NF6-03', '成色提示', r.text, /请选择成色/);
    ctx.check('T-NF6-03', '图片格式提示', r.text, /只能上传 JPG、PNG、GIF、WEBP 格式的图片/);
    ctx.check('T-NF6-03', '描述提示', r.text, /描述需要 5–500 个字/);
    ctx.check('T-NF6-03', '保留标题', r.text, /name="title" value="x"/);
    ctx.check('T-NF6-03', '保留价格', r.text, /name="price" value="abc"/);
    ctx.check('T-NF6-03', '保留描述', r.text, /<textarea[^>]*>短<\/textarea>/);
    ctx.check('T-NF6-03', 'items 表没有新增', await ctx.q('SELECT COUNT(*) FROM items'), before);

    // T-NF6-04 异常：登录失败时中文提示，保留用户名，不保留密码
    r = await ctx.newClient().login('zhangsan', 'wrong-pass-9');
    ctx.check('T-NF6-04', '密码错误：状态码', r.status, 200);
    ctx.check('T-NF6-04', '提示“用户名或密码错误”', r.text, /用户名或密码错误/);
    ctx.check('T-NF6-04', '保留用户名', r.text, /name="username" value="zhangsan"/);
    ctx.check('T-NF6-04', '不回显密码', /wrong-pass-9/.test(r.text), false);
    r = await ctx.newClient().post('/login', { username: '', password: '' });
    ctx.check('T-NF6-04', '空表单提示“请输入用户名和密码”', r.text, /请输入用户名和密码/);

    // T-NF6-05 异常：留言、私信、后台分类表单的中文提示与回显
    r = await ctx.W.post('/items/5/messages', { content: '   ' });
    ctx.check('T-NF6-05', '空留言跳回详情页', r.line, '302 /items/5#messages');
    r = await ctx.W.get('/items/5');
    ctx.check('T-NF6-05', '详情页提示“留言需要 1–200 个字”', r.text, /留言需要 1–200 个字/);
    var longPm = new Array(502).join('长');
    r = await ctx.B.post('/chats/1/messages', { content: longPm });
    ctx.check('T-NF6-05', '501 字私信：状态码', r.status, 200);
    ctx.check('T-NF6-05', '提示“消息需要 1–500 个字”', r.text, /消息需要 1–500 个字/);
    ctx.check('T-NF6-05', '输入框保留已填内容', r.text.indexOf(longPm) !== -1, true);
    r = await ctx.admin.post('/admin/categories', { name: '运动户外', sortOrder: 'abc' });
    ctx.check('T-NF6-05', '分类排序号不合法：提示', r.text, /排序号需要是 0–999 的整数/);
    ctx.check('T-NF6-05', '分类表单保留名称', r.text, /name="name" value="运动户外"/);
    ctx.check('T-NF6-05', '页面中没有英文程序错误', /\bundefined\b|Error:|NaN/.test(ctx.body(r.text)), false);

    // ================= NF7 404 与错误页 =================

    // T-NF7-01 正常：存在的地址正常显示
    var okPaths = ['/', '/items/1', '/users/2', '/login', '/register', '/css/style.css'];
    for (i = 0; i < okPaths.length; i++) {
      r = await ctx.newClient().get(okPaths[i]);
      ctx.check('T-NF7-01', 'GET ' + okPaths[i], r.status, 200);
    }

    // T-NF7-02 异常：随机路径
    var randomPath = '/nf7-' + Date.now() + '/abc/xyz';
    var randomPaths = [randomPath, '/items/', '/admin-panel', '/.env', '/app.js', '/css/not-exist.css'];
    for (i = 0; i < randomPaths.length; i++) {
      r = await ctx.newClient().get(randomPaths[i]);
      ctx.check('T-NF7-02', 'GET ' + randomPaths[i] + ' 状态码', r.status, 404);
      ctx.check('T-NF7-02', 'GET ' + randomPaths[i] + ' 显示“页面不存在”', r.text, /页面不存在/);
      ctx.check('T-NF7-02', 'GET ' + randomPaths[i] + ' 不暴露程序信息', STACK_RE.test(r.text), false);
    }
    ctx.check('T-NF7-02', '404 页有“回到首页”链接', r.text, /href="\/"[^>]*>回到首页/);

    // T-NF7-03 异常：非数字或不存在的 id
    var badIds = ['/items/abc', '/items/0', '/items/-1', '/items/1.5', '/items/01', '/items/99999999999', '/items/9999', '/users/abc', '/users/1', '/users/9999'];
    for (i = 0; i < badIds.length; i++) {
      r = await ctx.newClient().get(badIds[i]);
      ctx.check('T-NF7-03', 'GET ' + badIds[i], r.status, 404);
      ctx.check('T-NF7-03', 'GET ' + badIds[i] + ' 显示“页面不存在”', r.text, /页面不存在/);
    }
    r = await ctx.A.get('/chats/abc');
    ctx.check('T-NF7-03', '登录后 GET /chats/abc', r.status, 404);
    r = await ctx.A.get('/items/abc/edit');
    ctx.check('T-NF7-03', '登录后 GET /items/abc/edit', r.status, 404);
    r = await ctx.admin.get('/admin/users/abc');
    ctx.check('T-NF7-03', '管理员 GET /admin/users/abc', r.status, 404);
    r = await ctx.admin.get('/admin/users/1');
    ctx.check('T-NF7-03', '管理员 GET /admin/users/1（管理员账号）', r.status, 404);

    // T-NF7-04 异常：POST 到不存在的路径
    r = await ctx.newClient().post('/nope-' + Date.now(), { a: '1' });
    ctx.check('T-NF7-04', '游客 POST 不存在的路径', r.status, 404);
    ctx.check('T-NF7-04', '显示“页面不存在”', r.text, /页面不存在/);
    r = await ctx.A.post('/items/abc/status', { action: 'off' });
    ctx.check('T-NF7-04', 'A POST /items/abc/status', r.status, 404);
    r = await ctx.A.post('/items/1/delete');
    ctx.check('T-NF7-04', 'A POST /items/1/delete（没有这个路由）', r.status, 404);
    r = await ctx.A.post('/messages/abc/delete');
    ctx.check('T-NF7-04', 'A POST /messages/abc/delete', r.status, 404);
    r = await ctx.admin.post('/admin/nope', {});
    ctx.check('T-NF7-04', '管理员 POST /admin/nope', r.status, 404);
    r = await ctx.admin.post('/admin/categories/abc/toggle', {});
    ctx.check('T-NF7-04', '管理员 POST /admin/categories/abc/toggle', r.status, 404);
    r = await ctx.admin.post('/admin/categories/9999/toggle', {});
    ctx.check('T-NF7-04', '管理员 POST /admin/categories/9999/toggle（分类不存在）', r.status, 404);
    ctx.check('T-NF7-04', '商品 1 状态不变', await ctx.q('SELECT status FROM items WHERE id = 1'), '1');

    // T-NF7-05 异常：畸形请求只显示错误页，不暴露程序错误信息
    r = await ctx.newClient().get('/items/%E0%A4%A');
    ctx.check('T-NF7-05', '编码错误的 id：返回 404（或 400），不是 500', String(r.status), /^40[04]$/);
    ctx.check('T-NF7-05', '编码错误的 id：不暴露程序信息', STACK_RE.test(r.text), false);
    r = await ctx.newClient().get('/%E0%A4%A');
    ctx.check('T-NF7-05', '编码错误的路径：返回 404', r.status, 404);
    r = await ctx.newClient().post('/login', { username: new Array(30001).join('a'), password: '123456' });
    ctx.check('T-NF7-05', '超过 20kb 的表单：返回错误状态', String(r.status), /^(413|500)$/);
    ctx.check('T-NF7-05', '超过 20kb 的表单：显示中文错误页', r.text, /服务器出错了|请求内容过大/);
    ctx.check('T-NF7-05', '超过 20kb 的表单：不暴露程序信息', STACK_RE.test(r.text), false);

    // ================= NF8 手机适配 =================

    // T-NF8-01 正常：前台页面都带 viewport
    var viewportRe = /<meta name="viewport" content="width=device-width, initial-scale=1">/;
    var pages = [[ctx.newClient(), '/'], [ctx.newClient(), '/login'], [ctx.newClient(), '/register'], [ctx.newClient(), '/items/1'],
      [ctx.newClient(), '/users/2'], [ctx.A, '/items/publish'], [ctx.A, '/items/my'], [ctx.A, '/chats'], [ctx.A, '/chats/2']];
    for (i = 0; i < pages.length; i++) {
      r = await pages[i][0].get(pages[i][1]);
      ctx.check('T-NF8-01', pages[i][1] + ' 含 viewport meta', r.text, viewportRe);
      ctx.check('T-NF8-01', pages[i][1] + ' 引用 style.css', r.text, /<link rel="stylesheet" href="\/css\/style.css">/);
    }
    r = await ctx.newClient().get('/');
    ctx.check('T-NF8-01', '首页商品列表使用 grid 容器', r.text, /class="grid"/);
    ctx.check('T-NF8-01', '导航有“菜单”折叠按钮', r.text, /class="nav-toggle-label">菜单</);

    // T-NF8-02 正常：样式表有 768px 断点与两列 / 四列网格
    r = await ctx.newClient().get('/css/style.css');
    ctx.check('T-NF8-02', 'style.css 状态码', r.status, 200);
    ctx.check('T-NF8-02', 'Content-Type 为 text/css', r.headers.get('content-type') || '', /text\/css/);
    ctx.check('T-NF8-02', '含 768px 断点', r.text, /@media \(min-width: 768px\)/);
    ctx.check('T-NF8-02', '默认 .grid 两列', r.text, /\.grid \{[^}]*grid-template-columns: repeat\(2,/);
    ctx.check('T-NF8-02', '≥768px 时 .grid 四列', r.text, /@media \(min-width: 768px\) \{\s*\.grid \{[^}]*grid-template-columns: repeat\(4,/);
    ctx.check('T-NF8-02', '手机上导航默认收起', r.text, /\.nav \{ display: none;/);
    ctx.check('T-NF8-02', '勾选菜单后导航展开', r.text, /\.nav-toggle:checked ~ \.nav \{ display: flex; \}/);
    ctx.check('T-NF8-02', '电脑上隐藏菜单按钮', r.text, /\.nav-toggle-label \{ display: none; \}/);
    ctx.check('T-NF8-02', '按钮可占满宽度', r.text, /\.btn-block \{ width: 100%; \}/);
    ctx.check('T-NF8-02', '图片不超出屏幕', r.text, /img \{ max-width: 100%;/);

    // T-NF8-03 异常：404、403、错误页、已下架页在手机上同样适配
    var errPages = [[ctx.newClient(), '/no-such-page', 404], [ctx.A, '/admin', 403], [ctx.newClient(), '/items/6', 200], [ctx.newClient(), '/items/%E0%A4%A', null]];
    for (i = 0; i < errPages.length; i++) {
      r = await errPages[i][0].get(errPages[i][1]);
      if (errPages[i][2] !== null) {
        ctx.check('T-NF8-03', errPages[i][1] + ' 状态码', r.status, errPages[i][2]);
      }
      ctx.check('T-NF8-03', errPages[i][1] + ' 含 viewport meta', r.text, viewportRe);
    }
    r = await ctx.newClient().get('/items/6');
    ctx.check('T-NF8-03', '已下架商品对游客显示“宝贝已下架”', r.text, /宝贝已下架/);

    // ================= NF8 / F4 真实浏览器检查（无界面 Chrome，Edge 单独一条） =================
    // 手机按 375×812 移动设备模拟（遵守 viewport meta），电脑按 1280×800。Safari 无法在 Windows 上自动化，见手工记录。

    // T-NF8-09 需要的数据：超长、无空格的标题、描述、留言、私信
    var longTitle = new Array(31).join('W');
    var longDesc = new Array(501).join('x');
    var longMsg = new Array(201).join('m');
    var longPm2 = new Array(501).join('y');
    r = await ctx.A.post('/items', itemForm(longTitle, longDesc));
    ctx.check('T-NF8-09', '准备：A 发布 30 个 W 标题、500 个 x 描述的商品', r.line, '302 /items/my');
    var longItemId = await ctx.q('SELECT id FROM items WHERE title = ?', [longTitle]);
    r = await ctx.B.post('/items/' + longItemId + '/messages', { content: longMsg });
    ctx.check('T-NF8-09', '准备：B 留言 200 个 m', r.line, '302 /items/' + longItemId + '#messages');
    r = await ctx.B.post('/items/' + longItemId + '/chat', {});
    var longChatPath = r.location.split('#')[0];
    ctx.check('T-NF8-09', '准备：B 私信卖家，进入新对话', longChatPath, /^\/chats\/\d+$/);
    r = await ctx.B.post(longChatPath + '/messages', { content: longPm2 });
    ctx.check('T-NF8-09', '准备：B 发送 500 个 y 的私信', r.line, /^302 \/chats\/\d+(#bottom)?$/);

    var chromeExe = findBrowser('chrome');
    var browserDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nf8-chrome-'));
    var page = null;
    var lay, fw;
    ctx.check('T-NF8-04', '本机找到 Chrome 浏览器', chromeExe || '未找到', /chrome/i);
    try {
      if (chromeExe) {
        page = await launchBrowser(chromeExe, browserDir);

        // T-NF8-04 正常：手机 375 宽打开首页
        await setViewport(page, 'phone');
        await useSession(page, null);
        lay = await layoutOf(page, '/');
        ctx.check('T-NF8-04', 'viewport 生效：页面宽度按 375 排版', lay.innerWidth, 375);
        ctx.check('T-NF8-04', '没有横向滚动（内容宽度 ' + lay.scrollWidth + ' ≤ 375）', lay.scrollWidth <= lay.innerWidth, true);
        ctx.check('T-NF8-04', '首页有商品卡片', lay.cards >= 4, true);
        ctx.check('T-NF8-04', '商品卡片一行两个', lay.perRow, 2);
        ctx.check('T-NF8-04', '导航默认收起', lay.navDisplay, 'none');
        ctx.check('T-NF8-04', '显示“菜单”按钮', lay.labelDisplay !== 'none', true);
        lay = await layoutOf(page, '/items/1');
        ctx.check('T-NF8-04', '商品详情页没有横向滚动', lay.scrollWidth <= lay.innerWidth, true);
        lay = await layoutOf(page, '/users/2');
        ctx.check('T-NF8-04', '个人主页没有横向滚动', lay.scrollWidth <= lay.innerWidth, true);
        ctx.check('T-NF8-04', '个人主页商品一行两个', lay.perRow, 2);

        // T-NF8-05 正常：手机上点“菜单”展开导航并能跳转
        await useSession(page, ctx.A);
        lay = await layoutOf(page, '/');
        ctx.check('T-NF8-05', '登录后导航仍默认收起', lay.navDisplay, 'none');
        await evalJs(page, "document.querySelector('.nav-toggle-label').click(); true");
        lay = await callInPage(page, pageLayout);
        ctx.check('T-NF8-05', '点“菜单”后导航展开', lay.navDisplay, 'flex');
        ctx.check('T-NF8-05', '展开后显示首页、发布闲置、我的发布、我的想要、交易、私信、昵称', lay.navLinks, /首页,发布闲置,我的发布,我的想要,交易\d*,私信\d*,小张学长/);
        ctx.check('T-NF8-05', '展开后仍没有横向滚动', lay.scrollWidth <= lay.innerWidth, true);
        await actAndWait(page, "Array.prototype.slice.call(document.querySelectorAll('.nav a')).filter(function (a) { return a.textContent.trim() === '我的发布'; })[0].click(); true");
        lay = await callInPage(page, pageLayout);
        ctx.check('T-NF8-05', '点“我的发布”进入 /items/my', lay.path, '/items/my');
        ctx.check('T-NF8-05', '新页面导航重新收起', lay.navDisplay, 'none');

        // T-NF8-06 正常：手机上表单输入框和按钮占满宽度
        var formPages = [[null, '/login'], [null, '/register'], [ctx.A, '/items/publish'], [ctx.B, '/chats/1']];
        for (i = 0; i < formPages.length; i++) {
          await useSession(page, formPages[i][0]);
          lay = await layoutOf(page, formPages[i][1]);
          fw = await callInPage(page, formWidths);
          ctx.check('T-NF8-06', formPages[i][1] + ' 停留在本页（未被跳走）', lay.path, formPages[i][1]);
          ctx.check('T-NF8-06', formPages[i][1] + ' 找到输入框和按钮', fw.count > 0, true);
          ctx.check('T-NF8-06', formPages[i][1] + ' 输入框、按钮与表单同宽（不同宽的控件）', fw.notFull, '无');
          ctx.check('T-NF8-06', formPages[i][1] + ' 表单不超出屏幕', fw.right <= 375, true);
          ctx.check('T-NF8-06', formPages[i][1] + ' 没有横向滚动', lay.scrollWidth <= lay.innerWidth, true);
        }

        // T-NF8-07 正常：电脑 1280 宽
        await setViewport(page, 'desktop');
        await useSession(page, ctx.A);
        lay = await layoutOf(page, '/');
        ctx.check('T-NF8-07', '页面宽度 1280', lay.innerWidth, 1280);
        ctx.check('T-NF8-07', '商品卡片一行四个', lay.perRow, 4);
        ctx.check('T-NF8-07', '导航直接横向显示', lay.navDisplay, 'flex');
        ctx.check('T-NF8-07', '隐藏“菜单”按钮', lay.labelDisplay, 'none');
        ctx.check('T-NF8-07', '导航链接可见', lay.navLinks, /首页,发布闲置,我的发布,我的想要,交易\d*,私信\d*,小张学长/);
        ctx.check('T-NF8-07', '没有横向滚动', lay.scrollWidth <= lay.innerWidth, true);
        lay = await layoutOf(page, '/users/2');
        ctx.check('T-NF8-07', '个人主页商品一行四个', lay.perRow, 4);

        // T-NF8-09 异常：超长无空格内容在手机上不撑出横向滚动
        await setViewport(page, 'phone');
        var longPages = [
          [ctx.B, '/items/' + longItemId, 'WWWWWWWWWW'], [ctx.B, '/items/' + longItemId, 'mmmmmmmmmm'],
          [ctx.B, '/items/' + longItemId, 'xxxxxxxxxx'], [ctx.B, longChatPath, 'yyyyyyyyyy'],
          [ctx.B, '/chats', 'WWWWWWWWWW'], [null, '/', 'WWWWWWWWWW'], [null, '/users/2', 'WWWWWWWWWW'], [ctx.A, '/items/my', 'WWWWWWWWWW']
        ];
        for (i = 0; i < longPages.length; i++) {
          await useSession(page, longPages[i][0]);
          lay = await layoutOf(page, longPages[i][1]);
          ctx.check('T-NF8-09', longPages[i][1] + ' 显示了超长内容 ' + longPages[i][2].charAt(0) + '…', lay.text.indexOf(longPages[i][2]) !== -1, true);
          ctx.check('T-NF8-09', longPages[i][1] + ' 没有横向滚动（内容宽度 ' + lay.scrollWidth + '）', lay.scrollWidth <= lay.innerWidth, true);
        }
      }
    } catch (e) {
      ctx.check('T-NF8-04', 'Chrome 自动化过程没有出错', e.message, '无异常');
    } finally {
      await closeBrowser(page);
      removeDir(browserDir);
    }

    // T-NF8-08 正常：在 Edge 上重复手机、电脑两种宽度的关键检查（Safari 见手工记录）
    var edgeExe = findBrowser('edge');
    var edgeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nf8-edge-'));
    page = null;
    ctx.check('T-NF8-08', '本机找到 Edge 浏览器', edgeExe || '未找到', /edge/i);
    try {
      if (edgeExe) {
        page = await launchBrowser(edgeExe, edgeDir);
        await setViewport(page, 'phone');
        lay = await layoutOf(page, '/');
        ctx.check('T-NF8-08', '确实是 Edge（UA 含 Edg/）', lay.ua, /Edg\//);
        ctx.check('T-NF8-08', 'Edge 手机：页面宽度 375', lay.innerWidth, 375);
        ctx.check('T-NF8-08', 'Edge 手机：没有横向滚动', lay.scrollWidth <= lay.innerWidth, true);
        ctx.check('T-NF8-08', 'Edge 手机：商品一行两个', lay.perRow, 2);
        ctx.check('T-NF8-08', 'Edge 手机：导航收起', lay.navDisplay, 'none');
        await evalJs(page, "document.querySelector('.nav-toggle-label').click(); true");
        lay = await callInPage(page, pageLayout);
        ctx.check('T-NF8-08', 'Edge 手机：点菜单后显示登录、注册', lay.navLinks, /首页,登录,注册/);
        await gotoPage(page, '/login');
        fw = await callInPage(page, formWidths);
        ctx.check('T-NF8-08', 'Edge 手机：登录表单控件占满宽度', fw.count > 0 && fw.notFull === '无', true);
        await setViewport(page, 'desktop');
        lay = await layoutOf(page, '/');
        ctx.check('T-NF8-08', 'Edge 电脑：商品一行四个', lay.perRow, 4);
        ctx.check('T-NF8-08', 'Edge 电脑：导航横向显示、无菜单按钮', lay.navDisplay + '/' + lay.labelDisplay, 'flex/none');
      }
    } catch (e) {
      ctx.check('T-NF8-08', 'Edge 自动化过程没有出错', e.message, '无异常');
    } finally {
      await closeBrowser(page);
      removeDir(edgeDir);
    }

    // T-NF4-08 正常：真实浏览器关闭后重新打开，访问需登录页面被带到登录页（会话 cookie，对应 F4）
    // 先用 HTTP 层确认 Set-Cookie 不带 Expires/Max-Age（同 T-F4-02 的检查），再用真实浏览器关闭、重开验证
    r = await ctx.newClient().login('zhangsan', '123456');
    var sc = r.headers.getSetCookie().join('; ');
    ctx.check('T-NF4-08', '登录响应下发 connect.sid', sc, /^connect\.sid=/);
    ctx.check('T-NF4-08', 'cookie 不带 Expires/Max-Age（同 T-F4-02）', /Expires|Max-Age/i.test(sc), false);
    var f4Exe = chromeExe || edgeExe;
    var f4Dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f4-13-'));
    page = null;
    try {
      ctx.check('T-NF4-08', '本机找到浏览器', f4Exe || '未找到', /chrome|edge/i);
      if (f4Exe) {
        page = await launchBrowser(f4Exe, f4Dir);
        await setViewport(page, 'desktop');
        await gotoPage(page, '/login');
        // 登录页加载验证码图片时浏览器拿到会话 cookie；按这个会话从数据库读出验证码，像用户看图一样填上
        var preCookie = (await page.send('Network.getCookies', { urls: [lib.BASE + '/'] })).cookies.filter(function (ck) {
          return ck.name === 'connect.sid';
        })[0];
        var browserSid = preCookie ? decodeURIComponent(preCookie.value).slice(2).split('.')[0] : '';
        var browserCode = await ctx.q('SELECT code FROM captchas WHERE session_id = ? AND scene = ?', [browserSid, 'login']);
        await evalJs(page, "document.querySelector('input[name=username]').value = 'zhangsan'; document.querySelector('input[name=password]').value = '123456'; " +
          "document.querySelector('input[name=captcha]').value = " + JSON.stringify(browserCode) + "; true");
        await actAndWait(page, "document.querySelector('form.form').submit(); true");
        lay = await callInPage(page, pageLayout);
        ctx.check('T-NF4-08', '浏览器中登录成功回到首页', lay.path, '/');
        var cookies = (await page.send('Network.getCookies', { urls: [lib.BASE + '/'] })).cookies.filter(function (ck) {
          return ck.name === 'connect.sid';
        });
        ctx.check('T-NF4-08', '浏览器保存了 connect.sid', cookies.length, 1);
        ctx.check('T-NF4-08', '浏览器把它当作会话 cookie（session=true）、HttpOnly', cookies.length ? cookies[0].session + '/' + cookies[0].httpOnly : '', 'true/true');
        lay = await layoutOf(page, '/items/my');
        ctx.check('T-NF4-08', '关闭前可以进入我的发布', lay.path, '/items/my');
        await closeBrowser(page);
        page = null;
        page = await launchBrowser(f4Exe, f4Dir);
        await setViewport(page, 'desktop');
        cookies = (await page.send('Network.getCookies', { urls: [lib.BASE + '/'] })).cookies.filter(function (ck) {
          return ck.name === 'connect.sid';
        });
        ctx.check('T-NF4-08', '用同一个浏览器资料重新打开后没有 connect.sid', cookies.length, 0);
        lay = await layoutOf(page, '/items/my');
        ctx.check('T-NF4-08', '重新打开后访问我的发布被带到登录页', lay.path, '/login?next=%2Fitems%2Fmy');
        lay = await layoutOf(page, '/');
        ctx.check('T-NF4-08', '导航显示“登录”（游客状态）', lay.navLinks, /登录/);
      }
    } catch (e) {
      ctx.check('T-NF4-08', '浏览器自动化过程没有出错', e.message, '无异常');
    } finally {
      await closeBrowser(page);
      removeDir(f4Dir);
    }

    // ================= NF9 配置 =================

    // T-NF9-01 正常：数据库账号写在配置文件里，不写进代码
    var example = fs.existsSync(path.join(ROOT, '.env.example')) ? fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8') : '';
    ['PORT', 'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'SESSION_SECRET'].forEach(function (k) {
      ctx.check('T-NF9-01', '.env.example 含 ' + k, example, new RegExp('^' + k + '=', 'm'));
    });
    var gitignore = fs.existsSync(path.join(ROOT, '.gitignore')) ? fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8') : '';
    ctx.check('T-NF9-01', '.gitignore 忽略 .env', gitignore, /^\/?\.env\s*$/m);
    var dbJs = fs.readFileSync(path.join(ROOT, 'config', 'db.js'), 'utf8');
    ctx.check('T-NF9-01', 'config/db.js 从环境变量读取密码', dbJs, /password: process\.env\.DB_PASSWORD/);
    var codeFiles = ['app.js'];
    ['config', 'controllers', 'models', 'routes', 'middlewares', 'utils', 'scripts'].forEach(function (dir) {
      fs.readdirSync(path.join(ROOT, dir)).forEach(function (f) {
        if (/\.js$/.test(f)) {
          codeFiles.push(path.join(dir, f));
        }
      });
    });
    var secretValues = [process.env.DB_PASSWORD, process.env.SESSION_SECRET].filter(function (v) {
      return v && v.length >= 4;
    });
    var leaked = codeFiles.filter(function (f) {
      var text = fs.readFileSync(path.join(ROOT, f), 'utf8');
      return secretValues.some(function (v) { return text.indexOf(v) !== -1; });
    });
    ctx.check('T-NF9-01', '源码中没有写死 .env 里的数据库密码和 SESSION_SECRET', leaked.join(',') || '无', '无');
    var readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    ctx.check('T-NF9-01', 'README 写明三步：安装依赖、初始化数据库、启动', /npm install[\s\S]*npm run initdb[\s\S]*npm start/.test(readme), true);

    // T-NF9-02 异常：数据库密码配置错误时只显示错误页，不泄露数据库信息
    var badDb = await startApp({ PORT: '3992', SESSION_SECRET: 'nf9-test-secret-abcdef', DB_PASSWORD: 'wrong-pass-nf9' });
    try {
      ctx.check('T-NF9-02', '数据库密码错误时程序能启动（连接池按需连接）', badDb.started, true);
      if (badDb.started) {
        r = await fetchText('http://localhost:3992/');
        ctx.check('T-NF9-02', '访问首页返回 500', r.status, 500);
        ctx.check('T-NF9-02', '显示“服务器出错了”', r.text, /服务器出错了/);
        ctx.check('T-NF9-02', '页面不包含数据库错误或密码', STACK_RE.test(r.text) || r.text.indexOf('wrong-pass-nf9') !== -1, false);
      }
    } finally {
      await stopApp(badDb);
    }

    // ================= R-01 登录耗时不泄露用户名是否存在 =================

    // T-R01-01 正常：修复后正确密码仍能登录
    c = ctx.newClient();
    r = await c.login('wangwu', '123456');
    ctx.check('T-R01-01', 'wangwu 正确密码登录', r.line, '302 /');
    r = await c.get('/');
    ctx.check('T-R01-01', '登录后导航显示昵称“五五开”', r.text, /五五开/);

    // T-R01-02 异常：用户名存在与不存在时登录耗时相近
    await loginMs(ctx.newClient(), 'zhangsan', 'wrong-pass-1');
    await loginMs(ctx.newClient(), 'nobody_r01_x', 'wrong-pass-1');
    var existMs = [];
    var missMs = [];
    for (i = 0; i < 5; i++) {
      existMs.push((await loginMs(ctx.newClient(), 'zhangsan', 'wrong-pass-' + i)).ms);
      missMs.push((await loginMs(ctx.newClient(), 'nobody_r01_' + i, 'wrong-pass-' + i)).ms);
    }
    var a1 = avg(existMs);
    var a2 = avg(missMs);
    var ratio = Math.max(a1, a2) / Math.max(Math.min(a1, a2), 0.001);
    ctx.check('T-R01-02', '平均耗时 存在 ' + a1.toFixed(1) + 'ms / 不存在 ' + a2.toFixed(1) + 'ms，较慢者 / 较快者 < 2.5', ratio < 2.5, true);

    // T-R01-03 异常：用户名存在（密码错）与不存在时返回完全相同的提示
    var rExist = await ctx.newClient().login('lisi', 'wrong-pass-x');
    var rMiss = await ctx.newClient().login('lisi_not_exist', 'wrong-pass-x');
    ctx.check('T-R01-03', '两种情况状态码相同', rExist.status + '/' + rMiss.status, '200/200');
    var tipExist = (ctx.body(rExist.text).match(/flash-error">([^<]*)</) || [])[1] || '';
    var tipMiss = (ctx.body(rMiss.text).match(/flash-error">([^<]*)</) || [])[1] || '';
    ctx.check('T-R01-03', '用户名存在时的提示', tipExist, '用户名或密码错误');
    ctx.check('T-R01-03', '用户名不存在时的提示', tipMiss, '用户名或密码错误');
    ctx.check('T-R01-03', '两种情况都不下发 session cookie', String(rExist.headers.getSetCookie().length) + '/' + rMiss.headers.getSetCookie().length, '0/0');

    // ================= R-02 缺少 SESSION_SECRET 时拒绝启动 =================

    // T-R02-01 正常：SESSION_SECRET 有值时在另一端口正常启动
    var okApp = await startApp({ PORT: '3991', SESSION_SECRET: 'r02-test-secret-0123456789' });
    try {
      ctx.check('T-R02-01', '输出“校园闲置集市已启动”', okApp.stdout, /校园闲置集市已启动：http:\/\/localhost:3991/);
      if (okApp.started) {
        r = await fetchText('http://localhost:3991/');
        ctx.check('T-R02-01', '新实例首页可访问', r.status, 200);
      }
    } finally {
      await stopApp(okApp);
    }

    // T-R02-02 异常：环境变量 SESSION_SECRET 为空（dotenv 不覆盖已存在的变量）
    var emptyApp = await startApp({ PORT: '3993', SESSION_SECRET: '' });
    try {
      ctx.check('T-R02-02', '程序没有启动', emptyApp.started, false);
      ctx.check('T-R02-02', '进程以退出码 1 结束', emptyApp.code, 1);
      ctx.check('T-R02-02', '提示“缺少 SESSION_SECRET”', emptyApp.stderr, /缺少 SESSION_SECRET/);
    } finally {
      await stopApp(emptyApp);
    }
    r = await fetch('http://localhost:3993/').then(function () { return 'listening'; }, function () { return 'refused'; });
    ctx.check('T-R02-02', '端口 3993 没有在监听', r, 'refused');

    // T-R02-03 异常：在没有 .env 的目录启动，且环境中没有 SESSION_SECRET
    var tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nf9-'));
    var noEnvApp = await startApp({ PORT: '3994', SESSION_SECRET: null }, tmpDir);
    try {
      ctx.check('T-R02-03', '程序没有启动', noEnvApp.started, false);
      ctx.check('T-R02-03', '进程以退出码 1 结束', noEnvApp.code, 1);
      ctx.check('T-R02-03', '提示复制 .env.example', noEnvApp.stderr, /缺少 SESSION_SECRET：请把 \.env\.example 复制为 \.env/);
    } finally {
      await stopApp(noEnvApp);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    ctx.check('T-R02-03', 'app.js 中没有默认密钥 change-me', /change-me/.test(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8')), false);

    // ================= R-03 不暴露 X-Powered-By =================

    // T-R03-01 正常：普通页面响应头
    r = await ctx.newClient().get('/');
    ctx.check('T-R03-01', '首页 Content-Type', r.headers.get('content-type') || '', 'text/html; charset=utf-8');
    ctx.check('T-R03-01', '首页没有 X-Powered-By', r.headers.get('x-powered-by') || '无', '无');
    r = await ctx.A.get('/items/my');
    ctx.check('T-R03-01', '登录后页面没有 X-Powered-By', r.headers.get('x-powered-by') || '无', '无');

    // T-R03-02 异常：跳转、404、403、静态文件、POST、错误页都没有 X-Powered-By
    var headerCases = [
      ['游客访问 /items/my（302）', ctx.newClient(), 'GET', '/items/my'],
      ['不存在的路径（404）', ctx.newClient(), 'GET', '/no-such-page'],
      ['普通用户访问后台（403）', ctx.A, 'GET', '/admin'],
      ['静态文件 style.css', ctx.newClient(), 'GET', '/css/style.css'],
      ['登录失败 POST /login', ctx.newClient(), 'POST', '/login'],
      ['编码错误的 id（错误页）', ctx.newClient(), 'GET', '/items/%E0%A4%A']
    ];
    for (i = 0; i < headerCases.length; i++) {
      if (headerCases[i][2] === 'GET') {
        r = await headerCases[i][1].get(headerCases[i][3]);
      } else {
        r = await headerCases[i][1].post(headerCases[i][3], { username: 'nobody', password: 'x' });
      }
      ctx.check('T-R03-02', headerCases[i][0] + ' 没有 X-Powered-By', r.headers.get('x-powered-by') || '无', '无');
    }

    // ================= R-11 会话固定与登录后跳转 =================

    // T-R11-01 正常：登录后 session cookie 换新，旧 cookie 失效；退出后 cookie 失效
    c = ctx.newClient();
    r = await c.post('/register', { phone: '13970000008',
      studentNo: '2023001007', realName: '吴九', username: 'wujiu_r11', nickname: '吴九', password: 'Abc12345', password2: 'Abc12345'
    });
    ctx.check('T-R11-01', '注册成功（游客拿到一个带提示的 session）', r.line, '302 /login');
    var cookieBefore = c.cookie;
    ctx.check('T-R11-01', '登录前已有 session cookie', cookieBefore, /^connect\.sid=.+/);
    var oldHolder = cloneClient(ctx, c, 'old');
    r = await c.login('wujiu_r11', 'Abc12345');
    ctx.check('T-R11-01', '登录成功', r.line, '302 /');
    ctx.check('T-R11-01', '登录响应下发了新的 cookie', r.headers.getSetCookie().length > 0, true);
    ctx.check('T-R11-01', '登录前后 cookie 值不同', c.cookie !== cookieBefore, true);
    r = await c.get('/items/my');
    ctx.check('T-R11-01', '新 cookie 可以访问我的发布', r.status, 200);
    r = await oldHolder.get('/items/my');
    ctx.check('T-R11-01', '旧 cookie 仍是未登录', r.line, '302 /login?next=%2Fitems%2Fmy');
    var loggedHolder = cloneClient(ctx, c, 'logged');
    r = await c.post('/logout');
    ctx.check('T-R11-01', '退出', r.line, '302 /');
    r = await loggedHolder.get('/items/my');
    ctx.check('T-R11-01', '退出后原 cookie 失效', r.line, '302 /login?next=%2Fitems%2Fmy');

    // T-R11-02 异常：攻击者预先设置的 session id 在受害者登录后不能用
    var victim = ctx.newClient('victim');
    var fixed = 'connect.sid=s%3Aattacker-fixed-session-id.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    victim.cookie = fixed;
    r = await victim.login('zhangsan', '123456');
    ctx.check('T-R11-02', '带伪造 cookie 登录成功', r.line, '302 /');
    ctx.check('T-R11-02', '服务器下发了不同的 cookie', victim.cookie !== fixed && /^connect\.sid=.+/.test(victim.cookie), true);
    var attacker = ctx.newClient('attacker');
    attacker.cookie = fixed;
    r = await attacker.get('/items/my');
    ctx.check('T-R11-02', '攻击者拿着预设 cookie 仍是未登录', r.line, '302 /login?next=%2Fitems%2Fmy');
    r = await victim.get('/items/my');
    ctx.check('T-R11-02', '受害者用新 cookie 正常访问', r.status, 200);

    // T-R11-03 异常：登录后的 next 只能是站内地址
    var badNexts = ['//evil.example.com', 'https://evil.example.com/', '/\\evil.example.com', 'javascript:alert(1)', 'evil.example.com'];
    for (i = 0; i < badNexts.length; i++) {
      c = ctx.newClient();
      r = await c.post('/login', { username: 'lisi', password: '123456', next: badNexts[i] });
      ctx.check('T-R11-03', 'next=' + badNexts[i] + ' 跳回首页', r.line, '302 /');
    }
    r = await ctx.newClient().get('/login?next=' + encodeURIComponent('//evil.example.com'));
    ctx.check('T-R11-03', '登录页隐藏字段不保留外站地址', r.text, /name="next" value="\/"/);
    c = ctx.newClient();
    r = await c.post('/login', { username: 'lisi', password: '123456', next: '/items/5' });
    ctx.check('T-R11-03', '站内地址 next=/items/5 正常跳转', r.line, '302 /items/5');

    // ================= NF9 按 README 三步运行（放在最后：会重建数据库） =================

    // T-NF9-03 正常：README 三步在本机走一遍（npm install 已装依赖 → npm run initdb → npm start）
    var pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    ctx.check('T-NF9-03', 'package.json 有 initdb 脚本', pkg.scripts.initdb, 'node scripts/initdb.js');
    ctx.check('T-NF9-03', 'package.json 有 start 脚本', pkg.scripts.start, 'node app.js');
    var npmLs = childProcess.spawnSync('npm ls --omit=dev --depth=0', { cwd: ROOT, shell: true, encoding: 'utf8', timeout: 60000 });
    ctx.check('T-NF9-03', '第 1 步 npm install：依赖与 package.json 一致（npm ls 退出码）', npmLs.status, 0);
    Object.keys(pkg.dependencies).forEach(function (dep) {
      ctx.check('T-NF9-03', '已安装 ' + dep, (npmLs.stdout || '').indexOf(' ' + dep + '@') !== -1, true);
    });
    var initRun = childProcess.spawnSync('npm run initdb', { cwd: ROOT, shell: true, encoding: 'utf8', timeout: 120000 });
    ctx.check('T-NF9-03', '第 2 步 npm run initdb 退出码', initRun.status, 0);
    ctx.check('T-NF9-03', '输出“数据库初始化完成”', initRun.stdout || '', /已执行 schema\.sql[\s\S]*已执行 seed\.sql[\s\S]*数据库初始化完成/);
    await ctx.q('USE `' + String(process.env.DB_NAME || 'campus_market').replace(/`/g, '') + '`');
    // 学生名单只核对 12 名演示学生：本机用 npm run import-students 导入的真实名单也会在 initdb 时导回
    ctx.check('T-NF9-03', '数据库为演示数据：用户 5、商品 16、分类 8、演示学生 12 名都在',
      await ctx.q("SELECT (SELECT COUNT(*) FROM users), (SELECT COUNT(*) FROM items), (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM students WHERE student_no LIKE '2023001%' AND CHAR_LENGTH(student_no) = 10)"),
      '5\t16\t8\t12');
    var startRun = await startApp({ PORT: '3995' });
    try {
      ctx.check('T-NF9-03', '第 3 步 npm start（node app.js）输出已启动', startRun.stdout, /校园闲置集市已启动：http:\/\/localhost:3995/);
      if (startRun.started) {
        r = await fetchText('http://localhost:3995/');
        ctx.check('T-NF9-03', '首页可访问', r.status, 200);
        ctx.check('T-NF9-03', '首页显示 11 件演示商品', ctx.cardCount(r.text), 11);
        // 像浏览器一样先打开验证码图片（得到会话 cookie），再按图片上的验证码登录；验证码从数据库读出
        var cr = await fetch('http://localhost:3995/captcha/login', { redirect: 'manual' });
        var ck = cr.headers.getSetCookie()[0].split(';')[0];
        var sidNf9 = decodeURIComponent(ck.split('=')[1]).slice(2).split('.')[0];
        var codeNf9 = await ctx.q('SELECT code FROM captchas WHERE session_id = ? AND scene = ?', [sidNf9, 'login']);
        var lr = await fetch('http://localhost:3995/login', {
          method: 'POST', redirect: 'manual',
          headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: ck },
          body: new URLSearchParams({ username: 'zhangsan', password: '123456', captcha: codeNf9 }).toString()
        });
        ctx.check('T-NF9-03', 'README 中的演示账号 zhangsan / 123456 能登录', lr.status + ' ' + (lr.headers.get('location') || ''), '302 /');
      }
    } finally {
      await stopApp(startRun);
    }
  }
};
