// 生成陈氏 ER 图（draw.io 格式）：docs/er-diagram.drawio
// 用法：node scripts/gen-er-drawio.js
// 图形用 draw.io“实体关系”形状库里的形状：实体为矩形，属性为椭圆（主键加下划线），联系为菱形，连线上标 1、n、m。
// 脚本会读取 sql/schema.sql 核对外键：每个外键都必须画成某个联系，表结构改动后漏画会直接报错。
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var OUT = path.join(ROOT, 'docs', 'er-diagram.drawio');

// draw.io“实体关系”形状库中 Entity、Attribute、Key Attribute、Relationship 的样式（另加填充色）
var STYLE = {
  entity: 'whiteSpace=wrap;html=1;align=center;fillColor=#FFE58A;strokeColor=#B08A00;fontStyle=1;fontSize=15;',
  attribute: 'ellipse;whiteSpace=wrap;html=1;align=center;fillColor=#FFFFFF;strokeColor=#888888;fontSize=12;',
  keyAttribute: 'ellipse;whiteSpace=wrap;html=1;align=center;fontStyle=4;fillColor=#FFFFFF;strokeColor=#888888;fontSize=12;',
  relationship: 'shape=rhombus;perimeter=rhombusPerimeter;whiteSpace=wrap;html=1;align=center;fillColor=#DAE8FC;strokeColor=#6C8EBF;fontSize=13;',
  line: 'endArrow=none;html=1;rounded=0;strokeColor=#444444;fontSize=13;fontStyle=1;labelBackgroundColor=#FFFFFF;',
  attrLine: 'endArrow=none;html=1;rounded=0;strokeColor=#AAAAAA;'
};

// 实体：中心坐标、宽高、对应的表；属性：[名称, 中心 x, 中心 y, 是否主键]
var ENTITIES = {
  student: { label: '学生', table: 'students', x: 900, y: 200, w: 110, h: 46,
    attrs: [['学号', 780, 140, true], ['姓名', 1020, 140]] },
  user: { label: '用户', table: 'users', x: 900, y: 800, w: 140, h: 56,
    attrs: [['编号', 810, 630, true], ['状态', 745, 690], ['用户名', 710, 760], ['角色', 720, 870], ['手机号', 1040, 885]] },
  category: { label: '分类', table: 'categories', x: 2060, y: 800, w: 110, h: 46,
    attrs: [['编号', 2000, 700, true], ['名称', 2140, 700], ['排序', 2190, 800], ['是否启用', 2100, 900]] },
  item: { label: '商品', table: 'items', x: 1600, y: 800, w: 120, h: 50,
    attrs: [['编号', 1590, 680, true], ['标题', 1690, 680], ['价格', 1770, 740], ['成色', 1770, 860], ['状态', 1730, 920], ['浏览量', 1640, 930]] },
  message: { label: '留言', table: 'messages', x: 1250, y: 1100, w: 110, h: 46,
    attrs: [['编号', 1150, 1180, true], ['内容', 1250, 1200], ['时间', 1350, 1180]] },
  conversation: { label: '私信对话', table: 'conversations', x: 1250, y: 1400, w: 120, h: 46,
    attrs: [['编号', 1120, 1480, true], ['最后消息时间', 1390, 1480]] },
  privateMessage: { label: '私信消息', table: 'private_messages', x: 1250, y: 1750, w: 120, h: 46,
    attrs: [['编号', 1150, 1830, true], ['内容', 1250, 1850], ['时间', 1350, 1830]] },
  adminLog: { label: '操作记录', table: 'admin_logs', x: 400, y: 820, w: 120, h: 46,
    attrs: [['编号', 300, 740, true], ['操作类型', 230, 820], ['操作对象', 290, 900], ['原因', 420, 900]] },
  report: { label: '举报', table: 'reports', x: 1250, y: 400, w: 110, h: 46,
    attrs: [['编号', 1190, 310, true], ['原因', 1310, 310], ['处理状态', 1390, 380]] },
  reset: { label: '重置申请', table: 'password_resets', x: 400, y: 1100, w: 120, h: 46,
    attrs: [['编号', 280, 1030, true], ['状态', 240, 1110], ['过期时间', 280, 1190], ['输错次数', 410, 1190]] }
};

