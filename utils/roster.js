// 在校学生名单解析（F3 学生认证、F17 名单导入）
// 支持教务系统导出的 .xls / .xlsx，以及 .csv（UTF-8 或 GBK）。
// 表格里要有“学号”“姓名”两列，表头可以不在第一行；标题行、备注行会被跳过。
var fs = require('fs');
var path = require('path');
var XLSX = require('xlsx');

// 整理后的真实名单（含姓名学号，已加入 .gitignore），initdb 重建数据库后据此导回
// 一份名单最多读取的行数、列数（一个学院的名单也远小于这个数）
var MAX_ROWS = 20000;
var MAX_COLS = 50;

var LOCAL_FILE = path.join(__dirname, '..', 'data', 'students.local.csv');

// CSV 可能是 UTF-8（带或不带 BOM），也可能是 Excel 默认的 GBK
function decodeText(buf) {
  var text = new TextDecoder('utf-8').decode(buf);
  if (text.indexOf('�') !== -1) {
    text = new TextDecoder('gbk').decode(buf);
  }
  return text.replace(/^﻿/, '');
}

// 简单的 CSV 解析：支持双引号包起来的字段（字段里可以有逗号、换行）
function parseCsv(text) {
  var rows = [];
  var row = [];
  var cell = '';
  var quoted = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// 单元格转文字：学号在 Excel 里常是数字单元格，按整数原样转成字符串
function cellText(v) {
  if (v === null || v === undefined) {
    return '';
  }
  if (typeof v === 'number') {
    return Number.isInteger(v) ? v.toFixed(0) : String(v);
  }
  return String(v);
}

// 文件内容 → 二维表（第一个工作表）。不支持的格式或读不出来时抛出带中文说明的错误
function toRows(buf, filename) {
  var ext = path.extname(filename || '').toLowerCase();
  if (ext === '.csv') {
    return parseCsv(decodeText(buf));
  }
  if (ext !== '.xls' && ext !== '.xlsx') {
    throw new Error('只支持 .xls、.xlsx、.csv 格式的名单文件');
  }
  var wb;
  try {
    wb = XLSX.read(buf, { type: 'buffer', dense: true, sheetRows: MAX_ROWS });
  } catch (e) {
    throw new Error('无法读取该文件，请确认是教务系统导出的 Excel 名单');
  }
  var sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) {
    throw new Error('文件里没有工作表');
  }
  // 表格范围（!ref）由文件自己声明，几 KB 的文件也能声明成上百万行、上万列，
  // 按声明范围展开会耗尽内存（审查 R-17），所以只读前 MAX_ROWS 行、MAX_COLS 列
  if (sheet['!ref']) {
    var range = XLSX.utils.decode_range(sheet['!ref']);
    range.e.r = Math.min(range.e.r, range.s.r + MAX_ROWS - 1);
    range.e.c = Math.min(range.e.c, range.s.c + MAX_COLS - 1);
    sheet['!ref'] = XLSX.utils.encode_range(range);
  }
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '', blankrows: false }).map(function (r) {
    return r.map(cellText);
  });
}

// 找到“学号”“姓名”所在的表头行，取其下方的学生；返回 { students: [[学号, 姓名]...], skipped: ['第 n 行'...] }
function extractStudents(rows) {
  var noCol = -1;
  var nameCol = -1;
  var start = -1;
  for (var i = 0; i < rows.length && start === -1; i++) {
    var cells = rows[i].map(function (c) { return String(c).trim(); });
    if (cells.indexOf('学号') !== -1 && cells.indexOf('姓名') !== -1) {
      noCol = cells.indexOf('学号');
      nameCol = cells.indexOf('姓名');
      start = i + 1;
    }
  }
  if (start === -1) {
    throw new Error('名单里没有找到“学号”和“姓名”两列');
  }
  var students = [];
  var skipped = [];
  var seen = {};
  rows.slice(start).forEach(function (r, k) {
    var no = String(r[noCol] || '').trim();
    var name = String(r[nameCol] || '').replace(/\s+/g, '');
    if (!no && !name) {
      return;
    }
    var line = '第 ' + (start + k + 1) + ' 行';
    if (!/^\d{1,20}$/.test(no) || !name || name.length > 20) {
      // 备注、签名等不是学生的行：学号不是数字
      skipped.push(line);
      return;
    }
    if (seen[no]) {
      skipped.push(line + '（学号重复）');
      return;
    }
    seen[no] = true;
    students.push([no, name]);
  });
  return { students: students, skipped: skipped };
}

function readLocal() {
  if (!fs.existsSync(LOCAL_FILE)) {
    return [];
  }
  return extractStudents(parseCsv(decodeText(fs.readFileSync(LOCAL_FILE)))).students;
}

// 合并保存到 data/students.local.csv
function saveLocal(students) {
  var all = {};
  readLocal().forEach(function (s) {
    all[s[0]] = s[1];
  });
  students.forEach(function (s) {
    all[s[0]] = s[1];
  });
  var lines = ['学号,姓名'];
  Object.keys(all).sort().forEach(function (no) {
    lines.push(no + ',' + all[no]);
  });
  fs.mkdirSync(path.dirname(LOCAL_FILE), { recursive: true });
  fs.writeFileSync(LOCAL_FILE, '﻿' + lines.join('\n') + '\n');
}

// 从 data/students.local.csv 中去掉某个学号（后台删除名单学生时调用）
function removeLocal(studentNo) {
  var list = readLocal();
  var rest = list.filter(function (s) { return s[0] !== studentNo; });
  if (rest.length === list.length) {
    return;
  }
  fs.unlinkSync(LOCAL_FILE);
  if (rest.length) {
    saveLocal(rest);
  }
}

module.exports = {
  LOCAL_FILE: LOCAL_FILE,
  removeLocal: removeLocal,
  toRows: toRows,
  extractStudents: extractStudents,
  readLocal: readLocal,
  saveLocal: saveLocal
};
