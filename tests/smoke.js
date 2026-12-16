// 冒烟测试（Node 内置 fetch，UTF-8 提交，手动管理 cookie）
// 用法：先 npm run initdb、npm start，再另开终端执行 npm run test:smoke（会修改数据，测完再 npm run initdb 恢复）
var path = require('path');
var ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'node_modules', 'dotenv')).config({ path: path.join(ROOT, '.env'), quiet: true });
var mysql = require(path.join(ROOT, 'node_modules', 'mysql2', 'promise'));

var B = 'http://localhost:3000';
var pass = 0, fail = 0, failures = [];
var db;
// 会话 id：cookie 为 connect.sid=s:会话id.签名
function sid(cookie) { return decodeURIComponent((cookie || '').split('=')[1] || '').slice(2).split('.')[0]; }

function check(name, actual, expected) {
  var ok = expected instanceof RegExp ? expected.test(String(actual)) : String(actual) === String(expected);
  if (ok) { pass++; } else { fail++; failures.push('FAIL ' + name + ' => ' + String(actual).slice(0, 160)); }
}

function Client() { this.cookie = ''; }
Client.prototype.req = async function (method, url, form) {
  var opts = { method: method, redirect: 'manual', headers: {} };
  if (this.cookie) opts.headers.cookie = this.cookie;
  if (form) {
    opts.headers['content-type'] = 'application/x-www-form-urlencoded';
    opts.body = new URLSearchParams(form).toString();
  }
  var r = await fetch(B + url, opts);
  var sc = r.headers.getSetCookie();
  if (sc.length) this.cookie = sc[0].split(';')[0];
  var text = await r.text();
  return { status: r.status, location: r.headers.get('location') || '', text: text, line: r.status + ' ' + (r.headers.get('location') || '') };
};
Client.prototype.get = function (u) { return this.req('GET', u); };
// 带文件的表单（发布、编辑时选择图片，可一次多张）
Client.prototype.upload = async function (url, fields, files) {
  var fd = new FormData();
  Object.keys(fields).forEach(function (k) { fd.append(k, fields[k]); });
  [].concat(files || []).forEach(function (file) { fd.append('images', new Blob([file.buf], { type: file.type }), file.name); });
  var r = await fetch(B + url, { method: 'POST', redirect: 'manual', headers: { cookie: this.cookie }, body: fd });
  var text = await r.text();
  return { status: r.status, location: r.headers.get('location') || '', text: text, line: r.status + ' ' + (r.headers.get('location') || '') };
};
var PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
// 登录、注册没有写 captcha 时，先打开验证码图片，再从数据库读出本会话的验证码填上
Client.prototype.captcha = async function (scene) {
  await this.get('/captcha/' + scene);
  return q('SELECT code FROM captchas WHERE session_id=? AND scene=?', [sid(this.cookie), scene]);
};
Client.prototype.post = async function (u, f) {
  f = f || {};
  var scene = u === '/login' ? 'login' : u === '/register' ? 'register' : null;
  if (scene && !('captcha' in f)) f = Object.assign({ captcha: await this.captcha(scene) }, f);
  return this.req('POST', u, f);
};
Client.prototype.login = async function (u) { return this.post('/login', { username: u, password: '123456' }); };

async function q(sql, params) {
  var res = await db.query(sql, params || []);
  var rows = res[0];
  if (!rows.length) return '';
  return Object.values(rows[0]).join('\t');
}

