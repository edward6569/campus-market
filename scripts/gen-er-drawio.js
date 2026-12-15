// 由 sql/schema.sql 生成 draw.io 格式的 ER 图：docs/er-diagram.drawio
// 用法：node scripts/gen-er-drawio.js
// 表结构改动后重新执行，保证 ER 图与建库脚本一致；生成的文件可以直接用 draw.io 打开、调整和导出
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var OUT = path.join(ROOT, 'docs', 'er-diagram.drawio');

var TITLES = {
  students: '在校学生名单',
  users: '用户',
  categories: '分类',
  items: '商品',
  messages: '公开留言',
  favorites: '想要',
  conversations: '私信对话',
  private_messages: '私信消息',
  admin_logs: '管理员操作记录',
  reports: '举报',
  password_resets: '忘记密码申请'
};

// 各表在画布上的位置（左上角）
var LAYOUT = {
  // 左列：只引用 users 的表
  students: [40, 80],
  admin_logs: [40, 300],
  password_resets: [40, 540],
  // 中间两列：users 与 items 相邻，同时引用两者的表排在它们下方，连线都走两列之间的空白
  users: [400, 80],
  reports: [400, 420],
  messages: [400, 800],
  items: [840, 80],
  favorites: [840, 440],
  conversations: [840, 580],
  private_messages: [840, 850],
  // 右列：分类
  categories: [1240, 80]
};

var WIDTH = 270;
var HEADER = 30;
var ROW = 22;

function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ---------- 解析建库脚本 ----------
function parseSchema(sql) {
  var tables = [];
  var re = /CREATE TABLE (\w+) \(([\s\S]*?)\n\)[^;]*;/g;
  var m;
  while ((m = re.exec(sql))) {
    var table = { name: m[1], columns: [], pk: [], unique: {}, composite: [], fks: [] };
    m[2].split('\n').forEach(function (line) {
      var t = line.trim();
      var col = t.match(/^([a-z_]+)\s+([A-Z]+(?:\([0-9,]+\))?(?: UNSIGNED)?)\s+(NOT NULL|NULL)/);
      var pk = t.match(/^PRIMARY KEY \(([^)]+)\)/);
      var uk = t.match(/^UNIQUE KEY \w+ \(([^)]+)\)/);
      var fk = t.match(/FOREIGN KEY \((\w+)\) REFERENCES (\w+) \((\w+)\)/);
      if (col) {
        table.columns.push({ name: col[1], type: col[2], nullable: col[3] === 'NULL' });
      } else if (pk) {
        table.pk = pk[1].split(',').map(function (s) { return s.trim(); });
      } else if (uk) {
        var cols = uk[1].split(',').map(function (s) { return s.trim(); });
        // 单列唯一标 UK；多列联合唯一写在表头下方
        if (cols.length === 1) {
          table.unique[cols[0]] = true;
        } else {
          table.composite.push(cols);
        }
      }
      if (fk) {
        table.fks.push({ column: fk[1], refTable: fk[2], refColumn: fk[3] });
      }
    });
    tables.push(table);
  }
  return tables;
}

