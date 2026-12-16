// M4 测试用例：管理后台（F13 分类管理、F14 用户管理、F15 违规下架、F16 封禁用户，以及 NF10、NF11）
// 组内用例按顺序执行、共享状态：F13 → F14 → F15 → F16/NF11 → NF10/R-10。
// 每段结束时尽量把数据恢复到演示数据的样子（商品重新上架、用户解封），方便后面的用例使用。

var CAT_ERR_NAME = '分类名称需要 1–10 个字';
var CAT_ERR_SORT = '排序号需要是 0–999 的整数';
var REASON_ERR_ITEM = '下架原因需要 2–100 个字';
var REASON_ERR_BAN = '封禁原因需要 2–100 个字';
var NO_AUTH = '只有管理员可以访问管理后台';

function repeat(ch, n) {
  return new Array(n + 1).join(ch);
}

function has(html, text) {
  return String(html).indexOf(text) !== -1;
}

// list 中每一项都在 html 中出现，并且按顺序出现
function inOrder(html, list) {
  var last = -1;
  for (var i = 0; i < list.length; i++) {
    var p = html.indexOf(list[i], last + 1);
    if (p === -1) {
      return false;
    }
    last = p;
  }
  return true;
}

// 首页分类导航中的一个分类
function chip(name) {
  return '>' + name + '</a>';
}

// 发布页分类下拉框中的一个选项
function option(name) {
  return '>' + name + '</option>';
}

// 分类管理页中某个分类所在的那一行（从名称输入框到行尾）
function catRow(html, name) {
  var start = html.indexOf('name="name" value="' + name + '" maxlength="10">');
  if (start === -1) {
    return '';
  }
  var end = html.indexOf('</tr>', start);
  return html.slice(start, end);
}

// 用户管理列表中某个用户名所在的那一行（从行首 <tr 到 </tr>）
function userRow(html, username) {
  var p = html.indexOf('<td>' + username + '</td>');
  if (p === -1) {
    return '';
  }
  var start = html.lastIndexOf('<tr', p);
  var end = html.indexOf('</tr>', p);
  return html.slice(start, end);
}

function itemForm(categoryId, title) {
  return {
    title: title,
    categoryId: String(categoryId),
    price: '10',
    conditionLevel: '2',
    description: '这是一件用于自动化测试的商品，请勿购买。'
  };
}