// 联系：菱形中心、两端实体及基数、对应的外键（表.列）、联系自身的属性
var RELATIONS = [
  { label: '认证', x: 900, y: 480, a: ['student', '1'], b: ['user', '1'], fks: ['users.student_no'] },
  { label: '处理', x: 1080, y: 400, a: ['user', '1'], b: ['report', 'n'], note: '管理员', fks: ['reports.handled_by'] },
  { label: '提交', x: 1080, y: 580, a: ['user', '1'], b: ['report', 'n'], fks: ['reports.reporter_id'] },
  { label: '涉及', x: 1430, y: 580, a: ['item', '1'], b: ['report', 'n'], fks: ['reports.item_id'] },
  { label: '发布', x: 1250, y: 730, a: ['user', '1'], b: ['item', 'n'], fks: ['items.user_id'] },
  { label: '想要', x: 1250, y: 870, a: ['user', 'm'], b: ['item', 'n'], fks: ['favorites.user_id', 'favorites.item_id'],
    attrs: [['想要时间', 1250, 950]] },
  { label: '包含', x: 1850, y: 800, a: ['category', '1'], b: ['item', 'n'], fks: ['items.category_id'] },
  { label: '发表', x: 1060, y: 1000, a: ['user', '1'], b: ['message', 'n'], fks: ['messages.user_id'] },
  { label: '收到', x: 1460, y: 1010, a: ['item', '1'], b: ['message', 'n'], fks: ['messages.item_id'] },
  { label: '发起', x: 1000, y: 1230, a: ['user', '1'], b: ['conversation', 'n'], note: '买家', fks: ['conversations.buyer_id'] },
  { label: '接收', x: 1060, y: 1140, a: ['user', '1'], b: ['conversation', 'n'], note: '卖家', fks: ['conversations.seller_id'] },
  { label: '咨询', x: 1520, y: 1280, a: ['item', '1'], b: ['conversation', 'n'], fks: ['conversations.item_id'] },
  { label: '组成', x: 1250, y: 1580, a: ['conversation', '1'], b: ['privateMessage', 'n'], fks: ['private_messages.conversation_id'] },
  { label: '发送', x: 860, y: 1650, a: ['user', '1'], b: ['privateMessage', 'n'], fks: ['private_messages.sender_id'] },
  { label: '记录', x: 620, y: 820, a: ['user', '1'], b: ['adminLog', 'n'], note: '管理员', fks: ['admin_logs.admin_id'] },
  { label: '申请', x: 640, y: 980, a: ['user', '1'], b: ['reset', 'n'], fks: ['password_resets.user_id'] },
  { label: '核实', x: 640, y: 1160, a: ['user', '1'], b: ['reset', 'n'], note: '管理员', fks: ['password_resets.handled_by'] }
];

var REL_W = 90;
var REL_H = 50;
var ATTR_W = 84;
var ATTR_H = 32;

function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 建库脚本中的全部表和外键
function readSchema() {
  var sql = fs.readFileSync(path.join(ROOT, 'sql', 'schema.sql'), 'utf8');
  var tables = [];
  var keys = [];
  var re = /CREATE TABLE (\w+) \(([\s\S]*?)\n\)[^;]*;/g;
  var m;
  while ((m = re.exec(sql))) {
    tables.push(m[1]);
    var fk = /FOREIGN KEY \((\w+)\)/g;
    var f;
    while ((f = fk.exec(m[2]))) {
      keys.push(m[1] + '.' + f[1]);
    }
  }
  return { tables: tables, keys: keys };
}

// 核对：每张表要么是实体，要么是多对多联系（favorites）；每个外键都画成了联系
function check() {
  var schema = readSchema();
  var drawn = [];
  RELATIONS.forEach(function (r) {
    drawn = drawn.concat(r.fks);
  });
  var missing = schema.keys.filter(function (k) { return drawn.indexOf(k) === -1; });
  var extra = drawn.filter(function (k) { return schema.keys.indexOf(k) === -1; });
  var covered = {};
  Object.keys(ENTITIES).forEach(function (k) { covered[ENTITIES[k].table] = true; });
  drawn.forEach(function (k) { covered[k.split('.')[0]] = covered[k.split('.')[0]] || 'relation'; });
  var noTable = schema.tables.filter(function (t) { return !covered[t]; });
  if (missing.length || extra.length || noTable.length) {
    throw new Error('ER 图与建库脚本不一致：漏画外键 [' + missing.join('、') + ']，多画外键 [' +
      extra.join('、') + ']，没有出现的表 [' + noTable.join('、') + ']');
  }
  return schema;
}

