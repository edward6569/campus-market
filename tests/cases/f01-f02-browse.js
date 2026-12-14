// M4 测试用例：商品浏览（F1 商品列表、F2 商品详情）
// 演示数据：首页初始可见 11 件，按发布时间从新到旧为 1,16,2,4,7,11,13,8,5,9,12
// 组内用例按顺序执行、共享数据；会改数据的用例（F1-16 起）都在用例内自己恢复或只影响新建的商品

var SEED_ORDER = '1,16,2,4,7,11,13,8,5,9,12';

// 首页上商品卡片的编号，按页面顺序用逗号连接
function cardIds(html) {
  var ids = [];
  var re = /class="card" href="\/items\/(\d+)"/g;
  var m = re.exec(html);
  while (m) {
    ids.push(m[1]);
    m = re.exec(html);
  }
  return ids.join(',');
}

// 取出某件商品卡片的 HTML（从链接到 </a>）
function cardHtml(html, id) {
  var start = html.indexOf('class="card" href="/items/' + id + '"');
  if (start === -1) {
    return '';
  }
  var end = html.indexOf('</a>', start);
  return html.slice(start, end);
}

function has(html, text) {
  return html.indexOf(text) !== -1;
}

async function views(ctx, id) {
  return Number(await ctx.q('SELECT views FROM items WHERE id = ?', [id]));
}