// ---------- 生成 draw.io XML ----------
function build(tables) {
  var cells = [];
  var rowId = {};
  var byName = {};
  tables.forEach(function (t) {
    byName[t.name] = t;
  });

  cells.push('<mxCell id="title" value="校园闲置集市 ER 图（由 sql/schema.sql 生成：' + tables.length + ' 张表）" ' +
    'style="text;html=0;fontSize=20;fontStyle=1;align=left;verticalAlign=middle;" vertex="1" parent="1">' +
    '<mxGeometry x="40" y="20" width="900" height="36" as="geometry"/></mxCell>');

  tables.forEach(function (t) {
    var pos = LAYOUT[t.name];
    if (!pos) {
      throw new Error('LAYOUT 中没有表 ' + t.name);
    }
    var fkCols = {};
    t.fks.forEach(function (f) {
      fkCols[f.column] = true;
    });
    var tid = 't_' + t.name;
    var notes = t.composite.map(function (cols) { return '联合唯一（' + cols.join(', ') + '）'; });
    var height = HEADER + ROW * (t.columns.length + notes.length);
    cells.push('<mxCell id="' + tid + '" value="' + esc(t.name + '  ' + (TITLES[t.name] || '')) + '" ' +
      'style="swimlane;fontStyle=1;childLayout=stackLayout;horizontal=1;startSize=' + HEADER + ';horizontalStack=0;' +
      'resizeParent=1;resizeParentMax=0;resizeLast=0;collapsible=0;marginBottom=0;html=0;' +
      'fillColor=#FFE58A;strokeColor=#B08A00;swimlaneFillColor=#FFFFFF;fontSize=13;rounded=1;arcSize=4;" vertex="1" parent="1">' +
      '<mxGeometry x="' + pos[0] + '" y="' + pos[1] + '" width="' + WIDTH + '" height="' + height + '" as="geometry"/></mxCell>');
    t.columns.forEach(function (c, i) {
      var keys = [];
      if (t.pk.indexOf(c.name) !== -1) {
        keys.push('PK');
      }
      if (fkCols[c.name]) {
        keys.push('FK');
      }
      if (t.unique[c.name] && t.pk.indexOf(c.name) === -1) {
        keys.push('UK');
      }
      var label = (keys.join(',') + '      ').slice(0, 6) + c.name + ' : ' + c.type + (c.nullable ? '（可空）' : '');
      var id = tid + '_' + c.name;
      rowId[t.name + '.' + c.name] = id;
      var bold = t.pk.indexOf(c.name) !== -1 ? 'fontStyle=1;' : '';
      cells.push('<mxCell id="' + id + '" value="' + esc(label) + '" ' +
        'style="text;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;spacingLeft=8;spacingRight=4;overflow=hidden;' +
        'rotatable=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;html=0;fontFamily=Consolas;fontSize=12;' + bold + '" ' +
        'vertex="1" parent="' + tid + '"><mxGeometry y="' + (HEADER + ROW * i) + '" width="' + WIDTH + '" height="' + ROW + '" as="geometry"/></mxCell>');
    });
    notes.forEach(function (note, j) {
      cells.push('<mxCell id="' + tid + '_uk' + j + '" value="' + esc(note) + '" ' +
        'style="text;strokeColor=none;fillColor=#FFF7D6;align=left;verticalAlign=middle;spacingLeft=8;html=0;fontSize=11;fontColor=#7A5C00;" ' +
        'vertex="1" parent="' + tid + '"><mxGeometry y="' + (HEADER + ROW * (t.columns.length + j)) + '" width="' + WIDTH + '" height="' + ROW + '" as="geometry"/></mxCell>');
    });
  });

  // 外键：多的一端（外键所在表）画“多”，被引用的一端画“一”；外键可空时为“零或一”
  var n = 0;
  tables.forEach(function (t) {
    t.fks.forEach(function (f) {
      var col = t.columns.filter(function (c) { return c.name === f.column; })[0];
      var src = rowId[t.name + '.' + f.column];
      var dst = rowId[f.refTable + '.' + f.refColumn];
      if (!src || !dst || !byName[f.refTable]) {
        throw new Error('外键找不到端点：' + t.name + '.' + f.column);
      }
      n++;
      cells.push('<mxCell id="fk' + n + '" value="" ' +
        'style="edgeStyle=entityRelationEdgeStyle;fontSize=12;html=0;endArrow=' + (col.nullable ? 'ERzeroToOne' : 'ERmandOne') +
        ';startArrow=ERmany;endFill=0;startFill=0;strokeColor=#555555;rounded=0;" edge="1" parent="1" source="' + src + '" target="' + dst + '">' +
        '<mxGeometry relative="1" as="geometry"/></mxCell>');
    });
  });

  var legend = '图例：PK 主键，FK 外键，UK 单列唯一，表底部的浅黄行为多列联合唯一；连线一端的三叉表示“多”，单竖线表示“一”，圆圈加竖线表示“零或一”（外键可空）。共 ' + n + ' 个外键。';
  cells.push('<mxCell id="legend" value="' + esc(legend) + '" style="text;html=0;fontSize=12;align=left;verticalAlign=middle;fontColor=#555555;" vertex="1" parent="1">' +
    '<mxGeometry x="40" y="50" width="1200" height="24" as="geometry"/></mxCell>');

  var xml = '<mxfile host="campus-market" type="device">\n' +
    '  <diagram id="er" name="ER 图">\n' +
    '    <mxGraphModel dx="1400" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0">\n' +
    '      <root>\n        <mxCell id="0"/>\n        <mxCell id="1" parent="0"/>\n        ' +
    cells.join('\n        ') +
    '\n      </root>\n    </mxGraphModel>\n  </diagram>\n</mxfile>\n';
  return { xml: xml, fkCount: n };
}

var tables = parseSchema(fs.readFileSync(path.join(ROOT, 'sql', 'schema.sql'), 'utf8'));
var out = build(tables);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, out.xml);
console.log('已生成 ' + path.relative(ROOT, OUT) + '：' + tables.length + ' 张表、' + out.fkCount + ' 个外键');
