// M4 测试用例：注册与登录（F3、F4），以及审查回归 R-01、R-11
// 组内用例按顺序执行、共享数据：T-F3-02 注册的 sunqi 会被后面的用例（重复用户名、登录）使用。
// 演示学生名单中未注册的学号：2023001005 孙七、1006 周八、1007 吴九、1011 黄小刚 在本组被注册成功；
// 2023001012 何小美 只用于失败用例，始终不应被注册。

// V1.9 起密码需要 8–20 位，且同时包含大写字母、小写字母和数字
var GOOD_PWD = 'Abc12345';
var RULE = '密码需要 8–20 位，且同时包含大写字母、小写字母和数字';

// 一份能通过全部校验的注册表单（何小美），用 o 覆盖个别字段来制造单一错误
var phoneSeq = 0;
// F25 起手机号必填且不能重复：每次生成一个不同的号码
function nextPhone() {
  phoneSeq++;
  return '1370000' + String(10000 + phoneSeq).slice(1);
}

function regForm(o) {
  var f = {
    phone: nextPhone(),
    studentNo: '2023001012',
    realName: '何小美',
    username: 'hexiaomei',
    nickname: '小美',
    password: GOOD_PWD,
    password2: GOOD_PWD
  };
  Object.keys(o || {}).forEach(function (k) {
    f[k] = o[k];
  });
  return f;
}

// 页面里两个密码框都没有回填 value，且页面中不出现所填的密码
function pwdCleared(html, pwd) {
  var hasValue = /name="password2?"[^>]*\svalue=/.test(html);
  var leaked = pwd ? html.indexOf(pwd) !== -1 : false;
  return !hasValue && !leaked;
}

