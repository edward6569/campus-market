// M4 测试用例：发布与管理（F5 发布闲置、F6 我的发布、F7 状态流转、F11 编辑商品）
// 组内用例按顺序执行、共享状态，顺序为 F6 → F5 → F7 → F11：
//   F6 先基于 seed 数据检查列表；F5 由 zhangsan 发布若干新商品；
//   F7 使用 zhangsan 的 7、13 号和 wangwu 的 3、6、8、14 号商品；
//   F11 使用 zhangsan 的 1、4、10、13 号和 wangwu 的 6、14 号商品。

// 一份合法的商品表单，over 中的字段覆盖默认值
function itemForm(over) {
  var form = {
    title: 'M4测试 宿舍折叠小桌',
    categoryId: '3',
    price: '18.5',
    conditionLevel: '2',
    description: '用了一个学期，桌腿稳固无晃动，东区宿舍楼下当面交易。'
  };
  Object.keys(over || {}).forEach(function (k) {
    form[k] = over[k];
  });
  return form;
}

function repeat(ch, n) {
  return new Array(n + 1).join(ch);
}

// 我的发布页里某件商品所在的那一行
function rowOf(html, id) {
  var parts = html.split('<li class="row-item">');
  for (var i = 1; i < parts.length; i++) {
    if (parts[i].indexOf('href="/items/' + id + '"') !== -1) {
      return parts[i].split('</li>')[0];
    }
  }
  return '';
}

// 我的发布页第一行
function firstRow(html) {
  var parts = html.split('<li class="row-item">');
  return parts.length > 1 ? parts[1].split('</li>')[0] : '';
}

function rowCount(html) {
  return (html.match(/<li class="row-item">/g) || []).length;
}

// 一行里能执行的操作，例如 "edit,sold,off"；没有操作时为 "none"
function actionsOf(row) {
  var list = [];
  if (/\/edit"/.test(row)) {
    list.push('edit');
  }
  ['sold', 'off', 'on'].forEach(function (a) {
    if (row.indexOf('name="action" value="' + a + '"') !== -1) {
      list.push(a);
    }
  });
  return list.length ? list.join(',') : 'none';
}

function errorCount(html) {
  return (html.match(/class="field-error"/g) || []).length;
}

// 商品卡片 / 行里出现的商品 id 顺序
function itemOrder(html) {
  var ids = [];
  var re = /<li class="row-item">\s*<a href="\/items\/(\d+)"/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    ids.push(m[1]);
  }
  return ids.join(',');
}