module.exports = {
  title: '管理后台（F13–F16）',
  run: async function (ctx) {
    var admin = ctx.admin;
    var A = ctx.A;
    var B = ctx.B;
    var W = ctx.W;
    var guest = ctx.guest;
    var r, page, body, id, before, i;

    async function catCount() {
      return ctx.q('SELECT COUNT(*) FROM categories');
    }
    async function logCount() {
      return ctx.q('SELECT COUNT(*) FROM admin_logs');
    }
    async function itemStatus(itemId) {
      return ctx.q('SELECT status, takedown_reason FROM items WHERE id = ?', [itemId]);
    }
    async function userStatus(userId) {
      return ctx.q('SELECT status, ban_reason FROM users WHERE id = ?', [userId]);
    }

    // =====================================================================
    // F13 分类管理
    // =====================================================================

    // T-F13-01 分类管理页列出全部分类（含停用）并按排序号排列
    r = await admin.get('/admin');
    ctx.check('T-F13-01', '访问 /admin 跳到分类管理页', r.line, '302 /admin/categories');
    page = (await admin.get('/')).text;
    ctx.check('T-F13-01', '管理员导航栏有“管理后台”入口', /<a href="\/admin"(?: class="[^"]*")?>管理后台<\/a>/.test(page), true);
    ctx.check('T-F13-01', '普通用户导航栏没有“管理后台”入口', has((await A.get('/')).text, 'href="/admin"'), false);
    r = await admin.get('/admin/categories');
    ctx.check('T-F13-01', '分类管理页 200', r.status, 200);
    ctx.check('T-F13-01', '8 个分类按排序号排列（停用的“票券卡券”排序号 70，排在“其他”(999) 之前）', inOrder(r.text, [
      'value="教材书籍"', 'value="数码电子"', 'value="生活用品"', 'value="服饰鞋包"',
      'value="运动户外"', 'value="美妆个护"', 'value="票券卡券"', 'value="其他"'
    ]), true);
    ctx.check('T-F13-01', '“票券卡券”行显示 停用、商品数 0、按钮“启用”', catRow(r.text, '票券卡券'), /<td>停用<\/td>\s*<td>0<\/td>[\s\S]*>启用<\/button>/);
    ctx.check('T-F13-01', '“教材书籍”行显示 启用、商品数 3', catRow(r.text, '教材书籍'), /<td>启用<\/td>\s*<td>3<\/td>/);

    // T-F13-02 新增分类后出现在首页导航和发布页下拉框，顺序与排序号一致
    r = await admin.post('/admin/categories', { name: '电子票务', sortOrder: '15' });
    ctx.check('T-F13-02', '提交新增跳回分类管理页', r.line, '302 /admin/categories');
    ctx.check('T-F13-02', 'categories 表新增一条：电子票务 / 15 / 启用', await ctx.q('SELECT name, sort_order, is_enabled FROM categories WHERE name = ?', ['电子票务']), '电子票务\t15\t1');
    page = (await admin.get('/admin/categories')).text;
    ctx.check('T-F13-02', '页面提示“已新增分类“电子票务””', has(page, '已新增分类“电子票务”'), true);
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F13-02', '首页分类导航按排序号：教材书籍(10) → 电子票务(15) → 数码电子(20)', inOrder(page, [chip('教材书籍'), chip('电子票务'), chip('数码电子')]), true);
    page = (await A.get('/items/publish')).text;
    ctx.check('T-F13-02', '发布页下拉框按排序号：教材书籍 → 电子票务 → 数码电子', inOrder(page, [option('教材书籍'), option('电子票务'), option('数码电子')]), true);

    // T-F13-03 名称 1 字、10 字，排序号 0、999 的边界值可以新增
    r = await admin.post('/admin/categories', { name: '书', sortOrder: '0' });
    ctx.check('T-F13-03', '名称 1 字、排序号 0：新增成功', r.line, '302 /admin/categories');
    ctx.check('T-F13-03', '数据库有“书”，排序号 0', await ctx.q('SELECT sort_order FROM categories WHERE name = ?', ['书']), '0');
    r = await admin.post('/admin/categories', { name: '一二三四五六七八九十', sortOrder: '999' });
    ctx.check('T-F13-03', '名称 10 字、排序号 999：新增成功', r.line, '302 /admin/categories');
    ctx.check('T-F13-03', '数据库有 10 字名称，排序号 999', await ctx.q('SELECT CHAR_LENGTH(name), sort_order FROM categories WHERE name = ?', ['一二三四五六七八九十']), '10\t999');
    page = (await admin.get('/admin/categories')).text;
    ctx.check('T-F13-03', '分类管理页中“书”排第一、10 字名称排最后', inOrder(page, ['value="书"', 'value="教材书籍"', 'value="票券卡券"', 'value="一二三四五六七八九十"']), true);
    ctx.check('T-F13-03', '分类总数 11', await catCount(), '11');

    // T-F13-04 名称为空或只有空格时不能新增，排序号保留
    before = await catCount();
    r = await admin.post('/admin/categories', { name: '', sortOrder: '55' });
    ctx.check('T-F13-04', '名称为空：停留在分类管理页（200）', r.status, 200);
    ctx.check('T-F13-04', '名称为空：提示“' + CAT_ERR_NAME + '”', has(r.text, CAT_ERR_NAME), true);
    ctx.check('T-F13-04', '名称为空：已填的排序号 55 保留', has(r.text, 'name="sortOrder" value="55"'), true);
    r = await admin.post('/admin/categories', { name: '   ', sortOrder: '55' });
    ctx.check('T-F13-04', '名称只有空格：提示“' + CAT_ERR_NAME + '”', has(r.text, CAT_ERR_NAME), true);
    ctx.check('T-F13-04', 'categories 表行数不变', await catCount(), before);

    // T-F13-05 名称 11 字时不能新增，已填内容保留
    r = await admin.post('/admin/categories', { name: '一二三四五六七八九十一', sortOrder: '56' });
    ctx.check('T-F13-05', '停留在分类管理页（200）', r.status, 200);
    ctx.check('T-F13-05', '提示“' + CAT_ERR_NAME + '”', has(r.text, CAT_ERR_NAME), true);
    ctx.check('T-F13-05', '已填名称保留', has(r.text, 'name="name" value="一二三四五六七八九十一"'), true);
    ctx.check('T-F13-05', '已填排序号保留', has(r.text, 'name="sortOrder" value="56"'), true);
    ctx.check('T-F13-05', 'categories 表行数不变', await catCount(), before);

    // T-F13-06 新增时与已有分类重名（含停用的分类）被拒绝
    r = await admin.post('/admin/categories', { name: '数码电子', sortOrder: '57' });
    ctx.check('T-F13-06', '与启用分类重名：200 并提示“分类名称“数码电子”已存在”', r.status + ' ' + has(r.text, '分类名称“数码电子”已存在'), '200 true');
    ctx.check('T-F13-06', '已填内容保留', has(r.text, 'name="name" value="数码电子"') && has(r.text, 'name="sortOrder" value="57"'), true);
    r = await admin.post('/admin/categories', { name: '票券卡券', sortOrder: '58' });
    ctx.check('T-F13-06', '与停用分类重名：提示“分类名称“票券卡券”已存在”', has(r.text, '分类名称“票券卡券”已存在'), true);
    r = await admin.post('/admin/categories', { name: ' 其他 ', sortOrder: '59' });
    ctx.check('T-F13-06', '名称前后带空格的“ 其他 ”去空格后视为重名', has(r.text, '分类名称“其他”已存在'), true);
    ctx.check('T-F13-06', 'categories 表行数不变、“数码电子”仍只有 1 条', (await catCount()) + '/' + (await ctx.q('SELECT COUNT(*) FROM categories WHERE name = ?', ['数码电子'])), before + '/1');

    // T-F13-07 新增时排序号为 -1、1000、小数、非数字、空时被拒绝
    var badSorts = ['-1', '1000', '1.5', 'abc', ''];
    for (i = 0; i < badSorts.length; i++) {
      r = await admin.post('/admin/categories', { name: '排序测试', sortOrder: badSorts[i] });
      ctx.check('T-F13-07', '排序号“' + badSorts[i] + '”：200 并提示“' + CAT_ERR_SORT + '”', r.status + ' ' + has(r.text, CAT_ERR_SORT), '200 true');
      ctx.check('T-F13-07', '排序号“' + badSorts[i] + '”：已填名称“排序测试”保留', has(r.text, 'name="name" value="排序测试"'), true);
    }
    ctx.check('T-F13-07', '数据库中没有“排序测试”分类', await ctx.q('SELECT COUNT(*) FROM categories WHERE name = ?', ['排序测试']), '0');

    // T-F13-08 修改分类名称和排序号后，首页导航和商品详情随之变化
    r = await admin.post('/admin/categories/7/edit', { name: '其他闲置', sortOrder: '5' });
    ctx.check('T-F13-08', '提交修改跳回分类管理页', r.line, '302 /admin/categories');
    ctx.check('T-F13-08', '数据库中分类 7 变为 其他闲置 / 5', await ctx.q('SELECT name, sort_order FROM categories WHERE id = 7'), '其他闲置\t5');
    ctx.check('T-F13-08', '页面提示“分类已修改”', has((await admin.get('/admin/categories')).text, '分类已修改'), true);
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F13-08', '首页导航：书(0) → 其他闲置(5) → 教材书籍(10)', inOrder(page, [chip('书'), chip('其他闲置'), chip('教材书籍')]), true);
    ctx.check('T-F13-08', '首页导航不再有“其他”', has(page, chip('其他')), false);
    ctx.check('T-F13-08', '分类 7 下的商品 16 详情页显示新名称', has((await guest.get('/items/16')).text, '<dd>其他闲置</dd>'), true);

    // T-F13-09 只改排序号、名称保持不变时不算重名
    r = await admin.post('/admin/categories/7/edit', { name: '其他闲置', sortOrder: '70' });
    ctx.check('T-F13-09', '名称不变只改排序号：保存成功', r.line, '302 /admin/categories');
    ctx.check('T-F13-09', '数据库中排序号变为 70', await ctx.q('SELECT name, sort_order FROM categories WHERE id = 7'), '其他闲置\t70');
    r = await admin.post('/admin/categories/7/edit', { name: '其他', sortOrder: '70' });
    ctx.check('T-F13-09', '改回“其他”成功', r.line, '302 /admin/categories');
    ctx.check('T-F13-09', '数据库中分类 7 恢复为 其他 / 70', await ctx.q('SELECT name, sort_order FROM categories WHERE id = 7'), '其他\t70');
    await admin.get('/admin/categories');

    // T-F13-10 修改为与其他分类重名时被拒绝，填写内容保留
    r = await admin.post('/admin/categories/7/edit', { name: '教材书籍', sortOrder: '3' });
    ctx.check('T-F13-10', '停留在分类管理页（200）', r.status, 200);
    ctx.check('T-F13-10', '提示“分类名称“教材书籍”已存在”', has(r.text, '分类名称“教材书籍”已存在'), true);
    ctx.check('T-F13-10', '分类 7 这一行保留填写的“教材书籍”和 3', r.text, /\/admin\/categories\/7\/edit"[^>]*>\s*<input type="text" name="name" value="教材书籍"[^>]*>\s*<input type="number" name="sortOrder" value="3"/);
    ctx.check('T-F13-10', '数据库中分类 7 不变', await ctx.q('SELECT name, sort_order FROM categories WHERE id = 7'), '其他\t70');

    // T-F13-11 修改时名称为空、超长或排序号不合法被拒绝
    r = await admin.post('/admin/categories/7/edit', { name: '', sortOrder: '70' });
    ctx.check('T-F13-11', '名称为空：提示“' + CAT_ERR_NAME + '”', r.status + ' ' + has(r.text, CAT_ERR_NAME), '200 true');
    r = await admin.post('/admin/categories/7/edit', { name: '一二三四五六七八九十一', sortOrder: '70' });
    ctx.check('T-F13-11', '名称 11 字：提示“' + CAT_ERR_NAME + '”', has(r.text, CAT_ERR_NAME), true);
    r = await admin.post('/admin/categories/7/edit', { name: '其他', sortOrder: '1000' });
    ctx.check('T-F13-11', '排序号 1000：提示“' + CAT_ERR_SORT + '”', has(r.text, CAT_ERR_SORT), true);
    r = await admin.post('/admin/categories/7/edit', { name: '其他', sortOrder: '-1' });
    ctx.check('T-F13-11', '排序号 -1：提示“' + CAT_ERR_SORT + '”', has(r.text, CAT_ERR_SORT), true);
    r = await admin.post('/admin/categories/7/edit', { name: '其他', sortOrder: '2.5' });
    ctx.check('T-F13-11', '排序号 2.5：提示“' + CAT_ERR_SORT + '”', has(r.text, CAT_ERR_SORT), true);
    ctx.check('T-F13-11', '数据库中分类 7 不变', await ctx.q('SELECT name, sort_order FROM categories WHERE id = 7'), '其他\t70');

    // T-F13-12 修改、停用、删除不存在的分类显示 404
    ctx.check('T-F13-12', '修改分类 9999 返回 404', (await admin.post('/admin/categories/9999/edit', { name: '不存在', sortOrder: '1' })).status, 404);
    ctx.check('T-F13-12', '停用分类 9999 返回 404', (await admin.post('/admin/categories/9999/toggle')).status, 404);
    ctx.check('T-F13-12', '删除分类 9999 返回 404', (await admin.post('/admin/categories/9999/delete')).status, 404);
    ctx.check('T-F13-12', '分类 id 为 abc 返回 404', (await admin.post('/admin/categories/abc/toggle')).status, 404);
    ctx.check('T-F13-12', '数据库中没有“不存在”分类', await ctx.q('SELECT COUNT(*) FROM categories WHERE name = ?', ['不存在']), '0');

    // T-F13-13 停用分类后首页导航和发布页不显示，已有商品照常显示和被搜索到
    r = await admin.post('/admin/categories/2/toggle');
    ctx.check('T-F13-13', '停用“数码电子”跳回分类管理页', r.line, '302 /admin/categories');
    ctx.check('T-F13-13', '数据库 is_enabled 变为 0', await ctx.q('SELECT is_enabled FROM categories WHERE id = 2'), '0');
    page = (await admin.get('/admin/categories')).text;
    ctx.check('T-F13-13', '页面提示“分类状态已切换”，该行显示停用、按钮为“启用”', has(page, '分类状态已切换') && /<td>停用<\/td>[\s\S]*>启用<\/button>/.test(catRow(page, '数码电子')), true);
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F13-13', '首页导航不再显示“数码电子”', has(page, chip('数码电子')), false);
    ctx.check('T-F13-13', '首页仍显示 11 件商品（含罗技鼠标、iPad）', ctx.cardCount(page) + ' ' + has(page, '罗技 M330') + ' ' + has(page, 'iPad'), '11 true true');
    ctx.check('T-F13-13', '发布页下拉框不再有“数码电子”', has((await A.get('/items/publish')).text, option('数码电子')), false);
    page = ctx.body((await guest.get('/?q=' + encodeURIComponent('罗技'))).text);
    ctx.check('T-F13-13', '搜索“罗技”仍能搜到 1 件', ctx.cardCount(page), 1);
    ctx.check('T-F13-13', '商品 4 详情页照常显示分类“数码电子”', has((await B.get('/items/4')).text, '<dd>数码电子</dd>'), true);

    // T-F13-14 不能用停用的分类发布商品
    before = await ctx.q('SELECT COUNT(*) FROM items');
    r = await A.post('/items', itemForm(2, '停用分类测试商品'));
    ctx.check('T-F13-14', '停留在发布页（200）并提示“请选择有效的分类”', r.status + ' ' + has(r.text, '请选择有效的分类'), '200 true');
    ctx.check('T-F13-14', '已填标题保留', has(r.text, '停用分类测试商品'), true);
    ctx.check('T-F13-14', 'items 表行数不变', await ctx.q('SELECT COUNT(*) FROM items'), before);

    // T-F13-15 重新启用分类后恢复显示
    r = await admin.post('/admin/categories/2/toggle');
    ctx.check('T-F13-15', '启用“数码电子”跳回分类管理页', r.line, '302 /admin/categories');
    ctx.check('T-F13-15', '数据库 is_enabled 变为 1', await ctx.q('SELECT is_enabled FROM categories WHERE id = 2'), '1');
    await admin.get('/admin/categories');
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F13-15', '首页导航恢复“数码电子”，位于电子票务与生活用品之间', inOrder(page, [chip('电子票务'), chip('数码电子'), chip('生活用品')]), true);
    ctx.check('T-F13-15', '发布页下拉框恢复“数码电子”', has((await A.get('/items/publish')).text, option('数码电子')), true);

    // T-F13-16 删除下面有商品的分类被拒绝，提示只能停用
    r = await admin.post('/admin/categories/1/delete');
    ctx.check('T-F13-16', '跳回分类管理页', r.line, '302 /admin/categories');
    ctx.check('T-F13-16', '页面提示“该分类下还有商品，只能停用”', has((await admin.get('/admin/categories')).text, '该分类下还有商品，只能停用'), true);
    ctx.check('T-F13-16', '分类 1 仍存在，其下 3 件商品不变', (await ctx.q('SELECT COUNT(*) FROM categories WHERE id = 1')) + '/' + (await ctx.q('SELECT COUNT(*) FROM items WHERE category_id = 1')), '1/3');

    // T-F13-17 删除没有商品的分类成功
    r = await admin.post('/admin/categories/8/delete');
    ctx.check('T-F13-17', '删除空分类“票券卡券”跳回分类管理页', r.line, '302 /admin/categories');
    page = (await admin.get('/admin/categories')).text;
    ctx.check('T-F13-17', '页面提示“分类已删除”，列表中不再有“票券卡券”', has(page, '分类已删除') + ' ' + has(page, 'value="票券卡券"'), 'true false');
    ctx.check('T-F13-17', '数据库中分类 8 已删除', await ctx.q('SELECT COUNT(*) FROM categories WHERE id = 8'), '0');
    id = await ctx.q('SELECT id FROM categories WHERE name = ?', ['电子票务']);
    r = await admin.post('/admin/categories/' + id + '/delete');
    ctx.check('T-F13-17', '删除刚新增的空分类“电子票务”成功', r.line, '302 /admin/categories');
    await admin.get('/admin/categories');
    ctx.check('T-F13-17', '数据库中“电子票务”已删除', await ctx.q('SELECT COUNT(*) FROM categories WHERE name = ?', ['电子票务']), '0');
    ctx.check('T-F13-17', '首页导航不再有“电子票务”', has(ctx.body((await guest.get('/')).text), chip('电子票务')), false);

    // T-F13-18 普通用户访问和操作分类管理返回 403，数据不变
    before = await catCount();
    r = await A.get('/admin');
    ctx.check('T-F13-18', '普通用户访问 /admin 返回 403', r.status, 403);
    r = await A.get('/admin/categories');
    ctx.check('T-F13-18', '普通用户访问分类管理页 403，提示“' + NO_AUTH + '”', r.status + ' ' + has(r.text, NO_AUTH), '403 true');
    ctx.check('T-F13-18', '普通用户新增分类 403', (await A.post('/admin/categories', { name: '越权分类', sortOrder: '1' })).status, 403);
    ctx.check('T-F13-18', '普通用户修改分类 403', (await B.post('/admin/categories/1/edit', { name: '越权改名', sortOrder: '1' })).status, 403);
    ctx.check('T-F13-18', '普通用户停用分类 403', (await W.post('/admin/categories/1/toggle')).status, 403);
    ctx.check('T-F13-18', '普通用户删除分类 403', (await A.post('/admin/categories/' + (await ctx.q('SELECT id FROM categories WHERE name = ?', ['书'])) + '/delete')).status, 403);
    ctx.check('T-F13-18', '分类数不变、分类 1 仍为 教材书籍 / 启用', (await catCount()) + '/' + (await ctx.q('SELECT name, is_enabled FROM categories WHERE id = 1')), before + '/教材书籍\t1');

    // T-F13-19 游客访问和操作分类管理先跳到登录页
    r = await guest.get('/admin/categories');
    ctx.check('T-F13-19', '游客访问分类管理页跳登录，带 next', r.line, '302 /login?next=%2Fadmin%2Fcategories');
    ctx.check('T-F13-19', '游客访问 /admin 跳登录', (await guest.get('/admin')).line, '302 /login?next=%2Fadmin');
    ctx.check('T-F13-19', '游客提交新增分类跳登录', (await guest.post('/admin/categories', { name: '游客分类', sortOrder: '1' })).line, /^302 \/login/);
    ctx.check('T-F13-19', '游客停用分类跳登录', (await guest.post('/admin/categories/1/toggle')).line, /^302 \/login/);
    ctx.check('T-F13-19', '数据不变：没有“游客分类”，分类 1 仍启用', (await ctx.q('SELECT COUNT(*) FROM categories WHERE name = ?', ['游客分类'])) + '/' + (await ctx.q('SELECT is_enabled FROM categories WHERE id = 1')), '0/1');

    // T-R04-01 分类名称含单引号时，删除确认框不受影响（审查 R-04）
    r = await admin.post('/admin/categories', { name: "a'b<i>", sortOrder: '90' });
    ctx.check('T-R04-01', "名称 a'b<i> 新增成功", r.line, '302 /admin/categories');
    page = (await admin.get('/admin/categories')).text;
    var confirms = page.match(/onsubmit="[^"]*"/g) || [];
    ctx.check('T-R04-01', '每个删除确认框都是固定文字，不含分类名', confirms.length > 0 && confirms.every(function (s) {
      return s === 'onsubmit="return confirm(\'确定删除这个分类吗？\');"';
    }), true);
    ctx.check('T-R04-01', '分类名在输入框中被转义显示', has(page, 'value="a&#39;b&lt;i&gt;"'), true);
    ctx.check('T-R04-01', '页面中没有未转义的 <i> 标签', has(page, "a'b<i>"), false);
    id = await ctx.q('SELECT id FROM categories WHERE name = ?', ["a'b<i>"]);
    ctx.check('T-R04-01', '可以正常删除该分类', (await admin.post('/admin/categories/' + id + '/delete')).line, '302 /admin/categories');
    await admin.get('/admin/categories');

    // =====================================================================
    // F14 用户管理
    // =====================================================================

    // T-F14-01 用户列表显示全部普通用户，不含管理员，注册时间新的在前
    r = await admin.get('/admin/users');
    body = ctx.body(r.text);
    ctx.check('T-F14-01', '用户管理页 200', r.status, 200);
    ctx.check('T-F14-01', '按注册时间倒序：zhaoliu → wangwu → lisi → zhangsan', inOrder(body, ['<td>zhaoliu</td>', '<td>wangwu</td>', '<td>lisi</td>', '<td>zhangsan</td>']), true);
    ctx.check('T-F14-01', '列表不含管理员 admin / 平台管理员', has(body, '<td>admin</td>') || has(body, '平台管理员'), false);
    ctx.check('T-F14-01', 'zhaoliu 行：学号、姓名、用户名、昵称、注册时间、商品数 1、已封禁', body, /<td>2023001004<\/td>\s*<td>赵六<\/td>\s*<td>zhaoliu<\/td>\s*<td>六六<\/td>\s*<td>\d{4}-\d{2}-\d{2} \d{2}:\d{2}<\/td>\s*<td>1<\/td>\s*<td>已封禁<\/td>/);
    ctx.check('T-F14-01', 'lisi 行：学号 2023001002、李四、李同学、商品数 5、正常', body, /<td>2023001002<\/td>\s*<td>李四<\/td>\s*<td>lisi<\/td>\s*<td>李同学<\/td>\s*<td>[^<]+<\/td>\s*<td>5<\/td>\s*<td>正常<\/td>/);
    ctx.check('T-F14-01', '共 4 个“详情”链接', (body.match(/href="\/admin\/users\/\d+">详情</g) || []).length, 4);

    // T-F14-02 按学号搜索用户
    body = ctx.body((await admin.get('/admin/users?q=2023001002')).text);
    ctx.check('T-F14-02', '搜索学号 2023001002 只显示 lisi', has(body, '<td>lisi</td>') + ' ' + has(body, '<td>zhangsan</td>') + ' ' + has(body, '<td>wangwu</td>'), 'true false false');
    ctx.check('T-F14-02', '搜索框保留关键字', has(body, 'value="2023001002"'), true);

    // T-F14-03 按用户名搜索用户
    body = ctx.body((await admin.get('/admin/users?q=wang')).text);
    ctx.check('T-F14-03', '搜索“wang”只显示 wangwu', has(body, '<td>wangwu</td>') + ' ' + has(body, '<td>lisi</td>') + ' ' + has(body, '<td>zhangsan</td>'), 'true false false');

    // T-F14-04 按昵称搜索用户
    body = ctx.body((await admin.get('/admin/users?q=' + encodeURIComponent('同学'))).text);
    ctx.check('T-F14-04', '搜索昵称“同学”只显示 李同学', has(body, '<td>李同学</td>') + ' ' + has(body, '<td>小张学长</td>'), 'true false');
    body = ctx.body((await admin.get('/admin/users?q=' + encodeURIComponent('小张'))).text);
    ctx.check('T-F14-04', '搜索昵称“小张”只显示 zhangsan', has(body, '<td>zhangsan</td>') + ' ' + has(body, '<td>lisi</td>'), 'true false');

    // T-F14-05 搜索无结果时提示“没有找到相关用户”
    body = ctx.body((await admin.get('/admin/users?q=zzzz')).text);
    ctx.check('T-F14-05', '搜索 zzzz 提示“没有找到相关用户”，不显示表格', has(body, '没有找到相关用户') + ' ' + has(body, '<table'), 'true false');
    body = ctx.body((await admin.get('/admin/users?q=admin')).text);
    ctx.check('T-F14-05', '搜索 admin 也搜不到管理员', has(body, '没有找到相关用户'), true);
    body = ctx.body((await admin.get('/admin/users?q=' + encodeURIComponent('%'))).text);
    ctx.check('T-F14-05', '搜索“%”不当通配符，提示没有找到（审查 R-05）', has(body, '没有找到相关用户'), true);
    body = ctx.body((await admin.get('/admin/users?q=' + encodeURIComponent("' OR 1=1 -- "))).text);
    ctx.check('T-F14-05', '搜索含单引号的内容不报错，提示没有找到', has(body, '没有找到相关用户'), true);

    // T-F14-06 用户详情显示该用户全部状态的商品和操作入口
    r = await admin.get('/admin/users/4');
    body = ctx.body(r.text);
    ctx.check('T-F14-06', '用户详情页 200，显示 五五开（wangwu）', r.status + ' ' + has(body, '五五开（wangwu）'), '200 true');
    ctx.check('T-F14-06', '显示学号 2023001003、姓名 王五、状态正常', /<dd>2023001003<\/dd>[\s\S]*<dd>王五<\/dd>[\s\S]*正常/.test(body), true);
    ctx.check('T-F14-06', '显示“发布的商品（5）”', has(body, '发布的商品（5）'), true);
    ctx.check('T-F14-06', '含已售出、已下架、违规下架的商品', has(body, '大学物理实验报告册') && has(body, '二手机械键盘 青轴') && has(body, '防晒喷雾 用过一次'), true);
    ctx.check('T-F14-06', '四种状态文字都出现', has(body, '>在售<') && has(body, '>已售出<') && has(body, '>已下架<') && has(body, '>违规下架<'), true);
    ctx.check('T-F14-06', '违规下架商品显示原因', has(body, '商品描述与实物不符，多名同学反馈'), true);
    ctx.check('T-F14-06', '在售/已下架商品（8、11、6）有“违规下架”表单，违规下架商品 14 有“恢复”，已售出商品 3 无操作',
      has(body, '/admin/items/8/takedown') && has(body, '/admin/items/11/takedown') && has(body, '/admin/items/6/takedown') &&
      has(body, '/admin/items/14/restore') && !has(body, '/admin/items/3/'), true);
    ctx.check('T-F14-06', '有封禁表单', has(body, 'action="/admin/users/4/ban"'), true);

    // T-F14-07 已封禁用户的详情显示封禁状态和解封入口
    body = ctx.body((await admin.get('/admin/users/5')).text);
    ctx.check('T-F14-07', '显示“已封禁”和原因', has(body, '已封禁') && has(body, '原因：发布违规商品，多次提醒仍未整改'), true);
    ctx.check('T-F14-07', '有“解封”按钮，没有封禁表单', has(body, 'action="/admin/users/5/unban"') + ' ' + has(body, 'action="/admin/users/5/ban"'), 'true false');
    ctx.check('T-F14-07', '显示其在售商品“各类视频会员账号低价出”', has(body, '各类视频会员账号低价出'), true);

    // T-F14-08 查看管理员或不存在的用户详情显示 404
    ctx.check('T-F14-08', '管理员 id=1 详情 404', (await admin.get('/admin/users/1')).status, 404);
    ctx.check('T-F14-08', '不存在的 id=9999 详情 404', (await admin.get('/admin/users/9999')).status, 404);
    r = await admin.get('/admin/users/abc');
    ctx.check('T-F14-08', 'id=abc 详情 404，显示“页面不存在”', r.status + ' ' + has(r.text, '页面不存在'), '404 true');

    // T-F14-09 普通用户访问用户管理 403，游客跳登录
    r = await A.get('/admin/users');
    ctx.check('T-F14-09', '普通用户访问用户列表 403', r.status + ' ' + has(r.text, NO_AUTH), '403 true');
    ctx.check('T-F14-09', '普通用户访问用户详情 403', (await B.get('/admin/users/2')).status, 403);
    ctx.check('T-F14-09', '游客访问用户列表跳登录', (await guest.get('/admin/users?q=lisi')).line, '302 /login?next=%2Fadmin%2Fusers%3Fq%3Dlisi');
    ctx.check('T-F14-09', '游客访问用户详情跳登录', (await guest.get('/admin/users/2')).line, '302 /login?next=%2Fadmin%2Fusers%2F2');

    // T-F14-10 后台不能修改用户的学号、姓名、用户名和密码
    before = await ctx.q('SELECT student_no, username, password_hash, nickname FROM users WHERE id = 2');
    body = ctx.body((await admin.get('/admin/users/2')).text);
    ctx.check('T-F14-10', '用户详情页没有学号/用户名/密码/昵称输入框', /name="(studentNo|realName|username|password|nickname)"/.test(body), false);
    ctx.check('T-F14-10', 'POST /admin/users/2/edit 不存在（404）', (await admin.post('/admin/users/2/edit', { username: 'hacked', password: '000000', studentNo: '2023001009' })).status, 404);
    ctx.check('T-F14-10', 'users 表中 id=2 不变', await ctx.q('SELECT student_no, username, password_hash, nickname FROM users WHERE id = 2'), before);

    // =====================================================================
    // F15 违规下架
    // =====================================================================

    // T-F15-01 管理员在商品详情页看到违规下架/恢复入口，普通用户看不到
    page = (await admin.get('/items/1')).text;
    ctx.check('T-F15-01', '管理员看在售商品 1：有违规下架表单，back 为 /items/1', has(page, 'action="/admin/items/1/takedown"') && has(page, 'name="back" value="/items/1"'), true);
    page = (await admin.get('/items/6')).text;
    ctx.check('T-F15-01', '管理员看已下架商品 6：有违规下架表单', has(page, 'action="/admin/items/6/takedown"'), true);
    page = (await admin.get('/items/14')).text;
    ctx.check('T-F15-01', '管理员看违规下架商品 14：显示原因，有“恢复商品”', has(page, '商品描述与实物不符，多名同学反馈') && has(page, 'action="/admin/items/14/restore"'), true);
    page = (await admin.get('/items/3')).text;
    ctx.check('T-F15-01', '管理员看已售出商品 3：没有下架或恢复入口', has(page, '/admin/items/3/'), false);
    ctx.check('T-F15-01', '普通用户看商品 1：没有违规下架入口', has((await B.get('/items/1')).text, '/admin/items/'), false);

    // T-F15-02 管理员把在售商品设为违规下架，并写操作记录
    before = await logCount();
    r = await admin.post('/admin/items/1/takedown', { reason: '涉嫌倒卖盗版教材', back: '/items/1' });
    ctx.check('T-F15-02', '跳回来源页 /items/1', r.line, '302 /items/1');
    ctx.check('T-F15-02', 'items 表商品 1 状态 4、原因已保存', await itemStatus(1), '4\t涉嫌倒卖盗版教材');
    page = (await admin.get('/items/1')).text;
    ctx.check('T-F15-02', '页面提示“已违规下架“高等数学 同济第七版 上下册””', has(page, '已违规下架“高等数学 同济第七版 上下册”'), true);
    ctx.check('T-F15-02', '详情页显示“违规下架：涉嫌倒卖盗版教材”，入口变为“恢复商品”', /违规下架\s*：涉嫌倒卖盗版教材/.test(page) && has(page, 'action="/admin/items/1/restore"'), true);
    ctx.check('T-F15-02', 'admin_logs 多一条', await logCount(), String(Number(before) + 1));
    ctx.check('T-F15-02', '记录为 admin / takedown / item / 1 / 原因', await ctx.q('SELECT admin_id, action, target_type, target_id, reason FROM admin_logs ORDER BY id DESC LIMIT 1'), '1\ttakedown\titem\t1\t涉嫌倒卖盗版教材');

    // T-F15-03 违规下架后首页、分类、搜索和个人主页都看不到
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F15-03', '首页 10 件，没有“高等数学”', ctx.cardCount(page) + ' ' + has(page, '高等数学'), '10 false');
    page = ctx.body((await guest.get('/?category=1')).text);
    ctx.check('T-F15-03', '分类“教材书籍”下只剩黄皮书 1 件', ctx.cardCount(page) + ' ' + has(page, '高等数学'), '1 false');
    page = ctx.body((await B.get('/?q=' + encodeURIComponent('高等数学'))).text);
    ctx.check('T-F15-03', '搜索“高等数学”提示“没有找到相关闲置”', has(page, '没有找到相关闲置'), true);
    page = ctx.body((await guest.get('/users/2')).text);
    ctx.check('T-F15-03', '小张学长个人主页不显示该商品', has(page, '高等数学'), false);

    // T-F15-04 其他人打开违规下架商品的详情页显示“宝贝已下架”
    page = (await guest.get('/items/1')).text;
    ctx.check('T-F15-04', '游客看到“宝贝已下架”，看不到描述', has(page, '宝贝已下架') + ' ' + has(page, '大一用过的高数教材'), 'true false');
    page = (await B.get('/items/1')).text;
    ctx.check('T-F15-04', '其他登录用户看到“宝贝已下架”', has(page, '宝贝已下架') + ' ' + has(page, '大一用过的高数教材'), 'true false');

    // T-F15-05 发布人在详情页和我的发布中看到违规下架和原因，没有编辑和上架入口
    page = (await A.get('/items/1')).text;
    ctx.check('T-F15-05', '发布人打开详情页看到“违规下架：涉嫌倒卖盗版教材”', /违规下架\s*：涉嫌倒卖盗版教材/.test(page), true);
    ctx.check('T-F15-05', '详情页没有“编辑”链接', has(page, 'href="/items/1/edit"'), false);
    page = (await A.get('/items/my')).text;
    ctx.check('T-F15-05', '我的发布显示“违规下架”和“下架原因：涉嫌倒卖盗版教材”', has(page, '>违规下架<') && has(page, '下架原因：涉嫌倒卖盗版教材'), true);
    ctx.check('T-F15-05', '我的发布中商品 1 没有编辑、上架、下架、售出按钮', has(page, 'href="/items/1/edit"') || has(page, 'action="/items/1/status"'), false);

    // T-F15-06 发布人不能编辑或重新上架违规下架的商品
    r = await A.get('/items/1/edit');
    ctx.check('T-F15-06', '打开编辑页跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F15-06', '提示“违规下架”的商品不能编辑', has((await A.get('/items/my')).text, '“违规下架”的商品不能编辑'), true);
    r = await A.post('/items/1/edit', itemForm(1, '改过的高数教材'));
    ctx.check('T-F15-06', '直接提交编辑跳回我的发布', r.line, '302 /items/my');
    await A.get('/items/my');
    ctx.check('T-F15-06', '标题没有被修改', await ctx.q('SELECT title FROM items WHERE id = 1'), '高等数学 同济第七版 上下册');
    r = await A.post('/items/1/status', { action: 'on' });
    ctx.check('T-F15-06', '重新上架跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F15-06', '提示“违规下架”的商品不能执行这个操作', has((await A.get('/items/my')).text, '“违规下架”的商品不能执行这个操作'), true);
    await A.post('/items/1/status', { action: 'sold' });
    await A.get('/items/my');
    await A.post('/items/1/status', { action: 'off' });
    await A.get('/items/my');
    ctx.check('T-F15-06', '执行 on / sold / off 后状态仍为 4，原因不变', await itemStatus(1), '4\t涉嫌倒卖盗版教材');

    // T-F15-07 违规下架后已有的想要、留言和私信保留
    ctx.check('T-F15-07', 'favorites 中商品 1 仍有 2 条', await ctx.q('SELECT COUNT(*) FROM favorites WHERE item_id = 1'), '2');
    ctx.check('T-F15-07', 'messages 中商品 1 仍有 2 条留言', await ctx.q('SELECT COUNT(*) FROM messages WHERE item_id = 1'), '2');
    r = await B.get('/chats/1');
    ctx.check('T-F15-07', '买家仍能打开对话 1，看到历史私信', r.status + ' ' + has(r.text, '高数书周五下午可以在图书馆门口交易吗'), '200 true');
    ctx.check('T-F15-07', '发布人在详情页仍看到留言', has((await A.get('/items/1')).text, '还在吗？可以便宜点吗？'), true);

    // T-F15-08 违规商品列表显示商品、原因、时间和操作人
    r = await admin.get('/admin/items');
    body = ctx.body(r.text);
    ctx.check('T-F15-08', '违规商品页 200', r.status, 200);
    ctx.check('T-F15-08', '高等数学一行：发布人、原因、时间、操作人 admin', body, /高等数学 同济第七版 上下册<\/a><\/td>\s*<td><a href="\/admin\/users\/2">小张学长<\/a><\/td>\s*<td>涉嫌倒卖盗版教材<\/td>\s*<td>\d{4}-\d{2}-\d{2} \d{2}:\d{2}<\/td>\s*<td>admin<\/td>/);
    ctx.check('T-F15-08', '预置的防晒喷雾一行：五五开、原因、操作人 admin', body, /防晒喷雾 用过一次<\/a><\/td>\s*<td><a href="\/admin\/users\/4">五五开<\/a><\/td>\s*<td>商品描述与实物不符，多名同学反馈<\/td>\s*<td>\d{4}-\d{2}-\d{2} \d{2}:\d{2}<\/td>\s*<td>admin<\/td>/);
    ctx.check('T-F15-08', '最新下架的排在前面', inOrder(body, ['高等数学 同济第七版', '防晒喷雾 用过一次']), true);

    // T-F15-09 恢复违规下架商品，变回已下架，由发布人重新上架
    before = await logCount();
    r = await admin.post('/admin/items/1/restore', { back: '/admin/items' });
    ctx.check('T-F15-09', '跳回来源页 /admin/items', r.line, '302 /admin/items');
    ctx.check('T-F15-09', '商品 1 状态 3（已下架），原因清空', await itemStatus(1), '3\t');
    body = ctx.body((await admin.get('/admin/items')).text);
    ctx.check('T-F15-09', '页面提示已恢复，列表中不再有高等数学', has(body, '已恢复“高等数学 同济第七版 上下册”，状态变为已下架') + ' ' + has(body, '<td>涉嫌倒卖盗版教材</td>'), 'true false');
    ctx.check('T-F15-09', '写入 restore 记录', await ctx.q('SELECT admin_id, action, target_type, target_id, reason FROM admin_logs ORDER BY id DESC LIMIT 1'), '1\trestore\titem\t1\t');
    ctx.check('T-F15-09', 'admin_logs 多一条', await logCount(), String(Number(before) + 1));
    page = (await A.get('/items/my')).text;
    ctx.check('T-F15-09', '我的发布中显示“已下架”，有编辑和“重新上架”', has(page, 'href="/items/1/edit"') && /action="\/items\/1\/status"[\s\S]*?value="on"/.test(page), true);
    r = await A.post('/items/1/status', { action: 'on' });
    ctx.check('T-F15-09', '发布人重新上架成功', r.line + ' ' + (await ctx.q('SELECT status FROM items WHERE id = 1')), '302 /items/my 1');
    await A.get('/items/my');
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F15-09', '首页恢复 11 件，含高等数学', ctx.cardCount(page) + ' ' + has(page, '高等数学'), '11 true');

    // T-F15-10 管理员把“已下架”商品设为违规下架（从用户详情页操作）
    r = await admin.post('/admin/items/6/takedown', { reason: '商品描述含不实内容', back: '/admin/users/4' });
    ctx.check('T-F15-10', '跳回用户详情页', r.line, '302 /admin/users/4');
    ctx.check('T-F15-10', '商品 6 状态 3 → 4，原因已保存', await itemStatus(6), '4\t商品描述含不实内容');
    body = ctx.body((await admin.get('/admin/users/4')).text);
    ctx.check('T-F15-10', '页面提示已违规下架，商品 6 显示原因并出现恢复按钮', has(body, '已违规下架“二手机械键盘 青轴”') && has(body, '商品描述含不实内容') && has(body, '/admin/items/6/restore'), true);

    // T-F15-11 下架原因 2 字和 100 字可以通过
    r = await admin.post('/admin/items/7/takedown', { reason: '违规', back: '/admin/items' });
    ctx.check('T-F15-11', '原因 2 字：成功', r.line, '302 /admin/items');
    ctx.check('T-F15-11', '商品 7 状态 4、原因“违规”', await itemStatus(7), '4\t违规');
    await admin.get('/admin/items');
    r = await admin.post('/admin/items/13/takedown', { reason: repeat('违', 100), back: '/admin/items' });
    ctx.check('T-F15-11', '原因 100 字：成功', r.line, '302 /admin/items');
    ctx.check('T-F15-11', '商品 13 状态 4，原因长度 100', await ctx.q('SELECT status, CHAR_LENGTH(takedown_reason) FROM items WHERE id = 13'), '4\t100');
    await admin.get('/admin/items');
    // 恢复并由发布人重新上架，保持首页 11 件
    await admin.post('/admin/items/7/restore', { back: '/admin/items' });
    await admin.get('/admin/items');
    await admin.post('/admin/items/13/restore', { back: '/admin/items' });
    await admin.get('/admin/items');
    await A.post('/items/7/status', { action: 'on' });
    await A.get('/items/my');
    await A.post('/items/13/status', { action: 'on' });
    await A.get('/items/my');
    ctx.check('T-F15-11', '恢复并重新上架后商品 7、13 均为在售', await ctx.q('SELECT GROUP_CONCAT(status ORDER BY id) FROM items WHERE id IN (7, 13)'), '1,1');

    // T-F15-12 下架原因为空、1 字、101 字、只有空格时被拒绝，商品状态不变
    before = await logCount();
    var badReasons = [['空', ''], ['1 字', 'x'], ['101 字', repeat('违', 101)], ['只有空格', '     ']];
    for (i = 0; i < badReasons.length; i++) {
      r = await admin.post('/admin/items/16/takedown', { reason: badReasons[i][1], back: '/items/16' });
      ctx.check('T-F15-12', '原因' + badReasons[i][0] + '：跳回 /items/16', r.line, '302 /items/16');
      ctx.check('T-F15-12', '原因' + badReasons[i][0] + '：提示“' + REASON_ERR_ITEM + '”', has((await admin.get('/items/16')).text, REASON_ERR_ITEM), true);
    }
    ctx.check('T-F15-12', '商品 16 仍为在售，没有原因', await itemStatus(16), '1\t');
    ctx.check('T-F15-12', 'admin_logs 没有增加', await logCount(), before);

    // T-F15-13 已售出的商品不能违规下架
    r = await admin.post('/admin/items/3/takedown', { reason: '测试已售出商品', back: '/admin/users/4' });
    ctx.check('T-F15-13', '跳回来源页', r.line, '302 /admin/users/4');
    ctx.check('T-F15-13', '提示“已售出”的商品不能违规下架', has((await admin.get('/admin/users/4')).text, '“已售出”的商品不能违规下架'), true);
    ctx.check('T-F15-13', '商品 3 仍为已售出', await itemStatus(3), '2\t');
    ctx.check('T-F15-13', 'admin_logs 没有增加', await logCount(), before);

    // T-F15-14 已经是违规下架的商品不能重复下架
    r = await admin.post('/admin/items/14/takedown', { reason: '重复下架测试', back: '/admin/items' });
    ctx.check('T-F15-14', '跳回来源页', r.line, '302 /admin/items');
    ctx.check('T-F15-14', '提示“违规下架”的商品不能违规下架', has((await admin.get('/admin/items')).text, '“违规下架”的商品不能违规下架'), true);
    ctx.check('T-F15-14', '商品 14 原因保持不变', await itemStatus(14), '4\t商品描述与实物不符，多名同学反馈');
    ctx.check('T-F15-14', 'admin_logs 没有增加', await logCount(), before);

    // T-F15-15 恢复不是违规下架的商品被拒绝
    r = await admin.post('/admin/items/16/restore', { back: '/items/16' });
    ctx.check('T-F15-15', '跳回来源页', r.line, '302 /items/16');
    ctx.check('T-F15-15', '提示“该商品不是违规下架状态”', has((await admin.get('/items/16')).text, '该商品不是违规下架状态'), true);
    ctx.check('T-F15-15', '商品 16 仍为在售', await itemStatus(16), '1\t');
    ctx.check('T-F15-15', 'admin_logs 没有增加', await logCount(), before);

    // T-F15-16 下架或恢复不存在的商品显示 404
    ctx.check('T-F15-16', '下架商品 9999 返回 404', (await admin.post('/admin/items/9999/takedown', { reason: '不存在的商品', back: '/' })).status, 404);
    ctx.check('T-F15-16', '恢复商品 9999 返回 404', (await admin.post('/admin/items/9999/restore', { back: '/' })).status, 404);
    ctx.check('T-F15-16', '商品 id 为 abc 返回 404', (await admin.post('/admin/items/abc/takedown', { reason: '不存在的商品' })).status, 404);
    ctx.check('T-F15-16', 'admin_logs 没有增加', await logCount(), before);

    // T-F15-17 back 参数只允许站内地址，不能跳到外站
    ctx.check('T-F15-17', 'back=https://evil.com 跳到 /', (await admin.post('/admin/items/16/takedown', { reason: 'x', back: 'https://evil.com' })).line, '302 /');
    ctx.check('T-F15-17', 'back=//evil.com 跳到 /', (await admin.post('/admin/items/16/takedown', { reason: 'x', back: '//evil.com' })).line, '302 /');
    ctx.check('T-F15-17', 'back=/\\evil.com 跳到 /', (await admin.post('/admin/items/16/takedown', { reason: 'x', back: '/\\evil.com' })).line, '302 /');
    ctx.check('T-F15-17', '没有 back 时跳到 /', (await admin.post('/admin/items/16/takedown', { reason: 'x' })).line, '302 /');
    ctx.check('T-F15-17', 'back=/admin/items 站内地址正常跳回', (await admin.post('/admin/items/16/takedown', { reason: 'x', back: '/admin/items' })).line, '302 /admin/items');
    await admin.get('/admin/items');
    ctx.check('T-F15-17', '商品 16 仍为在售', await itemStatus(16), '1\t');

    // T-F15-18 普通用户和游客不能违规下架或恢复，商品状态不变
    r = await B.post('/admin/items/16/takedown', { reason: '恶意下架别人的商品', back: '/' });
    ctx.check('T-F15-18', '普通用户违规下架 403', r.status + ' ' + has(r.text, NO_AUTH), '403 true');
    ctx.check('T-F15-18', '普通用户恢复商品 14 返回 403', (await A.post('/admin/items/14/restore', { back: '/' })).status, 403);
    ctx.check('T-F15-18', '发布人自己恢复商品 14 也返回 403', (await W.post('/admin/items/14/restore', { back: '/' })).status, 403);
    ctx.check('T-F15-18', '普通用户访问违规商品列表 403', (await B.get('/admin/items')).status, 403);
    ctx.check('T-F15-18', '游客违规下架跳登录', (await guest.post('/admin/items/16/takedown', { reason: '游客下架测试', back: '/' })).line, /^302 \/login/);
    ctx.check('T-F15-18', '游客访问违规商品列表跳登录', (await guest.get('/admin/items')).line, '302 /login?next=%2Fadmin%2Fitems');
    ctx.check('T-F15-18', '商品 16 仍为在售、商品 14 仍为违规下架', (await ctx.q('SELECT status FROM items WHERE id = 16')) + '/' + (await ctx.q('SELECT status FROM items WHERE id = 14')), '1/4');
    ctx.check('T-F15-18', 'admin_logs 没有增加', await logCount(), before);

    // T-F15-19 没有违规商品时列表提示“目前没有违规下架的商品”
    await admin.post('/admin/items/14/restore', { back: '/admin/items' });
    await admin.get('/admin/items');
    await admin.post('/admin/items/6/restore', { back: '/admin/items' });
    body = ctx.body((await admin.get('/admin/items')).text);
    ctx.check('T-F15-19', '恢复商品 14、6 后列表为空并提示', has(body, '目前没有违规下架的商品') + ' ' + has(body, '<table'), 'true false');
    ctx.check('T-F15-19', '数据库中没有状态 4 的商品', await ctx.q('SELECT COUNT(*) FROM items WHERE status = 4'), '0');

    // =====================================================================
    // F16 封禁用户、NF11 封禁即时生效
    // =====================================================================

    // 另开一个 wangwu 的登录会话，用来验证封禁后其他在线会话的写操作也被拦下（T-NF11-02）
    var W2 = ctx.newClient('wangwu-2');
    await W2.login('wangwu');

    // T-F16-01 管理员封禁用户，写入原因、时间和操作记录
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F16-01', '封禁前首页 11 件，含五五开的收纳箱、羽毛球拍', ctx.cardCount(page) + ' ' + has(page, '收纳箱') + ' ' + has(page, '羽毛球拍'), '11 true true');
    before = await logCount();
    r = await admin.post('/admin/users/4/ban', { reason: '多次发布虚假商品信息' });
    ctx.check('T-F16-01', '跳回用户详情页', r.line, '302 /admin/users/4');
    ctx.check('T-F16-01', 'users 表 id=4：status 0、原因已保存、封禁时间不为空', await ctx.q('SELECT status, ban_reason, banned_at IS NOT NULL FROM users WHERE id = 4'), '0\t多次发布虚假商品信息\t1');
    body = ctx.body((await admin.get('/admin/users/4')).text);
    ctx.check('T-F16-01', '页面提示“已封禁用户“五五开””', has(body, '已封禁用户“五五开”'), true);
    ctx.check('T-F16-01', '详情显示已封禁和原因，按钮变为“解封”', has(body, '原因：多次发布虚假商品信息') && has(body, 'action="/admin/users/4/unban"'), true);
    ctx.check('T-F16-01', '用户列表中 wangwu 显示“已封禁”', ctx.body((await admin.get('/admin/users?q=wangwu')).text), /<td>wangwu<\/td>[\s\S]*?<td>已封禁<\/td>/);
    ctx.check('T-F16-01', '写入 ban 记录', await ctx.q('SELECT admin_id, action, target_type, target_id, reason FROM admin_logs ORDER BY id DESC LIMIT 1'), '1\tban\tuser\t4\t多次发布虚假商品信息');
    ctx.check('T-F16-01', 'admin_logs 多一条', await logCount(), String(Number(before) + 1));
    ctx.check('T-F16-01', '五五开的商品状态不变（8、11 仍为在售）', await ctx.q('SELECT GROUP_CONCAT(status ORDER BY id) FROM items WHERE id IN (8, 11)'), '1,1');

    // T-NF11-01 在线的被封禁用户下一次请求就被踢下线，并看到封禁原因
    r = await W.get('/items/my');
    ctx.check('T-NF11-01', '封禁后 wangwu 访问我的发布被跳到登录页', r.line, '302 /login');
    page = (await W.get('/login')).text;
    ctx.check('T-NF11-01', '登录页显示“账号已被封禁，原因：多次发布虚假商品信息”', has(page, '账号已被封禁，原因：多次发布虚假商品信息'), true);
    ctx.check('T-NF11-01', '登录状态已清除：再访问我的发布跳登录并带 next', (await W.get('/items/my')).line, '302 /login?next=%2Fitems%2Fmy');
    ctx.check('T-NF11-01', '导航栏不再显示五五开', has((await W.get('/')).text, 'class="nav-user">五五开'), false);

    // T-NF11-02 被封禁用户的其他在线会话提交留言、想要、发布都被拦下，数据不变
    var msgBefore = await ctx.q('SELECT COUNT(*) FROM messages WHERE user_id = 4');
    var favBefore = await ctx.q('SELECT COUNT(*) FROM favorites WHERE user_id = 4');
    var itemBefore = await ctx.q('SELECT COUNT(*) FROM items WHERE user_id = 4');
    r = await W2.post('/items/2/messages', { content: '封禁后还能留言吗' });
    ctx.check('T-NF11-02', '另一会话提交留言被跳到登录页', r.line, /^302 \/login/);
    r = await W2.post('/items/2/favorite');
    ctx.check('T-NF11-02', '提交想要被跳到登录页', r.line, /^302 \/login/);
    r = await W2.post('/items', itemForm(1, '封禁后发布的商品'));
    ctx.check('T-NF11-02', '提交发布被跳到登录页', r.line, /^302 \/login/);
    r = await W2.post('/chats/2/messages', { content: '封禁后还能私信吗' });
    ctx.check('T-NF11-02', '发送私信被跳到登录页', r.line, /^302 \/login/);
    ctx.check('T-NF11-02', 'messages / favorites / items 中 wangwu 的记录数不变',
      (await ctx.q('SELECT COUNT(*) FROM messages WHERE user_id = 4')) + '/' + (await ctx.q('SELECT COUNT(*) FROM favorites WHERE user_id = 4')) + '/' + (await ctx.q('SELECT COUNT(*) FROM items WHERE user_id = 4')),
      msgBefore + '/' + favBefore + '/' + itemBefore);
    ctx.check('T-NF11-02', 'private_messages 中没有“封禁后还能私信吗”', await ctx.q('SELECT COUNT(*) FROM private_messages WHERE content = ?', ['封禁后还能私信吗']), '0');

    // T-F16-02 被封禁用户不能登录，看到封禁原因
    var W3 = ctx.newClient('wangwu-3');
    r = await W3.login('wangwu');
    ctx.check('T-F16-02', '正确密码登录被拒绝，停留在登录页（200）', r.status, 200);
    ctx.check('T-F16-02', '提示“账号已被封禁，原因：多次发布虚假商品信息”，保留用户名', has(r.text, '账号已被封禁，原因：多次发布虚假商品信息') && has(r.text, 'value="wangwu"'), true);
    ctx.check('T-F16-02', '没有登录成功：访问我的发布跳登录', (await W3.get('/items/my')).line, '302 /login?next=%2Fitems%2Fmy');
    r = await ctx.newClient('zhaoliu').login('zhaoliu');
    ctx.check('T-F16-02', '预置封禁用户 zhaoliu 登录看到原因“发布违规商品，多次提醒仍未整改”', has(r.text, '账号已被封禁，原因：发布违规商品，多次提醒仍未整改'), true);

    // T-F16-03 被封禁用户的商品从首页、分类和搜索结果中隐藏
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F16-03', '首页剩 9 件，没有收纳箱、羽毛球拍', ctx.cardCount(page) + ' ' + has(page, '收纳箱') + ' ' + has(page, '羽毛球拍'), '9 false false');
    page = ctx.body((await A.get('/?q=' + encodeURIComponent('羽毛球'))).text);
    ctx.check('T-F16-03', '搜索“羽毛球”提示“没有找到相关闲置”', has(page, '没有找到相关闲置'), true);
    page = ctx.body((await guest.get('/?category=5')).text);
    ctx.check('T-F16-03', '“运动户外”分类只剩瑜伽垫 1 件', ctx.cardCount(page) + ' ' + has(page, '瑜伽垫'), '1 true');

    // T-F16-04 被封禁用户的个人主页显示“该用户已被封禁”，商品详情对他人显示已下架
    page = ctx.body((await guest.get('/users/4')).text);
    ctx.check('T-F16-04', '游客打开五五开主页看到“该用户已被封禁”，没有商品', has(page, '该用户已被封禁') + ' ' + ctx.cardCount(page), 'true 0');
    ctx.check('T-F16-04', '其他用户打开商品 11 看到“宝贝已下架”', has((await B.get('/items/11')).text, '宝贝已下架'), true);
    page = (await admin.get('/items/11')).text;
    ctx.check('T-F16-04', '管理员打开商品 11 正常显示，并提示“卖家已被封禁”', has(page, '尤尼克斯羽毛球拍') && has(page, '卖家已被封禁'), true);

    // T-F16-05 被封禁用户已发出的留言和私信保留
    page = (await guest.get('/items/5')).text;
    ctx.check('T-F16-05', '商品 5 详情页仍显示五五开的留言', has(page, '有划痕吗？屏幕有没有坏点？') && has(page, '五五开'), true);
    r = await A.get('/chats/2');
    ctx.check('T-F16-05', '卖家仍能在对话 2 看到五五开的私信', r.status + ' ' + has(r.text, '鼠标还在吗？今晚能在食堂门口拿吗？'), '200 true');
    ctx.check('T-F16-05', '数据库中留言和私信都还在', (await ctx.q('SELECT COUNT(*) FROM messages WHERE user_id = 4')) + '/' + (await ctx.q('SELECT COUNT(*) FROM private_messages WHERE sender_id = 4')), '1/1');

    // T-F16-06 被封禁用户的学号仍被占用，不能重新注册
    before = await ctx.q('SELECT COUNT(*) FROM users');
    r = await ctx.newClient('reg').post('/register', { phone: '13940000001',
      studentNo: '2023001003', realName: '王五', username: 'wangwu_new', nickname: '新五五', password: 'Abc12345', password2: 'Abc12345'
    });
    ctx.check('T-F16-06', '停留在注册页并提示“该学号已注册”', r.status + ' ' + has(r.text, '该学号已注册'), '200 true');
    ctx.check('T-F16-06', 'users 表行数不变，没有 wangwu_new', (await ctx.q('SELECT COUNT(*) FROM users')) + '/' + (await ctx.q('SELECT COUNT(*) FROM users WHERE username = ?', ['wangwu_new'])), before + '/0');

    // T-F16-07 重复封禁已封禁的用户时提示，原因不被覆盖，不写记录
    before = await logCount();
    r = await admin.post('/admin/users/4/ban', { reason: '再次封禁测试' });
    ctx.check('T-F16-07', '跳回用户详情页', r.line, '302 /admin/users/4');
    ctx.check('T-F16-07', '提示“该用户已经是封禁状态”', has((await admin.get('/admin/users/4')).text, '该用户已经是封禁状态'), true);
    ctx.check('T-F16-07', '封禁原因仍为第一次的原因', await userStatus(4), '0\t多次发布虚假商品信息');
    ctx.check('T-F16-07', 'admin_logs 没有增加', await logCount(), before);

    // T-F16-08 解封后可以正常登录，商品恢复显示
    r = await admin.post('/admin/users/4/unban');
    ctx.check('T-F16-08', '跳回用户详情页', r.line, '302 /admin/users/4');
    ctx.check('T-F16-08', 'users 表 id=4：status 1，原因和封禁时间清空', await ctx.q('SELECT status, ban_reason, banned_at FROM users WHERE id = 4'), '1\t\t');
    body = ctx.body((await admin.get('/admin/users/4')).text);
    ctx.check('T-F16-08', '页面提示“已解封用户“五五开””，又出现封禁表单', has(body, '已解封用户“五五开”') && has(body, 'action="/admin/users/4/ban"'), true);
    ctx.check('T-F16-08', '写入 unban 记录，原因为空', await ctx.q('SELECT admin_id, action, target_type, target_id, reason FROM admin_logs ORDER BY id DESC LIMIT 1'), '1\tunban\tuser\t4\t');
    ctx.check('T-F16-08', 'admin_logs 多一条', await logCount(), String(Number(before) + 1));
    ctx.check('T-F16-08', 'wangwu 可以重新登录', (await W.login('wangwu')).line, '302 /');
    ctx.check('T-F16-08', '登录后能打开我的发布', (await W.get('/items/my')).status, 200);
    page = ctx.body((await guest.get('/')).text);
    ctx.check('T-F16-08', '首页恢复 11 件，含收纳箱、羽毛球拍', ctx.cardCount(page) + ' ' + has(page, '收纳箱') + ' ' + has(page, '羽毛球拍'), '11 true true');
    page = ctx.body((await guest.get('/users/4')).text);
    ctx.check('T-F16-08', '个人主页不再显示已封禁，显示 2 件在售', has(page, '该用户已被封禁') + ' ' + ctx.cardCount(page), 'false 2');

    // T-F16-09 解封没有被封禁的用户时提示，不写记录
    before = await logCount();
    r = await admin.post('/admin/users/4/unban');
    ctx.check('T-F16-09', '跳回用户详情页', r.line, '302 /admin/users/4');
    ctx.check('T-F16-09', '提示“该用户没有被封禁”', has((await admin.get('/admin/users/4')).text, '该用户没有被封禁'), true);
    ctx.check('T-F16-09', 'users 表 id=4 仍为正常', await userStatus(4), '1\t');
    ctx.check('T-F16-09', 'admin_logs 没有增加', await logCount(), before);

    // T-F16-10 封禁原因为空、1 字、101 字、只有空格时被拒绝，用户状态不变
    var banReasons = [['空', ''], ['1 字', 'x'], ['101 字', repeat('封', 101)], ['只有空格', '    ']];
    for (i = 0; i < banReasons.length; i++) {
      r = await admin.post('/admin/users/3/ban', { reason: banReasons[i][1] });
      ctx.check('T-F16-10', '原因' + banReasons[i][0] + '：跳回用户详情页', r.line, '302 /admin/users/3');
      ctx.check('T-F16-10', '原因' + banReasons[i][0] + '：提示“' + REASON_ERR_BAN + '”', has((await admin.get('/admin/users/3')).text, REASON_ERR_BAN), true);
    }
    ctx.check('T-F16-10', 'users 表 id=3 仍为正常', await userStatus(3), '1\t');
    ctx.check('T-F16-10', 'admin_logs 没有增加', await logCount(), before);
    ctx.check('T-F16-10', 'lisi 仍在线：能打开我的发布', (await B.get('/items/my')).status, 200);

    // T-F16-11 封禁原因 2 字和 100 字可以通过
    r = await admin.post('/admin/users/3/ban', { reason: '违规' });
    ctx.check('T-F16-11', '原因 2 字：封禁成功', r.line, '302 /admin/users/3');
    ctx.check('T-F16-11', 'users 表 id=3 为封禁、原因“违规”', await userStatus(3), '0\t违规');
    await admin.get('/admin/users/3');
    await admin.post('/admin/users/3/unban');
    await admin.get('/admin/users/3');
    r = await admin.post('/admin/users/3/ban', { reason: repeat('封', 100) });
    ctx.check('T-F16-11', '原因 100 字：封禁成功', r.line, '302 /admin/users/3');
    ctx.check('T-F16-11', 'users 表 id=3 为封禁、原因长度 100', await ctx.q('SELECT status, CHAR_LENGTH(ban_reason) FROM users WHERE id = 3'), '0\t100');
    await admin.get('/admin/users/3');
    await admin.post('/admin/users/3/unban');
    await admin.get('/admin/users/3');
    ctx.check('T-F16-11', '解封后 id=3 恢复正常', await userStatus(3), '1\t');
    ctx.check('T-F16-11', 'lisi 重新登录成功', (await B.login('lisi')).line, '302 /');

    // T-F16-12 不能封禁管理员（包括自己）
    await ctx.q("INSERT INTO users (id, student_no, username, password_hash, nickname, role, status) SELECT 90, NULL, 'admin2', password_hash, '副管理员', 1, 1 FROM users WHERE id = 1");
    before = await logCount();
    // M1 F16 规则、M2 A09 与流程图 4.5 V2：“目标存在且不是管理员”不成立时拒绝。
    // M2 A08 约定管理员账号的用户详情显示 404，封禁时“是管理员”与“不存在”走同一失败分支，因此预期为 404 页面。
    r = await admin.post('/admin/users/1/ban', { reason: '测试封禁自己' });
    ctx.check('T-F16-12', '封禁自己（id=1）被拒绝：返回 404（与 A08 管理员账号一致）', r.status, 404);
    ctx.check('T-F16-12', '封禁自己：显示“页面不存在”提示页', has(r.text, '页面不存在'), true);
    r = await admin.post('/admin/users/90/ban', { reason: '测试封禁其他管理员' });
    ctx.check('T-F16-12', '封禁其他管理员（id=90）被拒绝：返回 404', r.status, 404);
    ctx.check('T-F16-12', '封禁其他管理员：显示“页面不存在”提示页', has(r.text, '页面不存在'), true);
    ctx.check('T-F16-12', '两个管理员都仍为正常', await ctx.q('SELECT GROUP_CONCAT(status ORDER BY id) FROM users WHERE id IN (1, 90)'), '1,1');
    ctx.check('T-F16-12', 'admin_logs 没有增加', await logCount(), before);
    ctx.check('T-F16-12', '管理员仍能访问后台', (await admin.get('/admin/categories')).status, 200);
    ctx.check('T-F16-12', '用户列表也不显示新管理员 admin2', has(ctx.body((await admin.get('/admin/users')).text), 'admin2'), false);

    // T-F16-13 封禁或解封不存在的用户显示 404
    ctx.check('T-F16-13', '封禁 id=9999 返回 404', (await admin.post('/admin/users/9999/ban', { reason: '不存在的用户' })).status, 404);
    ctx.check('T-F16-13', '解封 id=9999 返回 404', (await admin.post('/admin/users/9999/unban')).status, 404);
    ctx.check('T-F16-13', '封禁 id=abc 返回 404', (await admin.post('/admin/users/abc/ban', { reason: '不存在的用户' })).status, 404);
    ctx.check('T-F16-13', 'admin_logs 没有增加', await logCount(), before);

    // T-F16-14 普通用户和游客不能封禁或解封，用户状态不变
    r = await A.post('/admin/users/4/ban', { reason: '普通用户恶意封禁' });
    ctx.check('T-F16-14', '普通用户封禁他人 403', r.status + ' ' + has(r.text, NO_AUTH), '403 true');
    ctx.check('T-F16-14', '普通用户解封 zhaoliu 返回 403', (await W.post('/admin/users/5/unban')).status, 403);
    ctx.check('T-F16-14', '游客封禁跳登录', (await guest.post('/admin/users/4/ban', { reason: '游客封禁测试' })).line, /^302 \/login/);
    ctx.check('T-F16-14', '游客解封跳登录', (await guest.post('/admin/users/5/unban')).line, /^302 \/login/);
    ctx.check('T-F16-14', 'wangwu 仍正常、zhaoliu 仍封禁', (await ctx.q('SELECT status FROM users WHERE id = 4')) + '/' + (await ctx.q('SELECT status FROM users WHERE id = 5')), '1/0');
    ctx.check('T-F16-14', 'admin_logs 没有增加', await logCount(), before);

    // T-F16-15 从用户列表进入用户详情完成封禁（M1 F16“在 F14 的用户列表或用户详情里”，二者有其一即可）
    body = ctx.body((await admin.get('/admin/users')).text);
    var lisiRow = userRow(body, 'lisi');
    ctx.check('T-F16-15', '列表中 lisi 这一行有进入详情的入口 /admin/users/3', has(lisiRow, 'href="/admin/users/3"'), true);
    var lisiDetail = ctx.body((await admin.get('/admin/users/3')).text);
    ctx.check('T-F16-15', 'lisi 详情页有封禁表单（action=/admin/users/3/ban，含原因输入框）', has(lisiDetail, 'action="/admin/users/3/ban"') && has(lisiDetail, 'name="reason"'), true);
    ctx.check('T-F16-15', 'lisi 详情页没有解封入口', has(lisiDetail, '/admin/users/3/unban'), false);
    var zhaoliuDetail = ctx.body((await admin.get('/admin/users/5')).text);
    ctx.check('T-F16-15', 'zhaoliu 详情页有“解封”入口（action=/admin/users/5/unban）', has(zhaoliuDetail, 'action="/admin/users/5/unban"') && has(zhaoliuDetail, '解封'), true);
    ctx.check('T-F16-15', 'zhaoliu 详情页没有封禁入口', has(zhaoliuDetail, '/admin/users/5/ban'), false);
    before = Number(await logCount());
    r = await admin.post('/admin/users/3/ban', { reason: '列表封禁测试' });
    ctx.check('T-F16-15', '从详情页提交封禁后跳回用户管理页面（A08）', r.line, /^302 \/admin\/users/);
    await admin.get(r.location || '/admin/users');
    ctx.check('T-F16-15', 'users 表 id=3：status 0，原因“列表封禁测试”', await userStatus(3), '0\t列表封禁测试');
    ctx.check('T-F16-15', 'admin_logs 多一条 ban 记录', (await logCount()) + ' / ' + (await ctx.q('SELECT action, target_type, target_id, reason FROM admin_logs ORDER BY id DESC LIMIT 1')), (before + 1) + ' / ban\tuser\t3\t列表封禁测试');
    ctx.check('T-F16-15', '封禁后列表中 lisi 显示“已封禁”', ctx.body((await admin.get('/admin/users?q=lisi')).text), /<td>lisi<\/td>[\s\S]*?<td>已封禁<\/td>/);
    // 收尾：解封 lisi，并重新登录
    await admin.post('/admin/users/3/unban');
    await admin.get('/admin/users/3');
    await B.login('lisi');
    ctx.check('T-F16-15', '收尾后 lisi 正常并能打开我的发布', (await userStatus(3)) + ' ' + (await B.get('/items/my')).status, '1\t 200');

    // =====================================================================
    // NF10 操作记录、R-10 状态与记录同时成功或同时失败
    // =====================================================================

    // T-NF10-01 违规下架、恢复、封禁、解封四种操作各写一条完整记录
    var lastId = Number(await ctx.q('SELECT IFNULL(MAX(id), 0) FROM admin_logs'));
    await admin.post('/admin/items/12/takedown', { reason: 'NF10 记录测试下架', back: '/admin/items' });
    await admin.get('/admin/items');
    await admin.post('/admin/items/12/restore', { back: '/admin/items' });
    await admin.get('/admin/items');
    await admin.post('/admin/users/4/ban', { reason: 'NF10 记录测试封禁' });
    await admin.get('/admin/users/4');
    await admin.post('/admin/users/4/unban');
    await admin.get('/admin/users/4');
    var logs = await ctx.rows(
      'SELECT admin_id, action, target_type, target_id, IFNULL(reason, \'\') AS reason, TIMESTAMPDIFF(SECOND, created_at, NOW()) <= 120 AS recent ' +
      'FROM admin_logs WHERE id > ? ORDER BY id', [lastId]);
    var logText = logs.map(function (l) {
      return [l.admin_id, l.action, l.target_type, l.target_id, l.reason, l.recent].join('|');
    }).join(' ; ');
    ctx.check('T-NF10-01', '新增 4 条记录，依次为 takedown / restore / ban / unban，含操作人、对象、原因、时间', logText,
      '1|takedown|item|12|NF10 记录测试下架|1 ; 1|restore|item|12||1 ; 1|ban|user|4|NF10 记录测试封禁|1 ; 1|unban|user|4||1');
    // 收尾：商品 12 由发布人重新上架，wangwu 重新登录
    await B.post('/items/12/status', { action: 'on' });
    await B.get('/items/my');
    await W.login('wangwu');
    ctx.check('T-NF10-01', '收尾后商品 12 在售、wangwu 正常', (await ctx.q('SELECT status FROM items WHERE id = 12')) + '/' + (await ctx.q('SELECT status FROM users WHERE id = 4')), '1/1');

    // T-NF10-02 校验失败、状态不允许、越权的操作都不写记录
    before = await logCount();
    await admin.post('/admin/items/16/takedown', { reason: 'x', back: '/admin/items' });
    await admin.post('/admin/items/3/takedown', { reason: '已售出商品测试', back: '/admin/items' });
    await admin.post('/admin/items/16/restore', { back: '/admin/items' });
    await admin.post('/admin/users/4/ban', { reason: 'x' });
    await admin.post('/admin/users/4/unban');
    await admin.post('/admin/users/1/ban', { reason: '封禁管理员测试' });
    await admin.get('/admin/items');
    await A.post('/admin/items/16/takedown', { reason: '普通用户下架测试', back: '/' });
    await B.post('/admin/users/4/ban', { reason: '普通用户封禁测试' });
    await guest.post('/admin/users/4/ban', { reason: '游客封禁测试' });
    ctx.check('T-NF10-02', '9 次失败或越权操作后 admin_logs 行数不变', await logCount(), before);
    ctx.check('T-NF10-02', '相关商品和用户状态不变（16 在售、3 已售出、4 正常、1 正常）',
      (await ctx.q('SELECT GROUP_CONCAT(status ORDER BY id) FROM items WHERE id IN (3, 16)')) + '/' + (await ctx.q('SELECT GROUP_CONCAT(status ORDER BY id) FROM users WHERE id IN (1, 4)')),
      '2,1/1,1');

    // T-R10-01 违规下架与操作记录同时成功或同时失败（审查 R-10）
    before = Number(await logCount());
    await admin.post('/admin/items/2/takedown', { reason: '原子性测试下架', back: '/admin/items' });
    await admin.get('/admin/items');
    ctx.check('T-R10-01', '成功下架：商品 2 状态 4 且记录 +1',
      (await ctx.q('SELECT status FROM items WHERE id = 2')) + '/' + (await logCount()), '4/' + (before + 1));
    await admin.post('/admin/items/2/takedown', { reason: '原子性测试重复下架', back: '/admin/items' });
    await admin.get('/admin/items');
    ctx.check('T-R10-01', '重复下架失败：原因不被覆盖、记录不增加',
      (await ctx.q('SELECT takedown_reason FROM items WHERE id = 2')) + '/' + (await logCount()), '原子性测试下架/' + (before + 1));
    await admin.post('/admin/items/2/restore', { back: '/admin/items' });
    await admin.get('/admin/items');
    ctx.check('T-R10-01', '成功恢复：商品 2 状态 3 且记录 +1',
      (await ctx.q('SELECT status FROM items WHERE id = 2')) + '/' + (await logCount()), '3/' + (before + 2));
    ctx.check('T-R10-01', '每件违规下架商品都有对应的 takedown 记录（数据库一致）',
      await ctx.q("SELECT COUNT(*) FROM items i WHERE i.status = 4 AND NOT EXISTS (SELECT 1 FROM admin_logs l WHERE l.target_type = 'item' AND l.target_id = i.id AND l.action = 'takedown')"), '0');
    ctx.check('T-R10-01', '每个被封禁用户都有对应的 ban 记录（数据库一致）',
      await ctx.q("SELECT COUNT(*) FROM users u WHERE u.status = 0 AND NOT EXISTS (SELECT 1 FROM admin_logs l WHERE l.target_type = 'user' AND l.target_id = u.id AND l.action = 'ban')"), '0');
    await B.post('/items/2/status', { action: 'on' });
    await B.get('/items/my');

    // 制造“写操作记录失败”：临时把 admin_logs 改名，使 INSERT admin_logs 报错，
    // 验证商品状态/用户状态的更新随之回滚。无论检查结果如何，最后都把表名改回来。
    before = await logCount();
    var renamed = false;
    try {
      await ctx.q('ALTER TABLE admin_logs RENAME TO admin_logs_bak');
      renamed = true;
      r = await admin.post('/admin/items/16/takedown', { reason: '写记录失败测试', back: '/admin/items' });
      ctx.check('T-R10-01', '写记录失败时违规下架返回 500 错误页（不显示程序错误信息）', r.status + ' ' + has(r.text, '服务器出错了'), '500 true');
      ctx.check('T-R10-01', '写记录失败时商品 16 回滚：仍为在售、没有下架原因', await itemStatus(16), '1\t');
      r = await admin.post('/admin/users/3/ban', { reason: '写记录失败测试' });
      ctx.check('T-R10-01', '写记录失败时封禁返回 500 错误页', r.status + ' ' + has(r.text, '服务器出错了'), '500 true');
      ctx.check('T-R10-01', '写记录失败时用户 3 回滚：仍为正常、没有封禁原因', await userStatus(3), '1\t');
    } finally {
      if (renamed) {
        await ctx.q('ALTER TABLE admin_logs_bak RENAME TO admin_logs');
      }
    }
    ctx.check('T-R10-01', '表名已改回，admin_logs 行数与失败前相同', await logCount(), before);
    ctx.check('T-R10-01', '恢复后再次违规下架商品 16 可以成功（状态 4、记录 +1）',
      (await admin.post('/admin/items/16/takedown', { reason: '恢复后下架测试', back: '/admin/items' })).line + ' ' +
      (await ctx.q('SELECT status FROM items WHERE id = 16')) + '/' + (await logCount()),
      '302 /admin/items 4/' + (Number(before) + 1));
    await admin.get('/admin/items');
    await admin.post('/admin/items/16/restore', { back: '/admin/items' });
    await admin.get('/admin/items');
    await B.post('/items/16/status', { action: 'on' });
    await B.get('/items/my');
    ctx.check('T-R10-01', '收尾后商品 16 在售、lisi 正常', (await ctx.q('SELECT status FROM items WHERE id = 16')) + '/' + (await ctx.q('SELECT status FROM users WHERE id = 3')), '1/1');
  }
};