function fieldError(text) {
  return new RegExp('class="field-error">' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
}

function navIsGuest(html) {
  return /<a href="\/login"(?: class="[^"]*")?>登录<\/a>/.test(html) && html.indexOf('action="/logout"') === -1;
}

module.exports = {
  title: '注册与登录（F3、F4）',
  run: async function (ctx) {
    var c, r, page, n0;

    async function userCount() {
      return ctx.q('SELECT COUNT(*) FROM users');
    }

    // ========== NF9 交付：README 写的演示账号和注册名单与实际一致 ==========
    // 放在最前面执行：此时数据库刚重置为 seed，本组还没有注册任何学号

    // T-NF9-04 按 README 的说明能用演示账号登录、能用未注册学号现场演示注册
    var readme = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'README.md'), 'utf8');
    ctx.check('T-NF9-04', 'README 写明演示账号密码都是 123456', readme, /所有演示账号的密码都是 `123456`/);
    ['admin', 'zhangsan', 'lisi', 'wangwu', 'zhaoliu'].forEach(function (u) {
      ctx.check('T-NF9-04', 'README 演示账号表含 ' + u, readme, new RegExp('\\| ' + u + ' \\|'));
    });
    ctx.check('T-NF9-04', 'README 写明 2023001005 孙七 到 2023001012 何小美 未注册', readme, /2023001005 孙七` 到 `2023001012 何小美` 还没有注册/);
    var demoNav = [['admin', /class="nav-user">管理员 平台管理员<\/span>/], ['zhangsan', /class="nav-user">小张学长<\/a>/],
      ['lisi', /class="nav-user">李同学<\/a>/], ['wangwu', /class="nav-user">五五开<\/a>/]];
    for (var d = 0; d < demoNav.length; d++) {
      c = ctx.newClient('readme-' + demoNav[d][0]);
      r = await c.login(demoNav[d][0], '123456');
      ctx.check('T-NF9-04', 'README 账号 ' + demoNav[d][0] + ' / 123456 登录成功', r.line, '302 /');
      ctx.check('T-NF9-04', demoNav[d][0] + ' 登录后导航显示 README 所写昵称', (await c.get('/')).text, demoNav[d][1]);
    }
    r = await ctx.newClient('readme-zhaoliu').login('zhaoliu', '123456');
    ctx.check('T-NF9-04', 'README 所说 zhaoliu 登录时显示封禁原因', r.line === '200 ' && /账号已被封禁，原因：/.test(r.text), true);
    ctx.check('T-NF9-04', '名单中 2023001005–2023001012 共 8 名学生',
      await ctx.q("SELECT COUNT(*) FROM students WHERE student_no BETWEEN '2023001005' AND '2023001012'"), '8');
    ctx.check('T-NF9-04', '这 8 个学号都还没有注册账号',
      await ctx.q("SELECT COUNT(*) FROM users WHERE student_no BETWEEN '2023001005' AND '2023001012'"), '0');

    // ========== F3 注册 ==========

    // T-F3-01 游客打开注册页
    r = await ctx.guest.get('/register');
    ctx.check('T-F3-01', 'GET /register 状态码', r.status, 200);
    ['studentNo', 'realName', 'username', 'nickname', 'phone', 'password', 'password2'].forEach(function (name) {
      ctx.check('T-F3-01', '表单含字段 ' + name, r.text.indexOf('name="' + name + '"') !== -1, true);
    });
    ctx.check('T-F3-01', '表单提交到 POST /register', /<form method="post" action="\/register"/.test(r.text), true);

    // T-F3-02 名单内学生正常注册：跳登录页并提示，users 表新增一条 bcrypt 加密的记录
    c = ctx.newClient('reg-sunqi');
    n0 = Number(await userCount());
    r = await c.post('/register', { phone: '13910000001',
      studentNo: '2023001005', realName: '孙七', username: 'sunqi', nickname: '孙七七',
      password: GOOD_PWD, password2: GOOD_PWD
    });
    ctx.check('T-F3-02', '注册成功跳到登录页', r.line, '302 /login');
    page = await c.get('/login');
    ctx.check('T-F3-02', '登录页显示成功提示', page.text, /flash-success">注册成功，请登录</);
    ctx.check('T-F3-02', 'users 表多 1 条记录', Number(await userCount()), n0 + 1);
    ctx.check('T-F3-02', '新用户的学号、用户名、昵称、角色、状态',
      await ctx.q('SELECT student_no, username, nickname, role, status FROM users WHERE username = ?', ['sunqi']),
      '2023001005\tsunqi\t孙七七\t0\t1');
    ctx.check('T-F3-02', 'password_hash 为 60 位',
      await ctx.q('SELECT LENGTH(password_hash) FROM users WHERE username = ?', ['sunqi']), '60');
    ctx.check('T-F3-02', 'password_hash 为 bcrypt 格式（$2a/$2b$10$ 开头），不是明文',
      await ctx.q('SELECT password_hash FROM users WHERE username = ?', ['sunqi']), /^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/);
    ctx.check('T-F3-02', '提示只显示一次（再次打开登录页不再显示）',
      (await c.get('/login')).text.indexOf('注册成功，请登录') === -1, true);

    // T-F3-03 新注册用户可以登录，导航显示昵称，个人主页带“已认证”标识
    c = ctx.newClient('login-sunqi');
    r = await c.login('sunqi', GOOD_PWD);
    ctx.check('T-F3-03', '用新账号登录跳首页', r.line, '302 /');
    page = await c.get('/');
    ctx.check('T-F3-03', '导航栏显示新昵称', page.text, /class="nav-user">孙七七<\/a>/);
    var sunqiId = await ctx.q('SELECT id FROM users WHERE username = ?', ['sunqi']);
    page = await c.get('/users/' + sunqiId);
    ctx.check('T-F3-03', '个人主页显示“已认证”', ctx.body(page.text), /孙七七 <span class="verified">已认证<\/span>/);

    // T-F3-04 边界值（下限）注册成功：用户名 4 位、昵称 12 字、密码 8 位；伪造 role=1 无效
    c = ctx.newClient('reg-zhouba');
    r = await c.post('/register', { phone: '13910000002',
      studentNo: '2023001006', realName: '周八', username: 'zb_8', nickname: '一二三四五六七八九十甲乙',
      password: 'Ab12cdef', password2: 'Ab12cdef', role: '1', status: '0'
    });
    ctx.check('T-F3-04', '注册成功跳登录页', r.line, '302 /login');
    ctx.check('T-F3-04', '数据库记录（昵称 12 字完整保存，role 仍为 0，status 为 1）',
      await ctx.q('SELECT username, nickname, role, status FROM users WHERE student_no = ?', ['2023001006']),
      'zb_8\t一二三四五六七八九十甲乙\t0\t1');
    r = await ctx.newClient().login('zb_8', 'Ab12cdef');
    ctx.check('T-F3-04', '8 位密码可登录', r.line, '302 /');

    // T-F3-05 边界值（上限）注册成功：用户名 20 位、昵称 1 字、密码 20 位
    c = ctx.newClient('reg-wujiu');
    r = await c.post('/register', { phone: '13910000003',
      studentNo: '2023001007', realName: '吴九', username: 'abcdefghij_123456789', nickname: '九',
      password: 'Pw_4567890abcdefghij', password2: 'Pw_4567890abcdefghij'
    });
    ctx.check('T-F3-05', '注册成功跳登录页', r.line, '302 /login');
    ctx.check('T-F3-05', '数据库记录',
      await ctx.q('SELECT username, nickname FROM users WHERE student_no = ?', ['2023001007']),
      'abcdefghij_123456789\t九');
    r = await ctx.newClient().login('abcdefghij_123456789', 'Pw_4567890abcdefghij');
    ctx.check('T-F3-05', '20 位用户名 + 20 位密码可登录', r.line, '302 /');

    // T-F3-06 学号在名单中但姓名不匹配
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ realName: '李四', password: 'Mis#match1', password2: 'Mis#match1' }));
    ctx.check('T-F3-06', '停留在注册页（200，不跳转）', r.line, '200 ');
    ctx.check('T-F3-06', '提示学号与姓名不匹配', r.text, /学号与姓名不匹配/);
    ctx.check('T-F3-06', '保留学号、姓名、用户名、昵称',
      r.text.indexOf('value="2023001012"') !== -1 && r.text.indexOf('value="李四"') !== -1 &&
      r.text.indexOf('value="hexiaomei"') !== -1 && r.text.indexOf('value="小美"') !== -1, true);
    ctx.check('T-F3-06', '两个密码框被清空', pwdCleared(r.text, 'Mis#match1'), true);
    ctx.check('T-F3-06', 'users 表记录数不变', await userCount(), n0);
    ctx.check('T-F3-06', '何小美的学号没有被注册',
      await ctx.q('SELECT COUNT(*) FROM users WHERE student_no = ?', ['2023001012']), '0');

    // T-F3-07 学号不在名单中（包括 SQL 注入式输入）
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ studentNo: '2099999999', realName: '孙七' }));
    ctx.check('T-F3-07', '不存在的学号：提示学号与姓名不匹配', r.text, /学号与姓名不匹配/);
    ctx.check('T-F3-07', '不存在的学号：保留已填学号', r.text.indexOf('value="2099999999"') !== -1, true);
    r = await ctx.newClient().post('/register', regForm({ studentNo: "' OR '1'='1", realName: "' OR '1'='1" }));
    ctx.check('T-F3-07', '注入式学号：停留在注册页', r.status, 200);
    ctx.check('T-F3-07', '注入式学号：提示学号与姓名不匹配', r.text, /学号与姓名不匹配/);
    ctx.check('T-F3-07', 'users 表记录数不变', await userCount(), n0);

    // T-F3-08 学号已注册（种子账号 + 本组刚注册的账号）
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ studentNo: '2023001001', realName: '张三', username: 'zhangsan2' }));
    ctx.check('T-F3-08', '张三学号再注册：提示该学号已注册', r.text, fieldError('该学号已注册'));
    r = await ctx.newClient().post('/register', regForm({ studentNo: '2023001005', realName: '孙七', username: 'sunqi_2' }));
    ctx.check('T-F3-08', '孙七学号（T-F3-02 刚注册）再注册：提示该学号已注册', r.text, fieldError('该学号已注册'));
    ctx.check('T-F3-08', 'users 表记录数不变', await userCount(), n0);
    ctx.check('T-F3-08', '用户名 zhangsan2、sunqi_2 未写入',
      await ctx.q("SELECT COUNT(*) FROM users WHERE username IN ('zhangsan2', 'sunqi_2')"), '0');

    // T-F3-09 已封禁用户的学号仍然占用，不能重新注册
    r = await ctx.newClient().post('/register', regForm({ studentNo: '2023001004', realName: '赵六', username: 'zhaoliu_new' }));
    ctx.check('T-F3-09', '提示该学号已注册', r.text, fieldError('该学号已注册'));
    ctx.check('T-F3-09', '学号 2023001004 仍只有 1 个账号且仍为封禁',
      await ctx.q('SELECT COUNT(*), MIN(status) FROM users WHERE student_no = ?', ['2023001004']), '1\t0');

    // T-F3-10 用户名与已有用户完全相同
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ username: 'zhangsan' }));
    ctx.check('T-F3-10', '停留在注册页', r.status, 200);
    ctx.check('T-F3-10', '提示用户名已被注册', r.text, fieldError('用户名已被注册'));
    ctx.check('T-F3-10', 'users 表记录数不变', await userCount(), n0);
    ctx.check('T-F3-10', '何小美的学号没有被注册',
      await ctx.q('SELECT COUNT(*) FROM users WHERE student_no = ?', ['2023001012']), '0');

    // T-F3-11 用户名只是大小写不同也算重复（排序规则不区分大小写）
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ username: 'ZhangSan' }));
    ctx.check('T-F3-11', 'ZhangSan：提示用户名已被注册', r.text, fieldError('用户名已被注册'));
    r = await ctx.newClient().post('/register', regForm({ username: 'SUNQI' }));
    ctx.check('T-F3-11', 'SUNQI（与新注册的 sunqi 大小写不同）：提示用户名已被注册', r.text, fieldError('用户名已被注册'));
    ctx.check('T-F3-11', 'users 表记录数不变，页面无 500', await userCount(), n0);

    // T-F3-12 后面阶段失败（用户名重复）时同样保留内容、清空两个密码框
    r = await ctx.newClient().post('/register', regForm({ username: 'lisi', nickname: '保留测试', password: 'Keep#Pwd77', password2: 'Keep#Pwd77' }));
    ctx.check('T-F3-12', '提示用户名已被注册', r.text, fieldError('用户名已被注册'));
    ctx.check('T-F3-12', '学号、姓名、用户名、昵称回填',
      r.text.indexOf('value="2023001012"') !== -1 && r.text.indexOf('value="何小美"') !== -1 &&
      r.text.indexOf('value="lisi"') !== -1 && r.text.indexOf('value="保留测试"') !== -1, true);
    ctx.check('T-F3-12', '密码、确认密码不回填，页面中不出现密码', pwdCleared(r.text, 'Keep#Pwd77'), true);

    // T-F3-13 用户名长度越界（3 位、21 位）
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ username: 'abc' }));
    ctx.check('T-F3-13', '3 位用户名：提示长度与字符规则', r.text, fieldError('用户名需要 4–20 位'));
    ctx.check('T-F3-13', '3 位用户名：保留已填内容', r.text.indexOf('value="abc"') !== -1, true);
    r = await ctx.newClient().post('/register', regForm({ username: 'abcdefghij_1234567890' }));
    ctx.check('T-F3-13', '21 位用户名：提示长度与字符规则', r.text, fieldError('用户名需要 4–20 位'));
    ctx.check('T-F3-13', 'users 表记录数不变', await userCount(), n0);

    // T-F3-14 用户名含非法字符
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ username: 'zhang-san' }));
    ctx.check('T-F3-14', '含连字符：提示只能是字母数字下划线', r.text, fieldError('用户名需要 4–20 位，只能是字母、数字、下划线'));
    r = await ctx.newClient().post('/register', regForm({ username: '小美abc12' }));
    ctx.check('T-F3-14', '含中文：提示格式错误', r.text, fieldError('用户名需要 4–20 位'));
    r = await ctx.newClient().post('/register', regForm({ username: 'ab cd1' }));
    ctx.check('T-F3-14', '中间含空格：提示格式错误', r.text, fieldError('用户名需要 4–20 位'));
    r = await ctx.newClient().post('/register', regForm({ username: '<b>x</b>' }));
    ctx.check('T-F3-14', '含尖括号：提示格式错误', r.text, fieldError('用户名需要 4–20 位'));
    ctx.check('T-F3-14', '含尖括号：回填时被转义', r.text.indexOf('value="&lt;b&gt;x&lt;/b&gt;"') !== -1, true);
    ctx.check('T-F3-14', 'users 表记录数不变', await userCount(), n0);

    // T-F3-15 昵称为空、只有空格、13 个字
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ nickname: '' }));
    ctx.check('T-F3-15', '昵称为空：提示 1–12 个字', r.text, fieldError('昵称需要 1–12 个字'));
    r = await ctx.newClient().post('/register', regForm({ nickname: '    ' }));
    ctx.check('T-F3-15', '昵称只有空格：提示 1–12 个字', r.text, fieldError('昵称需要 1–12 个字'));
    r = await ctx.newClient().post('/register', regForm({ nickname: '一二三四五六七八九十甲乙丙' }));
    ctx.check('T-F3-15', '昵称 13 字：提示 1–12 个字', r.text, fieldError('昵称需要 1–12 个字'));
    ctx.check('T-F3-15', 'users 表记录数不变', await userCount(), n0);

    // T-F3-16 密码长度越界（7 位、21 位，大小写字母和数字都有）
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ password: 'Ab12cde', password2: 'Ab12cde' }));
    ctx.check('T-F3-16', '7 位密码：提示 8–20 位', r.text, fieldError(RULE));
    ctx.check('T-F3-16', '7 位密码：密码框清空', pwdCleared(r.text, 'Ab12cde'), true);
    r = await ctx.newClient().post('/register', regForm({ password: 'Pw_4567890abcdefghijk', password2: 'Pw_4567890abcdefghijk' }));
    ctx.check('T-F3-16', '21 位密码：提示 8–20 位', r.text, fieldError(RULE));
    ctx.check('T-F3-16', 'users 表记录数不变', await userCount(), n0);

    // T-F3-17 两次输入的密码不一致
    n0 = await userCount();
    r = await ctx.newClient().post('/register', regForm({ password: 'Abc12345', password2: 'Abc12346' }));
    ctx.check('T-F3-17', '停留在注册页', r.status, 200);
    ctx.check('T-F3-17', '提示两次输入的密码不一致', r.text, fieldError('两次输入的密码不一致'));
    ctx.check('T-F3-17', '其他内容保留', r.text.indexOf('value="hexiaomei"') !== -1, true);
    ctx.check('T-F3-17', 'users 表记录数不变', await userCount(), n0);

    // T-F3-18 所有字段为空直接提交
    n0 = await userCount();
    r = await ctx.newClient().post('/register', {});
    ctx.check('T-F3-18', '停留在注册页', r.status, 200);
    ctx.check('T-F3-18', '提示请填写学号', r.text, fieldError('请填写学号'));
    ctx.check('T-F3-18', '提示请填写真实姓名', r.text, fieldError('请填写真实姓名'));
    ctx.check('T-F3-18', '提示用户名格式', r.text, fieldError('用户名需要 4–20 位'));
    ctx.check('T-F3-18', '提示昵称长度', r.text, fieldError('昵称需要 1–12 个字'));
    ctx.check('T-F3-18', '提示密码规则', r.text, fieldError(RULE));
    ctx.check('T-F3-18', 'users 表记录数不变', await userCount(), n0);

    // T-F3-19 密码长度合格，但缺少大写字母、小写字母或数字（V1.9）
    n0 = await userCount();
    var weak = [['abc12345', '缺大写字母'], ['ABC12345', '缺小写字母'], ['Abcdefgh', '缺数字'], ['12345678', '只有数字']];
    for (var w = 0; w < weak.length; w++) {
      r = await ctx.newClient().post('/register', regForm({ password: weak[w][0], password2: weak[w][0] }));
      ctx.check('T-F3-19', weak[w][1] + '（' + weak[w][0] + '）：提示密码规则，密码框清空',
        fieldError(RULE).test(r.text) && pwdCleared(r.text, weak[w][0]), true);
    }
    ctx.check('T-F3-19', 'users 表记录数不变', await userCount(), n0);

    // T-F3-20 注册验证码：不填、填错、过期都停留在注册页；填错后这张验证码作废（V1.9）
    n0 = await userCount();
    c = ctx.newClient('reg-captcha');
    await c.captcha('register');
    r = await c.post('/register', regForm({ captcha: '' }));
    ctx.check('T-F3-20', '不填验证码：提示请输入验证码，其他内容保留',
      fieldError('请输入验证码').test(r.text) && r.text.indexOf('value="hexiaomei"') !== -1, true);
    var regCode = await c.captcha('register');
    r = await c.post('/register', regForm({ captcha: regCode === 'zzzz' ? 'yyyy' : 'zzzz' }));
    ctx.check('T-F3-20', '填错验证码：提示验证码错误或已过期', r.text, fieldError('验证码错误或已过期，请重新输入'));
    ctx.check('T-F3-20', '填错后这张验证码已作废（数据库中没有了）', await ctx.captchaCode(c, 'register'), '');
    r = await c.post('/register', regForm({ captcha: regCode }));
    ctx.check('T-F3-20', '再填这张验证码原来的正确答案：仍提示错误', r.text, fieldError('验证码错误或已过期，请重新输入'));
    regCode = await c.captcha('register');
    await ctx.q('UPDATE captchas SET expires_at = NOW() - INTERVAL 1 SECOND WHERE session_id = ? AND scene = ?', [ctx.sessionId(c), 'register']);
    r = await c.post('/register', regForm({ captcha: regCode }));
    ctx.check('T-F3-20', '验证码已过期：提示验证码错误或已过期', r.text, fieldError('验证码错误或已过期，请重新输入'));
    ctx.check('T-F3-20', '验证码错误时不查名单：不提示学号与姓名不匹配',
      (await c.post('/register', regForm({ realName: '不在名单', captcha: 'zzzz' }))).text.indexOf('学号与姓名不匹配') === -1, true);
    ctx.check('T-F3-20', 'users 表记录数不变', await userCount(), n0);

    // T-F3-21 昵称全站唯一：与种子账号、本组新注册账号相同都不行；英文昵称不区分大小写
    n0 = await userCount();
    var nickDup = [
      ['与种子账号 zhangsan 的昵称相同', '小张学长'],
      ['与 T-F3-02 新注册的 sunqi 昵称相同', '孙七七'],
      ['前后带空格，去掉后与 lisi 的昵称相同', '  李同学  ']
    ];
    for (var nd = 0; nd < nickDup.length; nd++) {
      r = await ctx.newClient('nick-dup' + nd).post('/register', regForm({ nickname: nickDup[nd][1] }));
      ctx.check('T-F3-21', nickDup[nd][0] + '：停在注册页，昵称下提示“昵称已被使用，请换一个”，保留用户名',
        r.status === 200 && fieldError('昵称已被使用，请换一个').test(r.text) && r.text.indexOf('value="hexiaomei"') !== -1, true);
    }
    await ctx.q("UPDATE users SET nickname = 'Lisi' WHERE id = 3");
    r = await ctx.newClient('nick-case').post('/register', regForm({ nickname: 'LISI' }));
    ctx.check('T-F3-21', '已有昵称 Lisi 时用 LISI 注册：同样提示已被使用', r.text, fieldError('昵称已被使用，请换一个'));
    await ctx.q("UPDATE users SET nickname = '李同学' WHERE id = 3");
    ctx.check('T-F3-21', '以上都没有写入，2023001012 仍未注册', (await userCount()) === n0 &&
      (await ctx.q("SELECT COUNT(*) FROM users WHERE student_no = '2023001012'")) === '0', true);

    // ========== F4 登录与退出 ==========

    // T-F4-01 游客打开登录页
    c = ctx.newClient('login-page');
    r = await c.get('/login');
    ctx.check('T-F4-01', 'GET /login 状态码', r.status, 200);
    ctx.check('T-F4-01', '含用户名、密码输入框',
      r.text.indexOf('name="username"') !== -1 && r.text.indexOf('name="password"') !== -1, true);
    ctx.check('T-F4-01', '没有 next 参数时隐藏字段 next 为 /', r.text, /name="next" value="\/"/);

    // T-F4-02 正常登录：跳首页，导航显示昵称、未读数、退出；cookie 为会话 cookie
    c = ctx.newClient('login-zhangsan');
    r = await c.login('zhangsan');
    ctx.check('T-F4-02', '登录成功跳首页', r.line, '302 /');
    var setCookie = r.headers.getSetCookie()[0] || '';
    ctx.check('T-F4-02', '下发 connect.sid 且 HttpOnly', /^connect\.sid=.*HttpOnly/i.test(setCookie), true);
    ctx.check('T-F4-02', 'cookie 不带 Expires/Max-Age（关闭浏览器即失效）', /Expires|Max-Age/i.test(setCookie), false);
    page = await c.get('/');
    ctx.check('T-F4-02', '导航栏显示昵称', page.text, /class="nav-user">小张学长<\/a>/);
    ctx.check('T-F4-02', '导航栏显示未读私信数 2', page.text, /私信<span class="badge">2<\/span>/);
    ctx.check('T-F4-02', '导航栏有“退出”、没有“登录”链接',
      page.text.indexOf('action="/logout"') !== -1 && !/<a href="\/login"(?: class="[^"]*")?>登录<\/a>/.test(page.text), true);
    ctx.check('T-F4-02', '登录状态保持：访问我的发布', (await c.get('/items/my')).status, 200);

    // T-F4-03 管理员用普通登录页登录，跳首页，导航有管理后台入口
    c = ctx.newClient('login-admin');
    r = await c.login('admin');
    ctx.check('T-F4-03', '管理员登录跳首页', r.line, '302 /');
    page = await c.get('/');
    ctx.check('T-F4-03', '导航栏显示“管理后台”入口', page.text, /<a href="\/admin"(?: class="[^"]*")?>管理后台<\/a>/);

    // T-F4-04 用户名不存在
    c = ctx.newClient('login-nouser');
    r = await c.login('nosuchuser', 'Whatever#1');
    ctx.check('T-F4-04', '停留在登录页', r.line, '200 ');
    ctx.check('T-F4-04', '提示用户名或密码错误', r.text, /flash-error">用户名或密码错误</);
    ctx.check('T-F4-04', '保留已填用户名', r.text, /name="username" value="nosuchuser"/);
    ctx.check('T-F4-04', '不回填密码', r.text.indexOf('Whatever#1') === -1, true);
    ctx.check('T-F4-04', '仍是游客：访问我的发布跳登录页', (await c.get('/items/my')).status, 302);

    // T-F4-05 密码错误
    c = ctx.newClient('login-badpwd');
    r = await c.login('zhangsan', 'Wrong#Pwd9');
    ctx.check('T-F4-05', '停留在登录页', r.line, '200 ');
    ctx.check('T-F4-05', '提示用户名或密码错误（不提示“密码错误”）', r.text, /flash-error">用户名或密码错误</);
    ctx.check('T-F4-05', '保留已填用户名', r.text, /name="username" value="zhangsan"/);
    ctx.check('T-F4-05', '不回填密码', r.text.indexOf('Wrong#Pwd9') === -1, true);
    ctx.check('T-F4-05', '仍是游客', navIsGuest((await c.get('/')).text), true);

    // T-F4-06 空输入
    c = ctx.newClient('login-empty');
    r = await c.post('/login', { username: '', password: '' });
    ctx.check('T-F4-06', '都为空：提示请输入用户名和密码', r.text, /请输入用户名和密码/);
    r = await c.post('/login', { username: 'zhangsan', password: '' });
    ctx.check('T-F4-06', '密码为空：提示并保留用户名',
      /请输入用户名和密码/.test(r.text) && /name="username" value="zhangsan"/.test(r.text), true);
    r = await c.post('/login', { username: '   ', password: '123456' });
    ctx.check('T-F4-06', '用户名只有空格：提示请输入用户名和密码', r.text, /请输入用户名和密码/);
    r = await c.post('/login', {});
    ctx.check('T-F4-06', '不带任何字段：200 且提示', r.status === 200 && /请输入用户名和密码/.test(r.text), true);
    ctx.check('T-F4-06', '仍是游客', navIsGuest((await c.get('/')).text), true);

    // T-F4-07 封禁用户输入正确密码：提示封禁原因，不能登录
    c = ctx.newClient('login-banned');
    r = await c.login('zhaoliu');
    ctx.check('T-F4-07', '停留在登录页', r.line, '200 ');
    ctx.check('T-F4-07', '提示封禁原因', r.text, /账号已被封禁，原因：发布违规商品，多次提醒仍未整改/);
    ctx.check('T-F4-07', '保留用户名', r.text, /name="username" value="zhaoliu"/);
    ctx.check('T-F4-07', '仍是游客：访问我的发布跳登录页', (await c.get('/items/my')).status, 302);

    // T-F4-08 封禁用户输入错误密码：只提示用户名或密码错误，不泄露封禁信息
    r = await ctx.newClient().login('zhaoliu', 'Wrong#Pwd9');
    ctx.check('T-F4-08', '提示用户名或密码错误', r.text, /用户名或密码错误/);
    ctx.check('T-F4-08', '不显示封禁原因', r.text.indexOf('账号已被封禁') === -1, true);

    // T-F4-09 从需要登录的页面被拦截，登录后回到原页面
    c = ctx.newClient('login-next');
    r = await c.get('/items/publish');
    ctx.check('T-F4-09', '游客访问发布页跳登录页并带 next', r.line, '302 /login?next=%2Fitems%2Fpublish');
    page = await c.get(r.location);
    ctx.check('T-F4-09', '登录页隐藏字段 next 为 /items/publish', page.text, /name="next" value="\/items\/publish"/);
    r = await c.post('/login', { username: 'lisi', password: '123456', next: '/items/publish' });
    ctx.check('T-F4-09', '登录后回到 /items/publish', r.line, '302 /items/publish');
    ctx.check('T-F4-09', '发布页可正常打开', (await c.get('/items/publish')).status, 200);

    // T-F4-10 登录失败后 next 仍保留，改正后登录还能回到原页面
    c = ctx.newClient('login-next-fail');
    r = await c.post('/login', { username: 'wangwu', password: 'Wrong#Pwd9', next: '/items/my' });
    ctx.check('T-F4-10', '失败页保留 next', r.text, /name="next" value="\/items\/my"/);
    r = await c.post('/login', { username: 'wangwu', password: '123456', next: '/items/my' });
    ctx.check('T-F4-10', '再次登录回到 /items/my', r.line, '302 /items/my');

    // T-F4-11 退出：回到首页、变回游客、旧 cookie 失效
    c = ctx.newClient('logout');
    await c.login('wangwu');
    var oldCookie = c.cookie;
    r = await c.post('/logout');
    ctx.check('T-F4-11', '退出跳首页', r.line, '302 /');
    page = await c.get('/');
    ctx.check('T-F4-11', '首页导航显示“登录”“注册”，无“退出”',
      navIsGuest(page.text) && /<a href="\/register"(?: class="[^"]*")?>注册<\/a>/.test(page.text), true);
    ctx.check('T-F4-11', '首页不再显示昵称', page.text.indexOf('五五开</a>') === -1, true);
    r = await c.get('/items/my');
    ctx.check('T-F4-11', '访问我的发布跳登录页', r.line, '302 /login?next=%2Fitems%2Fmy');
    var replay = ctx.newClient('replay');
    replay.cookie = oldCookie;
    ctx.check('T-F4-11', '用退出前的 cookie 访问我的发布也跳登录页', (await replay.get('/items/my')).status, 302);

    // T-F4-12 已登录用户访问登录页直接跳首页
    r = await ctx.A.get('/login');
    ctx.check('T-F4-12', '已登录访问 /login', r.line, '302 /');
    r = await ctx.admin.get('/login?next=%2Fadmin');
    ctx.check('T-F4-12', '管理员已登录访问 /login?next=/admin', r.line, '302 /');

    // T-F4-13 登录状态保持到关闭浏览器为止：会话 cookie 不带过期时间；
    // 浏览器不关时多次访问一直保持登录；关闭浏览器（丢弃会话 cookie，相当于新客户端）后变回游客。
    // 自动化部分在这里检查（T-F4-02 中的同一项 cookie 检查也引用到本用例）；真实浏览器关闭再打开的手工步骤见用例表。
    c = ctx.newClient('keep-login');
    r = await c.login('lisi');
    ctx.check('T-F4-13', '登录成功', r.line, '302 /');
    var keepCookie = r.headers.getSetCookie()[0] || '';
    ctx.check('T-F4-13', '下发了 connect.sid', /^connect\.sid=./.test(keepCookie), true);
    ctx.check('T-F4-13', 'Set-Cookie 不带 Expires（会话 cookie）', /;\s*Expires=/i.test(keepCookie), false);
    ctx.check('T-F4-13', 'Set-Cookie 不带 Max-Age（会话 cookie）', /;\s*Max-Age=/i.test(keepCookie), false);
    var keepOk = true;
    var keepPaths = ['/', '/items/my', '/chats', '/items/publish', '/items/my'];
    for (var kp = 0; kp < keepPaths.length; kp++) {
      if ((await c.get(keepPaths[kp])).status !== 200) {
        keepOk = false;
      }
    }
    ctx.check('T-F4-13', '浏览器不关闭：连续访问 5 个需登录页面都是 200', keepOk, true);
    ctx.check('T-F4-13', '浏览器不关闭：导航仍显示昵称', (await c.get('/')).text, /class="nav-user">李同学<\/a>/);
    var reopened = ctx.newClient('reopened-browser');
    ctx.check('T-F4-13', '关闭浏览器后重新打开（无 cookie）：首页为游客', navIsGuest((await reopened.get('/')).text), true);
    ctx.check('T-F4-13', '关闭浏览器后重新打开：访问我的发布跳登录页', (await reopened.get('/items/my')).line, '302 /login?next=%2Fitems%2Fmy');

    // ========== NF8 注册、登录页面的手机适配 ==========
    // 自动化部分检查页面结构和样式规则；在 375px 宽的 Chrome 设备模式里实际看和点的手工步骤写在用例表里。
    var vpRe = /<meta name="viewport" content="width=device-width, initial-scale=1">/;
    var css = (await ctx.newClient().get('/css/style.css')).text;

    // T-NF8-10 注册页在手机上：单列窄表单、输入框和按钮占满宽度
    r = await ctx.newClient().get('/register');
    ctx.check('T-NF8-10', '含 viewport meta', r.text, vpRe);
    ctx.check('T-NF8-10', '表单放在窄版容器 form-page narrow 中', r.text, /<div class="form-page narrow">/);
    ctx.check('T-NF8-10', '表单使用 .form（纵向排列）', r.text, /<form method="post" action="\/register" class="form"/);
    ctx.check('T-NF8-10', '6 个输入框都是 text / password 类型（受 width:100% 规则控制）',
      (r.text.match(/<input type="(text|password)" name="(studentNo|realName|username|nickname|password|password2)"/g) || []).length, 6);
    ctx.check('T-NF8-10', '注册按钮带 btn-block', r.text, /<button type="submit" class="btn btn-primary btn-block">注册<\/button>/);
    ctx.check('T-NF8-10', '样式：text/password 输入框 width: 100%', css, /input\[type=text\], input\[type=password\][^{]*\{\s*width: 100%;/);
    ctx.check('T-NF8-10', '样式：.form 纵向 flex 排列', css, /\.form \{ display: flex; flex-direction: column;/);
    ctx.check('T-NF8-10', '样式：窄版容器用 max-width 而不是固定 width', css, /\.form-page\.narrow \{ max-width: 420px; \}/);
    ctx.check('T-NF8-10', '样式：全局 box-sizing: border-box（占满宽度不溢出）', css, /\* \{ box-sizing: border-box; \}/);

    // T-NF8-11 登录页在手机上：输入框和按钮占满宽度
    r = await ctx.newClient().get('/login');
    ctx.check('T-NF8-11', '含 viewport meta', r.text, vpRe);
    ctx.check('T-NF8-11', '表单放在窄版容器 form-page narrow 中', r.text, /<div class="form-page narrow">/);
    ctx.check('T-NF8-11', '表单使用 .form', r.text, /<form method="post" action="\/login" class="form"/);
    ctx.check('T-NF8-11', '用户名、密码框为 text / password 类型',
      /<input type="text" name="username"/.test(r.text) && /<input type="password" name="password"/.test(r.text), true);
    ctx.check('T-NF8-11', '登录按钮带 btn-block', r.text, /<button type="submit" class="btn btn-primary btn-block">登录<\/button>/);
    ctx.check('T-NF8-11', '样式：.btn-block 宽度 100%', css, /\.btn-block \{ width: 100%; \}/);

    // T-NF8-12 注册校验失败（异常）时，手机上错误提示显示在对应输入框下方，页面仍适配
    r = await ctx.newClient().post('/register', {});
    ctx.check('T-NF8-12', '失败页 200 且含 viewport meta', r.status === 200 && vpRe.test(r.text), true);
    ctx.check('T-NF8-12', '学号错误提示位于学号输入框所在 label 内（输入框下方）',
      r.text, /<input type="text" name="studentNo"[^>]*>\s*<span class="field-error">请填写学号<\/span>\s*<\/label>/);
    ctx.check('T-NF8-12', '密码错误提示位于密码框所在 label 内',
      r.text, /<input type="password" name="password"[^>]*>\s*<span class="field-error">密码需要 8–20 位[^<]*<\/span>\s*<\/label>/);
    ctx.check('T-NF8-12', '失败页注册按钮仍占满宽度', r.text, /class="btn btn-primary btn-block">注册</);
    ctx.check('T-NF8-12', '样式：label 纵向排列（提示在输入框下方）', css, /\.form label, \.form fieldset \{ display: flex; flex-direction: column;/);
    ctx.check('T-NF8-12', '样式：.field-error 有单独的颜色规则', css, /\.field-error \{ color: var\(--danger\);/);

    // T-NF8-13 登录失败、封禁提示（异常）在手机上完整显示
    r = await ctx.newClient().login('zhaoliu');
    ctx.check('T-NF8-13', '封禁提示页含 viewport meta', r.text, vpRe);
    ctx.check('T-NF8-13', '封禁原因放在窄版容器内的 flash-error 中',
      r.text, /<div class="form-page narrow">[\s\S]*<div class="flash flash-error">账号已被封禁，原因：发布违规商品，多次提醒仍未整改<\/div>/);
    r = await ctx.newClient().login('lisi', 'Wrong#Pwd9');
    ctx.check('T-NF8-13', '密码错误页含 viewport 且提示在窄版容器内',
      vpRe.test(r.text) && /<div class="form-page narrow">[\s\S]*flash-error">用户名或密码错误</.test(r.text), true);
    ctx.check('T-NF8-13', '样式：.flash 规则存在（内边距、圆角）', css, /\.flash \{ margin: 14px 0; padding: 10px 14px;/);

    // T-NF8-14 游客在登录、注册页：导航在手机上折叠成“菜单”，展开后有“登录”“注册”
    var guestPages = ['/login', '/register'];
    for (var g = 0; g < guestPages.length; g++) {
      r = await ctx.newClient().get(guestPages[g]);
      ctx.check('T-NF8-14', guestPages[g] + ' 有折叠开关和“菜单”按钮',
        /<input type="checkbox" id="nav-toggle" class="nav-toggle">\s*<label for="nav-toggle" class="nav-toggle-label">菜单<\/label>/.test(r.text), true);
      ctx.check('T-NF8-14', guestPages[g] + ' 折叠导航 .nav 中有“登录”“注册”',
        /<nav class="nav">[\s\S]*<a href="\/login"(?: class="[^"]*")?>登录<\/a>\s*<a href="\/register"(?: class="[^"]*")?>注册<\/a>[\s\S]*<\/nav>/.test(r.text), true);
    }
    ctx.check('T-NF8-14', '样式：手机上 .nav 默认隐藏', css, /\.nav \{ display: none;/);
    ctx.check('T-NF8-14', '样式：勾选菜单后展开', css, /\.nav-toggle:checked ~ \.nav \{ display: flex; \}/);

    // T-NF8-15 登录后：昵称、退出按钮都在折叠菜单里，手机上展开菜单可点“退出”
    c = ctx.newClient('nf8-login');
    await c.login('wangwu');
    r = await c.get('/');
    ctx.check('T-NF8-15', '登录后页面含 viewport meta', r.text, vpRe);
    ctx.check('T-NF8-15', '昵称和退出按钮位于 <nav class="nav"> 内',
      /<nav class="nav">[\s\S]*class="nav-user">五五开<\/a>[\s\S]*<form method="post" action="\/logout" class="inline-form">\s*<button type="submit" class="link-button">退出<\/button>[\s\S]*<\/nav>/.test(r.text), true);
    ctx.check('T-NF8-15', '样式：折叠菜单中的退出按钮与链接同样的点按区域', css, /\.nav a, \.nav \.nav-user, \.nav \.link-button \{[^}]*padding: 10px 4px;/);
    r = await c.post('/logout');
    ctx.check('T-NF8-15', '点菜单中的“退出”能正常退出', r.line, '302 /');
    ctx.check('T-NF8-15', '退出后折叠菜单变回“登录”“注册”', navIsGuest((await c.get('/')).text), true);

    // ========== 审查回归 ==========

    // T-R01-04 用户名不存在与密码错误：提示相同，响应时间无明显差别
    var tNo = 0;
    var tBad = 0;
    var pNo = '';
    var pBad = '';
    await ctx.newClient().login('warmupuser', 'x');
    for (var i = 0; i < 4; i++) {
      var t0 = Date.now();
      r = await ctx.newClient().login('ghost_user', 'Wrong#Pwd9');
      tNo += Date.now() - t0;
      pNo = ctx.body(r.text);
      t0 = Date.now();
      r = await ctx.newClient().login('lisi', 'Wrong#Pwd9');
      tBad += Date.now() - t0;
      pBad = ctx.body(r.text);
    }
    ctx.check('T-R01-04', '两种情况页面主体相同（除回填的用户名外）',
      pNo.replace('value="ghost_user"', 'value=""') === pBad.replace('value="lisi"', 'value=""'), true);
    ctx.check('T-R01-04', '用户名不存在的平均耗时不低于密码错误的一半（同样做了 bcrypt 比对）',
      tBad > 0 ? (tNo / tBad >= 0.5) : true, true);

    // T-R11-04 会话固定：登录成功后换新的 session id，登录前的 id 失效
    var attacker = ctx.newClient('attacker');
    r = await attacker.post('/register', { phone: '13910000004',
      studentNo: '2023001011', realName: '黄小刚', username: 'huangxg', nickname: '小刚',
      password: GOOD_PWD, password2: GOOD_PWD
    });
    ctx.check('T-R11-04', '准备：注册成功产生一个游客会话 cookie', r.line === '302 /login' && /^connect\.sid=./.test(attacker.cookie), true);
    var victim = ctx.newClient('victim');
    victim.cookie = attacker.cookie;
    r = await victim.login('zhangsan');
    ctx.check('T-R11-04', '受害者登录成功', r.line, '302 /');
    ctx.check('T-R11-04', '登录响应下发了新的 session id', victim.cookie !== attacker.cookie && /^connect\.sid=./.test(victim.cookie), true);
    page = await attacker.get('/');
    ctx.check('T-R11-04', '攻击者持旧 id 访问首页仍是游客', navIsGuest(page.text), true);
    // 首页商品卡片本来就显示卖家昵称“小张学长”（商品 1、4 等），所以只看导航栏中的当前用户昵称
    ctx.check('T-R11-04', '攻击者导航栏看不到受害者昵称', page.text.indexOf('class="nav-user">小张学长') === -1, true);
    ctx.check('T-R11-04', '攻击者访问我的发布跳登录页', (await attacker.get('/items/my')).status, 302);
    ctx.check('T-R11-04', '受害者用新 id 正常使用', (await victim.get('/items/my')).status, 200);

    // T-R11-05 next 只允许站内相对路径，外站地址一律跳首页
    var evils = ['//evil.com', 'https://evil.com', '/\\evil.com', '\\\\evil.com', 'evil.com', 'javascript:alert(1)', '/\t/evil.com'];
    for (var k = 0; k < evils.length; k++) {
      c = ctx.newClient('next-evil');
      r = await c.post('/login', { username: 'lisi', password: '123456', next: evils[k] });
      // 浏览器会忽略地址中原样出现的制表符、换行（%09 等编码形式不会被忽略）
      var loc = r.location.replace(/[\t\r\n]/g, '');
      var sameSite = r.status === 302 && /^\/(?![\/\\])/.test(loc) && loc.indexOf('javascript') === -1;
      if (evils[k].indexOf('\t') !== -1) {
        // res.redirect 把制表符编码成 %09，得到站内路径 /%09/evil.com（浏览器不会忽略 %09，不会跳外站），只要求是站内路径
        ctx.check('T-R11-05', 'POST next=' + JSON.stringify(evils[k]) + ' 不跳外站（Location 为编码后的站内路径）',
          sameSite && /^\/%09\//.test(r.location) || (sameSite && loc === '/'), true);
      } else {
        ctx.check('T-R11-05', 'POST next=' + JSON.stringify(evils[k]) + ' 不跳外站（跳首页）',
          sameSite && loc === '/', true);
      }
    }
    r = await ctx.newClient().post('/login', { username: 'lisi', password: '123456', next: '//evil.com' });
    ctx.check('T-R11-05', 'next=//evil.com 时跳首页', r.line, '302 /');
    page = await ctx.newClient().get('/login?next=' + encodeURIComponent('//evil.com'));
    ctx.check('T-R11-05', 'GET /login?next=//evil.com 隐藏字段被改为 /', page.text, /name="next" value="\/"/);
    page = await ctx.newClient().get('/login?next=' + encodeURIComponent('https://evil.com'));
    ctx.check('T-R11-05', 'GET /login?next=https://evil.com 隐藏字段被改为 /', page.text, /name="next" value="\/"/);

    // T-F4-14 登录页显示验证码；验证码图片为 SVG、不缓存、页面源码里看不到答案（V1.9）
    c = ctx.newClient('captcha-page');
    page = await c.get('/login');
    ctx.check('T-F4-14', '登录页有验证码输入框和图片', /name="captcha"/.test(page.text) && /<img class="captcha-img"[^>]*src="\/captcha\/login"/.test(page.text), true);
    ctx.check('T-F4-14', '注册页使用注册场景的验证码图片', (await c.get('/register')).text, /src="\/captcha\/register"/);
    r = await c.get('/captcha/login');
    ctx.check('T-F4-14', '图片 200、类型 image/svg+xml、Cache-Control: no-store',
      r.status + ' ' + r.headers.get('content-type') + ' ' + r.headers.get('cache-control'), /^200 image\/svg\+xml.* no-store$/);
    var code1 = await ctx.captchaCode(c, 'login');
    ctx.check('T-F4-14', '验证码为 4 位小写字母数字，保存在 captchas 表', code1, /^[a-z0-9]{4}$/);
    ctx.check('T-F4-14', 'SVG 中没有文字元素，也不含答案', !/<text/i.test(r.text) && r.text.toLowerCase().indexOf(code1) === -1, true);
    await c.get('/captcha/login');
    var code2 = await ctx.captchaCode(c, 'login');
    ctx.check('T-F4-14', '换一张：同一会话只保留最新的一条', await ctx.q('SELECT COUNT(*) FROM captchas WHERE session_id = ? AND scene = ?', [ctx.sessionId(c), 'login']), '1');
    ctx.check('T-F4-14', '未知场景 /captcha/abc 返回 404', (await c.get('/captcha/abc')).status, 404);

    // T-F4-15 验证码大小写不限，验证通过后登录成功；同一张验证码不能再用（V1.9）
    c = ctx.newClient('captcha-ok');
    code1 = await c.captcha('login');
    r = await c.post('/login', { username: 'lisi', password: '123456', captcha: code1.toUpperCase() });
    ctx.check('T-F4-15', '验证码填大写也能登录，跳首页', r.line, '302 /');
    var other = ctx.newClient('captcha-reuse');
    code2 = await other.captcha('login');
    await other.post('/login', { username: 'lisi', password: 'Wrong#Pwd9', captcha: code2 });
    r = await other.post('/login', { username: 'lisi', password: '123456', captcha: code2 });
    ctx.check('T-F4-15', '用过一次的验证码再提交（即使密码正确）：不能登录，提示验证码错误',
      r.line === '200 ' && /flash-error">验证码错误或已过期，请重新输入</.test(r.text), true);

    // T-F4-16 登录验证码不填、填错、过期：不比对密码、不登录（V1.9）
    c = ctx.newClient('captcha-bad');
    await c.captcha('login');
    r = await c.post('/login', { username: 'lisi', password: '123456', captcha: '' });
    ctx.check('T-F4-16', '不填验证码：提示请输入验证码，保留用户名',
      /flash-error">请输入验证码</.test(r.text) && /name="username" value="lisi"/.test(r.text), true);
    code1 = await c.captcha('login');
    r = await c.post('/login', { username: 'lisi', password: '123456', captcha: code1 === 'zzzz' ? 'yyyy' : 'zzzz' });
    ctx.check('T-F4-16', '填错验证码（密码正确）：不登录，提示验证码错误', r.line === '200 ' && /验证码错误或已过期/.test(r.text), true);
    code1 = await c.captcha('login');
    await ctx.q('UPDATE captchas SET expires_at = NOW() - INTERVAL 1 SECOND WHERE session_id = ? AND scene = ?', [ctx.sessionId(c), 'login']);
    r = await c.post('/login', { username: 'lisi', password: '123456', captcha: code1 });
    ctx.check('T-F4-16', '验证码过期：不登录，提示验证码错误或已过期', r.line === '200 ' && /验证码错误或已过期/.test(r.text), true);
    r = await c.post('/login', { username: 'lisi', password: 'Wrong#Pwd9', captcha: 'zzzz' });
    ctx.check('T-F4-16', '验证码错误时不比对密码：只提示验证码，不提示用户名或密码错误', r.text.indexOf('用户名或密码错误') === -1, true);
    ctx.check('T-F4-16', '仍是游客', navIsGuest((await c.get('/')).text), true);
  }
};
