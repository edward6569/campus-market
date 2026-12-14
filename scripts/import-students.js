// 导入在校学生名单（F3 学生认证）
// 用法：npm run import-students -- <名单文件>
//   名单文件：教务系统导出的 .xls / .xlsx（需要本机装有 Excel，自动转换），或另存为的 .csv（UTF-8 或 GBK 均可）。
//   表格里要有“学号”“姓名”两列，表头可以不在第一行，标题行、备注行会被跳过。
// 导入结果：
//   1. 写入 students 表：学号已存在时更新姓名，不影响已注册的账号；
//   2. 整理后的名单保存到 data/students.local.csv（含真实姓名，已加入 .gitignore，不提交）。
//      npm run initdb 重建数据库后会自动重新导入这份名单。
require('dotenv').config({ quiet: true });

var fs = require('fs');
var os = require('os');
var path = require('path');
var childProcess = require('child_process');
var mysql = require('mysql2');

var ROOT = path.join(__dirname, '..');
var LOCAL_FILE = path.join(ROOT, 'data', 'students.local.csv');

// .xls / .xlsx：用 Excel 另存为 UTF-8 CSV（仅 Windows 且装有 Excel）
function excelToCsv(file) {
  var out = path.join(os.tmpdir(), 'students-' + process.pid + '.csv');
  var ps = [
    '$xl = New-Object -ComObject Excel.Application',
    '$xl.DisplayAlerts = $false',
    '$wb = $xl.Workbooks.Open($env:SRC, 0, $true)',
    '$wb.Worksheets.Item(1).SaveAs($env:DST, 62)',
    '$wb.Close($false)',
    '$xl.Quit()'
  ].join('; ');
  var res = childProcess.spawnSync('powershell', ['-NoProfile', '-Command', ps], {
    env: Object.assign({}, process.env, { SRC: path.resolve(file), DST: out }),
    encoding: 'utf8'
  });
  if (res.status !== 0 || !fs.existsSync(out)) {
    throw new Error('无法用 Excel 打开该文件。请在 Excel 中把名单“另存为 CSV UTF-8”后再导入。' + (res.stderr ? '\n' + res.stderr.trim() : ''));
  }
  var text = fs.readFileSync(out, 'utf8');
  fs.unlinkSync(out);
  return text;
}

// CSV 可能是 UTF-8（带或不带 BOM），也可能是 Excel 默认的 GBK
function readCsv(file) {
  var buf = fs.readFileSync(file);
  var text = new TextDecoder('utf-8').decode(buf);
  if (text.indexOf('�') !== -1) {
    text = new TextDecoder('gbk').decode(buf);
  }
  return text;
}

// 简单的 CSV 解析：支持双引号包起来的字段（字段里可以有逗号、换行）
function parseCsv(text) {
  var rows = [];
  var row = [];
  var cell = '';
  var quoted = false;
  text = text.replace(/^﻿/, '');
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

// 找到“学号”“姓名”所在的表头行，取其下方学号为数字的行
function extractStudents(rows) {
  var noCol = -1;
  var nameCol = -1;
  var start = -1;
  for (var i = 0; i < rows.length && start === -1; i++) {
    var cells = rows[i].map(function (c) { return c.trim(); });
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
    var no = (r[noCol] || '').trim();
    var name = (r[nameCol] || '').replace(/\s+/g, '');
    if (!no && !name) {
      return;
    }
    var line = start + k + 1;
    if (!/^\d{1,20}$/.test(no) || !name || name.length > 20) {
      skipped.push('第 ' + line + ' 行');
      return;
    }
    if (seen[no]) {
      skipped.push('第 ' + line + ' 行（学号重复）');
      return;
    }
    seen[no] = true;
    students.push([no, name]);
  });
  return { students: students, skipped: skipped };
}

function loadFile(file) {
  if (/\.xlsx?$/i.test(file)) {
    return parseCsv(excelToCsv(file));
  }
  return parseCsv(readCsv(file));
}

// 写入数据库；callback(err, 新增数, 更新数)
function importToDb(students, callback) {
  if (!students.length) {
    return callback(null, 0, 0);
  }
  var conn = mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4'
  });
  conn.query('SELECT COUNT(*) AS n FROM students', function (err, before) {
    if (err) {
      conn.end();
      return callback(err);
    }
    conn.query(
      'INSERT INTO students (student_no, real_name) VALUES ? ON DUPLICATE KEY UPDATE real_name = VALUES(real_name)',
      [students],
      function (err) {
        if (err) {
          conn.end();
          return callback(err);
        }
        conn.query('SELECT COUNT(*) AS n FROM students', function (err, after) {
          conn.end();
          if (err) {
            return callback(err);
          }
          var added = after[0].n - before[0].n;
          callback(null, added, students.length - added);
        });
      }
    );
  });
}

function saveLocal(students) {
  var existing = {};
  if (fs.existsSync(LOCAL_FILE)) {
    extractStudents(parseCsv(readCsv(LOCAL_FILE))).students.forEach(function (s) {
      existing[s[0]] = s[1];
    });
  }
  students.forEach(function (s) {
    existing[s[0]] = s[1];
  });
  var lines = ['学号,姓名'];
  Object.keys(existing).sort().forEach(function (no) {
    lines.push(no + ',' + existing[no]);
  });
  fs.mkdirSync(path.dirname(LOCAL_FILE), { recursive: true });
  fs.writeFileSync(LOCAL_FILE, '﻿' + lines.join('\n') + '\n');
}

module.exports = {
  LOCAL_FILE: LOCAL_FILE,
  parseCsv: parseCsv,
  readCsv: readCsv,
  extractStudents: extractStudents,
  importToDb: importToDb
};

if (require.main === module) {
  var file = process.argv[2];
  if (!file) {
    console.error('用法：npm run import-students -- <名单文件 .xls/.xlsx/.csv>');
    process.exit(1);
  }
  var result;
  try {
    result = extractStudents(loadFile(file));
  } catch (e) {
    console.error('读取名单失败：' + e.message);
    process.exit(1);
  }
  importToDb(result.students, function (err, added, updated) {
    if (err) {
      console.error('写入数据库失败：' + err.message);
      process.exitCode = 1;
      return;
    }
    saveLocal(result.students);
    console.log('名单共 ' + result.students.length + ' 人：新增 ' + added + ' 人，已存在（更新姓名）' + updated + ' 人');
    if (result.skipped.length) {
      console.log('跳过 ' + result.skipped.length + ' 行（学号不是数字或姓名为空）：' + result.skipped.join('、'));
    }
    console.log('已保存到 ' + path.relative(ROOT, LOCAL_FILE) + '（不提交到 git），npm run initdb 后会自动重新导入');
  });
}
