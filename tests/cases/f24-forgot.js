// M4 测试用例：忘记密码（F24）
// 演示数据：password_resets 1 为五五开（wangwu，id 4）的一条待核实申请
// 名单：2023001001 张三（zhangsan）、2023001002 李四（lisi）、2023001003 王五（wangwu）、2023001004 赵六（zhaoliu，已封禁）
function flashOf(html) {
  var m = html.match(/flash-(success|error)">([^<]*)</);
  return m ? m[1] + '：' + m[2] : '';
}
var GENERIC = 'success：申请已提交。信息无误时，请带上学生证联系管理员当面核实，领取重置码。';
var INVALID = '重置码无效或已过期，请联系管理员重新核实';

module.exports = {
  title: '忘记密码（F24）',
  run: async function (ctx) {
    var r, H, n0, logs0, row;

    async function count(sql, params) {
      return Number(await ctx.q(sql, params));
    }
    async function postAndFlash(client, url, form) {
      var res = await client.post(url, form);
      var page = res.location ? await client.get(res.location) : res;
      return { res: res, flash: flashOf(page.text), text: page.text };
    }
    async function canLogin(username, password) {
      var res = await ctx.newClient(username).login(username, password);
      return res.line === '302 /';
    }
    // 管理员发码，从提示里取出重置码
    async function issue(id) {
      var out = await postAndFlash(ctx.admin, '/admin/resets/' + id + '/issue', {});
      var m = out.flash.match(/重置码 ([A-Z2-9]{4}-[A-Z2-9]{4})，/);
      return { res: out.res, flash: out.flash, code: m ? m[1] : '' };
    }
    async function latestId(userId) {
      return Number(await ctx.q('SELECT id FROM password_resets WHERE user_id = ? ORDER BY id DESC LIMIT 1', [userId]));
    }

    // T-F24-01 用户提交忘记密码申请
    H = (await ctx.guest.get('/login')).text;
    ctx.check('T-F24-01', '登录页有“忘记密码？”链接', H, /<a href="\/forgot">忘记密码？<\/a>/);
    r = await ctx.guest.get('/forgot');
    ctx.check('T-F24-01', '申请页 200，有用户名、学号、真实姓名、说明四项', r.status === 200 &&
      /name="username"/.test(r.text) && /name="studentNo"/.test(r.text) && /name="realName"/.test(r.text) && /name="note"/.test(r.text), true);
    var guest = ctx.newClient('guest-lisi');
    r = await postAndFlash(guest, '/forgot', { username: 'lisi', studentNo: '2023001002', realName: '李四', note: '忘记密码了' });
    ctx.check('T-F24-01', '提交后跳到设置新密码页', r.res.line, '302 /reset');
    ctx.check('T-F24-01', '提示带学生证找管理员核实', r.flash, GENERIC);
    row = (await ctx.rows('SELECT * FROM password_resets WHERE user_id = 3'))[0];
    ctx.check('T-F24-01', '新增一条待核实申请，记下说明，还没有重置码', !!row && row.status === 0 && row.note === '忘记密码了' && row.code_hash === null, true);
    ctx.check('T-F24-01', '后台导航“密码重置”显示待核实 2', (await ctx.admin.get('/admin/users')).text, /密码重置<span class="badge">2<\/span>/);
    H = (await ctx.admin.get('/admin/resets')).text;
    ctx.check('T-F24-01', '待核实列表显示学号和名单姓名，最早的在前', /2023001002<div class="muted">李四<\/div>/.test(H) &&
      H.indexOf('五五开') < H.indexOf('李同学'), true);

    // T-F24-02 信息对不上、账号不可用、重复申请时不新增申请，提示相同；校验失败返回 400
    n0 = await count('SELECT COUNT(*) FROM password_resets');
    var same = [
      ['姓名不对', { username: 'zhangsan', studentNo: '2023001001', realName: '李四' }],
      ['学号不对', { username: 'zhangsan', studentNo: '2023001002', realName: '张三' }],
      ['用户名不存在', { username: 'nobody99', studentNo: '2023001001', realName: '张三' }],
      ['已封禁的账号', { username: 'zhaoliu', studentNo: '2023001004', realName: '赵六' }],
      ['管理员账号', { username: 'admin', studentNo: '2023001001', realName: '张三' }],
      ['已有待核实的申请', { username: 'lisi', studentNo: '2023001002', realName: '李四' }],
      ['注入载荷', { username: 'zhangsan', studentNo: "' OR '1'='1", realName: "' OR '1'='1" }]
    ];
    for (var i = 0; i < same.length; i++) {
      r = await postAndFlash(ctx.newClient('g' + i), '/forgot', same[i][1]);
      ctx.check('T-F24-02', same[i][0] + '：同样跳到 /reset、同样的提示', r.res.line === '302 /reset' && r.flash === GENERIC, true);
    }
    ctx.check('T-F24-02', '以上都没有新增申请', await count('SELECT COUNT(*) FROM password_resets'), n0);
    r = await ctx.guest.post('/forgot', { username: '', studentNo: '', realName: '', note: '' });
    ctx.check('T-F24-02', '全部留空：400，三项分别提示', r.status === 400 && /请填写正确的用户名/.test(r.text) &&
      /请填写学号/.test(r.text) && /请填写真实姓名/.test(r.text), true);
    r = await ctx.guest.post('/forgot', { username: 'zhangsan', studentNo: '2023001001', realName: '张三', note: new Array(102).join('字') });
    ctx.check('T-F24-02', '说明 101 字：400，提示并保留已填内容', r.status === 400 && /说明不能超过 100 字/.test(r.text) && /value="2023001001"/.test(r.text), true);
    ctx.check('T-F24-02', '申请条数仍不变', await count('SELECT COUNT(*) FROM password_resets'), n0);
    ctx.check('T-F24-02', '已登录时打开 /forgot、/reset 跳回首页', (await ctx.A.get('/forgot')).line === '302 /' &&
      (await ctx.A.get('/reset')).line === '302 /' && (await ctx.A.post('/reset', {})).line === '302 /', true);

    // T-F24-03 管理员核实通过发码，用户凭码设置新密码，所有设备退出
    var lisiReq = await latestId(3);
    logs0 = await count('SELECT COUNT(*) FROM admin_logs');
    var got = await issue(lisiReq);
    ctx.check('T-F24-03', '发码后跳到“已处理”，提示里有 XXXX-XXXX 格式的重置码', got.res.line === '302 /admin/resets?view=done' && got.code !== '', true);
    ctx.check('T-F24-03', '提示说明 30 分钟有效、只显示一次', got.flash, /30 分钟内有效，只显示这一次，请当面告知本人/);
    row = (await ctx.rows('SELECT status, code_hash, attempts, handled_by, TIMESTAMPDIFF(MINUTE, NOW(), expires_at) AS left_min FROM password_resets WHERE id = ?', [lisiReq]))[0];
    ctx.check('T-F24-03', '状态变为已发码；只存 64 位散列，不存明文；约 30 分钟后过期', row.status === 1 && /^[0-9a-f]{64}$/.test(row.code_hash) &&
      row.code_hash.indexOf(got.code.replace('-', '')) === -1 && row.left_min >= 28 && row.left_min <= 30 && row.handled_by === 1, true);
    ctx.check('T-F24-03', '写一条“发放重置码”操作记录，对象为李同学', await count('SELECT COUNT(*) FROM admin_logs') === logs0 + 1 &&
      (await ctx.q("SELECT CONCAT(target_type, '|', target_id) FROM admin_logs WHERE action = 'reset_issue' ORDER BY id DESC LIMIT 1")) === 'user|3', true);
    H = (await ctx.admin.get('/admin/resets?view=done')).text;
    ctx.check('T-F24-03', '“已处理”页不再显示重置码，只显示已发码和有效期', H.indexOf(got.code) === -1 && /已发码 · admin/.test(H) && /已输错 0 次/.test(H), true);
    ctx.check('T-F24-03', '李同学重置前已登录', (await ctx.B.get('/items/my')).status, 200);
    var hash0 = await ctx.q('SELECT password_hash FROM users WHERE id = 3');
    r = await postAndFlash(guest, '/reset', { username: 'lisi', code: ' ' + got.code.toLowerCase().replace('-', ' ') + ' ', newPassword: 'Reset888', newPassword2: 'Reset888' });
    ctx.check('T-F24-03', '重置码小写、带空格也能用：跳到登录页并提示', r.res.line === '302 /login' && r.flash === 'success：密码已重置，请用新密码登录', true);
    ctx.check('T-F24-03', 'password_hash 换成新的 bcrypt 散列', /^\$2[aby]\$10\$.{53}$/.test(await ctx.q('SELECT password_hash FROM users WHERE id = 3')) &&
      (await ctx.q('SELECT password_hash FROM users WHERE id = 3')) !== hash0, true);
    ctx.check('T-F24-03', '申请变为已使用，散列清空', await ctx.q("SELECT CONCAT(status, '|', IFNULL(code_hash, 'null'), '|', used_at IS NOT NULL) FROM password_resets WHERE id = ?", [lisiReq]), '3|null|1');
    ctx.check('T-F24-03', '原来已登录的设备退出，跳到登录页', (await ctx.B.get('/items/my')).line, /^302 \/login/);
    ctx.check('T-F24-03', '旧密码不能登录，新密码可以', !(await canLogin('lisi', '123456')) && await canLogin('lisi', 'Reset888'), true);
    r = await ctx.guest.post('/reset', { username: 'lisi', code: got.code, newPassword: 'Again888', newPassword2: 'Again888' });
    ctx.check('T-F24-03', '同一个重置码不能再用：400', r.status === 400 && r.text.indexOf(INVALID) !== -1, true);

    // T-F24-04 输错重置码、表单不合法；输错 5 次作废
    got = await issue(1);
    var W0 = await ctx.q('SELECT password_hash FROM users WHERE id = 4');
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: got.code, newPassword: 'abc', newPassword2: 'abc' });
    ctx.check('T-F24-04', '新密码太短：400，提示，不消耗重置码', r.status === 400 && /新密码需要 8–20 位，且同时包含大写字母、小写字母和数字/.test(r.text) &&
      (await ctx.q('SELECT attempts FROM password_resets WHERE id = 1')) === '0', true);
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: got.code, newPassword: 'newpass12', newPassword2: 'newpass12' });
    ctx.check('T-F24-07', '新密码 8 位以上但缺大写字母：400，提示密码规则，不消耗重置码', r.status === 400 && /新密码需要 8–20 位，且同时包含大写字母、小写字母和数字/.test(r.text) &&
      (await ctx.q('SELECT attempts FROM password_resets WHERE id = 1')) === '0', true);
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: got.code, newPassword: 'NEWPASS12', newPassword2: 'NEWPASS12' });
    ctx.check('T-F24-07', '缺小写字母：400，提示密码规则', r.status === 400 && /新密码需要 8–20 位，且同时包含大写字母、小写字母和数字/.test(r.text), true);
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: got.code, newPassword: 'Newpassword', newPassword2: 'Newpassword' });
    ctx.check('T-F24-07', '缺数字：400，提示密码规则，页面不回显密码', r.status === 400 && /新密码需要 8–20 位，且同时包含大写字母、小写字母和数字/.test(r.text) && r.text.indexOf('Newpassword') === -1, true);
    ctx.check('T-F24-07', 'wangwu 的密码没有变化，重置码仍有效（未作废、未计错）',
      (await ctx.q('SELECT password_hash FROM users WHERE id = 4')) === W0 && (await ctx.q('SELECT CONCAT(status, attempts) FROM password_resets WHERE id = 1')) === '10', true);
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: got.code, newPassword: 'Newpass1', newPassword2: 'Newpass2' });
    ctx.check('T-F24-04', '两次不一致：400，提示，页面不回显密码', r.status === 400 && /两次输入的新密码不一致/.test(r.text) && r.text.indexOf('Newpass1') === -1, true);
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: 'ABC', newPassword: 'Newpass1', newPassword2: 'Newpass1' });
    ctx.check('T-F24-04', '重置码位数不对：400，保留用户名', r.status === 400 && /重置码是 8 位字母和数字/.test(r.text) && /value="wangwu"/.test(r.text), true);
    r = await ctx.guest.post('/reset', { username: 'zhangsan', code: got.code, newPassword: 'Newpass1', newPassword2: 'Newpass1' });
    ctx.check('T-F24-04', '别人的重置码不能用在自己账号上', r.status === 400 && r.text.indexOf(INVALID) !== -1 &&
      (await ctx.q('SELECT status FROM password_resets WHERE id = 1')) === '1', true);
    var wrong = got.code.charAt(0) === 'A' ? 'BBBB-BBBB' : 'AAAA-AAAA';
    for (var k = 1; k <= 4; k++) {
      await ctx.guest.post('/reset', { username: 'wangwu', code: wrong, newPassword: 'Newpass1', newPassword2: 'Newpass1' });
    }
    ctx.check('T-F24-04', '输错 4 次：仍为已发码，记 4 次', await ctx.q("SELECT CONCAT(status, '|', attempts) FROM password_resets WHERE id = 1"), '1|4');
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: wrong, newPassword: 'Newpass1', newPassword2: 'Newpass1' });
    ctx.check('T-F24-04', '第 5 次输错：400，同样的提示', r.status === 400 && r.text.indexOf(INVALID) !== -1, true);
    ctx.check('T-F24-04', '申请作废，散列清空', await ctx.q("SELECT CONCAT(status, '|', attempts, '|', IFNULL(code_hash, 'null')) FROM password_resets WHERE id = 1"), '4|5|null');
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: got.code, newPassword: 'Newpass1', newPassword2: 'Newpass1' });
    ctx.check('T-F24-04', '作废后正确的码也不能用，密码不变', r.status === 400 && (await ctx.q('SELECT password_hash FROM users WHERE id = 4')) === W0, true);
    ctx.check('T-F24-04', '作废后不能再对这条申请发码', (await issue(1)).flash, 'error：这条申请已经处理完了，不能发放重置码');

    // T-F24-05 过期、重新生成、新申请让旧码作废
    await postAndFlash(ctx.newClient('g-w'), '/forgot', { username: 'wangwu', studentNo: '2023001003', realName: '王五' });
    var wReq = await latestId(4);
    var first = await issue(wReq);
    await ctx.q('UPDATE password_resets SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [wReq]);
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: first.code, newPassword: 'Newpass1', newPassword2: 'Newpass1' });
    ctx.check('T-F24-05', '过期的重置码：400，提示无效或已过期', r.status === 400 && r.text.indexOf(INVALID) !== -1, true);
    ctx.check('T-F24-05', '“已处理”中显示“重置码已过期”和“重新生成”按钮', (await ctx.admin.get('/admin/resets?view=done')).text,
      new RegExp('重置码已过期[\\s\\S]*?action="/admin/resets/' + wReq + '/issue"[\\s\\S]*?重新生成重置码'));
    var second = await issue(wReq);
    ctx.check('T-F24-05', '重新生成得到不同的码，有效期重新计算', second.code !== '' && second.code !== first.code &&
      Number(await ctx.q('SELECT TIMESTAMPDIFF(MINUTE, NOW(), expires_at) FROM password_resets WHERE id = ?', [wReq])) >= 28, true);
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: first.code, newPassword: 'Newpass1', newPassword2: 'Newpass1' });
    ctx.check('T-F24-05', '旧码不能用', r.status === 400 && r.text.indexOf(INVALID) !== -1, true);
    // 再提交一次申请并发码：上一条已发码的申请作废，只有最新的码有效
    await postAndFlash(ctx.newClient('g-w2'), '/forgot', { username: 'wangwu', studentNo: '2023001003', realName: '王五' });
    var wReq2 = await latestId(4);
    var third = await issue(wReq2);
    ctx.check('T-F24-05', '新申请发码后，上一条已发码的申请作废', await ctx.q('SELECT status FROM password_resets WHERE id = ?', [wReq]), '4');
    r = await ctx.guest.post('/reset', { username: 'wangwu', code: second.code, newPassword: 'Newpass1', newPassword2: 'Newpass1' });
    ctx.check('T-F24-05', '上一条申请的码不能用', r.status === 400, true);
    r = await postAndFlash(ctx.newClient('g-w3'), '/reset', { username: 'wangwu', code: third.code, newPassword: 'Wangwu66', newPassword2: 'Wangwu66' });
    ctx.check('T-F24-05', '最新的码可以用', r.res.line === '302 /login' && await canLogin('wangwu', 'Wangwu66'), true);

    // T-F24-06 驳回、作废与权限
    await postAndFlash(ctx.newClient('g-z'), '/forgot', { username: 'zhangsan', studentNo: '2023001001', realName: '张三' });
    var zReq = await latestId(2);
    logs0 = await count('SELECT COUNT(*) FROM admin_logs');
    r = await postAndFlash(ctx.admin, '/admin/resets/' + zReq + '/reject', { note: '本人未到场核实' });
    ctx.check('T-F24-06', '驳回：提示，状态为已驳回，记下理由', r.flash === 'success：已驳回这条申请，已发出的重置码同时作废' &&
      (await ctx.q("SELECT CONCAT(status, '|', handle_note, '|', handled_by) FROM password_resets WHERE id = ?", [zReq])) === '2|本人未到场核实|1', true);
    ctx.check('T-F24-06', '写一条“驳回重置申请”操作记录', await count('SELECT COUNT(*) FROM admin_logs') === logs0 + 1 &&
      (await ctx.q("SELECT reason FROM admin_logs WHERE action = 'reset_reject' ORDER BY id DESC LIMIT 1")) === '申请 #' + zReq + '：本人未到场核实', true);
    ctx.check('T-F24-06', '操作记录页显示两类新操作', (await ctx.admin.get('/admin/logs')).text, /<td>驳回重置申请<\/td>[\s\S]*<td>发放重置码<\/td>/);
    ctx.check('T-F24-06', '驳回后不能再发码、再驳回', (await issue(zReq)).flash === 'error：这条申请已经处理完了，不能发放重置码' &&
      (await postAndFlash(ctx.admin, '/admin/resets/' + zReq + '/reject', {})).flash === 'error：这条申请已经处理完了', true);
    await postAndFlash(ctx.newClient('g-z2'), '/forgot', { username: 'zhangsan', studentNo: '2023001001', realName: '张三' });
    var zReq2 = await latestId(2);
    var zCode = await issue(zReq2);
    await ctx.admin.post('/admin/resets/' + zReq2 + '/reject', { note: '' });
    ctx.check('T-F24-06', '作废已发出的码：理由默认“未能核实是本人”，码不能再用',
      (await ctx.q('SELECT handle_note FROM password_resets WHERE id = ?', [zReq2])) === '未能核实是本人' &&
      (await ctx.guest.post('/reset', { username: 'zhangsan', code: zCode.code, newPassword: 'Newpass1', newPassword2: 'Newpass1' })).status === 400, true);
    ctx.check('T-F24-06', '驳回理由 101 字：提示，不处理', (await postAndFlash(ctx.admin, '/admin/resets/1/reject', { note: new Array(102).join('字') })).flash, 'error：驳回理由不能超过 100 字');
    ctx.check('T-F24-06', '不存在、编号非法：404', (await ctx.admin.post('/admin/resets/999/issue', {})).status === 404 &&
      (await ctx.admin.post('/admin/resets/999/reject', {})).status === 404 && (await ctx.admin.post('/admin/resets/abc/issue', {})).status === 404, true);
    ctx.check('T-F24-06', '普通用户访问、发码、驳回：403', (await ctx.A.get('/admin/resets')).status === 403 &&
      (await ctx.A.post('/admin/resets/' + zReq2 + '/issue', {})).status === 403 && (await ctx.A.post('/admin/resets/' + zReq2 + '/reject', {})).status === 403, true);
    ctx.check('T-F24-06', '游客访问后台：跳登录', (await ctx.guest.get('/admin/resets')).line, '302 /login?next=%2Fadmin%2Fresets');
    ctx.check('T-F24-06', '“待核实”为空时提示', (await ctx.admin.get('/admin/resets')).text, /目前没有待核实的申请/);
  }
};
