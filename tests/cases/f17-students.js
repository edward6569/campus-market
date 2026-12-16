// M4 测试用例：学生名单管理（F17，管理后台 A14 GET /admin/students、A15 POST /admin/students/import）
// 名单文件都在这里用 SheetJS 现场生成（不使用真实名单）。
// 导入会合并写入 data/students.local.csv，本组执行前备份、执行后还原，不影响本机导入过的真实名单。
var fs = require('fs');
var path = require('path');
var XLSX = require(path.join(__dirname, '..', '..', 'node_modules', 'xlsx'));
var roster = require(path.join(__dirname, '..', '..', 'utils', 'roster'));

// 生成教务系统样式的表格：标题行、空行、表头、学生行、备注行
function sheetFile(students, bookType, name) {
  var aoa = [['25级测试班名单'], [], ['序号', '学号', '姓名', '性别']];
  students.forEach(function (s, i) {
    // 学号写成数字单元格，和教务系统导出的一样
    aoa.push([i + 1, /^\d{1,15}$/.test(s[0]) ? Number(s[0]) : s[0], s[1], '男']);
  });
  aoa.push(['班主任：测试老师（备注行）']);
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1');
  var buf = XLSX.write(wb, { type: 'buffer', bookType: bookType });
  var type = bookType === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/vnd.ms-excel';
  return { buf: buf, type: type, name: name, field: 'file' };
}

function csvFile(text, encoding, name) {
  var buf = encoding === 'gbk' ? gbk(text) : Buffer.from('﻿' + text, 'utf8');
  return { buf: buf, type: 'text/csv', name: name, field: 'file' };
}

// 只含本组用到的汉字的 GBK 编码表（Node 没有内置 GBK 编码器）
var GBK = { '学': 'd1a7', '号': 'bac5', '姓': 'd0d5', '名': 'c3fb', '钱': 'c7ae', '多': 'b6e0' };
function gbk(text) {
  var parts = [];
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    parts.push(GBK[ch] ? Buffer.from(GBK[ch], 'hex') : Buffer.from(ch, 'ascii'));
  }
  return Buffer.concat(parts);
}

