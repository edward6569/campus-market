// 根据 tests/case-meta.json（用例说明）和 tests/results/latest.json（最近一次执行结果）
// 生成 M4-测试用例表.md。用法：npm run test:cases 之后执行 node scripts/gen-m4-doc.js
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'case-meta.json'), 'utf8'));
var result = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'results', 'latest.json'), 'utf8'));

// 首轮执行未通过、修复后复测通过的用例（见 M4-测试执行记录.md 第 3 节）
var FIRST_ROUND_FAILED = {
  'T-F7-12': 'BUG-01',
  'T-F10-06': 'BUG-02',
  'T-NF7-05': 'BUG-03'
};

var GROUP_TITLES = {
  F: '功能用例',
  NF: '非功能用例',
  R: '代码审查回归用例'
};

function cell(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');
}

function prefixOf(id) {
  return id.split('-')[1];
}

var lines = [];
var total = meta.length;
var passed = 0;
var checkCount = 0;
var missing = [];

meta.forEach(function (c) {
  var r = result.cases[c.id];
  if (!r) {
    missing.push(c.id);
    return;
  }
  checkCount += r.checks.length;
  if (r.checks.every(function (k) { return k.ok; })) {
    passed++;
  }
});

lines.push('# 校园闲置集市 M4 测试用例表');
lines.push('');
lines.push('> 本文件由 `node scripts/gen-m4-doc.js` 根据 `tests/case-meta.json` 和最近一次执行结果 `tests/results/latest.json` 生成，请不要手工修改表格；执行过程、缺陷与闭环见 [M4-测试执行记录.md](M4-测试执行记录.md)。');
lines.push('');
lines.push('| 项目 | 内容 |');
lines.push('|---|---|');
lines.push('| 用例总数 | ' + total + ' 条（全部自动化执行，对应脚本在 `tests/cases/`） |');
lines.push('| 最近一次执行 | 通过 ' + passed + ' 条，未通过 ' + (total - passed - missing.length) + ' 条，未执行 ' + missing.length + ' 条；检查点 ' + checkCount + ' 个 |');
lines.push('| 编号规则 | `T-功能号-序号`：功能用 T-F5-01，非功能用 T-NF4-01，代码审查回归用 T-R01-01（对应 M3 审查记录 R-01） |');
lines.push('| 执行方式 | `npm start` 后执行 `npm run test:cases`；每组执行前自动把数据库重置为演示数据 |');
lines.push('');

// 统计表
lines.push('## 1. 用例统计');
lines.push('');
lines.push('| 编号前缀 | 对应功能 | 正常用例 | 异常用例 | 合计 |');
lines.push('|---|---|---|---|---|');
var stat = {};
var statOrder = [];
meta.forEach(function (c) {
  var p = prefixOf(c.id);
  if (!stat[p]) {
    stat[p] = { feature: c.feature, n: 0, e: 0 };
    statOrder.push(p);
  }
  stat[p][c.type === '正常' ? 'n' : 'e']++;
});
statOrder.forEach(function (p) {
  var s = stat[p];
  lines.push('| T-' + p + ' | ' + cell(s.feature.replace(/^(F|NF)\d+\s*/, '').trim() || s.feature) + ' | ' + s.n + ' | ' + s.e + ' | ' + (s.n + s.e) + ' |');
});
lines.push('');

// 用例表：按前缀分节
lines.push('## 2. 测试用例');
lines.push('');
lines.push('“实际结果”列来自最近一次执行：每条用例包含若干检查点（页面状态码、跳转地址、页面文字、数据库字段），全部与预期一致才记为通过。各检查点的实际值见 `tests/results/latest.json`。');
lines.push('');

var currentKind = '';
var currentPrefix = '';
meta.forEach(function (c) {
  var p = prefixOf(c.id);
  var kind = /^NF/.test(p) ? 'NF' : (/^F/.test(p) ? 'F' : 'R');
  if (kind !== currentKind) {
    currentKind = kind;
    lines.push('### ' + GROUP_TITLES[kind]);
    lines.push('');
  }
  if (p !== currentPrefix) {
    currentPrefix = p;
    lines.push('#### T-' + p + ' ' + cell(stat[p].feature));
    lines.push('');
    lines.push('| 用例编号 | 类型 | 用例名称 | 路由 / 页面 | 前置条件 | 操作步骤 | 预期结果 | 实际结果 | 结论 | 来源 |');
    lines.push('|---|---|---|---|---|---|---|---|---|---|');
  }
  var r = result.cases[c.id];
  var actual;
  var verdict;
  if (!r) {
    actual = '未执行';
    verdict = '未执行';
  } else {
    var bad = r.checks.filter(function (k) { return !k.ok; });
    if (bad.length) {
      actual = bad.map(function (k) { return k.step + '：实际 ' + k.actual; }).join('；');
      verdict = '不通过';
    } else {
      actual = '与预期一致（' + r.checks.length + ' 个检查点全部通过）';
      verdict = '通过';
    }
    if (FIRST_ROUND_FAILED[c.id]) {
      actual = '首轮不通过（' + FIRST_ROUND_FAILED[c.id] + '），修复后复测：' + actual;
    }
  }
  var steps = c.steps.map(function (s, i) { return (i + 1) + '. ' + s; }).join('\n');
  lines.push('| ' + [c.id, c.type, cell(c.title), cell(c.route), cell(c.precondition), cell(steps), cell(c.expected), cell(actual), verdict, cell(c.source)].join(' | ') + ' |');
  var next = meta[meta.indexOf(c) + 1];
  if (!next || prefixOf(next.id) !== p) {
    lines.push('');
  }
});

fs.writeFileSync(path.join(ROOT, 'M4-测试用例表.md'), lines.join('\n'));
console.log('已生成 M4-测试用例表.md：用例 ' + total + ' 条，通过 ' + passed + ' 条' + (missing.length ? '，未执行 ' + missing.join(', ') : ''));
