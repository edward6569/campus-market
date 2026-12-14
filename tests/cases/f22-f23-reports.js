// M4 测试用例：举报（F22）、管理员删除留言（F23）
// 演示数据：留言 1（商品 1，李同学）、2（商品 1，小张学长）、3（商品 5，五五开）、4（商品 5，李同学）、5（商品 16，小张学长）
// 举报 1：李同学举报商品 7（待处理）；举报 2：李同学举报商品 14（已处理）
function flashOf(html) {
  var m = html.match(/flash-(success|error)">([^<]*)</);
  return m ? m[1] + '：' + m[2] : '';
}

module.exports = {
  title: '举报与删除留言（F22、F23）',
  run: async function (ctx) {
    var r, H, row, n0, logs0;

    async function count(sql, params) {
      return Number(await ctx.q(sql, params));
    }
    async function reportRow(where, params) {
      return (await ctx.rows('SELECT * FROM reports WHERE ' + where + ' ORDER BY id DESC LIMIT 1', params))[0] || null;
    }
    // 提交后读取跳转目标页上的提示
    async function postAndFlash(client, url, form) {
      var res = await client.post(url, form);
      var page = res.location ? await client.get(res.location.replace(/#.*$/, '')) : res;
      return { res: res, flash: flashOf(page.text) };
    }

    // ================= F22 举报 =================

    // T-F22-01 举报商品：只有登录的普通用户、并且不是卖家本人才看到举报入口
    H = (await ctx.B.get('/items/4')).text;
    ctx.check('T-F22-01', '李同学查看小张学长的商品 4：有“举报这件商品”', H, /<summary>举报这件商品<\/summary>\s*<form method="post" action="\/items\/4\/report" class="report-form">/);
    ctx.check('T-F22-01', '举报原因为 5 个固定选项', (H.match(/<option value="(违禁物品|虚假信息|骚扰辱骂|广告引流|其他)">/g) || []).length, 5);
    ctx.check('T-F22-01', '卖家本人看不到举报自己的商品', /action="\/items\/4\/report"/.test((await ctx.A.get('/items/4')).text), false);
    ctx.check('T-F22-01', '游客看不到举报入口', /action="\/items\/4\/report"/.test((await ctx.guest.get('/items/4')).text), false);
    ctx.check('T-F22-01', '管理员看不到举报入口', /action="\/items\/4\/report"/.test((await ctx.admin.get('/items/4')).text), false);
    ctx.check('T-F22-01', '后台导航显示待处理举报 1', (await ctx.admin.get('/admin/users')).text, /举报处理<span class="badge">1<\/span>/);
    r = await postAndFlash(ctx.B, '/items/4/report', { reason: '虚假信息', detail: '实物有明显划痕，描述说几乎全新' });
    ctx.check('T-F22-01', '提交后回到商品详情', r.res.line, '302 /items/4');
    ctx.check('T-F22-01', '提示“举报已提交，管理员会尽快处理”', r.flash, 'success：举报已提交，管理员会尽快处理');
    row = await reportRow('reporter_id = 3 AND target_type = ? AND target_id = 4', ['item']);
    ctx.check('T-F22-01', 'reports 新增一条：对象、原因、说明、标题快照、待处理', !!row && row.item_id === 4 && row.reason === '虚假信息' &&
      row.detail === '实物有明显划痕，描述说几乎全新' && row.target_text === '罗技 M330 静音鼠标' && row.status === 0, true);
    ctx.check('T-F22-01', '后台导航待处理举报变为 2', (await ctx.admin.get('/admin/users')).text, /举报处理<span class="badge">2<\/span>/);

    // T-F22-02 举报留言：不能举报自己的留言；保存留言内容快照
    H = (await ctx.B.get('/items/1')).text;
    ctx.check('T-F22-02', '李同学看不到自己留言 1 的举报入口', /action="\/messages\/1\/report"/.test(H), false);
    ctx.check('T-F22-02', '李同学能举报别人的留言 2', H, /<summary>举报<\/summary>\s*<form method="post" action="\/messages\/2\/report" class="report-form">/);
    r = await postAndFlash(ctx.W, '/messages/1/report', { reason: '骚扰辱骂', detail: '' });
    ctx.check('T-F22-02', '五五开举报留言 1：回到商品 1 的留言区', r.res.line, '302 /items/1#messages');
    ctx.check('T-F22-02', '提示举报已提交', r.flash, 'success：举报已提交，管理员会尽快处理');
    row = await reportRow('reporter_id = 4 AND target_type = ? AND target_id = 1', ['message']);
    ctx.check('T-F22-02', '保存了留言内容和所在商品；补充说明为空', !!row && row.item_id === 1 && row.target_text === '还在吗？可以便宜点吗？' && row.detail === null, true);

    // T-F22-03 不合法的举报：提示，不写库
    n0 = await count('SELECT COUNT(*) FROM reports');
    var bad = [
      ['没有选原因', ctx.B, '/items/7/report', { reason: '', detail: 'x' }, 'error：请选择举报原因'],
      ['原因不在选项里', ctx.B, '/items/7/report', { reason: "乱写' OR 1=1", detail: '' }, 'error：请选择举报原因'],
      ['补充说明 201 字', ctx.B, '/items/7/report', { reason: '其他', detail: new Array(202).join('字') }, 'error：补充说明不能超过 200 字'],
      ['举报自己的商品', ctx.A, '/items/4/report', { reason: '其他' }, 'error：不能举报自己发布的商品'],
      ['举报自己的留言', ctx.A, '/messages/2/report', { reason: '其他' }, 'error：不能举报自己的留言'],
      ['重复举报同一商品', ctx.B, '/items/4/report', { reason: '其他' }, 'error：你已经举报过了，管理员会尽快处理']
    ];
    for (var i = 0; i < bad.length; i++) {
      r = await postAndFlash(bad[i][1], bad[i][2], bad[i][3]);
      ctx.check('T-F22-03', bad[i][0] + '：跳回并提示', r.res.status === 302 && r.flash === bad[i][4], true);
    }
    ctx.check('T-F22-03', '已下架的商品 6：404', (await ctx.B.post('/items/6/report', { reason: '其他' })).status, 404);
    ctx.check('T-F22-03', '违规下架的商品 14：404', (await ctx.B.post('/items/14/report', { reason: '其他' })).status, 404);
    ctx.check('T-F22-03', '卖家被封禁的商品 15：404', (await ctx.B.post('/items/15/report', { reason: '其他' })).status, 404);
    ctx.check('T-F22-03', '不存在的商品、留言：404', (await ctx.B.post('/items/999/report', { reason: '其他' })).status === 404 &&
      (await ctx.B.post('/messages/999/report', { reason: '其他' })).status === 404, true);
    ctx.check('T-F22-03', '游客举报：跳登录', (await ctx.guest.post('/items/4/report', { reason: '其他' })).line, /^302 \/login/);
    ctx.check('T-F22-03', '管理员举报：403', (await ctx.admin.post('/items/4/report', { reason: '其他' })).status, 403);
    ctx.check('T-F22-03', 'reports 条数不变', await count('SELECT COUNT(*) FROM reports'), n0);

    // T-F22-04 管理员处理商品举报：违规下架，同一商品的其他举报一起处理
    await ctx.W.post('/items/7/report', { reason: '其他', detail: '同样觉得图片不真实' });
    r = await ctx.admin.get('/admin/reports');
    H = r.text;
    ctx.check('T-F22-04', '举报处理页 200，导航为当前项', r.status === 200 && /<a href="\/admin\/reports" class="active">举报处理/.test(H), true);
    ctx.check('T-F22-04', '待处理 4 条，最早的（演示数据的商品 7 举报）在最前', /class="chip active">待处理（4）<\/a>/.test(H) &&
      H.indexOf('图片像是网上找的') < H.indexOf('实物有明显划痕'), true);
    ctx.check('T-F22-04', '每条有“违规下架 / 删除留言”和“驳回”', /action="\/admin\/reports\/1\/handle"/.test(H) && /action="\/admin\/reports\/1\/dismiss"/.test(H) && /删除留言<\/button>/.test(H), true);
    logs0 = await count('SELECT COUNT(*) FROM admin_logs');
    r = await postAndFlash(ctx.admin, '/admin/reports/1/handle', { reason: '' });
    ctx.check('T-F22-04', '处理说明为空：提示，不处理', r.flash === 'error：处理说明需要 2–100 个字' && await count('SELECT COUNT(*) FROM reports WHERE status = 0') === 4, true);
    r = await postAndFlash(ctx.admin, '/admin/reports/1/handle', { reason: '使用网络图片，不是实物' });
    ctx.check('T-F22-04', '处理后提示已违规下架', r.flash, 'success：已违规下架“宿舍小台灯 USB 充电”，相关举报已处理');
    ctx.check('T-F22-04', '商品 7 变为违规下架，原因为处理说明', await ctx.q('SELECT CONCAT(status, \'|\', takedown_reason) FROM items WHERE id = 7'), '4|使用网络图片，不是实物');
    ctx.check('T-F22-04', '针对商品 7 的 2 条举报都变为已处理，记下处理人和说明',
      await count("SELECT COUNT(*) FROM reports WHERE target_type = 'item' AND target_id = 7 AND status = 1 AND handled_by = 1 AND handle_note = '使用网络图片，不是实物' AND handled_at IS NOT NULL"), 2);
    ctx.check('T-F22-04', '写一条违规下架操作记录', await count("SELECT COUNT(*) FROM admin_logs WHERE action = 'takedown' AND target_id = 7") === 1 &&
      await count('SELECT COUNT(*) FROM admin_logs') === logs0 + 1, true);
    H = (await ctx.admin.get('/admin/reports?status=1')).text;
    ctx.check('T-F22-04', '“已处理”中显示处理人和说明', H, /已处理 · admin · [^<]+\s*<div class="muted">使用网络图片，不是实物<\/div>/);
    r = await postAndFlash(ctx.admin, '/admin/reports/1/handle', { reason: '再处理一次' });
    ctx.check('T-F22-04', '已处理的举报不能再处理', r.flash, 'error：这条举报已经处理过了');
    ctx.check('T-F22-04', '后台导航待处理举报变为 2', (await ctx.admin.get('/admin/users')).text, /举报处理<span class="badge">2<\/span>/);

    // T-F22-05 处理留言举报；对象已删除或已售出时只标记为已处理
    var msgReport = (await reportRow('target_type = ? AND target_id = 1', ['message'])).id;
    r = await postAndFlash(ctx.admin, '/admin/reports/' + msgReport + '/handle', { reason: '催价语气不当' });
    ctx.check('T-F22-05', '处理留言举报：提示已删除留言', r.flash, 'success：已删除被举报的留言，相关举报已处理');
    ctx.check('T-F22-05', '留言 1 已删除，举报为已处理', await count('SELECT COUNT(*) FROM messages WHERE id = 1') === 0 &&
      (await ctx.q('SELECT status FROM reports WHERE id = ?', [msgReport])) === '1', true);
    ctx.check('T-F22-05', '写一条删除留言操作记录，带原因和留言内容', await ctx.q("SELECT reason FROM admin_logs WHERE action = 'delete_message' AND target_id = 1"), '催价语气不当｜留言：还在吗？可以便宜点吗？');
    H = (await ctx.admin.get('/admin/reports?status=1')).text;
    ctx.check('T-F22-05', '已处理列表中显示留言快照和“（已删除）”', H, /留言：“还在吗？可以便宜点吗？”<span class="muted">（已删除）<\/span>/);
    await ctx.B.post('/messages/5/report', { reason: '其他' });
    var r5 = (await reportRow('target_type = ? AND target_id = 5', ['message'])).id;
    await ctx.A.post('/messages/5/delete', {});
    logs0 = await count('SELECT COUNT(*) FROM admin_logs');
    r = await postAndFlash(ctx.admin, '/admin/reports/' + r5 + '/handle', { reason: '留言已不存在' });
    ctx.check('T-F22-05', '留言已被作者删除：只标记已处理，不写删除记录', r.flash === 'success：留言已经被删除，举报已标记为已处理' &&
      (await ctx.q('SELECT status FROM reports WHERE id = ?', [r5])) === '1' && await count('SELECT COUNT(*) FROM admin_logs') === logs0, true);
    await ctx.A.post('/items/12/report', { reason: '其他' });
    var r12 = (await reportRow('target_type = ? AND target_id = 12', ['item'])).id;
    await ctx.B.post('/items/12/status', { action: 'sold' });
    r = await postAndFlash(ctx.admin, '/admin/reports/' + r12 + '/handle', { reason: '商品已经卖出' });
    ctx.check('T-F22-05', '商品已售出：不下架，只标记已处理', r.flash === 'success：商品当前为“已售出”，举报已标记为已处理' &&
      (await ctx.q('SELECT status FROM items WHERE id = 12')) === '2' && (await ctx.q('SELECT status FROM reports WHERE id = ?', [r12])) === '1', true);

    // T-F22-06 驳回举报；权限
    var r4 = (await reportRow('target_type = ? AND target_id = 4', ['item'])).id;
    r = await postAndFlash(ctx.admin, '/admin/reports/' + r4 + '/dismiss', { note: '实物照片与描述一致' });
    ctx.check('T-F22-06', '驳回：提示，状态变为已驳回，记下理由', r.flash === 'success：已驳回这条举报' &&
      (await ctx.q('SELECT CONCAT(status, \'|\', handle_note, \'|\', handled_by) FROM reports WHERE id = ?', [r4])) === '2|实物照片与描述一致|1', true);
    ctx.check('T-F22-06', '商品 4 仍在售', await ctx.q('SELECT status FROM items WHERE id = 4'), '1');
    ctx.check('T-F22-06', '写一条驳回举报操作记录', await ctx.q("SELECT CONCAT(target_type, '|', target_id, '|', reason) FROM admin_logs WHERE action = 'dismiss_report'"), 'report|' + r4 + '|实物照片与描述一致');
    ctx.check('T-F22-06', '操作记录页显示“驳回举报”和举报编号', (await ctx.admin.get('/admin/logs?action=dismiss_report')).text, new RegExp('<td>驳回举报</td>\\s*<td>\\s*<a href="/admin/reports\\?status=2">举报 #' + r4 + '</a>'));
    await ctx.W.post('/items/9/report', { reason: '其他' });
    var r9 = (await reportRow('target_type = ? AND target_id = 9', ['item'])).id;
    await ctx.admin.post('/admin/reports/' + r9 + '/dismiss', { note: '' });
    ctx.check('T-F22-06', '驳回理由留空时默认为“经核实未发现违规”', await ctx.q('SELECT handle_note FROM reports WHERE id = ?', [r9]), '经核实未发现违规');
    r = await postAndFlash(ctx.admin, '/admin/reports/' + r4 + '/dismiss', { note: '' });
    ctx.check('T-F22-06', '已驳回的不能再驳回', r.flash, 'error：这条举报已经处理过了');
    ctx.check('T-F22-06', '“已驳回”标签页列出驳回的举报', (await ctx.admin.get('/admin/reports?status=2')).text, /class="chip active">已驳回（2）<\/a>/);
    ctx.check('T-F22-06', '状态参数不合法时显示待处理', (await ctx.admin.get('/admin/reports?status=abc')).text, /class="chip active">待处理/);
    ctx.check('T-F22-06', '不存在的举报：404', (await ctx.admin.post('/admin/reports/999/handle', { reason: '测试测试' })).status === 404 &&
      (await ctx.admin.post('/admin/reports/999/dismiss', {})).status === 404, true);
    ctx.check('T-F22-06', '普通用户访问、处理、驳回：403', (await ctx.A.get('/admin/reports')).status === 403 &&
      (await ctx.A.post('/admin/reports/' + r9 + '/handle', { reason: '测试测试' })).status === 403 &&
      (await ctx.A.post('/admin/reports/' + r9 + '/dismiss', {})).status === 403, true);
    ctx.check('T-F22-06', '游客访问：跳登录', (await ctx.guest.get('/admin/reports')).line, '302 /login?next=%2Fadmin%2Freports');

    // ================= F23 管理员删除留言 =================

    // T-F23-01 管理员在商品详情页删除留言，写操作记录
    H = (await ctx.admin.get('/items/5')).text;
    ctx.check('T-F23-01', '管理员在每条留言下看到删除表单（需填原因）', /action="\/admin\/messages\/3\/delete" class="reason-form message-admin">\s*<input type="text" name="reason"[^>]*required>/.test(H) &&
      /action="\/admin\/messages\/4\/delete"/.test(H), true);
    ctx.check('T-F23-01', '普通用户看不到管理员删除表单', /\/admin\/messages\//.test((await ctx.B.get('/items/5')).text), false);
    await ctx.B.post('/messages/3/report', { reason: '其他' });
    var r3 = (await reportRow('target_type = ? AND target_id = 3', ['message'])).id;
    r = await postAndFlash(ctx.admin, '/admin/messages/3/delete', { reason: '与交易无关的提问' });
    ctx.check('T-F23-01', '删除后回到商品 5 的留言区，提示已删除', r.res.line === '302 /items/5#messages' && r.flash === 'success：已删除该留言', true);
    ctx.check('T-F23-01', '留言 3 已删除，商品 5 只剩 1 条留言', await count('SELECT COUNT(*) FROM messages WHERE id = 3') === 0 &&
      await count('SELECT COUNT(*) FROM messages WHERE item_id = 5') === 1, true);
    ctx.check('T-F23-01', '写一条删除留言记录', await ctx.q("SELECT CONCAT(admin_id, '|', target_type, '|', reason) FROM admin_logs WHERE action = 'delete_message' AND target_id = 3"),
      '1|message|与交易无关的提问｜留言：有划痕吗？屏幕有没有坏点？');
    ctx.check('T-F23-01', '针对该留言的待处理举报一并变为已处理', await ctx.q('SELECT CONCAT(status, \'|\', handle_note) FROM reports WHERE id = ?', [r3]), '1|与交易无关的提问');
    ctx.check('T-F23-01', '操作记录页显示“删除留言”和“留言 #3”', (await ctx.admin.get('/admin/logs?action=delete_message')).text, /<td>删除留言<\/td>\s*<td>\s*留言 #3\s*<\/td>/);

    // T-F23-02 删除原因不合法、留言不存在、非管理员：不删除
    n0 = await count('SELECT COUNT(*) FROM messages');
    logs0 = await count('SELECT COUNT(*) FROM admin_logs');
    r = await postAndFlash(ctx.admin, '/admin/messages/4/delete', { reason: '' });
    ctx.check('T-F23-02', '原因为空：提示，不删除', r.flash, 'error：删除原因需要 2–100 个字');
    r = await postAndFlash(ctx.admin, '/admin/messages/4/delete', { reason: '短' });
    ctx.check('T-F23-02', '原因 1 个字：提示，不删除', r.flash, 'error：删除原因需要 2–100 个字');
    ctx.check('T-F23-02', '不存在的留言：404', (await ctx.admin.post('/admin/messages/999/delete', { reason: '测试原因' })).status, 404);
    ctx.check('T-F23-02', '编号不是数字：404', (await ctx.admin.post('/admin/messages/abc/delete', { reason: '测试原因' })).status, 404);
    ctx.check('T-F23-02', '普通用户（留言作者李同学）走管理员地址：403', (await ctx.B.post('/admin/messages/4/delete', { reason: '测试原因' })).status, 403);
    ctx.check('T-F23-02', '游客：跳登录', (await ctx.guest.post('/admin/messages/4/delete', { reason: '测试原因' })).line, /^302 \/login/);
    ctx.check('T-F23-02', '留言和操作记录条数都不变', await count('SELECT COUNT(*) FROM messages') === n0 && await count('SELECT COUNT(*) FROM admin_logs') === logs0, true);
  }
};
