// M4 测试用例：交易（F26）与评价（F27）
// 演示数据：商品 1 高数教材（zhangsan 在售，25 元）、4 鼠标（zhangsan 在售）、3 实验报告册（wangwu 已售出）、
// 6 机械键盘（wangwu 已下架）、11 羽毛球拍（wangwu 在售）、14 防晒喷雾（违规下架）、15 会员账号（被封禁的 zhaoliu）、16 自行车（lisi 在售）
// 订单 1：lisi 向 wangwu 买下商品 3，双方已互评；订单 2：wangwu 向 zhangsan 买下商品 10，wangwu 已评价，zhangsan 未评价
module.exports = {
  title: '交易与评价（F26、F27）',
  run: async function (ctx) {
    var r, H, n0;

    // 跟随跳转，取出一次性提示
    async function flashOf(client, res) {
      if (res.status !== 302) {
        return '(状态码 ' + res.status + ')';
      }
      var page = (await client.get(res.location)).text;
      var m = page.match(/class="flash flash-\w+">([^<]*)/);
      return m ? m[1] : '';
    }
    function badge(html) {
      var m = html.match(/href="\/orders"[^>]*>交易(?:<span class="badge">(\d+)<\/span>)?/);
      return m ? Number(m[1] || 0) : -1;
    }
    async function orderCount() {
      return Number(await ctx.q('SELECT COUNT(*) FROM orders'));
    }
    async function latestOrder(itemId, buyerId) {
      return (await ctx.rows('SELECT * FROM orders WHERE item_id = ? AND buyer_id = ? ORDER BY id DESC LIMIT 1', [itemId, buyerId]))[0];
    }

    // 演示数据里 zhangsan 没有买过东西（T-F26-09 的空列表提示，在后面的用例让他下单之前检查）
    ctx.check('T-F26-09', '没有交易时显示提示', (await ctx.A.get('/orders/bought')).text, /还没有买过东西/);

    // T-F26-01 买家提交购买请求
    H = (await ctx.B.get('/items/1')).text;
    ctx.check('T-F26-01', '在售商品详情页有“我要买”按钮和购买请求表单（含选填留言）', /id="buy-open">我要买</.test(H) &&
      /<form method="post" action="\/items\/1\/buy"[\s\S]*?name="note" maxlength="100"/.test(H), true);
    H = (await ctx.guest.get('/items/1')).text;
    ctx.check('T-F26-01', '游客看到的“我要买”指向登录页', H, /<a class="btn btn-buy" href="\/login\?next=\/items\/1">我要买<\/a>/);
    r = await ctx.B.post('/items/1/buy', { note: '明天中午图书馆门口见' });
    ctx.check('T-F26-01', '提交后跳回商品详情', r.line, '302 /items/1');
    ctx.check('T-F26-01', '提示已提交，说明当面付款', await flashOf(ctx.B, r), /已向卖家提交购买请求.*当面验货付款/);
    var o1 = await latestOrder(1, 3);
    ctx.check('T-F26-01', 'orders 新增一条：待确认、卖家 zhangsan、价格 25.00、保存留言', o1 && o1.status === 0 && o1.seller_id === 2 &&
      o1.price === '25.00' && o1.note === '明天中午图书馆门口见', true);
    H = (await ctx.B.get('/items/1')).text;
    ctx.check('T-F26-01', '详情页显示“等待卖家确认”和“取消购买请求”，不再显示“我要买”', /等待卖家确认/.test(H) &&
      new RegExp('action="/orders/' + o1.id + '/cancel"').test(H) && !/id="buy-open"/.test(H), true);
    ctx.check('T-F26-01', '商品状态仍为在售', await ctx.q('SELECT status FROM items WHERE id = 1'), '1');

    // T-F26-02 不能提交购买请求的情况
    n0 = await orderCount();
    r = await ctx.B.post('/items/1/buy', {});
    ctx.check('T-F26-02', '已有待确认的请求时再提交：提示等待确认', await flashOf(ctx.B, r), '你已经提交过购买请求，请等待卖家确认');
    r = await ctx.A.post('/items/1/buy', {});
    ctx.check('T-F26-02', '买自己的商品：提示不能购买', await flashOf(ctx.A, r), '不能购买自己发布的商品');
    r = await ctx.B.post('/items/3/buy', {});
    ctx.check('T-F26-02', '已售出的商品：提示只能购买在售的商品', await flashOf(ctx.B, r), '只能购买在售的商品');
    ctx.check('T-F26-02', '已下架、违规下架、卖家被封禁、不存在的商品：404', [
      (await ctx.B.post('/items/6/buy', {})).status, (await ctx.B.post('/items/14/buy', {})).status,
      (await ctx.B.post('/items/15/buy', {})).status, (await ctx.B.post('/items/99999/buy', {})).status,
      (await ctx.B.post('/items/abc/buy', {})).status
    ].join(','), '404,404,404,404,404');
    r = await ctx.B.post('/items/4/buy', { note: '长'.repeat(101) });
    ctx.check('T-F26-02', '留言超过 100 字：提示，不写入', await flashOf(ctx.B, r), '给卖家的留言不能超过 100 字');
    ctx.check('T-F26-02', '管理员：403', (await ctx.admin.post('/items/4/buy', {})).status, 403);
    ctx.check('T-F26-02', '游客：跳到登录页', (await ctx.guest.post('/items/4/buy', {})).line, /^302 \/login\?next=/);
    ctx.check('T-F26-02', '以上都没有写入 orders', await orderCount(), n0);

    // T-F26-03 卖家同意成交：商品自动变为已售出，其他请求自动关闭
    r = await ctx.W.post('/items/1/buy', {});
    var o2 = await latestOrder(1, 4);
    H = (await ctx.A.get('/')).text;
    ctx.check('T-F26-03', '卖家导航“交易”显示 2 个待处理', badge(H), 2);
    ctx.check('T-F26-03', '卖家打开 /orders 跳到“我卖出的”', (await ctx.A.get('/orders')).line, '302 /orders/sold');
    H = (await ctx.A.get('/orders/sold')).text;
    ctx.check('T-F26-03', '“我卖出的”列出两个请求，带“同意成交”“拒绝”和买家留言', (H.match(/action="\/orders\/\d+\/accept"/g) || []).length === 2 &&
      (H.match(/action="\/orders\/\d+\/reject"/g) || []).length === 2 && /买家留言：明天中午图书馆门口见/.test(H), true);
    ctx.check('T-F26-03', '“我的发布”和商品详情提示“2 个购买请求待处理”', /2 个购买请求待处理/.test((await ctx.A.get('/items/my')).text) &&
      /2 个购买请求待处理/.test((await ctx.A.get('/items/1')).text), true);
    r = await ctx.A.post('/orders/' + o1.id + '/accept', {});
    ctx.check('T-F26-03', '同意 lisi 的请求：回到“我卖出的”', r.line, '302 /orders/sold');
    ctx.check('T-F26-03', '提示已成交，另 1 个请求已关闭', await flashOf(ctx.A, r), '已确认成交，商品已标记为已售出；其他 1 个购买请求已自动关闭');
    ctx.check('T-F26-03', '商品变为已售出', await ctx.q('SELECT status FROM items WHERE id = 1'), '2');
    ctx.check('T-F26-03', 'lisi 的请求为已成交，wangwu 的请求已关闭（商品已卖给其他买家）',
      await ctx.q('SELECT GROUP_CONCAT(CONCAT(id, ":", status, ":", IFNULL(close_reason, "")) ORDER BY id) FROM orders WHERE item_id = 1'),
      o1.id + ':1:,' + o2.id + ':4:商品已卖给其他买家');
    ctx.check('T-F26-03', '首页不再显示这件商品', /href="\/items\/1"/.test((await ctx.guest.get('/')).text), false);
    ctx.check('T-F26-03', '买家详情页显示“你已买下这件宝贝”', (await ctx.B.get('/items/1')).text, /你已买下这件宝贝/);

    // T-F26-04 卖家拒绝、买家取消
    r = await ctx.B.post('/items/4/buy', {});
    var o3 = await latestOrder(4, 3);
    r = await ctx.A.post('/orders/' + o3.id + '/reject', {});
    ctx.check('T-F26-04', '卖家拒绝：提示已拒绝', await flashOf(ctx.A, r), '已拒绝这个购买请求');
    ctx.check('T-F26-04', '请求变为卖家拒绝，买家有提醒，商品仍在售', await ctx.q('SELECT CONCAT(o.status, o.buyer_unread, i.status) FROM orders o JOIN items i ON i.id = o.item_id WHERE o.id = ?', [o3.id]), '211');
    ctx.check('T-F26-04', '被拒绝后可以再次提交', await flashOf(ctx.B, await ctx.B.post('/items/4/buy', {})), /已向卖家提交购买请求/);
    var o4 = await latestOrder(4, 3);
    r = await ctx.B.post('/orders/' + o4.id + '/cancel', { back: 'item' });
    ctx.check('T-F26-04', '在详情页取消：回到商品详情并提示', r.line === '302 /items/4' && (await flashOf(ctx.B, r)) === '已取消购买请求', true);
    ctx.check('T-F26-04', '请求变为买家取消', await ctx.q('SELECT status FROM orders WHERE id = ?', [o4.id]), '3');
    await ctx.B.post('/items/4/buy', {});
    var o5 = await latestOrder(4, 3);
    r = await ctx.B.post('/orders/' + o5.id + '/cancel', {});
    ctx.check('T-F26-04', '在“我买到的”取消：回到“我买到的”', r.line, '302 /orders/bought');

    // T-F26-05 越权与重复处理
    await ctx.W.post('/items/4/buy', {});
    var o6 = await latestOrder(4, 4);
    ctx.check('T-F26-05', '非卖家同意、拒绝：403，请求不变', [
      (await ctx.B.post('/orders/' + o6.id + '/accept', {})).status, (await ctx.W.post('/orders/' + o6.id + '/accept', {})).status,
      (await ctx.B.post('/orders/' + o6.id + '/reject', {})).status
    ].join(',') === '403,403,403' && (await ctx.q('SELECT status FROM orders WHERE id = ?', [o6.id])) === '0', true);
    ctx.check('T-F26-05', '非买家取消（包括卖家）：403', [
      (await ctx.B.post('/orders/' + o6.id + '/cancel', {})).status, (await ctx.A.post('/orders/' + o6.id + '/cancel', {})).status
    ].join(','), '403,403');
    ctx.check('T-F26-05', '已拒绝的请求再拒绝、同意：提示已处理，状态不变', /已经处理过了，当前状态：卖家已拒绝/.test(await flashOf(ctx.A, await ctx.A.post('/orders/' + o3.id + '/reject', {}))) &&
      /已经处理过了，当前状态：卖家已拒绝/.test(await flashOf(ctx.A, await ctx.A.post('/orders/' + o3.id + '/accept', {}))) &&
      (await ctx.q('SELECT status FROM orders WHERE id = ?', [o3.id])) === '2' && (await ctx.q('SELECT status FROM items WHERE id = 4')) === '1', true);
    ctx.check('T-F26-05', '已取消的请求再取消：提示已处理', await flashOf(ctx.B, await ctx.B.post('/orders/' + o4.id + '/cancel', {})), /已经处理过了，当前状态：买家已取消/);
    ctx.check('T-F26-05', '不存在的请求：404', [
      (await ctx.A.post('/orders/99999/accept', {})).status, (await ctx.A.post('/orders/99999/reject', {})).status,
      (await ctx.B.post('/orders/99999/cancel', {})).status, (await ctx.A.post('/orders/0/accept', {})).status
    ].join(','), '404,404,404,404');
    ctx.check('T-F26-05', '管理员访问交易页面：403；游客：跳登录', (await ctx.admin.get('/orders/sold')).status === 403 &&
      /^302 \/login\?next=%2Forders%2Fbought$/.test((await ctx.guest.get('/orders/bought')).line), true);

    // T-F26-06 商品不再在售或账号被封禁时，待确认的请求自动关闭
    await ctx.A.post('/items/4/status', { action: 'sold' });
    ctx.check('T-F26-06', '卖家自己“标记已售出”：可以（保留手动标记），待确认的请求关闭', await ctx.q('SELECT CONCAT(i.status, "|", o.status, "|", o.close_reason) FROM orders o JOIN items i ON i.id = o.item_id WHERE o.id = ?', [o6.id]),
      '2|4|卖家已将商品标记为已售出');
    await ctx.B.post('/items/7/buy', {});
    await ctx.A.post('/items/7/status', { action: 'off' });
    ctx.check('T-F26-06', '卖家下架：请求关闭（卖家已下架商品）', await ctx.q('SELECT CONCAT(status, "|", close_reason) FROM orders WHERE item_id = 7'), '4|卖家已下架商品');
    await ctx.B.post('/items/13/buy', {});
    await ctx.admin.post('/admin/items/13/takedown', { reason: '测试违规下架', back: '/admin/items' });
    ctx.check('T-F26-06', '管理员违规下架：请求关闭（商品已被违规下架）', await ctx.q('SELECT CONCAT(status, "|", close_reason) FROM orders WHERE item_id = 13'), '4|商品已被违规下架');
    await ctx.B.post('/items/11/buy', {});
    await ctx.A.post('/items/16/buy', {});
    await ctx.admin.post('/admin/users/3/ban', { reason: '测试封禁原因' });
    ctx.check('T-F26-06', '封禁 lisi：她作为买家（商品 11）和卖家（商品 16）的请求都关闭',
      await ctx.q('SELECT GROUP_CONCAT(close_reason ORDER BY item_id) FROM orders WHERE item_id IN (11, 16) AND status = 4'), '买家账号已被封禁,卖家账号已被封禁');
    ctx.check('T-F26-06', '已成交的交易不受影响', await ctx.q('SELECT status FROM orders WHERE id = ?', [o1.id]), '1');
    await ctx.admin.post('/admin/users/3/unban', {});

    // T-F26-07 并发：重复提交、同时同意两个请求
    var lisi2 = ctx.newClient('lisi2');
    await lisi2.login('lisi');
    var results = await Promise.all([1, 2, 3, 4, 5].map(function () { return lisi2.post('/items/8/buy', {}); }));
    ctx.check('T-F26-07', '同一买家同时提交 5 次：只留下 1 条待确认的请求，没有 500', Number(await ctx.q('SELECT COUNT(*) FROM orders WHERE item_id = 8 AND status = 0')) === 1 &&
      results.every(function (x) { return x.status === 302; }), true);
    await ctx.A.post('/items/8/buy', {});
    var ids = (await ctx.rows('SELECT id FROM orders WHERE item_id = 8 AND status = 0')).map(function (x) { return x.id; });
    var seller2 = ctx.newClient('wangwu-seller');
    await seller2.login('wangwu');
    results = await Promise.all(ids.map(function (id) { return seller2.post('/orders/' + id + '/accept', {}); }));
    ctx.check('T-F26-07', '卖家同时同意两个请求：都正常返回，没有 500', results.map(function (x) { return x.line; }).join(','), '302 /orders/sold,302 /orders/sold');
    ctx.check('T-F26-07', '只成交 1 笔，另一笔关闭，商品已售出', await ctx.q('SELECT CONCAT(SUM(o.status = 1), SUM(o.status = 4), MAX(i.status)) FROM orders o JOIN items i ON i.id = o.item_id WHERE o.item_id = 8'), '112');

    // T-F26-08 交易提醒
    await ctx.W.post('/items/16/buy', {});
    var o7 = await latestOrder(16, 4);
    ctx.check('T-F26-08', '买家提交后，卖家 lisi 的导航提醒 +1', badge((await ctx.B.get('/')).text) >= 1, true);
    var before = badge((await ctx.W.get('/')).text);
    await ctx.B.post('/orders/' + o7.id + '/accept', {});
    ctx.check('T-F26-08', '卖家同意后，买家 wangwu 的导航提醒 +1', badge((await ctx.W.get('/')).text), before + 1);
    H = (await ctx.W.get('/orders/bought')).text;
    ctx.check('T-F26-08', '打开“我买到的”：有变化的交易带“新”标记', H, new RegExp('order-new" id="order-' + o7.id + '"[\\s\\S]*?tag-new">新<'));
    ctx.check('T-F26-08', '看过之后买家提醒清零', badge((await ctx.W.get('/')).text) === 0 &&
      (await ctx.q('SELECT COUNT(*) FROM orders WHERE buyer_id = 4 AND buyer_unread = 1')) === '0', true);
    ctx.check('T-F26-08', '卖家处理完后，“我卖出的”标签上没有待处理数字', /class="tab active">我卖出的<\/a>/.test((await ctx.B.get('/orders/sold')).text), true);

    // T-F26-09 “我买到的”“我卖出的”列表
    H = (await ctx.B.get('/orders/bought')).text;
    ctx.check('T-F26-09', 'lisi 的“我买到的”：订单 1 实验报告册，已成交，卖家五五开及电话，双方评价', /实验报告册[\s\S]*?order-status-1">已成交<[\s\S]*?卖家：<a href="\/users\/4">五五开<\/a>[\s\S]*?tel:13800001003[\s\S]*?卖家的评价：[\s\S]*?我的评价：/.test(H), true);
    H = (await ctx.A.get('/orders/sold')).text;
    ctx.check('T-F26-09', 'zhangsan 的“我卖出的”：订单 2 帆布鞋，显示买家评价和评价表单', /帆布鞋[\s\S]*?买家：<a href="\/users\/4">五五开<\/a>[\s\S]*?买家的评价：[\s\S]*?action="\/orders\/2\/review"/.test(H), true);
    await ctx.B.post('/items/11/buy', { note: '<script>alert(1)</script>' });
    H = (await ctx.B.get('/orders/bought')).text;
    ctx.check('T-F26-09', '留言里的 HTML 被转义', H.indexOf('<script>alert(1)</script>') === -1 && H.indexOf('&lt;script&gt;alert(1)&lt;/script&gt;') !== -1, true);
    ctx.check('T-F26-09', '待确认的请求排在最前', /<li class="row-item order-row[^"]*" id="order-(\d+)"/.exec(H)[1], String((await latestOrder(11, 3)).id));

    // T-F27-01 成交后评价
    r = await ctx.A.post('/orders/2/review', { rating: '5', content: '买家很准时<b>好</b>' });
    ctx.check('T-F27-01', '卖家评价买家：回到“我卖出的”并提示', r.line === '302 /orders/sold' && (await flashOf(ctx.A, r)) === '评价已提交', true);
    ctx.check('T-F27-01', 'reviews 新增：评价人 zhangsan，被评价人 wangwu，5 分', await ctx.q('SELECT CONCAT(reviewer_id, reviewee_id, rating) FROM reviews WHERE order_id = 2 AND reviewer_id = 2'), '245');
    H = (await ctx.A.get('/orders/sold')).text;
    ctx.check('T-F27-01', '列表改为显示“我的评价”，不再有表单', /我的评价：<\/span><span class="stars">★★★★★<\/span> 买家很准时&lt;b&gt;好&lt;\/b&gt;/.test(H) && !/action="\/orders\/2\/review"/.test(H), true);
    r = await ctx.B.post('/orders/' + o1.id + '/review', { rating: '3' });
    ctx.check('T-F27-01', '买家评价卖家（内容可以不填）', await ctx.q('SELECT CONCAT(reviewee_id, rating, IFNULL(content, "空")) FROM reviews WHERE order_id = ? AND reviewer_id = 3', [o1.id]), '23空');

    // T-F27-02 评价的校验与权限
    n0 = Number(await ctx.q('SELECT COUNT(*) FROM reviews'));
    var bad = [['不选分数', ''], ['0 分', '0'], ['6 分', '6'], ['小数', '4.5'], ['字母', 'abc']];
    for (var i = 0; i < bad.length; i++) {
      ctx.check('T-F27-02', bad[i][0] + '：提示请选择 1–5 分', await flashOf(ctx.W, await ctx.W.post('/orders/' + o7.id + '/review', { rating: bad[i][1] })), '请选择 1–5 分');
    }
    ctx.check('T-F27-02', '内容超过 200 字：提示', await flashOf(ctx.W, await ctx.W.post('/orders/' + o7.id + '/review', { rating: '5', content: '好'.repeat(201) })), '评价内容不能超过 200 字');
    ctx.check('T-F27-02', '同一笔交易再评价：提示已评价', await flashOf(ctx.A, await ctx.A.post('/orders/2/review', { rating: '1' })), '你已经评价过这笔交易');
    ctx.check('T-F27-02', '没有成交的交易（已拒绝）：提示只有成交才能评价', await flashOf(ctx.B, await ctx.B.post('/orders/' + o3.id + '/review', { rating: '1' })), '只有已成交的交易才能评价');
    ctx.check('T-F27-02', '不是交易双方：403；不存在：404', (await ctx.W.post('/orders/' + o1.id + '/review', { rating: '1' })).status + ',' +
      (await ctx.A.post('/orders/99999/review', { rating: '1' })).status, '403,404');
    ctx.check('T-F27-02', '以上都没有写入', Number(await ctx.q('SELECT COUNT(*) FROM reviews')), n0);

    // T-F27-03 个人主页显示评价
    H = (await ctx.guest.get('/users/4')).text;
    ctx.check('T-F27-03', 'wangwu 主页：平均分和条数（5 分、5 分）', /评分 5\.0（2 条评价）/.test(H) && /收到的评价（2）/.test(H), true);
    ctx.check('T-F27-03', '评价列表：星级、内容（转义）、评价人和身份、商品名', /★★★★★<\/span> 买家很准时&lt;b&gt;好&lt;\/b&gt;[\s\S]*?<a href="\/users\/2">小张学长<\/a>（卖家）· 白色帆布鞋 39 码/.test(H), true);
    H = (await ctx.guest.get('/users/2')).text;
    ctx.check('T-F27-03', 'zhangsan 主页：4 分和 3 分，平均 3.5；没填内容的显示提示', /评分 3\.5（2 条评价）/.test(H) && /（没有填写评价内容）/.test(H), true);
    ctx.check('T-F27-03', '被封禁用户的主页：其他人看不到评价，管理员能看到', !/收到的评价/.test((await ctx.B.get('/users/5')).text) &&
      /收到的评价（0）[\s\S]*?还没有收到评价/.test((await ctx.admin.get('/users/5')).text), true);
  }
};