(async function main() {
  db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, charset: 'utf8mb4', allowPublicKeyRetrieval: true });
  var guest = new Client(), A = new Client(), Bu = new Client(), W = new Client(), admin = new Client();
  var r, H;

  // ---------- F1 ----------
  H = (await guest.get('/')).text;
  check('F1 首页显示在售商品', H, /高等数学 同济第七版/);
  check('F1 不显示已下架', /二手机械键盘/.test(H), false);
  check('F1 不显示封禁用户商品', /视频会员账号/.test(H), false);
  check('F1 不显示停用分类', /票券卡券/.test(H), false);
  check('F1 免费送', H, /免费送/);
  check('F1 关键字搜索', (await guest.get('/?q=' + encodeURIComponent('鼠标'))).text, /罗技 M330/);
  check('F1 搜索描述', (await guest.get('/?q=' + encodeURIComponent('图书馆门口'))).text, /高等数学/);
  check('F1 单引号搜索不报错', (await guest.get("/?q=%27")).status, 200);
  H = (await guest.get('/?q=%25')).text; check('F1 百分号不当通配符', (H.match(/class="card"/g) || []).length + (/iPad/.test(H) ? 'iPad' : ''), '1iPad');
  check('F1 分类筛选', ((await guest.get('/?category=5')).text.match(/class="card"/g) || []).length, 2);

  // ---------- F2 ----------
  check('F2 详情 200', (await guest.get('/items/1')).status, 200);
  var v1 = Number(await q('SELECT views FROM items WHERE id=5'));
  await guest.get('/items/5');
  check('F2 浏览量 +1', Number(await q('SELECT views FROM items WHERE id=5')) - v1, 1);
  check('F2 已售出可看并标明', (await guest.get('/items/3')).text, /已售出/);
  check('F2 已下架对他人提示', (await guest.get('/items/6')).text, /宝贝已下架/);
  check('F2 封禁卖家商品提示', (await guest.get('/items/15')).text, /宝贝已下架/);
  check('NF7 不存在商品 404', (await guest.get('/items/9999')).status, 404);
  check('NF7 非数字 id 404', (await guest.get('/items/abc')).status, 404);
  check('NF7 不存在路径 404', (await guest.get('/no-such-page')).status, 404);

  // ---------- F3 ----------
  var phoneSeq = 0;
  function reg(o) { phoneSeq++; return Object.assign({ phone: '1360000' + String(10000 + phoneSeq).slice(1), studentNo: '2023001005', realName: '孙七', username: 'sunqi', nickname: '七七', password: 'Sunqi2023', password2: 'Sunqi2023' }, o); }
  check('F3 学号姓名不匹配', (await guest.post('/register', reg({ realName: '张三' }))).text, /学号与姓名不匹配/);
  check('F3 学号不在名单', (await guest.post('/register', reg({ studentNo: '9999999999' }))).text, /学号与姓名不匹配/);
  check('F3 学号已注册', (await guest.post('/register', reg({ studentNo: '2023001001', realName: '张三' }))).text, /该学号已注册/);
  check('F3 用户名已被注册', (await guest.post('/register', reg({ username: 'lisi' }))).text, /用户名已被注册/);
  check('F3 两次密码不一致', (await guest.post('/register', reg({ password2: 'Sunqi2024' }))).text, /两次输入的密码不一致/);
  check('F3 密码缺大写字母', (await guest.post('/register', reg({ password: 'sunqi2023', password2: 'sunqi2023' }))).text, /密码需要 8–20 位，且同时包含大写字母、小写字母和数字/);
  check('F3 密码不足 8 位', (await guest.post('/register', reg({ password: 'Sq20231', password2: 'Sq20231' }))).text, /密码需要 8–20 位/);
  check('F3 验证码错误', (await guest.post('/register', reg({ captcha: 'zzzz' }))).text, /验证码错误或已过期/);
  check('F3 不填验证码', (await guest.post('/register', reg({ captcha: '' }))).text, /请输入验证码/);
  r = await guest.post('/register', reg({ username: 'ab' }));
  check('F3 失败保留内容', r.text, /value="孙七"/);
  check('F3 失败清空密码', /name="password" [^>]*value=/.test(r.text), false);
  r = await guest.post('/register', reg({}));
  check('F3 注册成功跳登录', r.line, /^302 \/login$/);
  check('F3 成功提示', (await guest.get('/login')).text, /注册成功，请登录/);
  check('NF1 密码 60 位散列', await q("SELECT LENGTH(password_hash), password_hash LIKE '$2%' FROM users WHERE username='sunqi'"), '60\t1');

  // ---------- F4 ----------
  check('F4 不填验证码', (await guest.post('/login', { username: 'lisi', password: '123456', captcha: '' })).text, /请输入验证码/);
  check('F4 验证码错误不登录', (await guest.post('/login', { username: 'lisi', password: '123456', captcha: 'zzzz' })).text, /验证码错误或已过期/);
  check('F4 验证码图片', (await guest.get('/captcha/login')).text, /^<svg[\s\S]*<\/svg>$/);
  check('F4 密码错误统一提示', (await guest.post('/login', { username: 'lisi', password: 'wrong' })).text, /用户名或密码错误/);
  check('F4 用户不存在统一提示', (await guest.post('/login', { username: 'nobody', password: 'wrong' })).text, /用户名或密码错误/);
  check('F4 失败保留用户名', (await guest.post('/login', { username: 'lisi', password: 'wrong' })).text, /value="lisi"/);
  check('F4 封禁用户不能登录', (await guest.post('/login', { username: 'zhaoliu', password: '123456' })).text, /账号已被封禁，原因：发布违规商品/);
  check('F4 next 不能跳外站', (await new Client().post('/login', { username: 'zhangsan', password: '123456', next: '//evil.com' })).line, /^302 \/$/);
  check('F4 next 回到原页面', (await new Client().post('/login', { username: 'zhangsan', password: '123456', next: '/items/my' })).line, /^302 \/items\/my$/);
  await A.login('zhangsan'); await Bu.login('lisi'); await W.login('wangwu'); await admin.login('admin');
  check('F4 登录后显示昵称', (await A.get('/')).text, /小张学长/);
  var tmp = new Client(); await tmp.login('wangwu'); await tmp.post('/logout');
  check('F4 退出后变回游客', (await tmp.get('/items/my')).line, /^302 \/login/);

  // ---------- NF4 ----------
  check('NF4 未登录访问发布页', (await guest.get('/items/publish')).line, /^302 \/login\?next=%2Fitems%2Fpublish$/);
  check('NF4 未登录访问我的发布', (await guest.get('/items/my')).line, /^302 \/login/);
  check('NF4 未登录访问私信', (await guest.get('/chats')).line, /^302 \/login/);

  // ---------- F5 ----------
  function item(o) { return Object.assign({ title: '冒烟测试商品', categoryId: '1', price: '9.5', conditionLevel: '2', description: '这是冒烟测试的描述' }, o); }
  r = await A.post('/items', item({ price: 'abc' }));
  check('F5 价格非法', r.text, /价格需为/);
  check('F5 失败保留内容', r.text, /value="冒烟测试商品"/);
  check('F5 价格超上限', (await A.post('/items', item({ price: '100000' }))).text, /价格需为/);
  check('F5 价格三位小数', (await A.post('/items', item({ price: '1.234' }))).text, /价格需为/);
  check('F5 标题太短', (await A.post('/items', item({ title: '书' }))).text, /标题需要 2–30 个字/);
  check('F5 描述太短', (await A.post('/items', item({ description: '好' }))).text, /描述需要 5–500 个字/);
  check('F5 成色非法', (await A.post('/items', item({ conditionLevel: '9' }))).text, /请选择成色/);
  check('F5 停用分类不能选', (await A.post('/items', item({ categoryId: '8' }))).text, /请选择有效的分类/);
  check('F5 伪装成图片的文件被拒绝', (await A.upload('/items', item({}), { buf: Buffer.from('<svg onload=alert(1)></svg>'), type: 'image/png', name: 'x.png' })).text, /只能上传 JPG、PNG、GIF、WEBP 格式的图片/);
  check('F5 未写库', await q("SELECT COUNT(*) FROM items WHERE title='冒烟测试商品'"), '0');
  check('F5 发布成功跳我的发布', (await A.upload('/items', item({}), { buf: PNG, type: 'image/png', name: 'a.png' })).line, /^302 \/items\/my$/);
  var NEW = await q("SELECT id FROM items WHERE title='冒烟测试商品'");
  check('F5 图片已上传', await q('SELECT image_url FROM items WHERE id=?', [NEW]), /^\/uploads\/[a-f0-9]{32}\.png$/);
  check('F5 多图发布成功', (await A.upload('/items', item({ title: '冒烟多图商品' }), [1, 2, 3].map(function (n) { return { buf: Buffer.concat([PNG, Buffer.from([n])]), type: 'image/png', name: n + '.png' }; }))).status, 302);
  check('F5 多图写入 3 张', await q("SELECT COUNT(*) FROM item_images g JOIN items i ON i.id=g.item_id WHERE i.title='冒烟多图商品'"), '3');
  check('F5 详情页显示缩略图', ((await guest.get('/items/' + await q("SELECT id FROM items WHERE title='冒烟多图商品'"))).text.match(/class="gallery-thumb[ "]/g) || []).length, 3);
  check('F5 超过 9 张被拒绝', (await A.upload('/items', item({ title: '冒烟十张商品' }), Array.from({ length: 10 }, function () { return { buf: PNG, type: 'image/png', name: 'p.png' }; }))).text, /每件商品最多 9 张图片/);
  check('F5 新商品在售', await q('SELECT status FROM items WHERE id=?', [NEW]), '1');
  check('F5 首页可见', (await guest.get('/')).text, /冒烟测试商品/);
  check('F5 免费送价格 0', (await A.post('/items', item({ title: '冒烟免费商品', price: '0' }))).status, 302);

  // ---------- F6 ----------
  H = (await A.get('/items/my')).text;
  check('F6 列出已售出', H, /已售出/);
  check('F6 列出新商品在最前', H.indexOf('冒烟免费商品') < H.indexOf('高等数学'), true);

  // ---------- F7 + NF3 ----------
  check('F7 别人改状态 403', (await Bu.post('/items/' + NEW + '/status', { action: 'sold' })).status, 403);
  check('F7 别人改后状态不变', await q('SELECT status FROM items WHERE id=?', [NEW]), '1');
  check('F7 本人下架', (await A.post('/items/' + NEW + '/status', { action: 'off' })).line, /^302 \/items\/my$/);
  check('F7 下架后为 3', await q('SELECT status FROM items WHERE id=?', [NEW]), '3');
  check('F7 下架后首页不显示', /冒烟测试商品/.test((await guest.get('/')).text), false);
  await A.post('/items/' + NEW + '/status', { action: 'sold' });
  check('F7 已下架不能直接售出', (await A.get('/items/my')).text, /不能执行这个操作/);
  check('F7 状态仍为 3', await q('SELECT status FROM items WHERE id=?', [NEW]), '3');
  await A.post('/items/' + NEW + '/status', { action: 'hack' });
  check('F7 非法 action 提示', (await A.get('/items/my')).text, /不支持的操作/);
  await A.post('/items/' + NEW + '/status', { action: 'on' });
  await A.post('/items/' + NEW + '/status', { action: 'sold' });
  check('F7 重新上架再售出', await q('SELECT status FROM items WHERE id=?', [NEW]), '2');
  await A.post('/items/' + NEW + '/status', { action: 'on' });
  check('F7 已售出不能改回', await q('SELECT status FROM items WHERE id=?', [NEW]), '2');
  check('F7 不存在商品 404', (await A.post('/items/9999/status', { action: 'off' })).status, 404);

  // ---------- F11 ----------
  check('F11 别人打开编辑 403', (await Bu.get('/items/1/edit')).status, 403);
  check('F11 别人提交编辑 403', (await Bu.post('/items/1/edit', item({ title: '被别人改了' }))).status, 403);
  check('F11 别人提交后未变', await q('SELECT title FROM items WHERE id=1'), '高等数学 同济第七版 上下册');
  check('F11 已售出不能编辑', (await A.get('/items/' + NEW + '/edit')).line, /^302 \/items\/my$/);
  check('F11 编辑页预填', (await A.get('/items/1/edit')).text, /value="高等数学 同济第七版 上下册"/);
  check('F11 校验失败', (await A.post('/items/1/edit', item({ price: '-1' }))).text, /价格需为/);
  check('F11 本人编辑成功', (await A.post('/items/1/edit', item({ title: '高等数学 同济第七版 上下册', price: '23', conditionLevel: '3', description: '降价了，大一用过的高数教材。' }))).line, /^302 \/items\/1$/);
  check('F11 价格已改', await q('SELECT price FROM items WHERE id=1'), '23.00');
  check('F11 状态与浏览量不变', await q('SELECT status FROM items WHERE id=1'), '1');
  r = await A.post('/items/1/edit', item({ title: '高等数学 同济第七版 上下册', price: '23', conditionLevel: '3', description: '降价了，大一用过的高数教材。' }));
  check('F11 内容不变再次保存', r.line, /^302 \/items\/1$/);

  // ---------- F8 ----------
  check('F8 未登录留言跳登录', (await guest.post('/items/1/messages', { content: 'hi' })).line, /^302 \/login/);
  check('F8 留言成功', (await Bu.post('/items/1/messages', { content: '冒烟测试留言' })).line, /^302 \/items\/1#messages$/);
  var MID = await q("SELECT id FROM messages WHERE content='冒烟测试留言'");
  check('F8 留言显示', (await guest.get('/items/1')).text, /冒烟测试留言/);
  check('F8 卖家标记', (await guest.get('/items/1')).text, /tag-seller/);
  await Bu.post('/items/1/messages', { content: '' });
  check('F8 空留言提示', (await Bu.get('/items/1')).text, /留言需要 1–200 个字/);
  await Bu.post('/items/1/messages', { content: 'x'.repeat(201) });
  check('F8 超长留言未写库', await q('SELECT COUNT(*) FROM messages WHERE CHAR_LENGTH(content)>200'), '0');
  check('F8 删除别人的留言 403', (await A.post('/messages/' + MID + '/delete')).status, 403);
  check('F8 删除自己的留言', (await Bu.post('/messages/' + MID + '/delete')).status, 302);
  check('F8 已删除', await q('SELECT COUNT(*) FROM messages WHERE id=?', [MID]), '0');
  await Bu.post('/items/3/messages', { content: '已售出还能留言吗' });
  check('F8 已售出不能留言', await q('SELECT COUNT(*) FROM messages WHERE item_id=3'), '0');
  check('F8 XSS 被转义', (await Bu.post('/items/1/messages', { content: '<script>alert(1)</script>' })).status, 302);
  check('F8 XSS 页面中已转义', /<script>alert\(1\)<\/script>/.test((await guest.get('/items/1')).text), false);

  // ---------- F9 ----------
  var c0 = Number(await q('SELECT COUNT(*) FROM favorites WHERE item_id=7'));
  await Bu.post('/items/7/favorite');
  check('F9 想要 +1', Number(await q('SELECT COUNT(*) FROM favorites WHERE item_id=7')), c0 + 1);
  check('F9 按钮变为取消想要', (await Bu.get('/items/7')).text, /取消想要/);
  await Bu.post('/items/7/favorite');
  check('F9 再点取消', Number(await q('SELECT COUNT(*) FROM favorites WHERE item_id=7')), c0);
  await Promise.all([Bu.post('/items/7/favorite'), Bu.post('/items/7/favorite'), Bu.post('/items/7/favorite')]);
  check('F9 并发点击不重复', Number(await q('SELECT COUNT(*) FROM favorites WHERE item_id=7 AND user_id=3')) <= 1, true);
  await A.post('/items/7/favorite');
  check('F9 不能想要自己的', Number(await q('SELECT COUNT(*) FROM favorites WHERE item_id=7 AND user_id=2')), 0);
  await Bu.post('/items/3/favorite');
  check('F9 已售出不能想要', Number(await q('SELECT COUNT(*) FROM favorites WHERE item_id=3')), 0);

  // ---------- F10 ----------
  H = (await guest.get('/users/2')).text;
  check('F10 个人主页', H, /小张学长/);
  check('F10 已认证', H, /已认证/);
  check('F10 已卖出数量', H, /已卖出 \d+ 件/);
  check('F10 不显示已下架', /二手机械键盘/.test((await guest.get('/users/4')).text), false);
  check('F10 封禁用户主页', (await guest.get('/users/5')).text, /该用户已被封禁/);
  check('F10 管理员主页 404', (await guest.get('/users/1')).status, 404);
  check('F10 不存在 404', (await guest.get('/users/9999')).status, 404);

  // ---------- F12 ----------
  r = await Bu.post('/items/7/chat');
  check('F12 发起私信', r.line, /^302 \/chats\/\d+$/);
  var CID = r.location.split('/').pop();
  check('F12 再次进入同一对话', (await Bu.post('/items/7/chat')).location, '/chats/' + CID);
  check('F12 不能私信自己', (await A.post('/items/7/chat')).line, /^302 \/items\/7$/);
  check('F12 下架商品不能新建私信', (await Bu.post('/items/6/chat')).line, /^302 \/items\/6$/);
  var u0 = Number(await q('SELECT seller_unread FROM conversations WHERE id=?', [CID]));
  await Bu.post('/chats/' + CID + '/messages', { content: '你好，台灯还在吗' });
  check('F12 卖家未读 +1', Number(await q('SELECT seller_unread FROM conversations WHERE id=?', [CID])), u0 + 1);
  check('F12 导航显示未读', (await A.get('/')).text, /class="badge"/);
  check('F12 私信列表', (await A.get('/chats')).text, /台灯还在吗/);
  check('F12 对话页显示消息', (await A.get('/chats/' + CID)).text, /台灯还在吗/);
  check('F12 打开后已读', await q('SELECT seller_unread FROM conversations WHERE id=?', [CID]), '0');
  await A.post('/chats/' + CID + '/messages', { content: '在的，今晚可以拿' });
  check('F12 买家未读 +1', await q('SELECT buyer_unread FROM conversations WHERE id=?', [CID]), '1');
  check('F12 第三人看对话 403', (await W.get('/chats/' + CID)).status, 403);
  check('F12 第三人发消息 403', (await W.post('/chats/' + CID + '/messages', { content: 'hi' })).status, 403);
  r = await Bu.post('/chats/' + CID + '/messages', { content: '' });
  check('F12 空消息提示', r.text, /消息需要 1–500 个字/);
  check('F12 不存在对话 404', (await Bu.get('/chats/9999')).status, 404);

  // ---------- 管理后台权限 ----------
  check('NF4 普通用户进后台 403', (await Bu.get('/admin/categories')).status, 403);
  check('NF4 游客进后台跳登录', (await guest.get('/admin/users')).line, /^302 \/login/);
  check('管理员不能发布', (await admin.get('/items/publish')).status, 403);
  check('管理员看已下架商品', (await admin.get('/items/6')).text, /二手机械键盘/);

  // ---------- F13 ----------
  check('F13 分类管理页', (await admin.get('/admin/categories')).text, /票券卡券/);
  r = await admin.post('/admin/categories', { name: '数码电子', sortOrder: '5' });
  check('F13 重名分类', r.text, /已存在/);
  check('F13 重名保留内容', r.text, /value="数码电子"/);
  check('F13 名称超长', (await admin.post('/admin/categories', { name: '一二三四五六七八九十一', sortOrder: '5' })).text, /1–10 个字/);
  check('F13 排序号非法', (await admin.post('/admin/categories', { name: '新分类', sortOrder: '1000' })).text, /0–999/);
  check('F13 新增分类', (await admin.post('/admin/categories', { name: '冒烟分类', sortOrder: '80' })).line, /^302 \/admin\/categories$/);
  var CAT = await q("SELECT id FROM categories WHERE name='冒烟分类'");
  check('F13 新分类出现在首页', (await guest.get('/')).text, /冒烟分类/);
  check('F13 发布页可选', (await A.get('/items/publish')).text, /冒烟分类/);
  await admin.post('/admin/categories/' + CAT + '/edit', { name: '冒烟分类改', sortOrder: '1' });
  H = (await guest.get('/')).text;
  check('F13 修改后排在最前', H.indexOf('冒烟分类改') < H.indexOf('教材书籍'), true);
  check('F13 修改为重名', (await admin.post('/admin/categories/' + CAT + '/edit', { name: '其他', sortOrder: '1' })).text, /已存在/);
  await admin.post('/admin/categories/' + CAT + '/toggle');
  check('F13 停用后首页不显示', /冒烟分类改/.test((await guest.get('/')).text), false);
  await admin.post('/admin/categories/1/delete');
  check('F13 有商品不能删', (await admin.get('/admin/categories')).text, /该分类下还有商品，只能停用/);
  check('F13 空分类可删', (await admin.post('/admin/categories/' + CAT + '/delete')).status, 302);
  check('F13 已删除', await q('SELECT COUNT(*) FROM categories WHERE id=?', [CAT]), '0');
  check('F13 删除不存在 404', (await admin.post('/admin/categories/9999/delete')).status, 404);
  check('F13 停用分类商品仍显示', (await admin.post('/admin/categories/7/toggle')).status, 302);
  check('F13 停用其他分类后自行车仍在首页', (await guest.get('/')).text, /捷安特二手自行车/);
  await admin.post('/admin/categories/7/toggle');

  // ---------- F14 ----------
  check('F14 按学号搜索', (await admin.get('/admin/users?q=2023001002')).text, /李同学/);
  check('F14 按昵称搜索', (await admin.get('/admin/users?q=' + encodeURIComponent('五五'))).text, /wangwu/);
  check('F14 搜索无结果', (await admin.get('/admin/users?q=zzzz')).text, /没有找到相关用户/);
  check('F14 列表不含管理员', /平台管理员/.test((await admin.get('/admin/users')).text.replace(/<header[\s\S]*<\/header>/, '')), false);
  check('F14 用户详情', (await admin.get('/admin/users/2')).text, /高等数学/);
  check('F14 管理员详情 404', (await admin.get('/admin/users/1')).status, 404);

  // ---------- F15 ----------
  await admin.post('/admin/items/4/takedown', { reason: 'x', back: '/items/4' });
  check('F15 原因太短不下架', await q('SELECT status FROM items WHERE id=4'), '1');
  check('F15 违规下架跳回来源', (await admin.post('/admin/items/4/takedown', { reason: '冒烟测试下架原因', back: '/items/4' })).line, /^302 \/items\/4$/);
  check('F15 状态与原因', await q('SELECT status, takedown_reason FROM items WHERE id=4'), '4\t冒烟测试下架原因');
  check('F15 操作记录', await q("SELECT COUNT(*) FROM admin_logs WHERE action='takedown' AND target_id=4"), '1');
  check('F15 首页不再显示', /罗技 M330/.test((await guest.get('/')).text), false);
  check('F15 他人看到已下架', (await Bu.get('/items/4')).text, /宝贝已下架/);
  check('F15 发布人看到原因', (await A.get('/items/my')).text, /冒烟测试下架原因/);
  await A.post('/items/4/status', { action: 'on' });
  check('F15 发布人不能上架', await q('SELECT status FROM items WHERE id=4'), '4');
  check('F15 发布人不能编辑', (await A.get('/items/4/edit')).line, /^302 \/items\/my$/);
  check('F15 违规列表', (await admin.get('/admin/items')).text, /冒烟测试下架原因/);
  check('F15 已售出不能下架', (await admin.post('/admin/items/3/takedown', { reason: '测试已售出', back: '/admin/items' })).status, 302);
  check('F15 已售出状态不变', await q('SELECT status FROM items WHERE id=3'), '2');
  check('F15 普通用户不能下架 403', (await Bu.post('/admin/items/16/takedown', { reason: '恶意下架', back: '/' })).status, 403);
  check('F15 back 不能跳外站', (await admin.post('/admin/items/4/restore', { back: 'https://evil.com' })).line, /^302 \/$/);
  check('F15 恢复后为已下架', await q('SELECT status FROM items WHERE id=4'), '3');
  await A.post('/items/4/status', { action: 'on' });
  check('F15 恢复后发布人可上架', await q('SELECT status FROM items WHERE id=4'), '1');

  // ---------- F16 + NF11 ----------
  check('F16 原因太短', (await admin.post('/admin/users/3/ban', { reason: 'x' })).status, 302);
  check('F16 原因太短未封', await q('SELECT status FROM users WHERE id=3'), '1');
  await admin.post('/admin/users/3/ban', { reason: '冒烟测试封禁' });
  check('F16 封禁写库', await q('SELECT status, ban_reason FROM users WHERE id=3'), '0\t冒烟测试封禁');
  r = await Bu.get('/items/my');
  check('NF11 在线用户被踢下线', r.line, /^302 \/login$/);
  check('F16 封禁原因提示', (await Bu.get('/login')).text, /冒烟测试封禁/);
  check('F16 之后仍未登录', (await Bu.get('/items/my')).line, /^302 \/login/);
  check('F16 封禁后商品隐藏', /iPad/.test((await guest.get('/')).text), false);
  check('F16 封禁后登录失败', (await new Client().login('lisi')).text, /账号已被封禁/);
  check('F16 不能封禁管理员', (await admin.post('/admin/users/1/ban', { reason: '测试封管理员' })).status, 404);
  check('F16 普通用户不能封禁 403', (await A.post('/admin/users/4/ban', { reason: '恶意封禁' })).status, 403);
  await admin.post('/admin/users/3/unban');
  check('F16 解封', await q('SELECT status, ban_reason FROM users WHERE id=3'), '1\t');
  check('F16 解封后商品恢复', (await guest.get('/')).text, /iPad/);
  check('F16 解封后可登录', (await Bu.login('lisi')).line, /^302 \/$/);
  check('NF10 封禁解封记录', await q("SELECT COUNT(*) FROM admin_logs WHERE target_type='user' AND target_id=3"), '2');

  // ---------- NF8 ----------
  // ---------- F26 交易 + F27 评价 ----------
  var tradeItem = await q('SELECT id FROM items WHERE user_id=4 AND status=1 ORDER BY id LIMIT 1');
  var W = new Client();
  await W.login('wangwu');
  check('F26 详情页有我要买', (await A.get('/items/' + tradeItem)).text, /id="buy-open">我要买</);
  check('F26 提交购买请求', (await A.post('/items/' + tradeItem + '/buy', { note: '冒烟测试留言' })).line, '302 /items/' + tradeItem);
  check('F26 重复提交不写库', ((await A.post('/items/' + tradeItem + '/buy', {})).status === 302) &&
    (await q('SELECT COUNT(*) FROM orders WHERE item_id=? AND status=0', [tradeItem])) === '1', true);
  check('F26 卖家导航提醒', (await W.get('/')).text, /href="\/orders"[^>]*>交易<span class="badge">1<\/span>/);
  var tradeOrder = await q('SELECT id FROM orders WHERE item_id=? AND status=0', [tradeItem]);
  check('F26 非卖家同意 403', (await A.post('/orders/' + tradeOrder + '/accept', {})).status, 403);
  check('F26 卖家同意', (await W.post('/orders/' + tradeOrder + '/accept', {})).line, '302 /orders/sold');
  check('F26 成交后商品已售出', await q('SELECT status FROM items WHERE id=?', [tradeItem]), '2');
  check('F26 我买到的显示已成交', (await A.get('/orders/bought')).text, /order-status-1">已成交</);
  check('F27 评价', (await A.post('/orders/' + tradeOrder + '/review', { rating: '5', content: '冒烟测试评价' })).line, '302 /orders/bought');
  check('F27 主页显示评价', (await guest.get('/users/4')).text, /冒烟测试评价/);

  check('NF8 viewport', (await guest.get('/')).text, /name="viewport"/);
  check('NF8 媒体查询', (await guest.get('/css/style.css')).text, /min-width: 768px/);
  check('静态默认图', (await guest.get('/img/default-item.svg')).status, 200);

  await db.end();
  failures.forEach(function (f) { console.log(f); });
  console.log('PASS=' + pass + ' FAIL=' + fail);
})().catch(function (e) { console.error(e); process.exit(1); });
