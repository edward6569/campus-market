// M4 测试用例：手机号（F25）
// 演示数据：zhangsan 13800001001、lisi 13800001002、wangwu 13800001003、zhaoliu 13800001004（已封禁），admin 没有手机号
function regForm(o) {
  var f = { studentNo: '2023001005', realName: '孙七', username: 'sunqi', nickname: '七七', phone: '13912345678', password: 'Abc12345', password2: 'Abc12345' };
  Object.keys(o || {}).forEach(function (k) {
    f[k] = o[k];
  });
  return f;
}

module.exports = {
  title: '手机号（F25）',
  run: async function (ctx) {
    var r, H, n0, c;

    async function userCount() {
      return Number(await ctx.q('SELECT COUNT(*) FROM users'));
    }

    // T-F25-01 注册时填写手机号
    H = (await ctx.guest.get('/register')).text;
    ctx.check('T-F25-01', '注册页有手机号输入框（type=tel）', H, /<input type="tel" name="phone"/);
    n0 = await userCount();
    c = ctx.newClient('reg-phone');
    r = await c.post('/register', regForm({ phone: ' 139-1234 5678 ' }));
    ctx.check('T-F25-01', '带空格和短横线的号码也能注册：跳登录页', r.line, '302 /login');
    ctx.check('T-F25-01', 'users 新增一条，手机号去掉空格和短横线后保存', (await userCount()) === n0 + 1 &&
      (await ctx.q("SELECT phone FROM users WHERE username = 'sunqi'")) === '13912345678', true);
    ctx.check('T-F25-01', '新账号可以登录', (await ctx.newClient('sunqi').login('sunqi', 'Abc12345')).line, '302 /');

    // T-F25-02 手机号不合法或已被注册
    n0 = await userCount();
    var bad = [
      ['不填', '', /field-error">请填写 11 位手机号</],
      ['10 位', '1381234567', /field-error">请填写 11 位手机号</],
      ['12 位', '138123456789', /field-error">请填写 11 位手机号</],
      ['第二位是 2', '12812345678', /field-error">请填写 11 位手机号</],
      ['含字母', '1381234567a', /field-error">请填写 11 位手机号</],
      ['注入载荷', "' OR '1'='1", /field-error">请填写 11 位手机号</],
      ['与 zhangsan 相同', '13800001001', /field-error">该手机号已被注册</],
      ['与刚注册的 sunqi 相同（写法不同）', '139 1234 5678', /field-error">该手机号已被注册</]
    ];
    for (var i = 0; i < bad.length; i++) {
      r = await ctx.newClient('bad' + i).post('/register', regForm({ studentNo: '2023001006', realName: '周八', username: 'zhouba' + i, nickname: '周八' + i, phone: bad[i][1] }));
      ctx.check('T-F25-02', bad[i][0] + '：停在注册页并提示，保留已填内容', r.status === 200 && bad[i][2].test(r.text) &&
        r.text.indexOf('value="zhouba' + i + '"') !== -1, true);
    }
    ctx.check('T-F25-02', '以上都没有写入', await userCount(), n0);

    // T-F25-03 商品详情和个人主页显示联系电话
    var itemId = await ctx.q("SELECT id FROM items WHERE user_id = 2 AND status = 1 ORDER BY id LIMIT 1");
    H = (await ctx.guest.get('/items/' + itemId)).text;
    ctx.check('T-F25-03', '游客看商品详情：显示“登录后查看”，页面里没有号码', H.indexOf('13800001001') === -1 &&
      new RegExp('<dt>联系电话</dt>[\\s\\S]*?href="/login\\?next=/items/' + itemId + '">登录后查看').test(H), true);
    H = (await ctx.B.get('/items/' + itemId)).text;
    ctx.check('T-F25-03', '登录用户看商品详情：显示卖家号码，可点击拨打', H, /<a class="phone-link" href="tel:13800001001">13800001001<\/a>/);
    H = (await ctx.A.get('/items/' + itemId)).text;
    ctx.check('T-F25-03', '卖家本人看自己的商品也显示', H, /href="tel:13800001001"/);
    H = (await ctx.guest.get('/users/2')).text;
    ctx.check('T-F25-03', '游客看个人主页：“登录后查看”，没有号码', H.indexOf('13800001001') === -1 && /联系电话：<a href="\/login\?next=\/users\/2">登录后查看<\/a>/.test(H), true);
    ctx.check('T-F25-03', '登录用户看个人主页：显示号码', (await ctx.B.get('/users/2')).text, /联系电话：<a class="phone-link" href="tel:13800001001">/);
    ctx.check('T-F25-03', '首页和搜索结果的商品卡片不显示号码', (await ctx.B.get('/')).text.indexOf('1380000100') === -1 &&
      (await ctx.B.get('/?q=' + encodeURIComponent('a'))).text.indexOf('1380000100') === -1, true);
    ctx.check('T-F25-03', '被封禁用户的主页：其他用户看不到号码', (await ctx.B.get('/users/5')).text.indexOf('13800001004') === -1, true);
    ctx.check('T-F25-03', '管理员看被封禁用户的主页和后台详情：显示号码', /tel:13800001004/.test((await ctx.admin.get('/users/5')).text) &&
      /<dt>手机号<\/dt><dd>13800001004<\/dd>/.test((await ctx.admin.get('/admin/users/5')).text), true);

    // T-F25-04 修改资料里修改手机号
    H = (await ctx.A.get('/profile')).text;
    ctx.check('T-F25-04', '修改资料页带出当前号码', H, /name="phone" value="13800001001"/);
    r = await ctx.A.upload('/profile', { nickname: '小张学长', phone: '13700009999' }, null);
    ctx.check('T-F25-04', '改成新号码：跳个人主页，数据库更新', r.line === '302 /users/2' &&
      (await ctx.q('SELECT phone FROM users WHERE id = 2')) === '13700009999', true);
    ctx.check('T-F25-04', '商品详情显示新号码', (await ctx.B.get('/items/' + itemId)).text, /tel:13700009999/);
    r = await ctx.A.upload('/profile', { nickname: '改名测试', phone: '13800001002' }, ctx.images.png);
    ctx.check('T-F25-04', '改成 lisi 的号码：400，提示，昵称和号码都不变，不留下图片', r.status === 400 &&
      /field-error">该手机号已被其他账号使用</.test(r.text) &&
      (await ctx.q("SELECT CONCAT(nickname, '|', phone, '|', IFNULL(avatar_url, 'null')) FROM users WHERE id = 2")) === '小张学长|13700009999|null', true);
    r = await ctx.A.upload('/profile', { nickname: '小张学长', phone: '' }, null);
    ctx.check('T-F25-04', '清空号码：400，提示必填', r.status === 400 && /field-error">请填写 11 位手机号</.test(r.text) &&
      (await ctx.q('SELECT phone FROM users WHERE id = 2')) === '13700009999', true);
    r = await ctx.A.upload('/profile', { nickname: '小张学长', phone: '13800001001' }, null);
    ctx.check('T-F25-04', '改回原号码（已经没人用）可以保存', r.line === '302 /users/2' &&
      (await ctx.q('SELECT phone FROM users WHERE id = 2')) === '13800001001', true);
    ctx.check('T-F25-04', '提交别人的 id 也只改自己的号码', (await ctx.B.upload('/profile', { nickname: '李同学', phone: '13600006666', id: '2' }, null)).line === '302 /users/3' &&
      (await ctx.q("SELECT GROUP_CONCAT(phone ORDER BY id) FROM users WHERE id IN (2, 3)")) === '13800001001,13600006666', true);
  }
};