module.exports = {
  title: '发布与管理（F5、F6、F7、F11）',
  run: async function (ctx) {
    var r, H, before, after, row, id, n0;

    async function itemCount() {
      return Number(await ctx.q('SELECT COUNT(*) FROM items'));
    }

    async function lastItem() {
      return ctx.q('SELECT id, user_id, status, title, category_id, price, condition_level, image_url, description FROM items ORDER BY id DESC LIMIT 1');
    }

    // 首页每页 20 件（F1 分页），逐页查找
    async function homeHas(text) {
      for (var p = 1; p <= 20; p++) {
        var page = ctx.body((await ctx.guest.get('/?page=' + p)).text);
        if (page.indexOf(text) !== -1) {
          return true;
        }
        if (page.indexOf('page=' + (p + 1) + '">下一页') === -1) {
          return false;
        }
      }
      return false;
    }

    // 发布一次（期望校验失败）：停留在发布页、出现指定提示、不写库
    async function rejectPublish(caseId, label, over, errRe) {
      var n0 = await itemCount();
      var res = await ctx.A.post('/items', itemForm(over));
      ctx.check(caseId, label + '：停留在发布页（200）', res.status, 200);
      ctx.check(caseId, label + '：显示对应的中文提示', res.text, errRe);
      ctx.check(caseId, label + '：只提示这一项', errorCount(res.text), 1);
      ctx.check(caseId, label + '：items 表记录数不变', await itemCount(), n0);
    }

    // 发布一次（期望成功）：跳到我的发布、多一条记录；返回新商品的数据库行
    async function acceptPublish(caseId, label, over) {
      var n0 = await itemCount();
      var res = await ctx.A.post('/items', itemForm(over));
      ctx.check(caseId, label + '：跳到我的发布', res.line, '302 /items/my');
      ctx.check(caseId, label + '：items 表多一条记录', await itemCount(), n0 + 1);
      await ctx.A.get('/items/my');
      return lastItem();
    }

    // ================= F6 我的发布（基于 seed 数据，先执行） =================

    // T-F6-01 列出本人全部商品，最新在前
    r = await ctx.A.get('/items/my');
    ctx.check('T-F6-01', '小张学长打开我的发布', r.status, 200);
    ctx.check('T-F6-01', '共 5 件（1、4、7、10、13）', rowCount(r.text), 5);
    ctx.check('T-F6-01', '按发布时间从新到旧：1、4、7、13、10', itemOrder(r.text), '1,4,7,13,10');
    ctx.check('T-F6-01', '已售出的帆布鞋也列出', r.text, /白色帆布鞋 39 码/);
    ctx.check('T-F6-01', '不出现别人的商品（李同学的黄皮书）', /考研英语真题黄皮书/.test(r.text), false);

    // T-F6-02 四种状态都显示，违规下架显示原因
    r = await ctx.W.get('/items/my');
    ctx.check('T-F6-02', '五五开的我的发布共 5 件', rowCount(r.text), 5);
    ctx.check('T-F6-02', '最新在前：11、8、3、14、6', itemOrder(r.text), '11,8,3,14,6');
    ctx.check('T-F6-02', '收纳箱显示“在售”', rowOf(r.text, 8), /status-1">在售</);
    ctx.check('T-F6-02', '实验报告册显示“已售出”', rowOf(r.text, 3), /status-2">已售出</);
    ctx.check('T-F6-02', '机械键盘显示“已下架”', rowOf(r.text, 6), /status-3">已下架</);
    ctx.check('T-F6-02', '防晒喷雾显示“违规下架”', rowOf(r.text, 14), /status-4">违规下架</);
    ctx.check('T-F6-02', '防晒喷雾显示管理员填写的下架原因', rowOf(r.text, 14), /下架原因：商品描述与实物不符，多名同学反馈/);
    ctx.check('T-F6-02', '在售商品不显示下架原因', /下架原因/.test(rowOf(r.text, 8)), false);

    // T-F6-03 每种状态显示正确的操作按钮
    ctx.check('T-F6-03', '在售（8）：编辑、标记已售出、下架', actionsOf(rowOf(r.text, 8)), 'edit,sold,off');
    ctx.check('T-F6-03', '已下架（6）：编辑、重新上架', actionsOf(rowOf(r.text, 6)), 'edit,on');
    ctx.check('T-F6-03', '已售出（3）：没有操作', actionsOf(rowOf(r.text, 3)), 'none');
    ctx.check('T-F6-03', '违规下架（14）：没有操作', actionsOf(rowOf(r.text, 14)), 'none');

    // T-F6-04 每行显示价格、浏览量、想要人数、发布时间
    r = await ctx.A.get('/items/my');
    row = rowOf(r.text, 1);
    ctx.check('T-F6-04', '高数教材显示价格 ¥25', row, /¥25</);
    ctx.check('T-F6-04', '显示浏览量 36、想要 2 人、发布时间', row, /36 次浏览 · 2 人想要 · \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    ctx.check('T-F6-04', '显示图片（无图片时为默认图）', row, /src="\/img\/default-item\.svg"/);
    r = await ctx.B.get('/items/my');
    ctx.check('T-F6-04', '李同学的黄皮书价格显示“免费送”', rowOf(r.text, 2), /免费送/);

    // T-F6-05 一件商品都没有时提示并给出去发布入口
    await ctx.guest.post('/register', { phone: '13920000001',
      studentNo: '2023001005', realName: '孙七', username: 'sunqi_f6', nickname: '七七',
      password: 'Sunqi2023', password2: 'Sunqi2023'
    });
    var newbie = ctx.newClient('sunqi_f6');
    r = await newbie.login('sunqi_f6', 'Sunqi2023');
    ctx.check('T-F6-05', '新注册用户孙七登录成功', r.status, 302);
    r = await newbie.get('/items/my');
    ctx.check('T-F6-05', '我的发布页 200', r.status, 200);
    ctx.check('T-F6-05', '提示“还没有发布闲置”', r.text, /还没有发布闲置/);
    ctx.check('T-F6-05', '给出“去发布”入口', r.text, /<a href="\/items\/publish">去发布<\/a>/);
    ctx.check('T-F6-05', '列表为空', rowCount(r.text), 0);

    // T-F6-06 未登录访问我的发布跳登录页；管理员访问 403
    r = await ctx.guest.get('/items/my');
    ctx.check('T-F6-06', '游客访问跳到登录页并带 next', r.line, '302 /login?next=%2Fitems%2Fmy');
    r = await ctx.admin.get('/items/my');
    ctx.check('T-F6-06', '管理员访问返回 403', r.status, 403);

    // ================= F5 发布闲置 =================

    // T-F5-01 合法发布：跳我的发布，状态在售，排最前，出现在首页
    var homeBefore = ctx.cardCount((await ctx.guest.get('/')).text);
    before = await itemCount();
    r = await ctx.A.post('/items', itemForm({ title: 'M4测试 九成新电热水壶', categoryId: '3', price: '35', conditionLevel: '2' }));
    ctx.check('T-F5-01', '提交后跳到我的发布', r.line, '302 /items/my');
    ctx.check('T-F5-01', 'items 表多一条记录', await itemCount(), before + 1);
    ctx.check('T-F5-01', '新记录：发布人 2、状态 1 在售、标题、分类 3、价格 35.00、成色 2、图片为空',
      (await lastItem()).split('\t').slice(1, 9).join('|'), '2|1|M4测试 九成新电热水壶|3|35.00|2||用了一个学期，桌腿稳固无晃动，东区宿舍楼下当面交易。');
    H = (await ctx.A.get('/items/my')).text;
    ctx.check('T-F5-01', '我的发布提示“发布成功”', H, /flash-success">发布成功</);
    ctx.check('T-F5-01', '新商品排在列表最前面', firstRow(H), /M4测试 九成新电热水壶/);
    ctx.check('T-F5-01', '新商品状态显示“在售”', firstRow(H), /status-1">在售</);
    H = (await ctx.guest.get('/')).text;
    ctx.check('T-F5-01', '首页出现新商品', H, /M4测试 九成新电热水壶/);
    ctx.check('T-F5-01', '首页卡片数加 1', ctx.cardCount(H), homeBefore + 1);

    // T-F5-02 未登录访问发布页、提交发布都跳登录页
    r = await ctx.guest.get('/items/publish');
    ctx.check('T-F5-02', '游客打开发布页跳到登录页并带 next', r.line, '302 /login?next=%2Fitems%2Fpublish');
    before = await itemCount();
    r = await ctx.guest.post('/items', itemForm({ title: 'M4测试 游客发布' }));
    ctx.check('T-F5-02', '游客直接提交发布跳到登录页', r.line, /^302 \/login/);
    ctx.check('T-F5-02', 'items 表记录数不变', await itemCount(), before);
    var loginNext = ctx.newClient('zhangsan2');
    await loginNext.get('/items/publish');
    r = await loginNext.post('/login', { username: 'zhangsan', password: '123456', next: '/items/publish' });
    ctx.check('T-F5-02', '在登录页登录后回到发布页', r.line, '302 /items/publish');
    r = await loginNext.get('/items/publish');
    ctx.check('T-F5-02', '登录后能打开发布页', r.status, 200);

    // T-F5-03 管理员访问发布页、提交发布返回 403（审查 R-09 requireMember）
    r = await ctx.admin.get('/items/publish');
    ctx.check('T-F5-03', '管理员打开发布页返回 403', r.status, 403);
    ctx.check('T-F5-03', '403 页说明管理员不能使用这项功能', r.text, /管理员账号只用于管理后台/);
    before = await itemCount();
    r = await ctx.admin.post('/items', itemForm({ title: 'M4测试 管理员发布' }));
    ctx.check('T-F5-03', '管理员提交发布返回 403', r.status, 403);
    ctx.check('T-F5-03', 'items 表记录数不变', await itemCount(), before);

    // T-F5-04 发布页：分类下拉只有启用的分类（按排序号），成色四档
    r = await ctx.A.get('/items/publish');
    ctx.check('T-F5-04', '发布页 200', r.status, 200);
    var opts = (r.text.match(/<option value="(\d+)"/g) || []).map(function (s) { return s.replace(/\D/g, ''); }).join(',');
    ctx.check('T-F5-04', '分类下拉为 1–7（按排序号）', opts, '1,2,3,4,5,6,7');
    ctx.check('T-F5-04', '不包含停用的“票券卡券”', /票券卡券/.test(r.text), false);
    ctx.check('T-F5-04', '成色四档：全新 / 几乎全新 / 轻微使用痕迹 / 明显使用痕迹', r.text, /全新[\s\S]*几乎全新[\s\S]*轻微使用痕迹[\s\S]*明显使用痕迹/);
    ctx.check('T-F5-04', '提交地址为 POST /items', r.text, /<form method="post" action="\/items"/);

    // T-F5-05 标题边界：2 字、30 字可以发布
    ctx.check('T-F5-05', '2 字标题入库', (await acceptPublish('T-F5-05', '标题 2 字', { title: '台灯' })).split('\t')[3], '台灯');
    ctx.check('T-F5-05', '30 字标题入库', (await acceptPublish('T-F5-05', '标题 30 字', { title: repeat('标', 30) })).split('\t')[3], repeat('标', 30));

    // T-F5-06 标题为空、1 字、31 字被拒绝
    await rejectPublish('T-F5-06', '标题为空', { title: '' }, /field-error">标题需要 2–30 个字</);
    await rejectPublish('T-F5-06', '标题 1 字', { title: '灯' }, /field-error">标题需要 2–30 个字</);
    await rejectPublish('T-F5-06', '标题 31 字', { title: repeat('标', 31) }, /field-error">标题需要 2–30 个字</);

    // T-F5-07 价格边界：0（免费送）、0.01、99999.99 可以发布
    ctx.check('T-F5-07', '价格 0 入库为 0.00', (await acceptPublish('T-F5-07', '价格 0', { title: 'M4测试 价格零', price: '0' })).split('\t')[5], '0.00');
    H = (await ctx.A.get('/items/my')).text;
    ctx.check('T-F5-07', '价格 0 在我的发布显示“免费送”', firstRow(H), /免费送/);
    ctx.check('T-F5-07', '价格 0 在首页显示“免费送”', (await ctx.guest.get('/?q=' + encodeURIComponent('M4测试 价格零'))).text, /免费送/);
    ctx.check('T-F5-07', '价格 0.01 入库为 0.01', (await acceptPublish('T-F5-07', '价格 0.01', { title: 'M4测试 价格分', price: '0.01' })).split('\t')[5], '0.01');
    ctx.check('T-F5-07', '价格 99999.99 入库为 99999.99', (await acceptPublish('T-F5-07', '价格 99999.99', { title: 'M4测试 价格上限', price: '99999.99' })).split('\t')[5], '99999.99');
    ctx.check('T-F5-07', '我的发布显示 ¥99999.99', firstRow((await ctx.A.get('/items/my')).text), /¥99999\.99/);

    // T-F5-08 价格为空、100000、1.234、负数、字母被拒绝
    var priceErr = /field-error">价格需为 0–99999\.99 之间的数字，最多两位小数</;
    await rejectPublish('T-F5-08', '价格为空', { price: '' }, priceErr);
    await rejectPublish('T-F5-08', '价格 100000', { price: '100000' }, priceErr);
    await rejectPublish('T-F5-08', '价格 1.234（三位小数）', { price: '1.234' }, priceErr);
    await rejectPublish('T-F5-08', '价格 -1', { price: '-1' }, priceErr);
    await rejectPublish('T-F5-08', '价格 abc', { price: 'abc' }, priceErr);

    // T-F5-09 分类为空、不存在、停用被拒绝（流程图 4.2“分类存在且启用？否”分支）
    await rejectPublish('T-F5-09', '分类为空', { categoryId: '' }, /field-error">请选择分类</);
    await rejectPublish('T-F5-09', '分类不存在（999）', { categoryId: '999' }, /field-error">请选择有效的分类</);
    await rejectPublish('T-F5-09', '分类已停用（8 票券卡券）', { categoryId: '8' }, /field-error">请选择有效的分类</);

    // T-F5-10 成色为空、0、5、非数字被拒绝
    await rejectPublish('T-F5-10', '成色为空', { conditionLevel: '' }, /field-error">请选择成色</);
    await rejectPublish('T-F5-10', '成色 0', { conditionLevel: '0' }, /field-error">请选择成色</);
    await rejectPublish('T-F5-10', '成色 5', { conditionLevel: '5' }, /field-error">请选择成色</);
    await rejectPublish('T-F5-10', '成色 abc', { conditionLevel: 'abc' }, /field-error">请选择成色</);

    // T-F5-11 选择图片上传：JPG、PNG、GIF、WEBP 都可以，按内容判断格式、随机命名；不选图片使用默认图
    async function acceptUpload(label, over, file) {
      var n0 = await itemCount();
      var res = await ctx.A.upload('/items', itemForm(over), file);
      ctx.check('T-F5-11', label + '：跳到我的发布', res.line, '302 /items/my');
      ctx.check('T-F5-11', label + '：items 表多一条记录', await itemCount(), n0 + 1);
      await ctx.A.get('/items/my');
      return (await lastItem()).split('\t')[7];
    }
    var imgUrl;
    var exts = ['png', 'jpg', 'gif', 'webp'];
    for (var e = 0; e < exts.length; e++) {
      imgUrl = await acceptUpload('上传 ' + exts[e], { title: 'M4测试 图片' + exts[e] }, ctx.images[exts[e]]);
      ctx.check('T-F5-11', exts[e] + '：image_url 为 /uploads/32 位随机名.' + exts[e], imgUrl, new RegExp('^/uploads/[a-f0-9]{32}\\.' + exts[e] + '$'));
      ctx.check('T-F5-11', exts[e] + '：文件已保存到 public/uploads', ctx.uploadExists(imgUrl), true);
    }
    imgUrl = await acceptUpload('上传 png 用于展示', { title: 'M4测试 图片展示' }, ctx.images.png);
    id = (await lastItem()).split('\t')[0];
    ctx.check('T-F5-11', '详情页显示上传的图片', (await ctx.guest.get('/items/' + id)).text, new RegExp('src="' + imgUrl + '"'));
    ctx.check('T-F5-11', '首页卡片显示上传的图片', (await ctx.guest.get('/')).text, new RegExp('src="' + imgUrl + '"'));
    r = await ctx.guest.get(imgUrl);
    ctx.check('T-F5-11', '图片地址可以访问（200）', r.status, 200);
    ctx.check('T-F5-11', '按 image/png 返回', r.headers.get('content-type'), /^image\/png/);
    ctx.check('T-F5-11', '带 X-Content-Type-Options: nosniff', r.headers.get('x-content-type-options'), 'nosniff');
    imgUrl = await acceptUpload('文件名带路径', { title: 'M4测试 图片路径名' }, ctx.images.pathName);
    ctx.check('T-F5-11', '不使用原文件名 ../../app.js.png，仍为随机名', imgUrl, /^\/uploads\/[a-f0-9]{32}\.png$/);
    ctx.check('T-F5-11', '不选图片时 image_url 为 NULL', (await acceptPublish('T-F5-11', '不选图片', { title: 'M4测试 默认图' })).split('\t')[7], '');
    id = (await lastItem()).split('\t')[0];
    ctx.check('T-F5-11', '详情页显示默认图片', (await ctx.guest.get('/items/' + id)).text, /src="\/img\/default-item\.svg"/);

    // T-F5-12 不是图片、伪装成图片、超过 2MB 被拒绝：保留已填内容，不写库，不留下文件（审查 R-08）
    async function rejectUpload(label, file, errRe) {
      var n0 = await itemCount();
      var f0 = ctx.uploads().length;
      var res = await ctx.A.upload('/items', itemForm({ title: 'M4测试 坏图片' }), file);
      ctx.check('T-F5-12', label + '：停留在发布页（200）', res.status, 200);
      ctx.check('T-F5-12', label + '：显示对应的中文提示', res.text, errRe);
      ctx.check('T-F5-12', label + '：只提示这一项', errorCount(res.text), 1);
      ctx.check('T-F5-12', label + '：标题等内容保留', res.text, /name="title" value="M4测试 坏图片"/);
      ctx.check('T-F5-12', label + '：items 表记录数不变', await itemCount(), n0);
      ctx.check('T-F5-12', label + '：public/uploads 没有新文件', ctx.uploads().length, f0);
    }
    var typeErr = /field-error">只能上传 JPG、PNG、GIF、WEBP 格式的图片（第 1 张不是）</;
    await rejectUpload('SVG 脚本伪装成 PNG', ctx.images.fakeSvg, typeErr);
    await rejectUpload('文本文件', ctx.images.text, typeErr);
    await rejectUpload('超过 2MB', ctx.images.big, /field-error">每张图片不能超过 2MB</);

    // T-F5-17 一次选择多张图片发布（V1.9）：按选择顺序保存，第一张为封面，详情页可切换查看
    var many = [ctx.images.png, ctx.images.jpg, ctx.images.gif];
    n0 = await itemCount();
    r = await ctx.A.upload('/items', itemForm({ title: 'M4测试 三张图片' }), many);
    ctx.check('T-F5-17', '选择 3 张发布：跳到我的发布', r.line, '302 /items/my');
    id = (await lastItem()).split('\t')[0];
    var imgs = await ctx.rows('SELECT url, sort_order FROM item_images WHERE item_id = ? ORDER BY sort_order', [id]);
    ctx.check('T-F5-17', 'item_images 写入 3 条，sort_order 为 0、1、2', imgs.map(function (x) { return x.sort_order; }).join(','), '0,1,2');
    ctx.check('T-F5-17', '按选择顺序保存为 png、jpg、gif', imgs.map(function (x) { return x.url.split('.').pop(); }).join(','), 'png,jpg,gif');
    ctx.check('T-F5-17', 'items.image_url（封面）为第一张', await ctx.q('SELECT image_url FROM items WHERE id = ?', [id]), imgs[0].url);
    ctx.check('T-F5-17', '3 个文件都已保存', imgs.every(function (x) { return ctx.uploadExists(x.url); }), true);
    H = (await ctx.guest.get('/items/' + id)).text;
    ctx.check('T-F5-17', '详情页大图为封面，显示“1 / 3”', new RegExp('id="gallery-main" src="' + imgs[0].url + '"[\\s\\S]*1 / 3').test(H), true);
    ctx.check('T-F5-17', '详情页有 3 张缩略图，依次链接到各图片', (H.match(/class="gallery-thumb[ "][^>]*/g) || []).length === 3 &&
      imgs.every(function (x) { return H.indexOf('href="' + x.url + '" class="gallery-thumb') !== -1; }), true);
    ctx.check('T-F5-17', '首页卡片显示封面', (await ctx.guest.get('/')).text, new RegExp('<img src="' + imgs[0].url + '" alt="M4测试 三张图片"'));
    var nine = [];
    for (var k9 = 0; k9 < 9; k9++) {
      nine.push({ buf: Buffer.concat([ctx.images.png.buf, Buffer.from([k9])]), type: 'image/png', name: k9 + '.png' });
    }
    r = await ctx.A.upload('/items', itemForm({ title: 'M4测试 九张图片' }), nine);
    id = (await lastItem()).split('\t')[0];
    ctx.check('T-F5-17', '9 张（上限）可以发布', r.line + ' ' + await ctx.q('SELECT COUNT(*) FROM item_images WHERE item_id = ?', [id]), '302 /items/my 9');
    ctx.check('T-F5-17', 'items 表共多 2 条', await itemCount(), n0 + 2);

    // T-F5-18 超过 9 张、多张中有一张不是图片：整单拒绝，不写库，不留下文件（V1.9）
    n0 = await itemCount();
    var f0 = ctx.uploads().length;
    r = await ctx.A.upload('/items', itemForm({ title: 'M4测试 十张图片' }), nine.concat([ctx.images.png]));
    ctx.check('T-F5-18', '10 张：停留在发布页，提示每件商品最多 9 张图片',
      r.status === 200 && /field-error">每件商品最多 9 张图片</.test(r.text), true);
    ctx.check('T-F5-18', '10 张：标题保留', r.text, /name="title" value="M4测试 十张图片"/);
    r = await ctx.A.upload('/items', itemForm({ title: 'M4测试 混入文本' }), [ctx.images.png, ctx.images.text, ctx.images.jpg]);
    ctx.check('T-F5-18', '第 2 张是文本文件：提示第 2 张不是图片', r.text, /field-error">只能上传 JPG、PNG、GIF、WEBP 格式的图片（第 2 张不是）</);
    r = await ctx.A.upload('/items', itemForm({ title: 'M4测试 混入大图' }), [ctx.images.png, ctx.images.big]);
    ctx.check('T-F5-18', '其中一张超过 2MB：提示每张图片不能超过 2MB', r.text, /field-error">每张图片不能超过 2MB</);
    r = await ctx.A.upload('/items', itemForm({ title: 'M4测试 旧字段名', price: 'abc' }), [ctx.images.png]);
    ctx.check('T-F5-18', '表单其他内容有误时：提示重新选择图片', r.text, /field-error">表单其他内容有误，请重新选择图片</);
    r = await ctx.A.upload('/items', itemForm({ title: 'M4测试 旧字段名' }), [{ buf: ctx.images.png.buf, type: 'image/png', name: 'a.png', field: 'image' }]);
    ctx.check('T-F5-18', '用其他字段名提交文件：提示图片上传失败', r.text, /field-error">图片上传失败，请重新选择</);
    ctx.check('T-F5-18', 'items 表记录数不变', await itemCount(), n0);
    ctx.check('T-F5-18', 'public/uploads 没有新文件', ctx.uploads().length, f0);

    // T-F5-13 描述边界：5 字、500 字可以发布
    ctx.check('T-F5-13', '5 字描述入库', (await acceptPublish('T-F5-13', '描述 5 字', { title: 'M4测试 描述5', description: '九成新可议' })).split('\t')[8], '九成新可议');
    ctx.check('T-F5-13', '500 字描述入库', (await acceptPublish('T-F5-13', '描述 500 字', { title: 'M4测试 描述500', description: repeat('描', 500) })).split('\t')[8].length, 500);

    // T-F5-14 描述为空、4 字、501 字被拒绝
    await rejectPublish('T-F5-14', '描述为空', { description: '' }, /field-error">描述需要 5–500 个字</);
    await rejectPublish('T-F5-14', '描述 4 字', { description: '九成新的' }, /field-error">描述需要 5–500 个字</);
    await rejectPublish('T-F5-14', '描述 501 字', { description: repeat('描', 501) }, /field-error">描述需要 5–500 个字</);

    // T-F5-15 多项同时不合法：逐项提示，已填内容全部保留，不写库
    before = await itemCount();
    var files15 = ctx.uploads().length;
    r = await ctx.A.upload('/items', {
      title: '灯', categoryId: '5', price: '1.234', conditionLevel: '4', description: '四个字的'
    }, ctx.images.png);
    ctx.check('T-F5-15', '停留在发布页（200）', r.status, 200);
    ctx.check('T-F5-15', '表单仍提交到 /items', r.text, /<form method="post" action="\/items"/);
    ctx.check('T-F5-15', '标题、价格、描述各一条提示，另提示重新选择图片', errorCount(r.text), 4);
    ctx.check('T-F5-15', '标题保留“灯”', r.text, /name="title" value="灯"/);
    ctx.check('T-F5-15', '分类保留“运动户外”被选中', r.text, /<option value="5" selected>/);
    ctx.check('T-F5-15', '价格保留 1.234', r.text, /name="price" value="1\.234"/);
    ctx.check('T-F5-15', '成色保留“明显使用痕迹”', r.text, /value="4" checked/);
    ctx.check('T-F5-15', '提示重新选择图片（浏览器不保留已选文件）', r.text, /field-error">表单其他内容有误，请重新选择图片</);
    ctx.check('T-F5-15', '已选的图片没有保存到 public/uploads', ctx.uploads().length, files15);
    ctx.check('T-F5-15', '描述保留', r.text, />四个字的<\/textarea>/);
    ctx.check('T-F5-15', 'items 表记录数不变', await itemCount(), before);

    // T-F5-16 标题、描述含 HTML 标签时原样保存、页面转义显示（审查 R-08）
    var xssTitle = '<script>alert(1)</script>';
    await acceptPublish('T-F5-16', '标题含 script 标签', { title: xssTitle, description: '<b>加粗</b>描述内容' });
    ctx.check('T-F5-16', '数据库原样保存标题', (await lastItem()).split('\t')[3], xssTitle);
    id = (await lastItem()).split('\t')[0];
    H = (await ctx.guest.get('/items/' + id)).text;
    ctx.check('T-F5-16', '详情页不出现可执行的 <script>alert(1)', H.indexOf('<script>alert(1)') === -1, true);
    ctx.check('T-F5-16', '详情页把标题转义显示', H, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    ctx.check('T-F5-16', '描述中的 <b> 被转义', H, /&lt;b&gt;加粗&lt;\/b&gt;/);
    H = (await ctx.A.get('/items/my')).text;
    ctx.check('T-F5-16', '我的发布页同样转义', H.indexOf('<script>alert(1)') === -1, true);

    // ================= F7 状态流转 =================

    // T-F7-01 在售 → 标记已售出
    ctx.check('T-F7-01', '操作前首页有台灯', await homeHas('宿舍小台灯 USB 充电'), true);
    r = await ctx.A.post('/items/7/status', { action: 'sold' });
    ctx.check('T-F7-01', '回到我的发布', r.line, '302 /items/my');
    ctx.check('T-F7-01', 'items.status 变为 2', await ctx.q('SELECT status FROM items WHERE id = 7'), '2');
    H = (await ctx.A.get('/items/my')).text;
    ctx.check('T-F7-01', '提示“已标记为已售出”', H, /flash-success">已标记为已售出</);
    ctx.check('T-F7-01', '台灯显示“已售出”且没有操作按钮', rowOf(H, 7).indexOf('status-2">已售出<') !== -1 && actionsOf(rowOf(H, 7)) === 'none', true);
    ctx.check('T-F7-01', '首页不再显示台灯', await homeHas('宿舍小台灯 USB 充电'), false);
    ctx.check('T-F7-01', '游客仍能打开详情并看到“已售出”', ctx.body((await ctx.guest.get('/items/7')).text), /已售出/);

    // T-F7-02 在售 → 下架
    r = await ctx.A.post('/items/13/status', { action: 'off' });
    ctx.check('T-F7-02', '回到我的发布', r.line, '302 /items/my');
    ctx.check('T-F7-02', 'items.status 变为 3', await ctx.q('SELECT status FROM items WHERE id = 13'), '3');
    H = (await ctx.A.get('/items/my')).text;
    ctx.check('T-F7-02', '提示“已下架”', H, /flash-success">已下架</);
    ctx.check('T-F7-02', '洗面奶显示“已下架”，操作为编辑、重新上架', actionsOf(rowOf(H, 13)), 'edit,on');
    ctx.check('T-F7-02', '首页不再显示洗面奶', await homeHas('未拆封洗面奶 两支'), false);
    ctx.check('T-F7-02', '其他人打开详情提示“宝贝已下架”', (await ctx.B.get('/items/13')).text, /宝贝已下架/);

    // T-F7-03 已下架 → 重新上架
    r = await ctx.A.post('/items/13/status', { action: 'on' });
    ctx.check('T-F7-03', '回到我的发布', r.line, '302 /items/my');
    ctx.check('T-F7-03', 'items.status 变回 1', await ctx.q('SELECT status FROM items WHERE id = 13'), '1');
    H = (await ctx.A.get('/items/my')).text;
    ctx.check('T-F7-03', '提示“已重新上架”', H, /flash-success">已重新上架</);
    ctx.check('T-F7-03', '首页重新显示洗面奶', await homeHas('未拆封洗面奶 两支'), true);
    r = await ctx.W.post('/items/6/status', { action: 'on' });
    ctx.check('T-F7-03', '五五开重新上架机械键盘', r.line, '302 /items/my');
    ctx.check('T-F7-03', '机械键盘 status 变为 1', await ctx.q('SELECT status FROM items WHERE id = 6'), '1');
    ctx.check('T-F7-03', '首页出现机械键盘', await homeHas('二手机械键盘 青轴'), true);
    // 恢复为已下架，供后面用例使用
    r = await ctx.W.post('/items/6/status', { action: 'off' });
    await ctx.W.get('/items/my');
    ctx.check('T-F7-03', '机械键盘再次下架后 status 为 3', await ctx.q('SELECT status FROM items WHERE id = 6'), '3');

    // T-F7-04 已下架 → 已售出 被拒绝（需先重新上架）
    r = await ctx.W.post('/items/6/status', { action: 'sold' });
    ctx.check('T-F7-04', '跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F7-04', '提示“已下架”的商品不能执行这个操作', (await ctx.W.get('/items/my')).text, /flash-error">“已下架”的商品不能执行这个操作</);
    ctx.check('T-F7-04', 'status 仍为 3', await ctx.q('SELECT status FROM items WHERE id = 6'), '3');
    r = await ctx.W.post('/items/6/status', { action: 'off' });
    ctx.check('T-F7-04', '已下架再“下架”同样被拒绝', (await ctx.W.get('/items/my')).text, /flash-error">“已下架”的商品不能执行这个操作</);
    ctx.check('T-F7-04', 'status 仍为 3', await ctx.q('SELECT status FROM items WHERE id = 6'), '3');

    // T-F7-05 已售出 → 在售 / 下架 被拒绝
    r = await ctx.W.post('/items/3/status', { action: 'on' });
    ctx.check('T-F7-05', '跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F7-05', '提示“已售出”的商品不能执行这个操作', (await ctx.W.get('/items/my')).text, /flash-error">“已售出”的商品不能执行这个操作</);
    r = await ctx.W.post('/items/3/status', { action: 'off' });
    await ctx.W.get('/items/my');
    r = await ctx.W.post('/items/3/status', { action: 'sold' });
    await ctx.W.get('/items/my');
    ctx.check('T-F7-05', '三种操作后 status 仍为 2', await ctx.q('SELECT status FROM items WHERE id = 3'), '2');
    ctx.check('T-F7-05', '首页不出现实验报告册', await homeHas('大学物理实验报告册'), false);

    // T-F7-06 违规下架 → 在售 / 下架 / 已售出 被拒绝
    r = await ctx.W.post('/items/14/status', { action: 'on' });
    ctx.check('T-F7-06', '跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F7-06', '提示“违规下架”的商品不能执行这个操作', (await ctx.W.get('/items/my')).text, /flash-error">“违规下架”的商品不能执行这个操作</);
    await ctx.W.post('/items/14/status', { action: 'off' });
    await ctx.W.get('/items/my');
    await ctx.W.post('/items/14/status', { action: 'sold' });
    await ctx.W.get('/items/my');
    ctx.check('T-F7-06', 'status 仍为 4，下架原因不变', await ctx.q('SELECT status, takedown_reason FROM items WHERE id = 14'), '4\t商品描述与实物不符，多名同学反馈');
    ctx.check('T-F7-06', '首页不出现防晒喷雾', await homeHas('防晒喷雾 用过一次'), false);

    // T-F7-07 在售再“重新上架”被拒绝
    r = await ctx.W.post('/items/8/status', { action: 'on' });
    ctx.check('T-F7-07', '跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F7-07', '提示“在售”的商品不能执行这个操作', (await ctx.W.get('/items/my')).text, /flash-error">“在售”的商品不能执行这个操作</);
    ctx.check('T-F7-07', 'status 仍为 1', await ctx.q('SELECT status FROM items WHERE id = 8'), '1');

    // T-F7-08 非法 action：提示“不支持的操作”，状态不变（流程图 4.3“action 合法？否”分支）
    var badActions = ['', 'delete', 'SOLD', 'takedown', '4'];
    for (var i = 0; i < badActions.length; i++) {
      r = await ctx.W.post('/items/8/status', { action: badActions[i] });
      ctx.check('T-F7-08', 'action=“' + badActions[i] + '”跳回我的发布', r.line, '302 /items/my');
      ctx.check('T-F7-08', 'action=“' + badActions[i] + '”提示“不支持的操作”', (await ctx.W.get('/items/my')).text, /flash-error">不支持的操作</);
    }
    r = await ctx.W.post('/items/8/status', {});
    ctx.check('T-F7-08', '不带 action 参数跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F7-08', '不带 action 参数提示“不支持的操作”', (await ctx.W.get('/items/my')).text, /flash-error">不支持的操作</);
    ctx.check('T-F7-08', '收纳箱 status 仍为 1', await ctx.q('SELECT status FROM items WHERE id = 8'), '1');

    // T-F7-12 action 为 JS 对象原型上的属性名（constructor、__proto__、toString）也应提示“不支持的操作”
    var protoActions = ['constructor', '__proto__', 'toString'];
    for (var p = 0; p < protoActions.length; p++) {
      r = await ctx.W.post('/items/8/status', { action: protoActions[p] });
      ctx.check('T-F7-12', 'action=' + protoActions[p] + '：跳回我的发布（不报 500）', r.line, '302 /items/my');
      ctx.check('T-F7-12', 'action=' + protoActions[p] + '：提示“不支持的操作”', (await ctx.W.get('/items/my')).text, /flash-error">不支持的操作</);
    }
    ctx.check('T-F7-12', '收纳箱 status 仍为 1', await ctx.q('SELECT status FROM items WHERE id = 8'), '1');

    // T-F7-09 他人修改状态返回 403，状态不变（NF3、审查 R-06）
    r = await ctx.B.post('/items/1/status', { action: 'sold' });
    ctx.check('T-F7-09', '李同学把小张学长的高数标记已售出：403', r.status, 403);
    ctx.check('T-F7-09', '403 页提示只能修改自己的商品', r.text, /只能修改自己发布的商品/);
    r = await ctx.B.post('/items/1/status', { action: 'off' });
    ctx.check('T-F7-09', '李同学下架高数：403', r.status, 403);
    ctx.check('T-F7-09', '高数 status 仍为 1', await ctx.q('SELECT status FROM items WHERE id = 1'), '1');
    r = await ctx.A.post('/items/6/status', { action: 'on' });
    ctx.check('T-F7-09', '小张学长重新上架五五开的机械键盘：403', r.status, 403);
    ctx.check('T-F7-09', '机械键盘 status 仍为 3', await ctx.q('SELECT status FROM items WHERE id = 6'), '3');
    ctx.check('T-F7-09', '首页仍显示高数', await homeHas('高等数学 同济第七版 上下册'), true);

    // T-F7-10 商品不存在或 id 非法返回 404（流程图 4.3“商品存在？否”分支）
    r = await ctx.A.post('/items/99999/status', { action: 'sold' });
    ctx.check('T-F7-10', '不存在的商品 99999：404', r.status, 404);
    ctx.check('T-F7-10', '显示 404 页面', r.text, /页面不存在/);
    r = await ctx.A.post('/items/abc/status', { action: 'sold' });
    ctx.check('T-F7-10', 'id 为 abc：404', r.status, 404);

    // T-F7-11 未登录跳登录页，管理员 403，状态不变
    r = await ctx.guest.post('/items/1/status', { action: 'off' });
    ctx.check('T-F7-11', '游客修改状态跳到登录页', r.line, /^302 \/login/);
    r = await ctx.admin.post('/items/1/status', { action: 'off' });
    ctx.check('T-F7-11', '管理员通过 F7 修改状态：403', r.status, 403);
    ctx.check('T-F7-11', '高数 status 仍为 1', await ctx.q('SELECT status FROM items WHERE id = 1'), '1');

    // ================= F11 编辑商品 =================

    // T-F11-01 编辑页预先填好原内容
    r = await ctx.A.get('/items/1/edit');
    ctx.check('T-F11-01', '本人打开编辑页 200', r.status, 200);
    ctx.check('T-F11-01', '页面标题为“编辑商品”，提交到 /items/1/edit', r.text, /<h1>编辑商品<\/h1>[\s\S]*action="\/items\/1\/edit"/);
    ctx.check('T-F11-01', '标题预填', r.text, /name="title" value="高等数学 同济第七版 上下册"/);
    ctx.check('T-F11-01', '分类预选“教材书籍”', r.text, /<option value="1" selected>教材书籍/);
    ctx.check('T-F11-01', '价格预填 25.00', r.text, /name="price" value="25\.00"/);
    ctx.check('T-F11-01', '成色预选“轻微使用痕迹”（3）', r.text, /value="3" checked/);
    ctx.check('T-F11-01', '描述预填', r.text, />大一用过的高数教材，上下册一起出。[^<]*<\/textarea>/);
    ctx.check('T-F11-01', '详情页对本人显示“编辑”入口', (await ctx.A.get('/items/1')).text, /href="\/items\/1\/edit"/);
    ctx.check('T-F11-01', '详情页对其他人不显示“编辑”入口', /href="\/items\/1\/edit"/.test((await ctx.B.get('/items/1')).text), false);

    // T-F11-02 本人保存成功：跳详情页显示新内容；状态、浏览量、想要人数不变
    before = await ctx.q('SELECT i.status, i.views, (SELECT COUNT(*) FROM favorites f WHERE f.item_id = i.id) FROM items i WHERE i.id = 1');
    var edit1 = {
      title: '高数同济七版 上下册 送笔记', categoryId: '1', price: '19.9', conditionLevel: '4',
      description: '上下册一起出，附送整理好的期末复习笔记。'
    };
    r = await ctx.A.upload('/items/1/edit', edit1, ctx.images.png);
    ctx.check('T-F11-02', '保存后跳到商品详情页', r.line, '302 /items/1');
    ctx.check('T-F11-02', '数据库内容已更新', await ctx.q('SELECT title, category_id, price, condition_level, description FROM items WHERE id = 1'),
      '高数同济七版 上下册 送笔记\t1\t19.90\t4\t上下册一起出，附送整理好的期末复习笔记。');
    var img1 = await ctx.q('SELECT image_url FROM items WHERE id = 1');
    ctx.check('T-F11-02', '选择的图片已上传，image_url 为 /uploads/随机名.png', img1, /^\/uploads\/[a-f0-9]{32}\.png$/);
    ctx.check('T-F11-02', '状态、浏览量、想要人数不变', await ctx.q('SELECT i.status, i.views, (SELECT COUNT(*) FROM favorites f WHERE f.item_id = i.id) FROM items i WHERE i.id = 1'), before);
    H = (await ctx.A.get('/items/1')).text;
    ctx.check('T-F11-02', '详情页提示“修改已保存”', H, /flash-success">修改已保存</);
    ctx.check('T-F11-02', '详情页显示新标题', H, /高数同济七版 上下册 送笔记/);
    ctx.check('T-F11-02', '详情页显示新价格 ¥19.90', H, /¥19\.90/);
    ctx.check('T-F11-02', '详情页显示新成色“明显使用痕迹”', H, /明显使用痕迹/);
    ctx.check('T-F11-02', '详情页显示新图片', H, new RegExp('src="' + img1 + '"'));
    ctx.check('T-F11-02', '首页显示新标题', await homeHas('高数同济七版 上下册 送笔记'), true);

    // T-F11-13 不选新图片保留原图；追加新图片时原图仍是封面；勾选删除封面后，剩下的第一张成为封面，旧文件被删除
    var id1 = await ctx.q('SELECT id FROM item_images WHERE item_id = 1 AND url = ?', [img1]);
    H = (await ctx.A.get('/items/1/edit')).text;
    ctx.check('T-F11-13', '编辑页显示现有图片并标为封面', new RegExp('src="' + img1 + '"[^>]*>\\s*<span class="image-badge">封面</span>').test(H), true);
    ctx.check('T-F11-13', '编辑页每张图片都有“删除”多选框', H, new RegExp('name="removeImages" value="' + id1 + '"'));
    r = await ctx.A.post('/items/1/edit', edit1);
    ctx.check('T-F11-13', '不选图片保存：跳到详情页', r.line, '302 /items/1');
    ctx.check('T-F11-13', '不选图片保存：image_url 不变', await ctx.q('SELECT image_url FROM items WHERE id = 1'), img1);
    ctx.check('T-F11-13', '不选图片保存：原图片文件仍在', ctx.uploadExists(img1), true);
    r = await ctx.A.upload('/items/1/edit', edit1, ctx.images.png2);
    var img2 = await ctx.q('SELECT url FROM item_images WHERE item_id = 1 ORDER BY sort_order DESC LIMIT 1');
    ctx.check('T-F11-13', '追加新图片：跳到详情页', r.line, '302 /items/1');
    ctx.check('T-F11-13', '追加新图片：共 2 张，新图排在后面（随机名）', await ctx.q('SELECT COUNT(*) FROM item_images WHERE item_id = 1') === '2' && img2 !== img1 && /^\/uploads\/[a-f0-9]{32}\.png$/.test(img2), true);
    ctx.check('T-F11-13', '追加新图片：封面仍是原图，两个文件都在', (await ctx.q('SELECT image_url FROM items WHERE id = 1')) === img1 && ctx.uploadExists(img1) && ctx.uploadExists(img2), true);
    r = await ctx.A.upload('/items/1/edit', Object.assign({ removeImages: id1 }, edit1));
    ctx.check('T-F11-13', '勾选删除封面：跳到详情页', r.line, '302 /items/1');
    ctx.check('T-F11-13', '勾选删除封面：剩下的新图成为封面', await ctx.q('SELECT image_url FROM items WHERE id = 1'), img2);
    ctx.check('T-F11-13', '勾选删除封面：旧图片文件已删除，记录已删除', !ctx.uploadExists(img1) && (await ctx.q('SELECT COUNT(*) FROM item_images WHERE item_id = 1')) === '1', true);

    // T-F11-03 换分类、勾选删除全部图片也能保存；删除后显示默认图，图片文件被删除
    r = await ctx.A.upload('/items/1/edit', {
      title: '高数同济七版 上下册 送笔记', categoryId: '7', price: '19.9', conditionLevel: '4',
      removeImages: await ctx.q('SELECT id FROM item_images WHERE item_id = 1'), description: '上下册一起出，附送整理好的期末复习笔记。'
    });
    ctx.check('T-F11-03', '保存后跳到详情页', r.line, '302 /items/1');
    ctx.check('T-F11-03', '分类改为 7、image_url 变为 NULL，没有图片记录', await ctx.q('SELECT category_id, image_url, (SELECT COUNT(*) FROM item_images WHERE item_id = 1) FROM items WHERE id = 1'), '7\t\t0');
    ctx.check('T-F11-03', '原图片文件已删除', ctx.uploadExists(img2), false);
    H = (await ctx.A.get('/items/1')).text;
    ctx.check('T-F11-03', '详情页分类显示“其他”', H, /<dd>其他<\/dd>/);
    ctx.check('T-F11-03', '详情页显示默认图', H, /src="\/img\/default-item\.svg"/);

    // T-F11-04 内容不变再次保存仍成功
    var same = {
      title: '高数同济七版 上下册 送笔记', categoryId: '7', price: '19.90', conditionLevel: '4',
      description: '上下册一起出，附送整理好的期末复习笔记。'
    };
    r = await ctx.A.post('/items/1/edit', same);
    ctx.check('T-F11-04', '内容完全不变也跳到详情页', r.line, '302 /items/1');
    ctx.check('T-F11-04', '提示“修改已保存”而不是“商品状态已变化”', (await ctx.A.get('/items/1')).text, /flash-success">修改已保存</);
    ctx.check('T-F11-04', '数据库内容与状态不变', await ctx.q('SELECT title, price, status FROM items WHERE id = 1'), '高数同济七版 上下册 送笔记\t19.90\t1');

    // T-F11-05 已下架的商品可以编辑，保存后仍为已下架
    var v6 = await ctx.q('SELECT views FROM items WHERE id = 6');
    r = await ctx.W.get('/items/6/edit');
    ctx.check('T-F11-05', '已下架的机械键盘可以打开编辑页', r.status, 200);
    r = await ctx.W.post('/items/6/edit', {
      title: '二手机械键盘 青轴 送键帽', categoryId: '2', price: '55', conditionLevel: '3',
      description: '青轴声音比较大，适合自己住的同学，送一套备用键帽。'
    });
    ctx.check('T-F11-05', '保存后跳到详情页', r.line, '302 /items/6');
    ctx.check('T-F11-05', '标题、价格已更新，状态仍为 3，浏览量不变', await ctx.q('SELECT title, price, status, views FROM items WHERE id = 6'),
      '二手机械键盘 青轴 送键帽\t55.00\t3\t' + v6);
    await ctx.W.get('/items/6');
    ctx.check('T-F11-05', '首页仍不显示这件已下架商品', await homeHas('二手机械键盘 青轴 送键帽'), false);

    // T-F11-06 校验不通过：停留在编辑页，保留用户已改的内容，数据库不变
    before = await ctx.q('SELECT title, category_id, price, condition_level, image_url, description FROM items WHERE id = 4');
    r = await ctx.A.post('/items/4/edit', {
      title: '鼠', categoryId: '2', price: '40', conditionLevel: '1',
      description: '改过的描述：静音鼠标，附带接收器。'
    });
    ctx.check('T-F11-06', '标题 1 字：停留在编辑页（200）', r.status, 200);
    ctx.check('T-F11-06', '仍是编辑模式，提交到 /items/4/edit', r.text, /<h1>编辑商品<\/h1>[\s\S]*action="\/items\/4\/edit"/);
    ctx.check('T-F11-06', '提示“标题需要 2–30 个字”', r.text, /field-error">标题需要 2–30 个字</);
    ctx.check('T-F11-06', '只有一条提示', errorCount(r.text), 1);
    ctx.check('T-F11-06', '保留修改后的标题“鼠”', r.text, /name="title" value="鼠"/);
    ctx.check('T-F11-06', '保留修改后的价格 40（不是原来的 45.00）', r.text, /name="price" value="40"/);
    ctx.check('T-F11-06', '保留修改后的成色“全新”', r.text, /value="1" checked/);
    ctx.check('T-F11-06', '保留修改后的描述', r.text, />改过的描述：静音鼠标，附带接收器。<\/textarea>/);
    ctx.check('T-F11-06', '数据库内容不变', await ctx.q('SELECT title, category_id, price, condition_level, image_url, description FROM items WHERE id = 4'), before);

    // T-F11-07 编辑的校验与发布完全相同：价格、分类、成色、图片、描述逐项被拒绝
    var base4 = {
      title: '罗技 M330 静音鼠标', categoryId: '2', price: '45', conditionLevel: '2',
      description: '宿舍夜里用很安静，电池续航好，附带接收器。'
    };
    var editBad = [
      ['价格 100000', { price: '100000' }, /field-error">价格需为 0–99999\.99/],
      ['价格 1.234', { price: '1.234' }, /field-error">价格需为 0–99999\.99/],
      ['分类为空', { categoryId: '' }, /field-error">请选择分类</],
      ['分类不存在 999', { categoryId: '999' }, /field-error">请选择有效的分类</],
      ['分类停用 8', { categoryId: '8' }, /field-error">请选择有效的分类</],
      ['成色 5', { conditionLevel: '5' }, /field-error">请选择成色</],
      ['图片不是图片格式（文本文件）', { __file: 'text' }, /field-error">只能上传 JPG、PNG、GIF、WEBP 格式的图片（第 1 张不是）</],
      ['图片超过 2MB', { __file: 'big' }, /field-error">每张图片不能超过 2MB</],
      ['描述 4 字', { description: '四个字的' }, /field-error">描述需要 5–500 个字</],
      ['标题 31 字', { title: repeat('标', 31) }, /field-error">标题需要 2–30 个字</]
    ];
    for (var j = 0; j < editBad.length; j++) {
      var f = {};
      Object.keys(base4).forEach(function (k) { f[k] = base4[k]; });
      Object.keys(editBad[j][1]).forEach(function (k) { f[k] = editBad[j][1][k]; });
      var file7 = f.__file ? ctx.images[f.__file] : null;
      delete f.__file;
      r = file7 ? await ctx.A.upload('/items/4/edit', f, file7) : await ctx.A.post('/items/4/edit', f);
      ctx.check('T-F11-07', editBad[j][0] + '：停留在编辑页（200）', r.status, 200);
      ctx.check('T-F11-07', editBad[j][0] + '：显示对应提示', r.text, editBad[j][2]);
    }
    ctx.check('T-F11-07', '数据库内容不变', await ctx.q('SELECT title, category_id, price, condition_level, image_url, description FROM items WHERE id = 4'), before);

    // T-F11-08 他人打开编辑页、提交编辑都返回 403，内容不变（NF3、审查 R-06）
    before = await ctx.q('SELECT title, category_id, price, condition_level, image_url, description, status FROM items WHERE id = 4');
    r = await ctx.B.get('/items/4/edit');
    ctx.check('T-F11-08', '李同学打开小张学长鼠标的编辑页：403', r.status, 403);
    ctx.check('T-F11-08', '403 页提示只能编辑自己的商品', r.text, /只能编辑自己发布的商品/);
    ctx.check('T-F11-08', '403 页不出现编辑表单', /name="title"/.test(r.text), false);
    r = await ctx.B.post('/items/4/edit', { title: '被别人改了', categoryId: '7', price: '1', conditionLevel: '4', description: '这是越权修改的描述' });
    ctx.check('T-F11-08', '李同学直接提交编辑：403', r.status, 403);
    r = await ctx.W.post('/items/4/edit', { title: '被别人改了', categoryId: '7', price: '1', conditionLevel: '4', description: '这是越权修改的描述' });
    ctx.check('T-F11-08', '五五开直接提交编辑：403', r.status, 403);
    ctx.check('T-F11-08', '鼠标内容和状态都不变', await ctx.q('SELECT title, category_id, price, condition_level, image_url, description, status FROM items WHERE id = 4'), before);

    // T-F11-09 已售出的商品不能编辑
    before = await ctx.q('SELECT title, price, status FROM items WHERE id = 10');
    r = await ctx.A.get('/items/10/edit');
    ctx.check('T-F11-09', '打开已售出帆布鞋的编辑页跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F11-09', '提示“已售出”的商品不能编辑', (await ctx.A.get('/items/my')).text, /flash-error">“已售出”的商品不能编辑</);
    r = await ctx.A.post('/items/10/edit', { title: '白色帆布鞋 改价', categoryId: '4', price: '10', conditionLevel: '1', description: '直接提交编辑已售出商品' });
    ctx.check('T-F11-09', '直接提交编辑也跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F11-09', '提示“已售出”的商品不能编辑', (await ctx.A.get('/items/my')).text, /flash-error">“已售出”的商品不能编辑</);
    ctx.check('T-F11-09', '帆布鞋标题、价格、状态不变', await ctx.q('SELECT title, price, status FROM items WHERE id = 10'), before);
    r = await ctx.A.get('/items/7/edit');
    ctx.check('T-F11-09', '刚标记已售出的台灯同样不能编辑', r.line, '302 /items/my');
    await ctx.A.get('/items/my');

    // T-F11-10 违规下架的商品不能编辑
    before = await ctx.q('SELECT title, price, status, takedown_reason FROM items WHERE id = 14');
    r = await ctx.W.get('/items/14/edit');
    ctx.check('T-F11-10', '打开违规下架防晒喷雾的编辑页跳回我的发布', r.line, '302 /items/my');
    ctx.check('T-F11-10', '提示“违规下架”的商品不能编辑', (await ctx.W.get('/items/my')).text, /flash-error">“违规下架”的商品不能编辑</);
    r = await ctx.W.post('/items/14/edit', { title: '防晒喷雾 已整改', categoryId: '6', price: '15', conditionLevel: '2', description: '直接提交编辑违规下架商品' });
    ctx.check('T-F11-10', '直接提交编辑也跳回我的发布', r.line, '302 /items/my');
    await ctx.W.get('/items/my');
    ctx.check('T-F11-10', '标题、价格、状态、下架原因不变', await ctx.q('SELECT title, price, status, takedown_reason FROM items WHERE id = 14'), before);

    // T-F11-11 原分类被停用时必须改选启用的分类
    await ctx.q('UPDATE categories SET is_enabled = 0 WHERE id = 6');
    r = await ctx.A.get('/items/13/edit');
    ctx.check('T-F11-11', '分类“美妆个护”停用后仍能打开洗面奶的编辑页', r.status, 200);
    ctx.check('T-F11-11', '分类下拉里没有停用的“美妆个护”', /<option value="6"/.test(r.text), false);
    ctx.check('T-F11-11', '分类下拉没有预选任何分类', /<option value="\d+" selected>/.test(r.text), false);
    r = await ctx.A.post('/items/13/edit', { title: '未拆封洗面奶 两支', categoryId: '6', price: '30', conditionLevel: '1', description: '活动送的，没拆封，保质期到明年。' });
    ctx.check('T-F11-11', '仍提交原分类 6：停留在编辑页', r.status, 200);
    ctx.check('T-F11-11', '提示“请选择有效的分类”', r.text, /field-error">请选择有效的分类</);
    ctx.check('T-F11-11', '分类仍为 6', await ctx.q('SELECT category_id FROM items WHERE id = 13'), '6');
    r = await ctx.A.post('/items/13/edit', { title: '未拆封洗面奶 两支', categoryId: '3', price: '30', conditionLevel: '1', description: '活动送的，没拆封，保质期到明年。' });
    ctx.check('T-F11-11', '改选“生活用品”后保存成功', r.line, '302 /items/13');
    ctx.check('T-F11-11', '分类变为 3，状态仍为 1', await ctx.q('SELECT category_id, status FROM items WHERE id = 13'), '3\t1');
    await ctx.A.get('/items/13');
    await ctx.q('UPDATE categories SET is_enabled = 1 WHERE id = 6');

    // T-F11-12 未登录跳登录页、管理员 403、商品不存在 404
    r = await ctx.guest.get('/items/4/edit');
    ctx.check('T-F11-12', '游客打开编辑页跳到登录页并带 next', r.line, '302 /login?next=%2Fitems%2F4%2Fedit');
    r = await ctx.guest.post('/items/4/edit', base4);
    ctx.check('T-F11-12', '游客提交编辑跳到登录页', r.line, /^302 \/login/);
    r = await ctx.admin.get('/items/4/edit');
    ctx.check('T-F11-12', '管理员打开编辑页：403', r.status, 403);
    r = await ctx.A.get('/items/99999/edit');
    ctx.check('T-F11-12', '编辑不存在的商品 99999：404', r.status, 404);
    r = await ctx.A.post('/items/99999/edit', base4);
    ctx.check('T-F11-12', '提交编辑不存在的商品：404', r.status, 404);
    ctx.check('T-F11-12', '鼠标内容不变', await ctx.q('SELECT title, price FROM items WHERE id = 4'), '罗技 M330 静音鼠标\t45.00');

    // T-F11-14 编辑时张数超过 9 张被拒绝；只能删除本商品的图片（V1.9）
    var nine4 = [];
    for (var n4 = 0; n4 < 8; n4++) {
      nine4.push({ buf: Buffer.concat([ctx.images.png.buf, Buffer.from([n4])]), type: 'image/png', name: n4 + '.png' });
    }
    r = await ctx.A.upload('/items/4/edit', base4, nine4);
    ctx.check('T-F11-14', '准备：鼠标先上传 8 张', r.line + ' ' + await ctx.q('SELECT COUNT(*) FROM item_images WHERE item_id = 4'), '302 /items/4 8');
    var f4 = ctx.uploads().length;
    r = await ctx.A.upload('/items/4/edit', base4, [ctx.images.png, ctx.images.jpg]);
    ctx.check('T-F11-14', '已有 8 张再加 2 张：停留在编辑页并提示还能添加几张',
      r.status === 200 && /field-error">每件商品最多 9 张图片：已保留 8 张，最多还能添加 1 张</.test(r.text), true);
    ctx.check('T-F11-14', '仍是 8 张，没有新文件', await ctx.q('SELECT COUNT(*) FROM item_images WHERE item_id = 4') + ' ' + (ctx.uploads().length - f4), '8 0');
    var del2 = (await ctx.rows('SELECT id FROM item_images WHERE item_id = 4 ORDER BY sort_order LIMIT 2')).map(function (x) { return String(x.id); });
    r = await ctx.A.upload('/items/4/edit', Object.assign({ removeImages: del2 }, base4), [ctx.images.png, ctx.images.jpg, ctx.images.gif]);
    ctx.check('T-F11-14', '勾选删除 2 张、同时添加 3 张（共 9 张）：保存成功', r.line + ' ' + await ctx.q('SELECT COUNT(*) FROM item_images WHERE item_id = 4'), '302 /items/4 9');
    var otherImg = await ctx.q('SELECT id FROM item_images WHERE item_id = 4 ORDER BY sort_order LIMIT 1');
    r = await ctx.B.upload('/items/12/edit', Object.assign({ removeImages: otherImg }, {
      title: '加厚瑜伽垫 10mm', categoryId: '5', price: '25', conditionLevel: '2', description: '体育课买的，用过几次，已清洗。'
    }));
    ctx.check('T-F11-14', 'lisi 编辑自己的商品时提交 zhangsan 商品的图片 id：保存成功但不影响别人的图片',
      r.line + ' ' + await ctx.q('SELECT COUNT(*) FROM item_images WHERE id = ?', [otherImg]), '302 /items/12 1');
    r = await ctx.B.upload('/items/4/edit', Object.assign({ removeImages: otherImg }, base4));
    ctx.check('T-F11-14', 'lisi 提交编辑 zhangsan 的商品并要求删图：403，图片仍在',
      r.status + ' ' + await ctx.q('SELECT COUNT(*) FROM item_images WHERE item_id = 4'), '403 9');
  }
};
