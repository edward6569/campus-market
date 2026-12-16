// M4 测试用例：首页分页（F1）、名单删除（F17）、我的想要（F18）、操作记录（F19）
// 演示数据要点：首页可见 11 件；想要 (3,1)(3,11)(4,1)(4,5)(4,9)(4,16)(2,5)(2,12)(2,16)；操作记录 2 条（下架 14、封禁 5）
var fs = require('fs');
var path = require('path');
var roster = require(path.join(__dirname, '..', '..', 'utils', 'roster'));
var XLSX = require('xlsx');

// R-17：每行都有内容、但声明的范围有 16384 列的 xlsx（约 2MB）。按声明范围展开会耗尽内存
function wideRangeXlsx(rowCount) {
  var aoa = [['学号', '姓名']];
  for (var i = 0; i < rowCount; i++) {
    aoa.push([String(2026500000 + i), '宽表' + (i % 10)]);
  }
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'S');
  var cfb = XLSX.CFB.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });
  var entry = XLSX.CFB.find(cfb, '/xl/worksheets/sheet1.xml');
  var xml = Buffer.from(entry.content).toString('utf8').replace(/<dimension ref="[^"]*"/, '<dimension ref="A1:XFD' + (rowCount + 1) + '"');
  entry.content = Buffer.from(xml, 'utf8');
  return Buffer.from(XLSX.CFB.write(cfb, { fileType: 'zip', type: 'buffer' }));
}

