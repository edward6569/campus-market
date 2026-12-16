// M4 测试用例：互动与私信（F8 公开留言、F9 想要、F10 个人主页、F12 私信）
// 执行顺序：F10 → F8 → F9 → F12，组内共享数据，后面的用例会看到前面用例造成的变化：
//   F10-03 把商品 13（A）标记为已售出；F9-07 把商品 7（A）标记为已售出；F12-11 把商品 4（A）下架；F12-21 把商品 1（A）标记为已售出（放在最后）。
// 演示数据：A=zhangsan(2) 小张学长，B=lisi(3) 李同学，W=wangwu(4) 五五开，admin(1)，zhaoliu(5) 已封禁。

module.exports = {
  title: '互动与私信（F8、F9、F10、F12）',
  run: async function (ctx) {
    var check = ctx.check;
    var A = ctx.A;
    var B = ctx.B;
    var W = ctx.W;
    var admin = ctx.admin;
    var guest = ctx.guest;
    var r;
    var page;
    var before;
    var html;

    // ---------- 辅助函数 ----------

    // 页面顶部的一次性提示，返回“类型:文字”；没有时返回空串
    function flashOf(text) {
      var m = text.match(/<div class="flash flash-(\w+)">([\s\S]*?)<\/div>/);
      return m ? m[1] + ':' + m[2].trim() : '';
    }

    // 跟随重定向（去掉 #锚点）读取下一页，顺便取走 flash
    async function follow(client, res) {
      return client.get(res.location.split('#')[0]);
    }

    // 导航栏“私信”后面的未读数，没有红点时返回 '0'
    function navUnread(text) {
      var m = text.match(/href="\/chats" class="[^"]*">私信(?:<span class="badge">(\d+)<\/span>)?<\/a>/);
      if (!m) {
        return 'none';
      }
      return m[1] || '0';
    }

    // 详情页“N 人想要”
    function favCountOf(text) {
      var m = text.match(/次浏览 · (\d+) 人想要/);
      return m ? m[1] : '';
    }

    // 留言区中包含某段文字的那条留言（<li> 片段）
    function messageBlock(text, content) {
      var start = text.indexOf('class="message-list"');
      if (start === -1) {
        return '';
      }
      var parts = text.slice(start).split('<li>');
      for (var i = 1; i < parts.length; i++) {
        if (parts[i].indexOf(content) !== -1) {
          return parts[i];
        }
      }
      return '';
    }

    // 私信列表中某个对话的那一行
    function chatRow(text, chatId) {
      var parts = text.split('<li>');
      for (var i = 1; i < parts.length; i++) {
        if (parts[i].indexOf('href="/chats/' + chatId + '"') !== -1) {
          return parts[i];
        }
      }
      return '';
    }

    function is404(res) {
      return res.status + (/页面不存在/.test(res.text) ? ' 页面不存在' : '');
    }

    function is403(res) {
      return res.status + (/没有权限/.test(res.text) ? ' 没有权限' : '');
    }

    async function msgCount(itemId) {
      return ctx.q('SELECT COUNT(*) FROM messages WHERE item_id = ?', [itemId]);
    }

    async function favRow(userId, itemId) {
      return ctx.q('SELECT COUNT(*) FROM favorites WHERE user_id = ? AND item_id = ?', [userId, itemId]);
    }

    async function favTotal(itemId) {
      return ctx.q('SELECT COUNT(*) FROM favorites WHERE item_id = ?', [itemId]);
    }

    async function convCount(itemId, buyerId) {
      return ctx.q('SELECT COUNT(*) FROM conversations WHERE item_id = ? AND buyer_id = ?', [itemId, buyerId]);
    }

    async function pmCount(chatId) {
      return ctx.q('SELECT COUNT(*) FROM private_messages WHERE conversation_id = ?', [chatId]);
    }

    async function unreadOf(userId) {
      return ctx.q(
        'SELECT COALESCE(SUM(CASE WHEN buyer_id = ? THEN buyer_unread ELSE seller_unread END), 0) FROM conversations WHERE buyer_id = ? OR seller_id = ?',
        [userId, userId, userId]
      );
    }

    // =====================================================================
    // F10 个人主页
    // =====================================================================

    // T-F10-01 游客查看普通用户主页
    r = await guest.get('/users/2');
    html = ctx.body(r.text);
    check('T-F10-01', '游客访问 /users/2 的状态码', r.status, 200);
    check('T-F10-01', '显示昵称和“已认证”标识', html, /小张学长 <span class="verified">已认证<\/span>/);
    var regDate = (await ctx.q('SELECT LEFT(created_at, 10) FROM users WHERE id = 2'));
    check('T-F10-01', '显示注册时间（与 users.created_at 日期一致）', html.indexOf('注册于 ' + regDate) !== -1, true);
    var soldA = await ctx.q('SELECT COUNT(*) FROM items WHERE user_id = 2 AND status = 2');
    check('T-F10-01', '已卖出数量与数据库一致（演示数据为 1）', html, new RegExp('已卖出 ' + soldA + ' 件'));
    var onSaleA = await ctx.q('SELECT COUNT(*) FROM items WHERE user_id = 2 AND status = 1');
    check('T-F10-01', '在售商品卡片数量与数据库一致（演示数据为 4）', ctx.cardCount(html), Number(onSaleA));
    check('T-F10-01', '标题显示在售数量', html, new RegExp('在售宝贝（' + onSaleA + '）'));
    check('T-F10-01', '在售商品卡片可点击进入详情页', /<a class="card" href="\/items\/1">/.test(html) && /<a class="card" href="\/items\/4">/.test(html), true);
    // 只看评价区之前的部分：评价区（F27）会写出成交商品的名称
    check('T-F10-01', '商品区不显示已售出的帆布鞋', /白色帆布鞋/.test(html.split('id="reviews"')[0]), false);

    // T-F10-02 已下架、违规下架、已售出商品不出现在主页
    r = await B.get('/users/4');
    html = ctx.body(r.text);
    check('T-F10-02', '访问五五开主页的状态码', r.status, 200);
    check('T-F10-02', '在售商品只有 2 件（收纳箱、羽毛球拍）', ctx.cardCount(html), 2);
    check('T-F10-02', '显示在售的收纳箱和羽毛球拍', /收纳箱 三个打包/.test(html) && /尤尼克斯羽毛球拍/.test(html), true);
    check('T-F10-02', '不显示已下架的机械键盘', /二手机械键盘/.test(html), false);
    check('T-F10-02', '不显示违规下架的防晒喷雾', /防晒喷雾/.test(html), false);
    check('T-F10-02', '商品区不显示已售出的实验报告册，但计入已卖出 1 件', !/实验报告册/.test(html.split('id="reviews"')[0]) && /已卖出 1 件/.test(html), true);

    // T-F10-03 商品标记已售出后，主页在售列表减少、已卖出数量加 1
    r = await A.post('/items/13/status', { action: 'sold' });
    await follow(A, r);
    check('T-F10-03', 'A 把商品 13 标记为已售出', await ctx.q('SELECT status FROM items WHERE id = 13'), '2');
    r = await guest.get('/users/2');
    html = ctx.body(r.text);
    check('T-F10-03', '已卖出数量变为 2 件', html, /已卖出 2 件/);
    check('T-F10-03', '在售卡片减少为 3 件', ctx.cardCount(html), 3);
    check('T-F10-03', '不再显示洗面奶', /未拆封洗面奶/.test(html), false);

    // T-F10-04 从详情页卖家昵称、留言区昵称进入个人主页
    r = await guest.get('/items/1');
    html = ctx.body(r.text);
    check('T-F10-04', '详情页卖家昵称链接到 /users/2', html, /<a href="\/users\/2">小张学长<\/a>/);
    check('T-F10-04', '留言区留言人昵称链接到 /users/3', html, /<a href="\/users\/3">李同学<\/a>/);
    r = await guest.get('/users/3');
    check('T-F10-04', '点击后进入李同学主页', r.status + ' ' + /李同学/.test(ctx.body(r.text)), '200 true');

    // T-F10-05 封禁用户主页：游客和普通用户只看到“该用户已被封禁”
    r = await guest.get('/users/5');
    html = ctx.body(r.text);
    check('T-F10-05', '游客访问封禁用户主页的状态码', r.status, 200);
    check('T-F10-05', '游客看到“该用户已被封禁”', html, /该用户已被封禁/);
    check('T-F10-05', '游客看不到商品卡片', ctx.cardCount(html) + ' ' + /会员账号/.test(html), '0 false');
    r = await B.get('/users/5');
    html = ctx.body(r.text);
    check('T-F10-05', '普通用户 B 也看到“该用户已被封禁”且没有商品', /该用户已被封禁/.test(html) + ' ' + ctx.cardCount(html), 'true 0');

    // T-F10-06 管理员仍可查看封禁用户的主页和商品
    r = await admin.get('/users/5');
    html = ctx.body(r.text);
    check('T-F10-06', '管理员访问封禁用户主页的状态码', r.status, 200);
    check('T-F10-06', '管理员也看到封禁标识', html, /该用户已被封禁/);
    check('T-F10-06', '管理员能看到该用户的在售商品 15（会员账号）', html, /各类视频会员账号低价出/);
    check('T-F10-06', '管理员看到已卖出数量', html, /已卖出 0 件/);

    // T-F10-07 管理员账号没有前台主页
    r = await guest.get('/users/1');
    check('T-F10-07', '游客访问 /users/1（管理员）显示 404', is404(r), '404 页面不存在');
    r = await B.get('/users/1');
    check('T-F10-07', '普通用户访问 /users/1 也显示 404', r.status, 404);

    // T-F10-08 用户不存在
    r = await guest.get('/users/99999');
    check('T-F10-08', '/users/99999 显示 404 页面', is404(r), '404 页面不存在');
    r = await guest.get('/users/abc');
    check('T-F10-08', '/users/abc 显示 404 页面', is404(r), '404 页面不存在');
    check('T-F10-08', '404 页面不显示程序报错信息', /Error|at .*\.js/.test(r.text), false);

    // =====================================================================
    // F8 公开留言
    // =====================================================================

    // T-F8-01 买家在在售商品留言，显示昵称和时间，游客也能看到
    before = Number(await msgCount(4));
    r = await B.post('/items/4/messages', { content: '鼠标还能再便宜点吗' });
    check('T-F8-01', '提交后跳回详情页留言区', r.line, '302 /items/4#messages');
    check('T-F8-01', 'messages 表多一条 item_id=4、user_id=3 的记录', await msgCount(4), before + 1);
    check('T-F8-01', '新记录的内容和留言人', await ctx.q('SELECT user_id, content FROM messages WHERE item_id = 4 ORDER BY id DESC LIMIT 1'), '3\t鼠标还能再便宜点吗');
    page = await follow(B, r);
    var blk = messageBlock(page.text, '鼠标还能再便宜点吗');
    check('T-F8-01', '留言显示留言人昵称（链接到主页）', blk, /<a href="\/users\/3">李同学<\/a>/);
    check('T-F8-01', '留言显示留言时间', blk, /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    check('T-F8-01', '买家的留言不带“卖家”标记', /tag-seller/.test(blk), false);
    check('T-F8-01', '自己的留言旁显示“删除”按钮', blk, /\/delete/);
    r = await guest.get('/items/4');
    check('T-F8-01', '游客也能看到这条留言', r.text, /鼠标还能再便宜点吗/);

    // T-F8-02 卖家回复带“卖家”标记，按时间先后排在最下面
    r = await A.post('/items/4/messages', { content: '最低四十包邮到宿舍楼下' });
    page = await follow(A, r);
    blk = messageBlock(page.text, '最低四十包邮到宿舍楼下');
    check('T-F8-02', '卖家留言带“卖家”标记', blk, /<span class="tag tag-seller">卖家<\/span>/);
    check('T-F8-02', '卖家留言排在买家留言之后（最下面）', page.text.indexOf('鼠标还能再便宜点吗') < page.text.indexOf('最低四十包邮到宿舍楼下'), true);
    check('T-F8-02', '留言区标题显示条数', page.text, /留言（2）/);
    r = await guest.get('/items/1');
    check('T-F8-02', '演示数据中商品 1 的卖家回复也带“卖家”标记', messageBlock(r.text, '23 出给你'), /tag-seller/);
    check('T-F8-02', '商品 1 的买家留言不带标记', /tag-seller/.test(messageBlock(r.text, '可以便宜点吗')), false);

    // T-F8-03 边界：1 个字和 200 个字可以发表
    before = Number(await msgCount(1));
    r = await W.post('/items/1/messages', { content: '嗯' });
    await follow(W, r);
    check('T-F8-03', '1 个字的留言成功，跳回详情页', r.line, '302 /items/1#messages');
    check('T-F8-03', '数据库保存 1 个字的留言', await ctx.q('SELECT content FROM messages WHERE item_id = 1 ORDER BY id DESC LIMIT 1'), '嗯');
    var c200 = new Array(201).join('好');
    r = await W.post('/items/1/messages', { content: c200 });
    page = await follow(W, r);
    check('T-F8-03', '200 个字的留言成功', r.line, '302 /items/1#messages');
    check('T-F8-03', '数据库保存的留言长度为 200 字', await ctx.q('SELECT CHAR_LENGTH(content) FROM messages WHERE item_id = 1 ORDER BY id DESC LIMIT 1'), '200');
    check('T-F8-03', '商品 1 的留言总数加 2', await msgCount(1), before + 2);
    check('T-F8-03', '详情页显示 200 字留言，无错误提示', page.text.indexOf(c200) !== -1 && flashOf(page.text) === '', true);

    // T-F8-04 内容为空（含只有空格）时给出提示，不写入
    before = await msgCount(1);
    r = await W.post('/items/1/messages', { content: '' });
    page = await follow(W, r);
    check('T-F8-04', '空内容跳回详情页', r.line, '302 /items/1#messages');
    check('T-F8-04', '提示“留言需要 1–200 个字”', flashOf(page.text), 'error:留言需要 1–200 个字');
    r = await W.post('/items/1/messages', { content: '    ' });
    page = await follow(W, r);
    check('T-F8-04', '只有空格同样提示', flashOf(page.text), 'error:留言需要 1–200 个字');
    check('T-F8-04', 'messages 表没有新增', await msgCount(1), before);

    // T-F8-05 超过 200 个字时给出提示，不写入
    before = await msgCount(1);
    r = await W.post('/items/1/messages', { content: c200 + '好' });
    page = await follow(W, r);
    check('T-F8-05', '201 个字跳回详情页并提示', flashOf(page.text), 'error:留言需要 1–200 个字');
    check('T-F8-05', 'messages 表没有新增', await msgCount(1), before);

    // T-F8-06 未登录发表或删除留言跳到登录页
    before = await msgCount(1);
    r = await guest.post('/items/1/messages', { content: '游客想留言' });
    check('T-F8-06', '未登录发表留言跳到登录页', r.line, /^302 \/login/);
    check('T-F8-06', 'messages 表没有新增', await msgCount(1), before);
    var seedMsgId = await ctx.q("SELECT id FROM messages WHERE item_id = 1 AND user_id = 3 ORDER BY id LIMIT 1");
    r = await guest.post('/messages/' + seedMsgId + '/delete');
    check('T-F8-06', '未登录删除留言跳到登录页', r.line, /^302 \/login/);
    check('T-F8-06', '留言仍然存在', await ctx.q('SELECT COUNT(*) FROM messages WHERE id = ?', [seedMsgId]), '1');
    r = await guest.get('/items/1');
    check('T-F8-06', '游客看到“登录后可以留言”而不是留言框', /后可以留言/.test(r.text) + ' ' + /action="\/items\/1\/messages"/.test(r.text), 'true false');

    // T-F8-07 已售出、已下架商品不能留言
    before = await msgCount(3);
    r = await B.post('/items/3/messages', { content: '还有吗' });
    page = await follow(B, r);
    check('T-F8-07', '已售出商品留言被拒绝并提示', flashOf(page.text), 'error:只能对在售的商品留言');
    check('T-F8-07', '已售出商品 messages 表没有新增', await msgCount(3), before);
    check('T-F8-07', '已售出商品详情页不显示留言框', /action="\/items\/3\/messages"/.test((await B.get('/items/3')).text), false);
    before = await msgCount(6);
    r = await B.post('/items/6/messages', { content: '还卖吗' });
    page = await follow(B, r);
    check('T-F8-07', '已下架商品留言被拒绝并提示', flashOf(page.text), 'error:只能对在售的商品留言');
    check('T-F8-07', '已下架商品 messages 表没有新增', await msgCount(6), before);

    // T-F8-08 违规下架商品、封禁用户的商品不能留言
    before = await msgCount(14);
    r = await B.post('/items/14/messages', { content: '还卖吗' });
    page = await follow(B, r);
    check('T-F8-08', '违规下架商品留言被拒绝', flashOf(page.text), 'error:只能对在售的商品留言');
    check('T-F8-08', '违规下架商品 messages 表没有新增', await msgCount(14), before);
    before = await msgCount(15);
    r = await B.post('/items/15/messages', { content: '还卖吗' });
    page = await follow(B, r);
    check('T-F8-08', '卖家被封禁的商品留言被拒绝', flashOf(page.text), 'error:只能对在售的商品留言');
    check('T-F8-08', '封禁卖家商品 messages 表没有新增', await msgCount(15), before);

    // T-F8-09 删除自己的留言
    var myMsgId = await ctx.q("SELECT id FROM messages WHERE item_id = 4 AND user_id = 3 AND content = '鼠标还能再便宜点吗'");
    r = await B.post('/messages/' + myMsgId + '/delete');
    check('T-F8-09', '删除后跳回所在商品详情页', r.line, '302 /items/4#messages');
    check('T-F8-09', 'messages 表中这条记录被删除', await ctx.q('SELECT COUNT(*) FROM messages WHERE id = ?', [myMsgId]), '0');
    page = await follow(B, r);
    check('T-F8-09', '提示“留言已删除”', flashOf(page.text), 'success:留言已删除');
    check('T-F8-09', '详情页不再显示这条留言', /鼠标还能再便宜点吗/.test(page.text), false);
    check('T-F8-09', '卖家的留言仍然显示', page.text, /最低四十包邮到宿舍楼下/);

    // T-F8-10 删除别人的留言返回 403，留言仍在
    var otherMsgId = await ctx.q("SELECT id FROM messages WHERE item_id = 1 AND user_id = 3 ORDER BY id LIMIT 1");
    r = await A.post('/messages/' + otherMsgId + '/delete');
    check('T-F8-10', '卖家 A 删除买家 B 的留言返回 403', is403(r), '403 没有权限');
    check('T-F8-10', '403 页面提示只能删除自己的留言', r.text, /只能删除自己的留言/);
    check('T-F8-10', '留言仍在数据库中', await ctx.q('SELECT COUNT(*) FROM messages WHERE id = ?', [otherMsgId]), '1');
    r = await W.post('/messages/' + otherMsgId + '/delete');
    check('T-F8-10', '第三人 W 删除也返回 403', r.status, 403);
    page = await A.get('/items/1');
    check('T-F8-10', '详情页对别人的留言不显示“删除”按钮', /\/delete/.test(messageBlock(page.text, '可以便宜点吗')), false);

    // T-F8-11 删除不存在的留言
    r = await B.post('/messages/99999/delete');
    check('T-F8-11', '删除不存在的留言显示 404', is404(r), '404 页面不存在');
    r = await B.post('/messages/abc/delete');
    check('T-F8-11', '留言编号不是数字时显示 404', r.status, 404);

    // T-F8-12 留言中的 <script> 被转义（审查 R-08）
    r = await B.post('/items/1/messages', { content: '<script>alert("xss")</script>' });
    page = await follow(B, r);
    check('T-F8-12', '数据库原样保存留言内容', await ctx.q('SELECT content FROM messages WHERE item_id = 1 ORDER BY id DESC LIMIT 1'), '<script>alert("xss")</script>');
    check('T-F8-12', '页面中显示为转义后的文字', page.text, /&lt;script&gt;alert\(&#34;xss&#34;\)&lt;\/script&gt;/);
    check('T-F8-12', '页面中没有可执行的 <script>alert', /<script>alert/.test(page.text), false);

    // T-F8-13 管理员账号不能留言
    before = await msgCount(1);
    r = await admin.post('/items/1/messages', { content: '管理员留言' });
    check('T-F8-13', '管理员发表留言返回 403', is403(r), '403 没有权限');
    check('T-F8-13', 'messages 表没有新增', await msgCount(1), before);
    check('T-F8-13', '管理员查看详情页不显示留言框', /action="\/items\/1\/messages"/.test((await admin.get('/items/1')).text), false);

    // T-F8-14 对不存在的商品留言
    r = await B.post('/items/99999/messages', { content: '有人吗' });
    check('T-F8-14', '对不存在的商品留言显示 404', is404(r), '404 页面不存在');
    check('T-F8-14', 'messages 表没有 item_id=99999 的记录', await msgCount(99999), '0');

    // =====================================================================
    // F9 想要
    // =====================================================================

    // T-F9-01 点“我想要”
    check('T-F9-01', '前置：B 还没有想要商品 4', await favRow(3, 4), '0');
    before = Number(await favTotal(4));
    page = await B.get('/items/4');
    check('T-F9-01', '前置：详情页按钮为“我想要”', page.text, />我想要<\/button>/);
    r = await B.post('/items/4/favorite');
    check('T-F9-01', '提交后跳回详情页', r.line, '302 /items/4');
    check('T-F9-01', 'favorites 表新增 (3, 4)', await favRow(3, 4), '1');
    page = await follow(B, r);
    check('T-F9-01', '提示“已加入想要”', flashOf(page.text), 'success:已加入想要');
    check('T-F9-01', '按钮切换为“取消想要”', page.text, />取消想要<\/button>/);
    check('T-F9-01', '想要人数加 1', favCountOf(page.text), String(before + 1));

    // T-F9-02 再点一次取消
    r = await B.post('/items/4/favorite');
    page = await follow(B, r);
    check('T-F9-02', 'favorites 表删除 (3, 4)', await favRow(3, 4), '0');
    check('T-F9-02', '提示“已取消想要”', flashOf(page.text), 'success:已取消想要');
    check('T-F9-02', '按钮切换回“我想要”', page.text, />我想要<\/button>/);
    check('T-F9-02', '想要人数减 1，回到原值', favCountOf(page.text), String(before));

    // T-F9-03 多人想要时人数始终与数据库一致
    page = await guest.get('/items/16');
    check('T-F9-03', '前置：商品 16 有 2 人想要', favCountOf(page.text) + '/' + (await favTotal(16)), '2/2');
    r = await W.post('/items/16/favorite');
    page = await follow(W, r);
    check('T-F9-03', 'W 取消后 favorites 只剩 A 的记录', (await favRow(4, 16)) + ' ' + (await favRow(2, 16)), '0 1');
    check('T-F9-03', '详情页显示 1 人想要', favCountOf(page.text), '1');
    r = await W.post('/items/16/favorite');
    page = await follow(W, r);
    check('T-F9-03', 'W 再次想要后显示 2 人想要', favCountOf(page.text) + '/' + (await favTotal(16)), '2/2');
    page = await guest.get('/');
    check('T-F9-03', '首页卡片显示的人数同步', page.text, /捷安特二手自行车<\/div>[\s\S]{0,400}?<span>2 人想要<\/span>/);

    // T-F9-04 连点（两个请求同时到达）不会产生重复记录
    var both = await Promise.all([W.post('/items/12/favorite'), W.post('/items/12/favorite')]);
    check('T-F9-04', '两个请求都正常跳回详情页（没有 500）', both[0].line + ' | ' + both[1].line, '302 /items/12 | 302 /items/12');
    var wFav12 = await favRow(4, 12);
    check('T-F9-04', 'favorites 中 (4, 12) 最多一条', wFav12, /^[01]$/);
    page = await W.get('/items/12');
    check('T-F9-04', '详情页人数与数据库一致', favCountOf(page.text), await favTotal(12));
    check('T-F9-04', '按钮状态与数据库一致', />取消想要<\/button>/.test(page.text), wFav12 === '1');

    // T-F9-05 不能想要自己的商品
    before = await favTotal(1);
    r = await A.post('/items/1/favorite');
    page = await follow(A, r);
    check('T-F9-05', '跳回详情页', r.line, '302 /items/1');
    check('T-F9-05', '提示不能想要自己的商品', flashOf(page.text), 'error:不能“想要”自己发布的商品');
    check('T-F9-05', 'favorites 没有 (2, 1)，总数不变', (await favRow(2, 1)) + ' ' + (await favTotal(1)), '0 ' + before);
    check('T-F9-05', '自己的详情页不显示“我想要”按钮', />我想要<\/button>/.test(page.text), false);

    // T-F9-06 已售出商品不能新增想要
    r = await B.post('/items/3/favorite');
    page = await follow(B, r);
    check('T-F9-06', '提示只能想要在售商品', flashOf(page.text), 'error:只能“想要”在售的商品');
    check('T-F9-06', 'favorites 没有 (3, 3)', await favRow(3, 3), '0');
    check('T-F9-06', '已售出详情页不显示“我想要”按钮', />我想要<\/button>/.test(page.text), false);

    // T-F9-07 已有的想要在商品卖出后保留，并且可以取消，但取消后不能再想要
    r = await B.post('/items/7/favorite');
    await follow(B, r);
    check('T-F9-07', '前置：B 想要在售商品 7', await favRow(3, 7), '1');
    r = await A.post('/items/7/status', { action: 'sold' });
    await follow(A, r);
    check('T-F9-07', 'A 把商品 7 标记为已售出', await ctx.q('SELECT status FROM items WHERE id = 7'), '2');
    check('T-F9-07', '卖出后想要记录保留', await favRow(3, 7), '1');
    page = await B.get('/items/7');
    check('T-F9-07', 'B 在已售出商品详情页看到“取消想要”按钮', page.text, />取消想要<\/button>/);
    r = await B.post('/items/7/favorite');
    page = await follow(B, r);
    check('T-F9-07', '取消成功，记录被删除', (await favRow(3, 7)) + ' ' + flashOf(page.text), '0 success:已取消想要');
    r = await B.post('/items/7/favorite');
    page = await follow(B, r);
    check('T-F9-07', '取消后再点想要被拒绝，不写入', flashOf(page.text) + ' ' + (await favRow(3, 7)), 'error:只能“想要”在售的商品 0');

    // T-F9-08 已下架、违规下架、卖家被封禁的商品不能想要
    r = await B.post('/items/6/favorite');
    page = await follow(B, r);
    check('T-F9-08', '已下架商品 6：提示并不写入', flashOf(page.text) + ' ' + (await favRow(3, 6)), 'error:只能“想要”在售的商品 0');
    r = await B.post('/items/14/favorite');
    page = await follow(B, r);
    check('T-F9-08', '违规下架商品 14：提示并不写入', flashOf(page.text) + ' ' + (await favRow(3, 14)), 'error:只能“想要”在售的商品 0');
    r = await B.post('/items/15/favorite');
    page = await follow(B, r);
    check('T-F9-08', '封禁卖家的商品 15：提示并不写入', flashOf(page.text) + ' ' + (await favRow(3, 15)), 'error:只能“想要”在售的商品 0');

    // T-F9-09 未登录点想要跳到登录页
    before = await favTotal(4);
    r = await guest.post('/items/4/favorite');
    check('T-F9-09', '未登录提交想要跳到登录页', r.line, /^302 \/login/);
    check('T-F9-09', 'favorites 总数不变', await favTotal(4), before);
    page = await guest.get('/items/4');
    check('T-F9-09', '游客详情页的“我想要”是登录链接', page.text, /href="\/login\?next=\/items\/4">我想要<\/a>/);

    // T-F9-10 管理员不能想要
    before = await favTotal(4);
    r = await admin.post('/items/4/favorite');
    check('T-F9-10', '管理员点想要返回 403', is403(r), '403 没有权限');
    check('T-F9-10', 'favorites 总数不变', await favTotal(4), before);

    // T-F9-11 对不存在的商品点想要
    r = await B.post('/items/99999/favorite');
    check('T-F9-11', '不存在的商品显示 404', is404(r), '404 页面不存在');
    check('T-F9-11', 'favorites 没有 item_id=99999', await favTotal(99999), '0');

    // =====================================================================
    // F12 私信
    // =====================================================================

    // T-F12-01 买家点“私信卖家”新建对话
    check('T-F12-01', '前置：W 对商品 1 还没有对话', await convCount(1, 4), '0');
    r = await W.post('/items/1/chat');
    var newChatId = await ctx.q('SELECT id FROM conversations WHERE item_id = 1 AND buyer_id = 4');
    check('T-F12-01', '跳到新对话页 /chats/:id', r.line, '302 /chats/' + newChatId);
    check('T-F12-01', 'conversations 新增一条：商品 1、买家 4、卖家 2、双方未读 0',
      await ctx.q('SELECT item_id, buyer_id, seller_id, buyer_unread, seller_unread FROM conversations WHERE id = ?', [newChatId]), '1\t4\t2\t0\t0');
    page = await follow(W, r);
    check('T-F12-01', '对话页标题“与 小张学长 的私信”', page.text, /与 小张学长 的私信/);
    check('T-F12-01', '对话页显示商品标题', page.text, /高等数学 同济第七版 上下册/);
    check('T-F12-01', '还没有消息时显示“打个招呼”', page.text, /还没有消息，打个招呼吧/);

    // T-F12-02 再次点“私信卖家”回到原来的对话
    r = await W.post('/items/1/chat');
    check('T-F12-02', '跳到同一个对话', r.line, '302 /chats/' + newChatId);
    check('T-F12-02', '没有新增对话', await convCount(1, 4), '1');
    r = await B.post('/items/1/chat');
    check('T-F12-02', '演示数据中 B 对商品 1 的对话：回到对话 1', r.line, '302 /chats/1');
    check('T-F12-02', 'B 对商品 1 仍只有一个对话', await convCount(1, 3), '1');

    // T-F12-03 同时点两次“私信卖家”只建一个对话
    var twice = await Promise.all([W.post('/items/2/chat'), W.post('/items/2/chat')]);
    var chat2Id = await ctx.q('SELECT id FROM conversations WHERE item_id = 2 AND buyer_id = 4');
    check('T-F12-03', 'conversations 中 (商品 2, 买家 4) 只有一条', await convCount(2, 4), '1');
    check('T-F12-03', '两个请求都跳到同一个对话', twice[0].line + ' | ' + twice[1].line, '302 /chats/' + chat2Id + ' | 302 /chats/' + chat2Id);

    // T-F12-04 不能给自己发私信
    r = await A.post('/items/1/chat');
    page = await follow(A, r);
    check('T-F12-04', '跳回商品详情页', r.line, '302 /items/1');
    check('T-F12-04', '提示“不能给自己发私信”', flashOf(page.text), 'error:不能给自己发私信');
    check('T-F12-04', 'conversations 没有 A 作为买家的记录', await convCount(1, 2), '0');
    check('T-F12-04', '自己的详情页不显示“私信卖家”按钮', /私信卖家/.test(page.text), false);

    // T-F12-05 已售出、已下架、违规下架、卖家被封禁的商品不能新建对话（流程图 4.4 “商品在售且卖家未被封禁?” 否）
    var offItems = [3, 6, 14, 15];
    for (var oi = 0; oi < offItems.length; oi++) {
      r = await B.post('/items/' + offItems[oi] + '/chat');
      page = await follow(B, r);
      check('T-F12-05', '商品 ' + offItems[oi] + '：跳回详情页并提示宝贝已下架',
        r.line + ' ' + flashOf(page.text), '302 /items/' + offItems[oi] + ' error:宝贝已下架，不能发起新的私信');
      check('T-F12-05', '商品 ' + offItems[oi] + '：没有新建对话', await convCount(offItems[oi], 3), '0');
    }

    // T-F12-06 买家发送消息，卖家未读数加 1
    before = Number(await pmCount(1));
    var sellerUnread = Number(await ctx.q('SELECT seller_unread FROM conversations WHERE id = 1'));
    r = await B.post('/chats/1/messages', { content: '学长周五四点见，我穿蓝色外套' });
    check('T-F12-06', '发送后跳回对话页底部', r.line, '302 /chats/1#bottom');
    check('T-F12-06', 'private_messages 新增一条，发送人 3', (await pmCount(1)) + ' ' + (await ctx.q('SELECT sender_id FROM private_messages WHERE conversation_id = 1 ORDER BY id DESC LIMIT 1')), (before + 1) + ' 3');
    check('T-F12-06', '卖家未读数加 1，买家未读数仍为 0', await ctx.q('SELECT seller_unread, buyer_unread FROM conversations WHERE id = 1'), (sellerUnread + 1) + '\t0');
    check('T-F12-06', 'last_message_at 更新为刚才', await ctx.q('SELECT TIMESTAMPDIFF(SECOND, last_message_at, NOW()) < 60 FROM conversations WHERE id = 1'), '1');
    page = await follow(B, r);
    var lastPos = page.text.lastIndexOf('bubble-text');
    check('T-F12-06', '新消息显示在对话最下面', page.text.slice(lastPos), /^bubble-text">学长周五四点见，我穿蓝色外套/);

    // T-F12-07 导航栏显示未读私信总数
    var aUnread = await unreadOf(2);
    page = await A.get('/');
    check('T-F12-07', '卖家 A 的未读总数（数据库）为 3', aUnread, '3');
    check('T-F12-07', 'A 的导航栏“私信”红点显示 3', navUnread(page.text), aUnread);
    page = await W.get('/');
    check('T-F12-07', '没有未读的 W 导航栏不显示红点', navUnread(page.text), '0');

    // T-F12-08 我的私信列表
    page = await A.get('/chats');
    check('T-F12-08', 'A 访问 /chats 的状态码', page.status, 200);
    var row1 = chatRow(page.text, 1);
    check('T-F12-08', '对话 1 显示对方昵称“李同学”', row1, /<strong>李同学<\/strong>/);
    check('T-F12-08', '对话 1 显示商品标题', row1, /关于：高等数学 同济第七版 上下册/);
    check('T-F12-08', '对话 1 显示最后一条消息', row1, /<div class="chat-last">学长周五四点见，我穿蓝色外套<\/div>/);
    check('T-F12-08', '对话 1 有未读红点，数字为 2', row1, /<span class="badge">2<\/span>/);
    check('T-F12-08', '对话 1 显示时间', row1, /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    check('T-F12-08', '对话 2 显示对方“五五开”和未读 1', chatRow(page.text, 2), /五五开[\s\S]*<span class="badge">1<\/span>/);
    check('T-F12-08', '没有消息的新对话显示“还没有消息”', chatRow(page.text, newChatId), /还没有消息/);
    check('T-F12-08', '按最后消息时间排序：刚有新消息的对话 1 排在 6 小时前的对话 2 前面', page.text.indexOf('href="/chats/1"') < page.text.indexOf('href="/chats/2"'), true);

    // T-F12-09 打开对话后自己这一侧的未读清零
    page = await A.get('/chats/1');
    check('T-F12-09', 'A 打开对话 1 的状态码', page.status, 200);
    check('T-F12-09', 'seller_unread 清零，buyer_unread 不变', await ctx.q('SELECT seller_unread, buyer_unread FROM conversations WHERE id = 1'), '0\t0');
    check('T-F12-09', '本页导航栏红点只剩对话 2 的 1 条', navUnread(page.text), '1');
    check('T-F12-09', '对话标题“与 李同学 的私信”', page.text, /与 李同学 的私信/);
    check('T-F12-09', '消息按时间先后显示', page.text.indexOf('周五下午可以在图书馆门口交易吗') < page.text.indexOf('四点在图书馆正门见') &&
      page.text.indexOf('四点在图书馆正门见') < page.text.indexOf('学长周五四点见，我穿蓝色外套'), true);
    page = await A.get('/chats');
    check('T-F12-09', '私信列表中对话 1 不再有红点', /class="badge"/.test(chatRow(page.text, 1)), false);

    // T-F12-10 卖家回复后买家刷新看到，买家未读加 1 后打开清零
    r = await A.post('/chats/1/messages', { content: '好的，到了给我发消息' });
    check('T-F12-10', '卖家回复成功', r.line, '302 /chats/1#bottom');
    check('T-F12-10', 'buyer_unread 加 1', await ctx.q('SELECT buyer_unread, seller_unread FROM conversations WHERE id = 1'), '1\t0');
    await follow(A, r);
    page = await B.get('/');
    check('T-F12-10', '买家 B 导航栏显示未读 1', navUnread(page.text), '1');
    page = await B.get('/chats/1');
    check('T-F12-10', '买家打开对话能看到回复', page.text, /好的，到了给我发消息/);
    check('T-F12-10', '买家打开后 buyer_unread 清零', await ctx.q('SELECT buyer_unread FROM conversations WHERE id = 1'), '0');
    check('T-F12-10', '买家本页导航栏不再显示红点', navUnread(page.text), '0');

    // T-F12-11 商品下架后，已有对话仍可查看和继续发消息；没有对话的人不能新建
    r = await A.post('/items/4/status', { action: 'off' });
    await follow(A, r);
    check('T-F12-11', '前置：A 把商品 4 下架', await ctx.q('SELECT status FROM items WHERE id = 4'), '3');
    r = await W.post('/items/4/chat');
    check('T-F12-11', 'W 再点私信卖家回到已有对话 2', r.line, '302 /chats/2');
    page = await follow(W, r);
    check('T-F12-11', '对话页可以打开，并标出“已下架”', page.status + ' ' + /status-pill status-3">已下架/.test(page.text), '200 true');
    before = Number(await pmCount(2));
    sellerUnread = Number(await ctx.q('SELECT seller_unread FROM conversations WHERE id = 2'));
    r = await W.post('/chats/2/messages', { content: '下架了还能卖给我吗' });
    check('T-F12-11', '下架后仍能发送消息', r.line, '302 /chats/2#bottom');
    check('T-F12-11', 'private_messages 加 1，卖家未读加 1', (await pmCount(2)) + ' ' + (await ctx.q('SELECT seller_unread FROM conversations WHERE id = 2')), (before + 1) + ' ' + (sellerUnread + 1));
    await follow(W, r);
    r = await B.post('/items/4/chat');
    page = await follow(B, r);
    check('T-F12-11', '没有对话的 B 不能对下架商品新建对话', flashOf(page.text) + ' ' + (await convCount(4, 3)), 'error:宝贝已下架，不能发起新的私信 0');

    // T-F12-12 第三人查看或发送返回 403（审查 R-07）
    before = await pmCount(1);
    var unreadBefore = await ctx.q('SELECT buyer_unread, seller_unread FROM conversations WHERE id = 1');
    r = await W.get('/chats/1');
    check('T-F12-12', '第三人 W 查看对话 1 返回 403', is403(r), '403 没有权限');
    check('T-F12-12', '403 页面提示只能查看自己的私信，不泄露消息', /只能查看自己的私信/.test(r.text) + ' ' + /图书馆正门/.test(r.text), 'true false');
    r = await W.post('/chats/1/messages', { content: '我也想买' });
    check('T-F12-12', '第三人 W 往对话 1 发消息返回 403', r.status, 403);
    check('T-F12-12', '消息数和双方未读数不变', (await pmCount(1)) + ' ' + (await ctx.q('SELECT buyer_unread, seller_unread FROM conversations WHERE id = 1')), before + ' ' + unreadBefore);

    // T-F12-13 空消息（含只有空格）给出提示，不写入
    before = await pmCount(1);
    r = await B.post('/chats/1/messages', { content: '' });
    check('T-F12-13', '空消息停留在对话页并提示', r.status + ' ' + /消息需要 1–500 个字/.test(r.text), '200 true');
    r = await B.post('/chats/1/messages', { content: '   ' });
    check('T-F12-13', '只有空格同样提示', /消息需要 1–500 个字/.test(r.text), true);
    check('T-F12-13', 'private_messages 没有新增', await pmCount(1), before);

    // T-F12-14 边界：500 个字可以发送
    var c500 = new Array(501).join('聊');
    r = await B.post('/chats/1/messages', { content: c500 });
    await follow(B, r);
    check('T-F12-14', '500 个字发送成功', r.line, '302 /chats/1#bottom');
    check('T-F12-14', '数据库保存 500 个字', await ctx.q('SELECT CHAR_LENGTH(content) FROM private_messages WHERE conversation_id = 1 ORDER BY id DESC LIMIT 1'), '500');

    // T-F12-15 501 个字给出提示并保留内容
    before = await pmCount(1);
    r = await B.post('/chats/1/messages', { content: c500 + '尾' });
    check('T-F12-15', '501 个字停留在对话页并提示', r.status + ' ' + /消息需要 1–500 个字/.test(r.text), '200 true');
    check('T-F12-15', '输入框保留已填写的内容', r.text.indexOf('>' + c500 + '尾</textarea>') !== -1, true);
    check('T-F12-15', 'private_messages 没有新增', await pmCount(1), before);

    // T-F12-16 对话不存在
    r = await B.get('/chats/99999');
    check('T-F12-16', '查看不存在的对话显示 404', is404(r), '404 页面不存在');
    r = await B.post('/chats/99999/messages', { content: '你好' });
    check('T-F12-16', '向不存在的对话发消息显示 404', r.status, 404);
    r = await B.get('/chats/abc');
    check('T-F12-16', '对话编号不是数字显示 404', r.status, 404);
    check('T-F12-16', '没有写入 conversation_id=99999 的消息', await pmCount(99999), '0');

    // T-F12-17 未登录访问私信跳到登录页
    r = await guest.get('/chats');
    check('T-F12-17', '未登录访问 /chats 跳到登录页并记下原地址', r.line, '302 /login?next=%2Fchats');
    r = await guest.get('/chats/1');
    check('T-F12-17', '未登录访问 /chats/1 跳到登录页', r.line, '302 /login?next=%2Fchats%2F1');
    before = await ctx.q('SELECT COUNT(*) FROM conversations');
    r = await guest.post('/items/5/chat');
    check('T-F12-17', '未登录点私信卖家跳到登录页', r.line, /^302 \/login/);
    check('T-F12-17', '没有新建对话', await ctx.q('SELECT COUNT(*) FROM conversations'), before);
    page = await guest.get('/items/5');
    check('T-F12-17', '游客详情页的“私信卖家”是登录链接', page.text, /href="\/login\?next=\/items\/5">私信卖家<\/a>/);

    // T-F12-18 管理员不能使用私信
    r = await admin.get('/chats');
    check('T-F12-18', '管理员访问 /chats 返回 403', is403(r), '403 没有权限');
    r = await admin.get('/chats/1');
    check('T-F12-18', '管理员查看对话 1 返回 403', r.status, 403);
    before = await ctx.q('SELECT COUNT(*) FROM conversations');
    r = await admin.post('/items/5/chat');
    check('T-F12-18', '管理员点私信卖家返回 403，不建对话', r.status + ' ' + (await ctx.q('SELECT COUNT(*) FROM conversations')), '403 ' + before);
    page = await admin.get('/');
    check('T-F12-18', '管理员导航栏没有“私信”入口', navUnread(page.text), 'none');

    // T-F12-19 私信中的 <script> 被转义（审查 R-08）
    r = await B.post('/chats/1/messages', { content: '<script>alert(1)</script>' });
    page = await follow(B, r);
    check('T-F12-19', '数据库原样保存', await ctx.q('SELECT content FROM private_messages WHERE conversation_id = 1 ORDER BY id DESC LIMIT 1'), '<script>alert(1)</script>');
    check('T-F12-19', '对话页显示转义后的文字', page.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    check('T-F12-19', '对话页没有可执行的 <script>alert', /<script>alert/.test(page.text), false);
    page = await A.get('/chats');
    check('T-F12-19', '私信列表“最后一条消息”也被转义', /<script>alert/.test(page.text) + ' ' + /&lt;script&gt;alert\(1\)/.test(chatRow(page.text, 1)), 'false true');

    // T-F12-20 对不存在的商品发起私信
    before = await ctx.q('SELECT COUNT(*) FROM conversations');
    r = await B.post('/items/99999/chat');
    check('T-F12-20', '不存在的商品显示 404', is404(r), '404 页面不存在');
    check('T-F12-20', '没有新建对话', await ctx.q('SELECT COUNT(*) FROM conversations'), before);

    // T-F12-21 商品卖出后，已有对话仍可查看和继续发消息；没有对话的人不能新建
    // （W 在 T-F12-01 已对商品 1 建过对话，所以“没有对话的用户”用新注册的孙七）
    r = await A.post('/items/1/status', { action: 'sold' });
    await follow(A, r);
    check('T-F12-21', '前置：A 把商品 1 标记为已售出', await ctx.q('SELECT status FROM items WHERE id = 1'), '2');
    page = await B.get('/chats/1');
    check('T-F12-21', 'B 打开对话 1 返回 200，并标出“已售出”', page.status + ' ' + /status-pill status-2">已售出/.test(page.text), '200 true');
    check('T-F12-21', '历史消息仍然显示', /周五下午可以在图书馆门口交易吗/.test(page.text) && /好的，到了给我发消息/.test(page.text), true);
    check('T-F12-21', '对话页仍有发送消息的输入框', page.text, /action="\/chats\/1\/messages"/);
    before = Number(await pmCount(1));
    sellerUnread = Number(await ctx.q('SELECT seller_unread FROM conversations WHERE id = 1'));
    r = await B.post('/chats/1/messages', { content: '卖掉了吗' });
    check('T-F12-21', '已售出后仍能发送消息', r.line, '302 /chats/1#bottom');
    check('T-F12-21', 'private_messages 加 1，最后一条为“卖掉了吗”，发送人 3',
      (await pmCount(1)) + ' ' + (await ctx.q('SELECT sender_id, content FROM private_messages WHERE conversation_id = 1 ORDER BY id DESC LIMIT 1')),
      (before + 1) + ' 3\t卖掉了吗');
    check('T-F12-21', '卖家未读数加 1', await ctx.q('SELECT seller_unread FROM conversations WHERE id = 1'), String(sellerUnread + 1));
    page = await follow(B, r);
    check('T-F12-21', '新消息显示在对话页', page.text, /卖掉了吗/);
    await ctx.guest.post('/register', { phone: '13930000001',
      studentNo: '2023001005', realName: '孙七', username: 'sunqi_f12', nickname: '七七',
      password: 'Abc12345', password2: 'Abc12345'
    });
    var newbie = ctx.newClient('sunqi_f12');
    r = await newbie.login('sunqi_f12', 'Abc12345');
    var newbieId = await ctx.q("SELECT id FROM users WHERE username = 'sunqi_f12'");
    check('T-F12-21', '前置：新用户孙七注册并登录成功', r.status + ' ' + (newbieId !== ''), '302 true');
    before = await ctx.q('SELECT COUNT(*) FROM conversations');
    r = await newbie.post('/items/1/chat');
    page = await follow(newbie, r);
    check('T-F12-21', '没有对话的用户对已售出商品发起私信：跳回详情页并提示',
      r.line + ' ' + flashOf(page.text), '302 /items/1 error:宝贝已下架，不能发起新的私信');
    check('T-F12-21', '没有新建对话', (await convCount(1, newbieId)) + ' ' + (await ctx.q('SELECT COUNT(*) FROM conversations')), '0 ' + before);
  }
};