function vertex(cells, id, value, style, cx, cy, w, h) {
  cells.push('<mxCell id="' + id + '" value="' + esc(value) + '" style="' + style + '" vertex="1" parent="1">' +
    '<mxGeometry x="' + (cx - w / 2) + '" y="' + (cy - h / 2) + '" width="' + w + '" height="' + h + '" as="geometry"/></mxCell>');
}

function edge(cells, id, value, style, source, target, labelPos) {
  cells.push('<mxCell id="' + id + '" value="' + esc(value) + '" style="' + style + '" edge="1" parent="1" source="' +
    source + '" target="' + target + '"><mxGeometry' + (labelPos ? ' x="' + labelPos + '"' : '') +
    ' relative="1" as="geometry"><mxPoint as="offset"/></mxGeometry></mxCell>');
}

function build() {
  var cells = [];
  // 先画连线，形状盖在连线上面
  Object.keys(ENTITIES).forEach(function (key) {
    ENTITIES[key].attrs.forEach(function (a, i) {
      edge(cells, 'l_' + key + '_' + i, '', STYLE.attrLine, 'e_' + key, 'a_' + key + '_' + i);
    });
  });
  RELATIONS.forEach(function (r, i) {
    [r.a, r.b].forEach(function (end, j) {
      var text = end[1] + (j === 0 && r.note ? '（' + r.note + '）' : '');
      // 基数标在靠近实体的一端
      edge(cells, 'c_' + i + '_' + j, text, STYLE.line, 'e_' + end[0], 'r_' + i, '-0.5');
    });
    (r.attrs || []).forEach(function (a, k) {
      edge(cells, 'rl_' + i + '_' + k, '', STYLE.attrLine, 'r_' + i, 'ra_' + i + '_' + k);
    });
  });
  Object.keys(ENTITIES).forEach(function (key) {
    var e = ENTITIES[key];
    vertex(cells, 'e_' + key, e.label, STYLE.entity, e.x, e.y, e.w, e.h);
    e.attrs.forEach(function (a, i) {
      vertex(cells, 'a_' + key + '_' + i, a[0], a[3] ? STYLE.keyAttribute : STYLE.attribute, a[1], a[2], ATTR_W, ATTR_H);
    });
  });
  RELATIONS.forEach(function (r, i) {
    vertex(cells, 'r_' + i, r.label, STYLE.relationship, r.x, r.y, REL_W, REL_H);
    (r.attrs || []).forEach(function (a, k) {
      vertex(cells, 'ra_' + i + '_' + k, a[0], STYLE.attribute, a[1], a[2], ATTR_W, ATTR_H);
    });
  });
  vertex(cells, 'title', '校园闲置集市 ER 图', 'text;html=1;fontSize=24;fontStyle=1;align=left;verticalAlign=middle;', 410, 120, 420, 44);
  vertex(cells, 'legend',
    '矩形为实体，椭圆为属性（带下划线的是主键），菱形为联系；连线上的 1、n、m 是联系的基数。' +
    '“管理员”指角色为管理员的用户。各实体只画主要属性（如用户的昵称、头像未画），完整字段见第 3.3 节表结构。',
    'text;html=1;fontSize=13;align=left;verticalAlign=top;whiteSpace=wrap;fontColor=#555555;', 410, 190, 420, 70);
  return '<mxfile host="campus-market" type="device">\n' +
    '  <diagram id="er" name="ER 图">\n' +
    '    <mxGraphModel dx="1400" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0">\n' +
    '      <root>\n        <mxCell id="0"/>\n        <mxCell id="1" parent="0"/>\n        ' +
    cells.join('\n        ') +
    '\n      </root>\n    </mxGraphModel>\n  </diagram>\n</mxfile>\n';
}

var schema = check();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, build());
console.log('已生成 ' + path.relative(ROOT, OUT) + '：' + Object.keys(ENTITIES).length + ' 个实体、' + RELATIONS.length +
  ' 个联系，覆盖建库脚本的 ' + schema.tables.length + ' 张表、' + schema.keys.length + ' 个外键');