function flashOf(html) {
  var m = html.match(/flash-(success|error)">([^<]*)</);
  return m ? m[1] + '：' + m[2] : '';
}

module.exports = {
  title: '学生名单管理（F17）',
  run: async function (ctx) {
    var backup = fs.existsSync(roster.LOCAL_FILE) ? fs.readFileSync(roster.LOCAL_FILE) : null;
    try {
      await runCases(ctx);
    } finally {
      if (backup) {
        fs.writeFileSync(roster.LOCAL_FILE, backup);
      } else if (fs.existsSync(roster.LOCAL_FILE)) {
        fs.unlinkSync(roster.LOCAL_FILE);
      }
    }
  }
};

async function runCases(ctx) {
  var r, H, before, logs0;

  async function studentCount() {
    return Number(await ctx.q('SELECT COUNT(*) FROM students'));
  }
  async function importLogs() {
    return Number(await ctx.q("SELECT COUNT(*) FROM admin_logs WHERE action = 'import'"));
  }
  async function importAs(client, file) {
    var res = await client.upload('/admin/students/import', {}, file);
    var page = await client.get('/admin/students');
    return { res: res, flash: flashOf(page.text), page: page.text };
  }

  // T-F17-01 管理员打开学生名单页：显示人数统计和每个学号的注册情况
  r = await ctx.admin.get('/admin/students');
  H = r.text;
  var total = await ctx.q('SELECT COUNT(*) FROM students');
  var registered = await ctx.q('SELECT COUNT(*) FROM students s JOIN users u ON u.student_no = s.student_no');
  ctx.check('T-F17-01', '页面 200', r.status, 200);
  ctx.check('T-F17-01', '后台导航有“学生名单”且为当前页', H, /<a href="\/admin\/students" class="active">学生名单<\/a>/);
  ctx.check('T-F17-01', '显示名单总人数与已注册人数（与数据库一致）', H, new RegExp('名单共 <strong>' + total + '</strong> 人，已注册 <strong>' + registered + '</strong> 人'));
  ctx.check('T-F17-01', '已注册的学号显示用户名并链接到用户详情', H, /2023001001<\/td>\s*<td>张三<\/td>[\s\S]*?<a href="\/admin\/users\/2">zhangsan<\/a>/);
  ctx.check('T-F17-01', '被封禁用户标“已封禁”', H, /<a href="\/admin\/users\/5">zhaoliu<\/a>（已封禁）/);
  ctx.check('T-F17-01', '未注册的学号显示“未注册”', H, /2023001005<\/td>\s*<td>孙七<\/td>[\s\S]*?未注册/);
  ctx.check('T-F17-01', '有导入表单：multipart，文件字段 file，只接受 xls/xlsx/csv', H,
    /action="\/admin\/students\/import" enctype="multipart\/form-data"[\s\S]*name="file" id="roster-input" accept="\.xls,\.xlsx,\.csv"/);

  // T-F17-02 导入教务系统样式的 .xlsx：跳过标题行和备注行，新增学生，写操作记录
  before = await studentCount();
  logs0 = await importLogs();
  var x = await importAs(ctx.admin, sheetFile([['202599000001', '赵一'], ['202599000002', '钱二'], ['202599000003', '孙三']], 'xlsx', '25级测试班名单.xlsx'));
  ctx.check('T-F17-02', '导入后跳回名单页', x.res.line, '302 /admin/students');
  ctx.check('T-F17-02', '提示新增 3 人', x.flash, /^success：导入完成：名单共 3 人，新增 3 人，已存在（更新姓名）0 人$/);
  ctx.check('T-F17-02', 'students 表多 3 人', await studentCount(), before + 3);
  ctx.check('T-F17-02', '12 位学号原样入库（不是科学计数法）', await ctx.q("SELECT real_name FROM students WHERE student_no = '202599000002'"), '钱二');
  ctx.check('T-F17-02', 'admin_logs 多一条 import 记录', await importLogs(), logs0 + 1);
  ctx.check('T-F17-02', '操作记录写明操作人、中文文件名和人数', await ctx.q("SELECT admin_id, target_type, target_id, reason FROM admin_logs WHERE action = 'import' ORDER BY id DESC LIMIT 1"),
    '1\tstudent\t0\t导入名单 25级测试班名单.xlsx：新增 3，更新 0');
  ctx.check('T-F17-02', '本地名单文件 data/students.local.csv 含新学生', roster.readLocal().some(function (s) { return s[0] === '202599000003' && s[1] === '孙三'; }), true);

  // T-F17-03 导入 .xls（Excel 97-2003）：已存在的学号只更新姓名，已注册的账号不受影响
  before = await studentCount();
  x = await importAs(ctx.admin, sheetFile([['202599000001', '赵一一'], ['2023001001', '张三丰']], 'biff8', '更正名单.xls'));
  ctx.check('T-F17-03', '提示新增 0、更新 2', x.flash, /^success：导入完成：名单共 2 人，新增 0 人，已存在（更新姓名）2 人$/);
  ctx.check('T-F17-03', 'students 表人数不变', await studentCount(), before);
  ctx.check('T-F17-03', '姓名已更新', await ctx.q("SELECT real_name FROM students WHERE student_no = '202599000001'"), '赵一一');
  ctx.check('T-F17-03', '已注册账号 zhangsan 仍绑定该学号', await ctx.q("SELECT username FROM users WHERE student_no = '2023001001'"), 'zhangsan');
  ctx.check('T-F17-03', 'zhangsan 仍能登录', (await ctx.newClient().login('zhangsan')).line, '302 /');
  // 还原演示数据里的姓名，避免影响后面的用例
  await ctx.q("UPDATE students SET real_name = '张三' WHERE student_no = '2023001001'");

  // T-F17-04 导入 CSV：GBK（Excel 默认另存为）和 UTF-8 带 BOM 都能识别
  before = await studentCount();
  x = await importAs(ctx.admin, csvFile('学号,姓名\r\n202599000011,钱多多\r\n', 'gbk', 'gbk名单.csv'));
  ctx.check('T-F17-04', 'GBK CSV：提示新增 1 人', x.flash, /^success：导入完成：名单共 1 人，新增 1 人/);
  ctx.check('T-F17-04', 'GBK CSV：中文姓名正确', await ctx.q("SELECT real_name FROM students WHERE student_no = '202599000011'"), '钱多多');
  x = await importAs(ctx.admin, csvFile('序号,学号,姓名\n1,202599000012,"李 四"\n2,abc,无效行\n', 'utf8', 'utf8名单.csv'));
  ctx.check('T-F17-04', 'UTF-8 CSV：提示新增 1 人并说明跳过的行', x.flash, /^success：导入完成：名单共 1 人，新增 1 人，已存在（更新姓名）0 人；跳过 1 行（第 3 行）$/);
  ctx.check('T-F17-04', 'UTF-8 CSV：姓名里的空格被去掉', await ctx.q("SELECT real_name FROM students WHERE student_no = '202599000012'"), '李四');
  ctx.check('T-F17-04', 'students 表共多 2 人', await studentCount(), before + 2);

  // T-F17-05 导入的学生可以注册，名单页随即显示已注册
  var c = ctx.newClient();
  r = await c.post('/register', { phone: '13950000001', studentNo: '202599000002', realName: '钱二', username: 'qianer01', nickname: '钱二', password: 'Abc12345', password2: 'Abc12345' });
  ctx.check('T-F17-05', '用名单里的学号和姓名注册成功，跳到登录页', r.line, '302 /login');
  r = await c.post('/register', { phone: '13950000002', studentNo: '202599000003', realName: '孙四', username: 'sunsan01', nickname: 'x', password: 'Abc12345', password2: 'Abc12345' });
  ctx.check('T-F17-05', '姓名与名单不符时提示不匹配', r.text, /学号与姓名不匹配/);
  H = (await ctx.admin.get('/admin/students?q=202599000002')).text;
  ctx.check('T-F17-05', '名单页显示该学号已注册为 qianer01', H, /202599000002<\/td>[\s\S]*?">qianer01<\/a>/);

  // T-F17-06 按学号或姓名搜索；无结果提示；% 不作通配符
  H = (await ctx.admin.get('/admin/students?q=' + encodeURIComponent('钱多'))).text;
  ctx.check('T-F17-06', '按姓名搜索“钱多”只出现钱多多', (H.match(/<tr>\s*<td>\d+<\/td>/g) || []).length === 1 && /202599000011/.test(H), true);
  H = (await ctx.admin.get('/admin/students?q=2025990000')).text;
  ctx.check('T-F17-06', '按学号前缀搜索出现 5 名测试学生', (H.match(/<td>2025990000\d\d<\/td>/g) || []).length, 5);
  H = (await ctx.admin.get('/admin/students?q=' + encodeURIComponent('%'))).text;
  ctx.check('T-F17-06', '搜索 % 没有结果（不当通配符）', H, /没有找到相关学生/);
  ctx.check('T-F17-06', '搜索框保留关键字', H, /name="q" value="%"/);

  // T-F17-07 文件有问题时不导入：没选文件、格式不支持、没有学号姓名列、没有有效学生、超过 2MB、内容损坏
  var bad = [
    ['没选文件', null, /^error：请选择名单文件$/],
    ['txt 文件', { buf: Buffer.from('学号,姓名\n1,张\n'), type: 'text/plain', name: '名单.txt', field: 'file' }, /^error：只支持 \.xls、\.xlsx、\.csv 格式的名单文件$/],
    ['没有“学号”“姓名”列', csvFile('编号,名字\n1,张三\n', 'utf8', 'a.csv'), /^error：名单里没有找到“学号”和“姓名”两列$/],
    ['只有表头没有学生', csvFile('学号,姓名\nabc,\n', 'utf8', 'b.csv'), /^error：名单里没有找到有效的学生/],
    ['超过 2MB', { buf: Buffer.alloc(2 * 1024 * 1024 + 10, 65), type: 'text/csv', name: 'big.csv', field: 'file' }, /^error：名单文件不能超过 2MB$/],
    ['损坏的 xlsx', { buf: Buffer.from('504b0304' + 'ff'.repeat(60), 'hex'), type: 'application/octet-stream', name: 'broken.xlsx', field: 'file' }, /^error：(无法读取该文件|名单里没有找到)/]
  ];
  before = await studentCount();
  logs0 = await importLogs();
  for (var i = 0; i < bad.length; i++) {
    x = await importAs(ctx.admin, bad[i][1]);
    ctx.check('T-F17-07', bad[i][0] + '：跳回名单页（不是 500）', x.res.line, '302 /admin/students');
    ctx.check('T-F17-07', bad[i][0] + '：中文提示', x.flash, bad[i][2]);
  }
  ctx.check('T-F17-07', 'students 表人数不变', await studentCount(), before);
  ctx.check('T-F17-07', '不写操作记录', await importLogs(), logs0);

  // T-F17-08 只有管理员能查看和导入名单
  before = await studentCount();
  var file = csvFile('学号,姓名\n202599000099,越权\n', 'utf8', 'x.csv');
  r = await ctx.A.get('/admin/students');
  ctx.check('T-F17-08', '普通用户打开名单页：403', r.status, 403);
  r = await ctx.A.upload('/admin/students/import', {}, file);
  ctx.check('T-F17-08', '普通用户提交导入：403', r.status, 403);
  r = await ctx.guest.get('/admin/students');
  ctx.check('T-F17-08', '游客打开名单页：跳登录并带回跳地址', r.line, '302 /login?next=%2Fadmin%2Fstudents');
  r = await ctx.guest.upload('/admin/students/import', {}, file);
  ctx.check('T-F17-08', '游客提交导入：跳登录', r.line, /^302 \/login/);
  ctx.check('T-F17-08', 'students 表人数不变', await studentCount(), before);
  ctx.check('T-F17-08', '越权学号没有写入', await ctx.q("SELECT COUNT(*) FROM students WHERE student_no = '202599000099'"), '0');
}