function flashOf(html) {
  var m = html.match(/flash-(success|error)">([^<]*)</);
  return m ? m[1] + '：' + m[2] : '';
}

// 卡片里的商品 id，按页面顺序
function cardIds(html) {
  var ids = [];
  var re = /<a class="card" href="\/items\/(\d+)"/g;
  var m;
  while ((m = re.exec(html))) {
    ids.push(Number(m[1]));
  }
  return ids;
}

// “我的想要”页每一行：{ id, visible }
function favRows(html) {
  var rows = [];
  html.split('<li class="row-item').slice(1).forEach(function (part) {
    var row = part.split('</li>')[0];
    var id = (row.match(/action="\/items\/(\d+)\/favorite"/) || [])[1];
    rows.push({ id: Number(id), visible: /href="\/items\/\d+" class="row-title"/.test(row), offline: /宝贝已下架/.test(row) });
  });
  return rows;
}

module.exports = {
  title: '分页、名单删除、我的想要、操作记录（F1、F17、F18、F19）',
  run: async function (ctx) {
    var backup = fs.existsSync(roster.LOCAL_FILE) ? fs.readFileSync(roster.LOCAL_FILE) : null;
    try {
      await runCases(ctx);
    } finally {
      if (backup) {
        fs.writeFileSync(roster.LOCAL_FILE, backup);
      } else if (fs.existsSync(roster.LOCAL_FILE)) {
        fs.unlinkSync(roster.LOCAL_FILE);
      }
    }
  }
};

async function runCases(ctx) {
  var r, H, rows, before;

  // ================= F19 操作记录（先在演示数据上检查） =================

  // T-F19-01 管理员查看操作记录：最新在前，显示时间、管理员、操作、对象和原因
  r = await ctx.admin.get('/admin/logs');
  H = r.text;
  ctx.check('T-F19-01', '页面 200', r.status, 200);
  ctx.check('T-F19-01', '后台导航有“操作记录”且为当前页', H, /<a href="\/admin\/logs" class="active">操作记录<\/a>/);
  ctx.check('T-F19-01', '显示总条数 2', H, /共 2 条/);
  ctx.check('T-F19-01', '封禁记录在前：管理员 admin、操作“封禁用户”、对象链接到用户详情、显示原因', H,
    /<td>admin<\/td>\s*<td>封禁用户<\/td>\s*<td>\s*<a href="\/admin\/users\/5">六六<\/a>\s*<\/td>\s*<td>发布违规商品，多次提醒仍未整改<\/td>[\s\S]*<td>违规下架<\/td>/);
  ctx.check('T-F19-01', '下架记录的对象链接到商品', H, /<a href="\/items\/14">[^<]+<\/a>/);

  // T-F19-02 新操作立即出现在记录中；可按操作类型筛选；不认识的类型按全部显示
  r = await ctx.admin.post('/admin/items/16/takedown', { reason: '测试操作记录的违规下架', back: '/admin/items' });
  ctx.check('T-F19-02', '管理员违规下架商品 16 成功', r.line, '302 /admin/items');
  H = (await ctx.admin.get('/admin/logs')).text;
  ctx.check('T-F19-02', '最新一条是刚才的下架', H, /<tbody>\s*<tr>\s*<td>[^<]+<\/td>\s*<td>admin<\/td>\s*<td>违规下架<\/td>\s*<td>\s*<a href="\/items\/16">[^<]+<\/a>\s*<\/td>\s*<td>测试操作记录的违规下架<\/td>/);
  ctx.check('T-F19-02', '共 3 条', H, /共 3 条/);
  H = (await ctx.admin.get('/admin/logs?action=takedown')).text;
  ctx.check('T-F19-02', '筛选“违规下架”：只有 2 条且都是违规下架', (H.match(/<td>违规下架<\/td>/g) || []).length === 2 && !/<td>封禁用户<\/td>/.test(H), true);
  ctx.check('T-F19-02', '筛选项保持选中', H, /<option value="takedown" selected>违规下架<\/option>/);
  H = (await ctx.admin.get('/admin/logs?action=' + encodeURIComponent("ban' OR 1=1 -- "))).text;
  ctx.check('T-F19-02', '不认识的操作类型按全部显示（3 条），不报错', H, /共 3 条/);

  // T-F19-03 记录超过一页时分页（每页 30 条）
  for (var i = 0; i < 31; i++) {
    await ctx.q("INSERT INTO admin_logs (admin_id, action, target_type, target_id, reason, created_at) VALUES (1, 'unban', 'user', 5, ?, NOW() - INTERVAL 10 DAY)", ['分页测试' + i]);
  }
  H = (await ctx.admin.get('/admin/logs')).text;
  ctx.check('T-F19-03', '共 34 条，第 1 页 30 行', (H.match(/<tr>\s*<td>/g) || []).length === 30 && /共 34 条/.test(H), true);
  ctx.check('T-F19-03', '显示“第 1 / 2 页”和下一页链接', H, /第 1 \/ 2 页[\s\S]*href="\/admin\/logs\?page=2">下一页/);
  H = (await ctx.admin.get('/admin/logs?page=2')).text;
  ctx.check('T-F19-03', '第 2 页 4 行', (H.match(/<tr>\s*<td>/g) || []).length, 4);
  H = (await ctx.admin.get('/admin/logs?action=unban&page=2')).text;
  ctx.check('T-F19-03', '筛选后翻页保留筛选条件', H, /href="\/admin\/logs\?action=unban">上一页/);
  H = (await ctx.admin.get('/admin/logs?page=99')).text;
  ctx.check('T-F19-03', '页码超出范围时显示最后一页', H, /第 2 \/ 2 页/);
  H = (await ctx.admin.get('/admin/logs?page=abc')).text;
  ctx.check('T-F19-03', '页码不合法时显示第 1 页', H, /第 1 \/ 2 页/);

  // T-F19-04 只有管理员能查看操作记录
  ctx.check('T-F19-04', '普通用户：403', (await ctx.A.get('/admin/logs')).status, 403);
  ctx.check('T-F19-04', '游客：跳登录', (await ctx.guest.get('/admin/logs')).line, '302 /login?next=%2Fadmin%2Flogs');

  // ================= F18 我的想要 =================

  // T-F18-01 查看我的想要：列出想要过的商品，显示价格、状态、卖家，链接到详情
  r = await ctx.W.get('/favorites');
  H = r.text;
  rows = favRows(H);
  ctx.check('T-F18-01', '页面 200', r.status, 200);
  ctx.check('T-F18-01', '导航有“我的想要”', H, /<a href="\/favorites" class="[^"]*">我的想要<\/a>/);
  ctx.check('T-F18-01', '五五开想要的 4 件都在（1、5、9、16）', rows.map(function (x) { return x.id; }).sort(function (a, b) { return a - b; }).join(','), '1,5,9,16');
  ctx.check('T-F18-01', '在售商品显示标题链接、价格、卖家', H, /href="\/items\/1" class="row-title">[^<]+<\/a>[\s\S]*?¥25[\s\S]*?卖家 小张学长/);
  ctx.check('T-F18-01', '数量与数据库一致', rows.length, Number(await ctx.q('SELECT COUNT(*) FROM favorites WHERE user_id = 4')));

  // T-F18-02 已违规下架（T-F19-02 下架了 16）和卖家被封禁的商品显示“宝贝已下架”，不给链接，但可以取消
  var row16 = rows.filter(function (x) { return x.id === 16; })[0] || {};
  ctx.check('T-F18-02', '违规下架的 16 号显示“宝贝已下架”，没有详情链接', row16.offline === true && row16.visible === false, true);
  r = await ctx.W.post('/items/16/favorite', { back: '/favorites' });
  ctx.check('T-F18-02', '取消想要后回到我的想要页', r.line, '302 /favorites');
  ctx.check('T-F18-02', '提示“已取消想要”', flashOf((await ctx.W.get('/favorites')).text), 'success：已取消想要');
  ctx.check('T-F18-02', 'favorites 中 (4,16) 已删除', await ctx.q('SELECT COUNT(*) FROM favorites WHERE user_id = 4 AND item_id = 16'), '0');
  await ctx.q('INSERT INTO favorites (user_id, item_id) VALUES (3, 15)');
  rows = favRows((await ctx.B.get('/favorites')).text);
  var row15 = rows.filter(function (x) { return x.id === 15; })[0] || {};
  ctx.check('T-F18-02', '卖家被封禁的 15 号也显示“宝贝已下架”', row15.offline === true && row15.visible === false, true);

  // T-F18-03 从列表取消在售商品的想要；back 只认 /favorites，其他值回到详情页
  r = await ctx.W.post('/items/5/favorite', { back: '/favorites' });
  ctx.check('T-F18-03', '取消后回到 /favorites', r.line, '302 /favorites');
  ctx.check('T-F18-03', '列表不再有 5 号', favRows((await ctx.W.get('/favorites')).text).some(function (x) { return x.id === 5; }), false);
  ctx.check('T-F18-03', '想要人数随之减少（商品 5 剩 1 人）', await ctx.q('SELECT COUNT(*) FROM favorites WHERE item_id = 5'), '1');
  r = await ctx.W.post('/items/9/favorite', { back: 'https://evil.example.com/' });
  ctx.check('T-F18-03', 'back 为外站地址时回到商品详情页', r.line, '302 /items/9');

  // T-F18-04 没有想要时提示；游客跳登录；管理员 403
  await ctx.W.post('/items/1/favorite', { back: '/favorites' });
  H = (await ctx.W.get('/favorites')).text;
  ctx.check('T-F18-04', '全部取消后提示“还没有想要的宝贝”', H, /还没有想要的宝贝/);
  ctx.check('T-F18-04', '游客访问跳登录', (await ctx.guest.get('/favorites')).line, '302 /login?next=%2Ffavorites');
  ctx.check('T-F18-04', '管理员访问 403', (await ctx.admin.get('/favorites')).status, 403);

  // ================= F17 删除名单中未注册的学生 =================

  // T-F17-09 删除未注册的学生：从名单消失，写操作记录，之后不能用该学号注册
  before = Number(await ctx.q('SELECT COUNT(*) FROM students'));
  r = await ctx.admin.post('/admin/students/delete', { studentNo: '2023001012' });
  ctx.check('T-F17-09', '删除后跳回名单页', r.line, '302 /admin/students');
  H = (await ctx.admin.get('/admin/students')).text;
  ctx.check('T-F17-09', '提示已删除', flashOf(H), 'success：已从名单中删除 2023001012 何小美');
  ctx.check('T-F17-09', 'students 少 1 人', Number(await ctx.q('SELECT COUNT(*) FROM students')), before - 1);
  ctx.check('T-F17-09', '名单表格里不再有该学号', /<td>2023001012<\/td>/.test(H), false);
  ctx.check('T-F17-09', '写一条 delete_student 操作记录', await ctx.q("SELECT target_type, reason FROM admin_logs WHERE action = 'delete_student'"), 'student\t删除名单学生 2023001012 何小美');
  ctx.check('T-F17-09', '操作记录页显示“删除名单学生”', (await ctx.admin.get('/admin/logs?action=delete_student')).text, /<td>删除名单学生<\/td>\s*<td>\s*学生名单\s*<\/td>/);
  r = await ctx.newClient().post('/register', { phone: '13960000001', studentNo: '2023001012', realName: '何小美', username: 'hexiaomei1', nickname: '小美', password: 'Abc12345', password2: 'Abc12345' });
  ctx.check('T-F17-09', '删除后该学号不能注册', r.text, /学号与姓名不匹配/);
  H = (await ctx.admin.get('/admin/students?q=2023001011')).text;
  ctx.check('T-F17-09', '未注册的学生行有“删除”按钮，确认框为固定文字', H, /onsubmit="return confirm\('确定从名单中删除这名学生吗？删除后该学号将不能注册。'\);">\s*<input type="hidden" name="studentNo" value="2023001011">/);

  // T-F17-10 已注册的学号不能删；不存在或格式不对返回 404；非管理员 403
  var logs0 = await ctx.q('SELECT COUNT(*) FROM admin_logs');
  before = Number(await ctx.q('SELECT COUNT(*) FROM students'));
  r = await ctx.admin.post('/admin/students/delete', { studentNo: '2023001001' });
  ctx.check('T-F17-10', '已注册学号：跳回名单页', r.line, '302 /admin/students');
  ctx.check('T-F17-10', '已注册学号：提示不能删除', flashOf((await ctx.admin.get('/admin/students')).text), /^error：学号 2023001001 已经注册，不能从名单中删除/);
  ctx.check('T-F17-10', '已注册学号的名单页没有删除按钮', /value="2023001001">/.test((await ctx.admin.get('/admin/students?q=2023001001')).text), false);
  ctx.check('T-F17-10', '不存在的学号：404', (await ctx.admin.post('/admin/students/delete', { studentNo: '9999999999' })).status, 404);
  ctx.check('T-F17-10', '学号格式不对：404', (await ctx.admin.post('/admin/students/delete', { studentNo: "1' OR '1'='1" })).status, 404);
  ctx.check('T-F17-10', '普通用户：403', (await ctx.A.post('/admin/students/delete', { studentNo: '2023001011' })).status, 403);
  ctx.check('T-F17-10', '游客：跳登录', (await ctx.guest.post('/admin/students/delete', { studentNo: '2023001011' })).line, /^302 \/login/);
  ctx.check('T-F17-10', 'students 人数不变', Number(await ctx.q('SELECT COUNT(*) FROM students')), before);
  ctx.check('T-F17-10', '不写操作记录', await ctx.q('SELECT COUNT(*) FROM admin_logs'), logs0);

  // T-NF8-16 顶部导航标出当前所在的页面（每页最多一个，进入其他页面后随之切换）
  async function navActive(client, url) {
    var html = (await client.get(url)).text;
    var nav = (html.match(/<nav class="nav">([\s\S]*?)<\/nav>/) || [])[1] || '';
    var hits = [];
    var re = /<a href="[^"]*" class="[^"]*\bactive\b[^"]*">([^<]*)/g;
    var m;
    while ((m = re.exec(nav))) {
      hits.push(m[1].trim());
    }
    return hits.join(',');
  }
  var navCases = [
    [ctx.guest, '/', '首页'], [ctx.guest, '/?category=2', '首页'], [ctx.guest, '/login', '登录'], [ctx.guest, '/register', '注册'],
    [ctx.guest, '/items/1', ''],
    [ctx.A, '/', '首页'], [ctx.A, '/items/publish', '发布闲置'], [ctx.A, '/items/my', '我的发布'], [ctx.A, '/favorites', '我的想要'],
    [ctx.A, '/chats', '私信'], [ctx.A, '/chats/1', '私信'], [ctx.A, '/users/2', '小张学长'], [ctx.A, '/users/3', ''], [ctx.A, '/items/1', ''],
    [ctx.admin, '/admin/users', '管理后台'], [ctx.admin, '/admin/logs', '管理后台'], [ctx.admin, '/', '首页']
  ];
  for (var n = 0; n < navCases.length; n++) {
    var who = navCases[n][0] === ctx.guest ? '游客' : (navCases[n][0] === ctx.admin ? 'admin' : 'zhangsan');
    ctx.check('T-NF8-16', who + ' 打开 ' + navCases[n][1] + '：高亮“' + (navCases[n][2] || '无') + '”', await navActive(navCases[n][0], navCases[n][1]), navCases[n][2]);
  }
  ctx.check('T-NF8-16', '高亮样式：.nav a.active 有背景色和加粗', fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'css', 'style.css'), 'utf8'), /\.nav a\.active \{[^}]*background:[^}]*\}/);

  // T-R17-01 声明超大范围的 xlsx 不会耗尽内存：只读前 20000 行、50 列
  var wide = wideRangeXlsx(19999);
  var t0 = Date.now();
  var wideRows = roster.toRows(wide, 'wide.xlsx');
  ctx.check('T-R17-01', '文件小于 2MB', wide.length < 2 * 1024 * 1024, true);
  ctx.check('T-R17-01', '解析结果最多 50 列、20000 行，5 秒内完成', wideRows[0].length <= 50 && wideRows.length === 20000 && Date.now() - t0 < 5000, true);
  before = Number(await ctx.q('SELECT COUNT(*) FROM students'));
  r = await ctx.admin.upload('/admin/students/import', {}, { buf: wide, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name: 'wide.xlsx', field: 'file' });
  ctx.check('T-R17-01', '后台导入该文件正常跳回名单页', r.line, '302 /admin/students');
  ctx.check('T-R17-01', '提示导入 19999 人', flashOf((await ctx.admin.get('/admin/students')).text), /^success：导入完成：名单共 19999 人，新增 19999 人/);
  ctx.check('T-R17-01', 'students 多 19999 人；服务仍正常响应', Number(await ctx.q('SELECT COUNT(*) FROM students')) === before + 19999 && (await ctx.guest.get('/')).status === 200, true);

  // ================= F1 首页分页（每页 20 件） =================

  // 恢复商品 16，再由小张学长发布 10 件，首页共 21 件
  await ctx.admin.post('/admin/items/16/restore', { back: '/admin/items' });
  await ctx.q('UPDATE items SET status = 1, takedown_reason = NULL WHERE id = 16');
  for (var k = 1; k <= 10; k++) {
    await ctx.A.post('/items', { title: 'M4分页商品' + k, categoryId: '7', price: String(k), conditionLevel: '2', description: '用于测试首页分页的商品。' });
    // 发布时间依次加 1 秒，保证顺序稳定
    await ctx.q("UPDATE items SET created_at = NOW() + INTERVAL ? SECOND WHERE title = ?", [k, 'M4分页商品' + k]);
  }
  var visible = Number(await ctx.q('SELECT COUNT(*) FROM items i JOIN users u ON u.id = i.user_id WHERE i.status = 1 AND u.status = 1'));

  // T-F1-21 超过 20 件时分页：第 1 页 20 件，第 2 页其余；最新在前
  H = (await ctx.guest.get('/')).text;
  var p1 = cardIds(H);
  ctx.check('T-F1-21', '首页可见商品共 21 件', visible, 21);
  ctx.check('T-F1-21', '第 1 页 20 件', p1.length, 20);
  ctx.check('T-F1-21', '第 1 页最前面是最新发布的“M4分页商品10”', H, /<a class="card" href="\/items\/\d+"[\s\S]*?M4分页商品10/);
  ctx.check('T-F1-21', '显示“第 1 / 2 页”，有下一页链接 /?page=2，上一页不可点', H, /<span class="btn btn-small disabled">上一页<\/span>\s*<span class="muted">第 1 \/ 2 页<\/span>\s*<a class="btn btn-small" href="\/\?page=2">下一页<\/a>/);
  H = (await ctx.guest.get('/?page=2')).text;
  var p2 = cardIds(H);
  ctx.check('T-F1-21', '第 2 页 1 件，且不与第 1 页重复', p2.length === 1 && p1.indexOf(p2[0]) === -1, true);
  ctx.check('T-F1-21', '第 2 页有上一页链接（回到 /）', H, /<a class="btn btn-small" href="\/">上一页<\/a>/);

  // T-F1-22 分页与分类、搜索一起使用：链接保留条件，搜索结果显示总件数
  H = (await ctx.guest.get('/?category=7')).text;
  ctx.check('T-F1-22', '“其他”分类 11 件（自行车 + 10 件新商品），第 1 页显示全部，没有分页条', cardIds(H).length === 11 && !/class="pager"/.test(H), true);
  H = (await ctx.guest.get('/?q=' + encodeURIComponent('商品'))).text;
  var total = Number(await ctx.q("SELECT COUNT(*) FROM items i JOIN users u ON u.id = i.user_id WHERE i.status = 1 AND u.status = 1 AND (i.title LIKE '%商品%' OR i.description LIKE '%商品%')"));
  ctx.check('T-F1-22', '搜索结果显示总件数（不是本页件数）', H, new RegExp('“商品”的搜索结果：' + total + ' 件'));
  await ctx.q("UPDATE items SET category_id = 1 WHERE title LIKE 'M4分页商品%'");
  H = (await ctx.guest.get('/?category=1')).text;
  ctx.check('T-F1-22', '分类 1 共 12 件时只有一页', cardIds(H).length, 12);
  for (k = 11; k <= 21; k++) {
    await ctx.A.post('/items', { title: 'M4分页商品' + k, categoryId: '1', price: '1', conditionLevel: '2', description: '用于测试分类分页的商品。' });
  }
  var qs = encodeURIComponent('M4分页');
  H = (await ctx.guest.get('/?category=1&q=' + qs)).text;
  ctx.check('T-F1-22', '分类 1 + 关键字“M4分页”共 21 件：第 1 页 20 件', cardIds(H).length, 20);
  ctx.check('T-F1-22', '下一页链接同时保留分类和关键字', H, new RegExp('href="/\\?category=1&amp;q=' + qs + '&amp;page=2">下一页</a>'));
  H = (await ctx.guest.get('/?category=1&q=' + qs + '&page=2')).text;
  ctx.check('T-F1-22', '第 2 页 1 件，上一页链接保留分类和关键字', cardIds(H).length === 1 && new RegExp('href="/\\?category=1&amp;q=' + qs + '">上一页</a>').test(H), true);
  ctx.check('T-F1-22', '搜索框和分类在翻页后保持', H, /name="category" value="1"[\s\S]*name="q" value="M4分页"/);

  // T-F1-23 页码不合法时不报错：0、负数、字母按第 1 页；超出范围显示最后一页
  var page1 = cardIds((await ctx.guest.get('/')).text).join(',');
  var badPages = ['0', '-1', 'abc', '1.5', "1' OR '1'='1"];
  for (var b = 0; b < badPages.length; b++) {
    r = await ctx.guest.get('/?page=' + encodeURIComponent(badPages[b]));
    ctx.check('T-F1-23', 'page=' + badPages[b] + '：200 且显示第 1 页', r.status === 200 && cardIds(r.text).join(',') === page1, true);
  }
  r = await ctx.guest.get('/?page=99');
  ctx.check('T-F1-23', 'page=99：显示最后一页（第 2 / 2 页）', r.status === 200 && /第 2 \/ 2 页/.test(r.text), true);
}
