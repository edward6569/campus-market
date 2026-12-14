// M4 测试用例：修改密码（F21）
function flashOf(html) {
  var m = html.match(/flash-(success|error)">([^<]*)</);
  return m ? m[1] + '：' + m[2] : '';
}

module.exports = {
  title: '修改密码（F21）',
  run: async function (ctx) {
    var r, H, hash0, c;

    async function hashOf(id) {
      return ctx.q('SELECT password_hash FROM users WHERE id = ?', [id]);
    }
    async function canLogin(username, password) {
      var client = ctx.newClient(username);
      var res = await client.login(username, password);
      return res.line === '302 /';
    }

    // T-F21-01 普通用户从主页进入，修改密码后用新密码登录
    H = (await ctx.A.get('/users/2')).text;
    ctx.check('T-F21-01', '自己的主页有“修改密码”按钮', H, /<a class="btn btn-small" href="\/password">修改密码<\/a>/);
    ctx.check('T-F21-01', '别人的主页没有“修改密码”', /href="\/password"/.test((await ctx.A.get('/users/3')).text), false);
    r = await ctx.A.get('/password');
    H = r.text;
    ctx.check('T-F21-01', '页面 200，表单提交到 /password', r.status === 200 && /<form method="post" action="\/password" class="form"/.test(H), true);
    ctx.check('T-F21-01', '原密码、新密码、确认新密码三个密码框', /type="password" name="oldPassword"/.test(H) && /type="password" name="newPassword"/.test(H) && /type="password" name="newPassword2"/.test(H), true);
    ctx.check('T-F21-01', '导航高亮自己的昵称', H, /class="nav-user active">小张学长<\/a>/);
    hash0 = await hashOf(2);
    r = await ctx.A.post('/password', { oldPassword: '123456', newPassword: 'newpass88', newPassword2: 'newpass88' });
    ctx.check('T-F21-01', '保存后跳到自己的主页', r.line, '302 /users/2');
    H = (await ctx.A.get('/users/2')).text;
    ctx.check('T-F21-01', '提示密码已修改，当前登录仍有效', flashOf(H) === 'success：密码已修改，其他设备上的登录已失效' && /class="nav-user[^"]*">小张学长<\/a>/.test(H), true);
    var hash1 = await hashOf(2);
    ctx.check('T-F21-01', '数据库保存新的 bcrypt 散列（60 位，不是明文）', hash1 !== hash0 && hash1.length === 60 && /^\$2[ab]\$10\$/.test(hash1) && hash1.indexOf('newpass88') === -1, true);
    ctx.check('T-F21-01', '旧密码不能再登录', await canLogin('zhangsan', '123456'), false);
    ctx.check('T-F21-01', '新密码可以登录', await canLogin('zhangsan', 'newpass88'), true);

    // T-F21-02 改密码后，其他设备上的登录失效；改密码的这一次登录不受影响
    var other = ctx.newClient('lisi-phone');
    await other.login('lisi');
    ctx.check('T-F21-02', '另一台设备登录 lisi 后可以访问我的发布', (await other.get('/items/my')).status, 200);
    r = await ctx.B.post('/password', { oldPassword: '123456', newPassword: 'lisi2026', newPassword2: 'lisi2026' });
    ctx.check('T-F21-02', 'lisi 在本设备修改密码成功', r.line, '302 /users/3');
    ctx.check('T-F21-02', '本设备仍是登录状态', (await ctx.B.get('/items/my')).status, 200);
    r = await other.get('/items/my');
    ctx.check('T-F21-02', '另一台设备再次访问：跳到登录页', r.line, '302 /login');
    ctx.check('T-F21-02', '登录页提示“密码已修改，请重新登录”', flashOf((await other.get('/login')).text), 'error：密码已修改，请重新登录');
    ctx.check('T-F21-02', '另一台设备之后访问需要登录的页面仍要登录', (await other.get('/items/my')).line, '302 /login?next=%2Fitems%2Fmy');
    ctx.check('T-F21-02', '另一台设备用新密码重新登录后正常', (await other.login('lisi', 'lisi2026')).line === '302 /' && (await other.get('/items/my')).status === 200, true);

    // T-F21-03 输入不合法：400，提示，密码不变，仍是登录状态，页面不回显任何密码
    hash0 = await hashOf(4);
    var bad = [
      ['原密码为空', { oldPassword: '', newPassword: 'abcdef1', newPassword2: 'abcdef1' }, /field-error">请输入原密码</],
      ['原密码错误', { oldPassword: 'wrong-pass', newPassword: 'abcdef1', newPassword2: 'abcdef1' }, /field-error">原密码不正确</],
      ['新密码 5 位', { oldPassword: '123456', newPassword: 'abc12', newPassword2: 'abc12' }, /field-error">新密码需要 6–20 位</],
      ['新密码 21 位', { oldPassword: '123456', newPassword: 'a12345678901234567890', newPassword2: 'a12345678901234567890' }, /field-error">新密码需要 6–20 位</],
      ['两次新密码不一致', { oldPassword: '123456', newPassword: 'abcdef1', newPassword2: 'abcdef2' }, /field-error">两次输入的新密码不一致</],
      ['新密码与原密码相同', { oldPassword: '123456', newPassword: '123456', newPassword2: '123456' }, /field-error">新密码不能与原密码相同</],
      ['缺少全部字段', {}, /field-error">请输入原密码</]
    ];
    for (var i = 0; i < bad.length; i++) {
      r = await ctx.W.post('/password', bad[i][1]);
      var echoed = ['wrong-pass', 'abcdef1', 'abc12', 'a12345678901234567890', 'abcdef2'].some(function (p) { return r.text.indexOf(p) !== -1; });
      ctx.check('T-F21-03', bad[i][0] + '：400 并提示，不回显密码', r.status === 400 && bad[i][2].test(r.text) && !echoed, true);
    }
    ctx.check('T-F21-03', '数据库中的密码没有变化', await hashOf(4), hash0);
    ctx.check('T-F21-03', '仍是登录状态，原密码仍可登录', (await ctx.W.get('/items/my')).status === 200 && await canLogin('wangwu', '123456'), true);

    // T-F21-04 管理员也可以修改自己的密码，入口在后台导航
    r = await ctx.admin.get('/password');
    H = r.text;
    ctx.check('T-F21-04', '管理员打开修改密码页 200', r.status, 200);
    ctx.check('T-F21-04', '后台导航有“修改密码”且为当前项', H, /<a href="\/password" class="active">修改密码<\/a>/);
    ctx.check('T-F21-04', '顶部导航高亮“管理后台”', H, /<a href="\/admin" class="[^"]*active[^"]*">管理后台<\/a>/);
    r = await ctx.admin.post('/password', { oldPassword: '123456', newPassword: 'admin2026', newPassword2: 'admin2026' });
    ctx.check('T-F21-04', '保存后跳到管理后台', r.line, '302 /admin');
    ctx.check('T-F21-04', '管理员仍是登录状态', (await ctx.admin.get('/admin/users')).status, 200);
    ctx.check('T-F21-04', '管理员用新密码可以登录，旧密码不行', await canLogin('admin', 'admin2026') && !(await canLogin('admin', '123456')), true);

    // T-F21-05 未登录不能修改密码
    ctx.check('T-F21-05', '游客打开：跳登录', (await ctx.guest.get('/password')).line, '302 /login?next=%2Fpassword');
    hash0 = await hashOf(4);
    c = ctx.newClient('guest2');
    r = await c.post('/password', { oldPassword: '123456', newPassword: 'hacked99', newPassword2: 'hacked99' });
    ctx.check('T-F21-05', '游客提交：跳登录', r.line, /^302 \/login/);
    ctx.check('T-F21-05', '提交附带 userId 也改不了别人的密码', (await ctx.W.post('/password', { oldPassword: 'x', newPassword: 'hacked99', newPassword2: 'hacked99', userId: '2' })).status === 400 && await hashOf(4) === hash0, true);
  }
};