module.exports = {
  title: '商品浏览（F1、F2）',
  run: async function (ctx) {
    var r, body, html, before, i, list, c, id;

    // ================= F1 商品列表 =================

    // T-F1-01 游客打开首页：只显示在售且卖家未封禁的商品，按发布时间从新到旧
    r = await ctx.guest.get('/');
    ctx.check('T-F1-01', '首页状态码', r.status, 200);
    ctx.check('T-F1-01', '卡片数量', ctx.cardCount(r.text), 11);
    ctx.check('T-F1-01', '卡片顺序（最新在前）', cardIds(r.text), SEED_ORDER);
    ctx.check('T-F1-01', '不显示已售出 3、10', /(^|,)(3|10)(,|$)/.test(cardIds(r.text)), false);
    ctx.check('T-F1-01', '不显示已下架 6、违规下架 14', /(^|,)(6|14)(,|$)/.test(cardIds(r.text)), false);
    ctx.check('T-F1-01', '不显示封禁卖家的商品 15', /(^|,)15(,|$)/.test(cardIds(r.text)), false);
    ctx.check('T-F1-01', '数据库中商品 15 仍是在售、卖家已封禁',
      await ctx.q('SELECT i.status AS item_status, u.status AS user_status FROM items i JOIN users u ON u.id = i.user_id WHERE i.id = 15'), '1\t0');

    // T-F1-02 分类导航只显示启用的分类，按排序号排列
    body = ctx.body(r.text);
    list = [];
    var chipRe = /href="\/\?category=(\d+)"[^>]*>([^<]+)<\/a>/g;
    c = chipRe.exec(body);
    while (c) {
      list.push(c[2]);
      c = chipRe.exec(body);
    }
    ctx.check('T-F1-02', '分类导航（启用分类，按排序）', list.join(','), '教材书籍,数码电子,生活用品,服饰鞋包,运动户外,美妆个护,其他');
    ctx.check('T-F1-02', '导航不含停用分类“票券卡券”', has(body, '票券卡券'), false);
    ctx.check('T-F1-02', '“全部”处于选中状态', /href="\/" class="chip active"/.test(body), true);

    // T-F1-03 商品卡片内容：图片、标题、价格、成色、卖家昵称、N 人想要，点击进入详情
    html = cardHtml(r.text, 1);
    ctx.check('T-F1-03', '卡片链接到详情页 /items/1', html !== '', true);
    ctx.check('T-F1-03', '图片（未填图片用默认图）', has(html, 'src="/img/default-item.svg"'), true);
    ctx.check('T-F1-03', '标题', has(html, '高等数学 同济第七版 上下册'), true);
    ctx.check('T-F1-03', '价格 ¥25', has(html, '¥25'), true);
    ctx.check('T-F1-03', '成色', has(html, '轻微使用痕迹'), true);
    ctx.check('T-F1-03', '卖家昵称', has(html, '小张学长'), true);
    ctx.check('T-F1-03', '想要人数（seed 中 2 人想要）', has(html, '2 人想要'), true);
    html = cardHtml(r.text, 5);
    ctx.check('T-F1-03', 'iPad 价格 ¥1350、2 人想要', has(html, '¥1350') && has(html, '2 人想要'), true);

    // T-F1-04 价格为 0 的商品卡片显示“免费送”
    html = cardHtml(r.text, 2);
    ctx.check('T-F1-04', '黄皮书卡片显示“免费送”', has(html, '免费送'), true);
    ctx.check('T-F1-04', '不显示 ¥0', /¥0(\D|$)/.test(html), false);
    ctx.check('T-F1-04', '数据库价格为 0', await ctx.q('SELECT price FROM items WHERE id = 2'), '0.00');

    // T-F1-05 登录用户看到的首页与游客一致（包含自己的在售商品）
    r = await ctx.B.get('/');
    ctx.check('T-F1-05', '李同学看到的卡片顺序', cardIds(r.text), SEED_ORDER);
    r = await ctx.admin.get('/');
    ctx.check('T-F1-05', '管理员看到的卡片顺序', cardIds(r.text), SEED_ORDER);

    // T-F1-06 按分类筛选：只出现该分类的在售商品
    r = await ctx.guest.get('/?category=1');
    ctx.check('T-F1-06', '教材书籍：1、2（不含已售出 3）', cardIds(r.text), '1,2');
    ctx.check('T-F1-06', '“教材书籍”处于选中状态', /href="\/\?category=1" class="chip active"/.test(r.text), true);
    r = await ctx.guest.get('/?category=2');
    ctx.check('T-F1-06', '数码电子：4、5（不含已下架 6）', cardIds(r.text), '4,5');
    r = await ctx.guest.get('/?category=6');
    ctx.check('T-F1-06', '美妆个护：13（不含违规下架 14）', cardIds(r.text), '13');
    r = await ctx.guest.get('/?category=7');
    ctx.check('T-F1-06', '其他：16（不含封禁卖家的 15）', cardIds(r.text), '16');

    // T-F1-07 停用分类：导航不显示；直接用 category=8 访问时页面正常、提示没有结果
    r = await ctx.guest.get('/?category=8');
    ctx.check('T-F1-07', '状态码', r.status, 200);
    ctx.check('T-F1-07', '卡片数量', ctx.cardCount(r.text), 0);
    ctx.check('T-F1-07', '提示“没有找到相关闲置”', has(r.text, '没有找到相关闲置'), true);
    ctx.check('T-F1-07', '页面不出现“票券卡券”', has(ctx.body(r.text), '票券卡券'), false);

    // T-F1-08 非法 category 参数：页面正常，按“全部”显示；不存在的分类 id 显示没有结果
    var bad = ['abc', '0', '-1', '1.5', '1%27%20OR%20%271%27%3D%271', '', '1&category=2'];
    for (i = 0; i < bad.length; i++) {
      r = await ctx.guest.get('/?category=' + bad[i]);
      ctx.check('T-F1-08', 'category=' + decodeURIComponent(bad[i]) + ' 状态码', r.status, 200);
      ctx.check('T-F1-08', 'category=' + decodeURIComponent(bad[i]) + ' 按全部显示 11 件', ctx.cardCount(r.text), 11);
    }
    r = await ctx.guest.get('/?category=999');
    ctx.check('T-F1-08', 'category=999 状态码', r.status, 200);
    ctx.check('T-F1-08', 'category=999 提示没有结果', has(r.text, '没有找到相关闲置') && ctx.cardCount(r.text) === 0, true);
    ctx.check('T-F1-08', '不显示程序错误', has(r.text, '服务器出错'), false);

    // T-F1-09 关键字搜索标题
    r = await ctx.guest.get('/?q=' + encodeURIComponent('高数'));
    ctx.check('T-F1-09', '搜“高数”只出现商品 1', cardIds(r.text), '1');
    ctx.check('T-F1-09', '显示“高数”的搜索结果：1 件', has(r.text, '“高数”的搜索结果：1 件'), true);
    ctx.check('T-F1-09', '搜索框保留关键字', has(r.text, 'name="q" value="高数"'), true);
    r = await ctx.guest.get('/?q=' + encodeURIComponent('鼠标'));
    ctx.check('T-F1-09', '搜“鼠标”只出现商品 4', cardIds(r.text), '4');

    // T-F1-10 关键字搜索描述（标题里没有，描述里有）
    r = await ctx.guest.get('/?q=' + encodeURIComponent('图书馆'));
    ctx.check('T-F1-10', '搜“图书馆”（只在商品 1 描述中）', cardIds(r.text), '1');
    r = await ctx.guest.get('/?q=' + encodeURIComponent('宿舍'));
    ctx.check('T-F1-10', '搜“宿舍”：标题含（7）或描述含（4、8），不含已下架的 6', cardIds(r.text), '4,7,8');

    // T-F1-11 分类和关键字同时使用
    r = await ctx.guest.get('/?category=1&q=' + encodeURIComponent('免费'));
    ctx.check('T-F1-11', '教材书籍 + “免费”：商品 2', cardIds(r.text), '2');
    ctx.check('T-F1-11', '搜索框带上当前分类', has(r.text, 'name="category" value="1"'), true);
    ctx.check('T-F1-11', '分类链接带上关键字', has(r.text, 'href="/?category=2&amp;q=' + encodeURIComponent('免费') + '"'), true);
    r = await ctx.guest.get('/?category=2&q=' + encodeURIComponent('免费'));
    ctx.check('T-F1-11', '数码电子 + “免费”：没有结果', ctx.cardCount(r.text) + ' ' + has(r.text, '没有找到相关闲置'), '0 true');

    // T-F1-12 搜索结果不包含已售出、已下架、违规下架、卖家被封禁的商品
    var hiddenWords = ['实验报告', '键盘', '帆布鞋', '防晒', '会员'];
    for (i = 0; i < hiddenWords.length; i++) {
      r = await ctx.guest.get('/?q=' + encodeURIComponent(hiddenWords[i]));
      ctx.check('T-F1-12', '搜“' + hiddenWords[i] + '”没有结果', ctx.cardCount(r.text) + ' ' + has(r.text, '没有找到相关闲置'), '0 true');
    }

    // T-F1-13 没有结果时的提示
    r = await ctx.guest.get('/?q=' + encodeURIComponent('不存在的宝贝xyz'));
    ctx.check('T-F1-13', '状态码', r.status, 200);
    ctx.check('T-F1-13', '卡片数量', ctx.cardCount(r.text), 0);
    ctx.check('T-F1-13', '提示“没有找到相关闲置”', has(r.text, '没有找到相关闲置'), true);
    ctx.check('T-F1-13', '显示搜索结果 0 件', has(r.text, '的搜索结果：0 件'), true);

    // T-F1-14 单引号、SQL 注入式输入：页面正常显示，不报错，不多出商品（NF2）
    var quotes = ["'", "高数'", "' OR '1'='1", "'; DROP TABLE items; -- ", '"'];
    for (i = 0; i < quotes.length; i++) {
      r = await ctx.guest.get('/?q=' + encodeURIComponent(quotes[i]));
      ctx.check('T-F1-14', '搜 ' + quotes[i] + ' 状态码', r.status, 200);
      ctx.check('T-F1-14', '搜 ' + quotes[i] + ' 无结果且无报错',
        ctx.cardCount(r.text) + ' ' + has(r.text, '没有找到相关闲置') + ' ' + has(r.text, '服务器出错'), '0 true false');
    }
    ctx.check('T-F1-14', 'items 表仍是 16 条', await ctx.q('SELECT COUNT(*) FROM items'), 16);

    // T-F1-15 % 和 _ 不当作通配符（审查 R-05）
    r = await ctx.guest.get('/?q=' + encodeURIComponent('%'));
    ctx.check('T-F1-15', '搜“%”只出现描述含“92%”的 iPad', cardIds(r.text), '5');
    r = await ctx.guest.get('/?q=' + encodeURIComponent('92%'));
    ctx.check('T-F1-15', '搜“92%”只出现 iPad', cardIds(r.text), '5');
    r = await ctx.guest.get('/?q=' + encodeURIComponent('_'));
    ctx.check('T-F1-15', '搜“_”没有结果', ctx.cardCount(r.text) + ' ' + has(r.text, '没有找到相关闲置'), '0 true');
    r = await ctx.guest.get('/?q=' + encodeURIComponent('高_'));
    ctx.check('T-F1-15', '搜“高_”没有结果（_ 不匹配任意字符）', ctx.cardCount(r.text), 0);
    r = await ctx.guest.get('/?q=' + encodeURIComponent('\\'));
    ctx.check('T-F1-15', '搜“\\”页面正常、没有结果', r.status + ' ' + ctx.cardCount(r.text), '200 0');

    // T-F1-16 关键字中的 HTML 被转义显示（审查 R-08）
    r = await ctx.guest.get('/?q=' + encodeURIComponent('<script>alert(1)</script>'));
    ctx.check('T-F1-16', '状态码', r.status, 200);
    ctx.check('T-F1-16', '页面中是转义后的文字', has(r.text, '&lt;script&gt;alert(1)&lt;/script&gt;'), true);
    ctx.check('T-F1-16', '页面中没有原样的 <script>alert(1)', has(r.text, '<script>alert(1)'), false);

    // T-F1-17 关键字前后空格忽略，只输入空格等同于不搜索
    r = await ctx.guest.get('/?q=' + encodeURIComponent('  高数  '));
    ctx.check('T-F1-17', '搜“  高数  ”结果同“高数”', cardIds(r.text), '1');
    r = await ctx.guest.get('/?q=' + encodeURIComponent('   '));
    ctx.check('T-F1-17', '只输入空格时显示全部 11 件', cardIds(r.text), SEED_ORDER);
    ctx.check('T-F1-17', '只输入空格时不显示“搜索结果”', has(r.text, '的搜索结果'), false);

    // T-F1-18 新发布的商品排在首页最前面；标记已售出后从首页消失
    r = await ctx.A.post('/items', {
      title: '浏览测试 新发布的书',
      categoryId: '1',
      price: '10',
      conditionLevel: '2',
      imageUrl: '',
      description: '用于测试首页排序的新商品'
    });
    ctx.check('T-F1-18', '发布后跳到我的发布', r.line, '302 /items/my');
    id = await ctx.q("SELECT id FROM items WHERE title = '浏览测试 新发布的书' AND user_id = 2 AND status = 1");
    ctx.check('T-F1-18', 'items 表多一条在售记录', /^\d+$/.test(id), true);
    r = await ctx.guest.get('/');
    ctx.check('T-F1-18', '首页 12 件，新商品排第一', cardIds(r.text), id + ',' + SEED_ORDER);
    r = await ctx.A.post('/items/' + id + '/status', { action: 'sold' });
    ctx.check('T-F1-18', '标记已售出', r.line, '302 /items/my');
    r = await ctx.guest.get('/');
    ctx.check('T-F1-18', '已售出后首页恢复 11 件', cardIds(r.text), SEED_ORDER);

    // T-F1-19 卖家下架后首页和搜索都看不到，重新上架后恢复显示
    r = await ctx.A.post('/items/7/status', { action: 'off' });
    ctx.check('T-F1-19', '下架台灯', r.line + ' ' + await ctx.q('SELECT status FROM items WHERE id = 7'), '302 /items/my 3');
    r = await ctx.guest.get('/');
    ctx.check('T-F1-19', '首页不再显示 7', cardIds(r.text), '1,16,2,4,11,13,8,5,9,12');
    r = await ctx.guest.get('/?q=' + encodeURIComponent('台灯'));
    ctx.check('T-F1-19', '搜“台灯”没有结果', ctx.cardCount(r.text), 0);
    r = await ctx.A.post('/items/7/status', { action: 'on' });
    ctx.check('T-F1-19', '重新上架', r.line + ' ' + await ctx.q('SELECT status FROM items WHERE id = 7'), '302 /items/my 1');
    r = await ctx.guest.get('/');
    ctx.check('T-F1-19', '首页恢复 11 件', cardIds(r.text), SEED_ORDER);

    // T-F1-20 停用有商品的分类：导航不显示该分类，商品照常显示和被搜索到（M1 默认规则 6）
    r = await ctx.admin.post('/admin/categories/7/toggle', {});
    ctx.check('T-F1-20', '停用“其他”', r.line + ' ' + await ctx.q('SELECT is_enabled FROM categories WHERE id = 7'), '302 /admin/categories 0');
    r = await ctx.guest.get('/');
    ctx.check('T-F1-20', '导航不再显示“其他”', has(ctx.body(r.text), '>其他</a>'), false);
    ctx.check('T-F1-20', '自行车 16 仍在首页', cardIds(r.text), SEED_ORDER);
    r = await ctx.guest.get('/?q=' + encodeURIComponent('自行车'));
    ctx.check('T-F1-20', '仍能搜到自行车', cardIds(r.text), '16');
    r = await ctx.admin.post('/admin/categories/7/toggle', {});
    ctx.check('T-F1-20', '恢复启用', await ctx.q('SELECT is_enabled FROM categories WHERE id = 7'), 1);
    r = await ctx.guest.get('/');
    ctx.check('T-F1-20', '导航重新显示“其他”', has(ctx.body(r.text), '>其他</a>'), true);

    // ================= F2 商品详情 =================

    // T-F2-01 游客查看在售商品：显示完整信息，浏览量 +1
    before = await views(ctx, 1);
    r = await ctx.guest.get('/items/1');
    body = ctx.body(r.text);
    ctx.check('T-F2-01', '状态码', r.status, 200);
    ctx.check('T-F2-01', '标题', has(body, '<h1>高等数学 同济第七版 上下册</h1>'), true);
    ctx.check('T-F2-01', '价格', has(body, '¥25'), true);
    ctx.check('T-F2-01', '成色、分类', has(body, '轻微使用痕迹') && has(body, '<dd>教材书籍</dd>'), true);
    ctx.check('T-F2-01', '描述', has(body, '大一用过的高数教材，上下册一起出。'), true);
    ctx.check('T-F2-01', '发布时间（yyyy-mm-dd hh:mm）', /发布时间<\/dt><dd>\d{4}-\d{2}-\d{2} \d{2}:\d{2}<\/dd>/.test(body), true);
    ctx.check('T-F2-01', '卖家昵称链接到个人主页并带“已认证”',
      has(body, '<a href="/users/2">小张学长</a>') && has(body, '已认证'), true);
    ctx.check('T-F2-01', '大图（默认图）', has(body, 'src="/img/default-item.svg"'), true);
    ctx.check('T-F2-01', '页面浏览量为原值 +1、2 人想要', has(body, (before + 1) + ' 次浏览 · 2 人想要'), true);
    ctx.check('T-F2-01', '数据库浏览量 +1', await views(ctx, 1), before + 1);
    ctx.check('T-F2-01', '留言区显示 2 条留言', has(body, '留言（2）') && has(body, '还在吗？可以便宜点吗？') && has(body, '在的，23 出给你～'), true);
    ctx.check('T-F2-01', '卖家的回复带“卖家”标识', has(body, 'tag-seller">卖家'), true);

    // T-F2-02 游客查看在售商品：“我想要”“私信卖家”和留言入口都指向登录页
    ctx.check('T-F2-02', '“我想要”跳登录', has(body, 'href="/login?next=/items/1">我想要'), true);
    ctx.check('T-F2-02', '“私信卖家”跳登录', has(body, 'href="/login?next=/items/1">私信卖家'), true);
    ctx.check('T-F2-02', '留言区提示登录后可以留言', has(body, '<a href="/login?next=/items/1">登录</a> 后可以留言'), true);
    ctx.check('T-F2-02', '没有留言输入框', has(body, 'name="content"'), false);

    // T-F2-03 登录用户查看他人在售商品：有想要、私信按钮和留言框，浏览量 +1
    before = await views(ctx, 4);
    r = await ctx.B.get('/items/4');
    body = ctx.body(r.text);
    ctx.check('T-F2-03', '状态码', r.status, 200);
    ctx.check('T-F2-03', '“我想要”按钮', has(body, 'action="/items/4/favorite"') && has(body, '我想要'), true);
    ctx.check('T-F2-03', '“私信卖家”按钮', has(body, 'action="/items/4/chat"'), true);
    ctx.check('T-F2-03', '留言框', has(body, 'action="/items/4/messages"') && has(body, 'name="content"'), true);
    ctx.check('T-F2-03', '没有编辑按钮', has(body, '/items/4/edit'), false);
    ctx.check('T-F2-03', '没有留言时提示“还没有留言”', has(body, '还没有留言'), true);
    ctx.check('T-F2-03', '数据库浏览量 +1', await views(ctx, 4), before + 1);

    // T-F2-04 已想要过的用户再看详情显示“取消想要”
    r = await ctx.W.get('/items/1');
    body = ctx.body(r.text);
    ctx.check('T-F2-04', '五五开（已想要商品 1）看到“取消想要”', has(body, '取消想要'), true);
    ctx.check('T-F2-04', '不显示“我想要”', has(body, '我想要'), false);

    // T-F2-05 价格为 0 的商品详情显示“免费送”
    r = await ctx.guest.get('/items/2');
    body = ctx.body(r.text);
    ctx.check('T-F2-05', '显示“免费送”', has(body, 'detail-price free">免费送'), true);
    ctx.check('T-F2-05', '不显示 ¥0', /¥0(\D|$)/.test(body), false);

    // T-F2-06 每打开一次 +1：同一游客连续打开两次、另一个游客再打开一次，共 +3
    before = await views(ctx, 16);
    await ctx.guest.get('/items/16');
    await ctx.guest.get('/items/16');
    await ctx.newClient().get('/items/16');
    ctx.check('T-F2-06', '数据库浏览量 +3', await views(ctx, 16), before + 3);

    // T-F2-07 卖家本人查看自己的商品：浏览量不变，显示管理入口而不是想要/私信
    before = await views(ctx, 1);
    await ctx.A.get('/items/1');
    r = await ctx.A.get('/items/1');
    body = ctx.body(r.text);
    ctx.check('T-F2-07', '数据库浏览量不变', await views(ctx, 1), before);
    ctx.check('T-F2-07', '页面浏览量为原值', has(body, before + ' 次浏览'), true);
    ctx.check('T-F2-07', '显示“编辑”和“管理我的发布”', has(body, 'href="/items/1/edit"') && has(body, '管理我的发布'), true);
    ctx.check('T-F2-07', '不显示想要和私信按钮', has(body, '我想要') || has(body, '私信卖家'), false);

    // T-F2-08 管理员查看在售商品：浏览量不变，显示“违规下架”，没有想要/私信/留言框
    before = await views(ctx, 1);
    r = await ctx.admin.get('/items/1');
    body = ctx.body(r.text);
    ctx.check('T-F2-08', '状态码', r.status, 200);
    ctx.check('T-F2-08', '数据库浏览量不变', await views(ctx, 1), before);
    ctx.check('T-F2-08', '显示违规下架表单', has(body, 'action="/admin/items/1/takedown"'), true);
    ctx.check('T-F2-08', '不显示想要、私信、留言框',
      has(body, '我想要') || has(body, '私信卖家') || has(body, 'name="content"'), false);

    // T-F2-09 已售出商品：他人可以查看，标明“已售出”，没有想要/私信/留言框，浏览量照常 +1
    before = await views(ctx, 3);
    r = await ctx.B.get('/items/3');
    body = ctx.body(r.text);
    ctx.check('T-F2-09', '李同学打开状态码', r.status, 200);
    ctx.check('T-F2-09', '显示标题', has(body, '大学物理实验报告册（全新未写）'), true);
    ctx.check('T-F2-09', '标明“已售出”', has(body, 'status-banner status-2">') && has(body, '已售出'), true);
    ctx.check('T-F2-09', '没有想要、私信、留言框',
      has(body, '我想要') || has(body, '私信卖家') || has(body, 'name="content"'), false);
    ctx.check('T-F2-09', '数据库浏览量 +1', await views(ctx, 3), before + 1);
    r = await ctx.guest.get('/items/3');
    body = ctx.body(r.text);
    ctx.check('T-F2-09', '游客可以查看并看到“已售出”', r.status + ' ' + has(body, '已售出'), '200 true');
    ctx.check('T-F2-09', '游客页面没有想要、私信、留言入口',
      has(body, '我想要') || has(body, '私信卖家') || has(body, '后可以留言'), false);

    // T-F2-10 卖家查看自己已售出的商品：可以看，没有编辑按钮，浏览量不变
    before = await views(ctx, 10);
    r = await ctx.A.get('/items/10');
    body = ctx.body(r.text);
    ctx.check('T-F2-10', '显示标题和“已售出”', has(body, '白色帆布鞋 39 码') && has(body, '已售出'), true);
    ctx.check('T-F2-10', '没有编辑按钮', has(body, '/items/10/edit'), false);
    ctx.check('T-F2-10', '数据库浏览量不变', await views(ctx, 10), before);

    // T-F2-11 已下架商品：游客和其他用户看到“宝贝已下架”，看不到商品内容
    var others = [['游客', ctx.guest], ['李同学', ctx.B], ['小张学长', ctx.A]];
    for (i = 0; i < others.length; i++) {
      r = await others[i][1].get('/items/6');
      body = ctx.body(r.text);
      ctx.check('T-F2-11', others[i][0] + ' 看到“宝贝已下架”', has(body, '<h1>宝贝已下架</h1>'), true);
      ctx.check('T-F2-11', others[i][0] + ' 看不到标题和描述', has(body, '二手机械键盘') || has(body, '青轴声音'), false);
    }
    ctx.check('T-F2-11', '商品状态仍为已下架', await ctx.q('SELECT status FROM items WHERE id = 6'), 3);

    // T-F2-12 已下架商品：发布人本人可以正常查看，有编辑入口，浏览量不变
    before = await views(ctx, 6);
    r = await ctx.W.get('/items/6');
    body = ctx.body(r.text);
    ctx.check('T-F2-12', '五五开看到标题', has(body, '<h1>二手机械键盘 青轴</h1>'), true);
    ctx.check('T-F2-12', '标明“已下架”', has(body, 'status-banner status-3">') && has(body, '已下架'), true);
    ctx.check('T-F2-12', '有编辑按钮', has(body, 'href="/items/6/edit"'), true);
    ctx.check('T-F2-12', '不是“宝贝已下架”提示页', has(body, '<h1>宝贝已下架</h1>'), false);
    ctx.check('T-F2-12', '数据库浏览量不变', await views(ctx, 6), before);

    // T-F2-13 已下架商品：管理员可以正常查看，浏览量不变
    before = await views(ctx, 6);
    r = await ctx.admin.get('/items/6');
    body = ctx.body(r.text);
    ctx.check('T-F2-13', '管理员看到标题和描述', has(body, '<h1>二手机械键盘 青轴</h1>') && has(body, '青轴声音比较大'), true);
    ctx.check('T-F2-13', '有违规下架表单', has(body, 'action="/admin/items/6/takedown"'), true);
    ctx.check('T-F2-13', '数据库浏览量不变', await views(ctx, 6), before);

    // T-F2-14 违规下架商品：游客和其他用户看到“宝贝已下架”
    others = [['游客', ctx.guest], ['李同学', ctx.B]];
    for (i = 0; i < others.length; i++) {
      r = await others[i][1].get('/items/14');
      body = ctx.body(r.text);
      ctx.check('T-F2-14', others[i][0] + ' 看到“宝贝已下架”', has(body, '<h1>宝贝已下架</h1>'), true);
      ctx.check('T-F2-14', others[i][0] + ' 看不到标题和下架原因', has(body, '防晒喷雾') || has(body, '多名同学反馈'), false);
    }

    // T-F2-15 违规下架商品：发布人看到状态和原因但不能编辑；管理员看到“恢复商品”
    r = await ctx.W.get('/items/14');
    body = ctx.body(r.text);
    ctx.check('T-F2-15', '五五开看到标题', has(body, '<h1>防晒喷雾 用过一次</h1>'), true);
    ctx.check('T-F2-15', '显示“违规下架”及原因', has(body, '违规下架') && has(body, '商品描述与实物不符，多名同学反馈'), true);
    ctx.check('T-F2-15', '没有编辑按钮', has(body, '/items/14/edit'), false);
    r = await ctx.admin.get('/items/14');
    body = ctx.body(r.text);
    ctx.check('T-F2-15', '管理员看到标题和原因', has(body, '<h1>防晒喷雾 用过一次</h1>') && has(body, '多名同学反馈'), true);
    ctx.check('T-F2-15', '管理员看到“恢复商品”', has(body, 'action="/admin/items/14/restore"'), true);

    // T-F2-16 卖家被封禁：除管理员外都看到“宝贝已下架”，管理员能看到并有封禁提示
    others = [['游客', ctx.guest], ['小张学长', ctx.A]];
    for (i = 0; i < others.length; i++) {
      r = await others[i][1].get('/items/15');
      body = ctx.body(r.text);
      ctx.check('T-F2-16', others[i][0] + ' 看到“宝贝已下架”', has(body, '<h1>宝贝已下架</h1>'), true);
      ctx.check('T-F2-16', others[i][0] + ' 看不到标题', has(body, '各类视频会员账号低价出'), false);
    }
    var zl = ctx.newClient('zhaoliu');
    r = await zl.login('zhaoliu');
    ctx.check('T-F2-16', '封禁的卖家本人无法登录（停留在登录页）', r.status, 200);
    r = await zl.get('/items/15');
    ctx.check('T-F2-16', '卖家本人打开也是“宝贝已下架”', has(ctx.body(r.text), '<h1>宝贝已下架</h1>'), true);
    before = await views(ctx, 15);
    r = await ctx.admin.get('/items/15');
    body = ctx.body(r.text);
    ctx.check('T-F2-16', '管理员看到标题', has(body, '<h1>各类视频会员账号低价出</h1>'), true);
    ctx.check('T-F2-16', '管理员看到“卖家已被封禁”提示', has(body, '卖家已被封禁'), true);
    ctx.check('T-F2-16', '管理员查看浏览量不变', await views(ctx, 15), before);

    // T-F2-17 商品不存在：显示 404 页面
    var missing = [['游客', ctx.guest], ['小张学长', ctx.A], ['管理员', ctx.admin]];
    for (i = 0; i < missing.length; i++) {
      r = await missing[i][1].get('/items/9999');
      ctx.check('T-F2-17', missing[i][0] + ' 打开 /items/9999 状态码', r.status, 404);
      ctx.check('T-F2-17', missing[i][0] + ' 看到“页面不存在”', has(r.text, '页面不存在'), true);
    }

    // T-F2-18 id 不是正整数：显示 404 页面，不报错
    var badIds = ['abc', '0', '-1', '1.5', '1abc', '01', '99999999999', '%27', '1%20OR%201%3D1'];
    for (i = 0; i < badIds.length; i++) {
      r = await ctx.guest.get('/items/' + badIds[i]);
      ctx.check('T-F2-18', '/items/' + badIds[i] + ' 状态码', r.status, 404);
      ctx.check('T-F2-18', '/items/' + badIds[i] + ' 显示 404 页且无程序错误',
        has(r.text, '页面不存在') + ' ' + has(r.text, '服务器出错'), 'true false');
    }

    // T-F2-19 留言区按商品显示：iPad 两条留言，卖家回复带“卖家”标识
    r = await ctx.guest.get('/items/5');
    body = ctx.body(r.text);
    ctx.check('T-F2-19', '留言数量', has(body, '留言（2）'), true);
    ctx.check('T-F2-19', '买家提问', has(body, '有划痕吗？屏幕有没有坏点？'), true);
    ctx.check('T-F2-19', '卖家回复', has(body, '没有，一直贴膜带壳，可以当面验机。'), true);
    ctx.check('T-F2-19', '卖家链接与已认证标识', has(body, '<a href="/users/3">李同学</a>') && has(body, '已认证'), true);
    ctx.check('T-F2-19', '游客看不到删除留言按钮', has(body, '/delete'), false);
  }
};
