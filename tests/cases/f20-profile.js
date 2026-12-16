// M4 测试用例：修改资料（F20）——昵称、头像上传 / 替换 / 删除
var AVATAR_URL = /^\/uploads\/[a-f0-9]{32}\.(jpg|png|gif|webp)$/;

function flashOf(html) {
  var m = html.match(/flash-(success|error)">([^<]*)</);
  return m ? m[1] + '：' + m[2] : '';
}

module.exports = {
  title: '修改资料（F20）',
  run: async function (ctx) {
    var r, H, user, first, second, files0;

    async function me() {
      return (await ctx.rows('SELECT nickname, avatar_url FROM users WHERE id = 2'))[0];
    }

    // T-F20-01 打开修改资料页：从自己的主页进入，预先填好昵称
    H = (await ctx.A.get('/users/2')).text;
    ctx.check('T-F20-01', '自己的主页有“编辑资料”按钮', H, /<div class="profile-edit">\s*<a class="btn btn-small" href="\/profile">编辑资料<\/a>/);
    ctx.check('T-F20-01', '别人的主页没有“编辑资料”按钮', /编辑资料/.test((await ctx.A.get('/users/3')).text), false);
    r = await ctx.A.get('/profile');
    H = r.text;
    ctx.check('T-F20-01', '页面 200', r.status, 200);
    ctx.check('T-F20-01', '表单为 multipart，提交到 /profile', H, /<form method="post" action="\/profile" class="form" enctype="multipart\/form-data"/);
    ctx.check('T-F20-01', '昵称预先填好“小张学长”', H, /name="nickname" value="小张学长"/);
    ctx.check('T-F20-01', '没有头像时显示昵称第一个字', H, /<span class="avatar avatar-large">小<\/span>/);
    ctx.check('T-F20-01', '头像只接受四种图片', H, /name="image" id="avatar-input" accept="image\/jpeg,image\/png,image\/gif,image\/webp"/);
    ctx.check('T-F20-01', '导航高亮自己的昵称', H, /class="nav-user active">小张学长<\/a>/);

    // T-F20-02 修改昵称并上传头像：主页、商品详情、导航都更新
    files0 = ctx.uploads().length;
    r = await ctx.A.upload('/profile', { phone: '13800001001', nickname: '张学长2号' }, ctx.images.png);
    ctx.check('T-F20-02', '保存后跳到自己的主页', r.line, '302 /users/2');
    H = (await ctx.A.get('/users/2')).text;
    user = await me();
    first = user.avatar_url;
    ctx.check('T-F20-02', '提示“资料已保存”', flashOf(H), 'success：资料已保存');
    ctx.check('T-F20-02', '数据库昵称已改', user.nickname, '张学长2号');
    ctx.check('T-F20-02', '头像地址为随机文件名', first, AVATAR_URL);
    ctx.check('T-F20-02', '头像文件已保存，多 1 个文件', ctx.uploadExists(first) && ctx.uploads().length === files0 + 1, true);
    ctx.check('T-F20-02', '主页显示新昵称和头像图片', H, new RegExp('<img class="avatar" src="' + first.replace(/\./g, '\\.') + '" alt="张学长2号的头像">[\\s\\S]*<h1>张学长2号'));
    ctx.check('T-F20-02', '导航显示新昵称', H, /class="nav-user[^"]*">张学长2号<\/a>/);
    H = (await ctx.guest.get('/items/1')).text;
    ctx.check('T-F20-02', '商品详情的卖家旁显示小头像和新昵称', H, new RegExp('class="seller-link"><img class="avatar avatar-small" src="' + first.replace(/\./g, '\\.') + '"[^>]*>张学长2号</a>'));
    ctx.check('T-F20-02', '首页卡片的卖家昵称同步更新', (await ctx.guest.get('/')).text, /张学长2号/);
    r = await ctx.guest.get(first);
    ctx.check('T-F20-02', '头像图片可以访问，类型为 image/png', r.status === 200 && /^image\/png/.test(r.headers.get('content-type')), true);

    // T-F20-03 只改昵称时保留头像；换头像时删除旧文件；勾选删除时清空头像
    r = await ctx.A.upload('/profile', { phone: '13800001001', nickname: '小张学长' }, null);
    user = await me();
    ctx.check('T-F20-03', '不选头像只改昵称：头像不变', r.line === '302 /users/2' && user.nickname === '小张学长' && user.avatar_url === first, true);
    r = await ctx.A.upload('/profile', { phone: '13800001001', nickname: '小张学长' }, ctx.images.jpg);
    user = await me();
    second = user.avatar_url;
    ctx.check('T-F20-03', '换头像：地址变成新的 jpg', second !== first && /\.jpg$/.test(second), true);
    ctx.check('T-F20-03', '换头像：旧文件已删除，新文件存在', !ctx.uploadExists(first) && ctx.uploadExists(second), true);
    H = (await ctx.A.get('/profile')).text;
    ctx.check('T-F20-03', '有头像时修改页显示当前头像和“删除头像”选项', /<img class="avatar avatar-large" src="[^"]+"/.test(H) && /name="removeAvatar" value="1"/.test(H), true);
    r = await ctx.A.upload('/profile', { phone: '13800001001', nickname: '小张学长', removeAvatar: '1' }, null);
    user = await me();
    ctx.check('T-F20-03', '勾选删除：avatar_url 为空', user.avatar_url, null);
    ctx.check('T-F20-03', '勾选删除：头像文件已删除', ctx.uploadExists(second), false);
    ctx.check('T-F20-03', '主页改回显示昵称第一个字', (await ctx.A.get('/users/2')).text, /<span class="avatar">小<\/span>/);
    ctx.check('T-F20-03', '上传目录没有残留文件', ctx.uploads().length, files0);

    // T-F20-04 输入不合法：给出提示、保留输入、不改数据库、不留下文件
    var bad = [
      ['昵称为空', { phone: '13800001001', nickname: '' }, null, /field-error">昵称需要 1–12 个字</],
      ['昵称只有空格', { phone: '13800001001', nickname: '   ' }, null, /field-error">昵称需要 1–12 个字</],
      ['昵称 13 个字', { phone: '13800001001', nickname: '一二三四五六七八九十一二三' }, null, /field-error">昵称需要 1–12 个字</],
      ['文本文件当头像', { phone: '13800001001', nickname: '改名测试' }, ctx.images.text, /field-error">只能上传 JPG、PNG、GIF、WEBP 格式的图片</],
      ['SVG 脚本伪装成 PNG', { phone: '13800001001', nickname: '改名测试' }, ctx.images.fakeSvg, /field-error">只能上传 JPG、PNG、GIF、WEBP 格式的图片</],
      ['头像超过 2MB', { phone: '13800001001', nickname: '改名测试' }, ctx.images.big, /field-error">图片不能超过 2MB</],
      ['昵称有误时同时选了头像', { phone: '13800001001', nickname: '' }, ctx.images.png, /field-error">表单其他内容有误，请重新选择头像</]
    ];
    for (var i = 0; i < bad.length; i++) {
      r = await ctx.A.upload('/profile', bad[i][1], bad[i][2]);
      user = await me();
      ctx.check('T-F20-04', bad[i][0] + '：400 并提示', r.status === 400 && bad[i][3].test(r.text), true);
      ctx.check('T-F20-04', bad[i][0] + '：数据库不变、不留下文件', user.nickname === '小张学长' && user.avatar_url === null && ctx.uploads().length === files0, true);
    }
    r = await ctx.A.upload('/profile', { phone: '13800001001', nickname: '改名测试' }, ctx.images.text);
    ctx.check('T-F20-04', '头像有误时保留填写的昵称', r.text, /name="nickname" value="改名测试"/);

    // T-F20-05 昵称中的 HTML 原样显示，不执行；昵称前后空格去掉
    r = await ctx.A.upload('/profile', { phone: '13800001001', nickname: '  <b>x</b>"\'  ' }, ctx.images.png);
    user = await me();
    ctx.check('T-F20-05', '保存时去掉前后空格', user.nickname, '<b>x</b>"\'');
    H = (await ctx.guest.get('/users/2')).text;
    ctx.check('T-F20-05', '主页中昵称被转义（标题和头像说明文字）', /<h1>&lt;b&gt;x&lt;\/b&gt;&#34;&#39;/.test(H) && /alt="&lt;b&gt;x&lt;\/b&gt;&#34;&#39;的头像"/.test(H) && H.indexOf('<b>x</b>') === -1, true);
    H = (await ctx.guest.get('/items/1')).text;
    ctx.check('T-F20-05', '商品详情中昵称被转义', H.indexOf('<b>x</b>') === -1 && /&lt;b&gt;x&lt;\/b&gt;/.test(H), true);
    await ctx.A.upload('/profile', { phone: '13800001001', nickname: '小张学长', removeAvatar: '1' }, null);

    // T-F20-06 只有本人能改自己的资料：游客跳登录，管理员 403；不能借参数改别人
    ctx.check('T-F20-06', '游客打开修改页：跳登录', (await ctx.guest.get('/profile')).line, '302 /login?next=%2Fprofile');
    ctx.check('T-F20-06', '游客提交：跳登录', (await ctx.guest.upload('/profile', { nickname: '黑客' }, null)).line, /^302 \/login/);
    ctx.check('T-F20-06', '管理员打开修改页：403', (await ctx.admin.get('/profile')).status, 403);
    ctx.check('T-F20-06', '管理员提交：403', (await ctx.admin.upload('/profile', { nickname: '黑客' }, null)).status, 403);
    r = await ctx.B.upload('/profile', { phone: '13800001002', nickname: '李同学改', id: '2', userId: '2' }, null);
    ctx.check('T-F20-06', '李同学提交时附带 id=2：只改了自己', r.line === '302 /users/3' && (await me()).nickname === '小张学长' &&
      (await ctx.q('SELECT nickname FROM users WHERE id = 3')) === '李同学改', true);
    ctx.check('T-F20-06', '管理员昵称不变', await ctx.q('SELECT nickname FROM users WHERE id = 1'), '平台管理员');

    // T-F20-07 昵称全站唯一：不能改成别人的昵称（含管理员）；保留自己原来的昵称可以保存
    files0 = ctx.uploads().length;
    var taken = [
      ['改成李同学现在的昵称', { phone: '13800001001', nickname: '李同学改' }, null],
      ['改成管理员的昵称', { phone: '13800001001', nickname: '平台管理员' }, null],
      ['改成别人的昵称同时选了头像', { phone: '13800001001', nickname: '五五开' }, ctx.images.png]
    ];
    for (var t = 0; t < taken.length; t++) {
      r = await ctx.A.upload('/profile', taken[t][1], taken[t][2]);
      user = await me();
      ctx.check('T-F20-07', taken[t][0] + '：400，昵称下提示“昵称已被使用，请换一个”，保留填写的昵称',
        r.status === 400 && /field-error">昵称已被使用，请换一个</.test(r.text) &&
        r.text.indexOf('name="nickname" value="' + taken[t][1].nickname + '"') !== -1, true);
      ctx.check('T-F20-07', taken[t][0] + '：数据库不变、不留下文件', user.nickname === '小张学长' && ctx.uploads().length === files0, true);
    }
    ctx.check('T-F20-07', '选了头像时提示重新选择头像', r.text, /field-error">表单其他内容有误，请重新选择头像</);
    r = await ctx.A.upload('/profile', { phone: '13800001001', nickname: '小张学长' }, null);
    ctx.check('T-F20-07', '昵称不变（和自己原来的相同）可以保存', r.line, '302 /users/2');
  }
};
