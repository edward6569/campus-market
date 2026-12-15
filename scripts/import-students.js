// 命令行导入在校学生名单（与管理后台“学生名单”页的导入相同）
// 用法：npm run import-students -- <名单文件 .xls/.xlsx/.csv>
// 导入结果写入 students 表（学号已存在时只更新姓名），并合并保存到 data/students.local.csv（不提交），
// npm run initdb 重建数据库后会自动重新导入。
require('dotenv').config({ quiet: true });

var fs = require('fs');
var path = require('path');
var mysql = require('mysql2');
var roster = require('../utils/roster');
var studentModel = require('../models/studentModel');

function connect() {
  return mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: true // 原因见 config/db.js
  });
}

// 写入数据库；callback(err, 新增数, 更新数)
function importToDb(students, callback) {
  var conn = connect();
  studentModel.upsertMany(conn, students, function (err, added, updated) {
    conn.end();
    callback(err, added, updated);
  });
}

module.exports = {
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
    result = roster.extractStudents(roster.toRows(fs.readFileSync(file), file));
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
    roster.saveLocal(result.students);
    console.log('名单共 ' + result.students.length + ' 人：新增 ' + added + ' 人，已存在（更新姓名）' + updated + ' 人');
    if (result.skipped.length) {
      console.log('跳过 ' + result.skipped.length + ' 行：' + result.skipped.join('、'));
    }
    console.log('已保存到 ' + path.relative(path.join(__dirname, '..'), roster.LOCAL_FILE) + '（不提交到 git），npm run initdb 后会自动重新导入');
  });
}
