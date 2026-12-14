// npm run initdb：依次执行 sql/schema.sql 和 sql/seed.sql，重建数据库并写入演示数据；
// 同时清空 public/uploads/ 中上传的图片（它们只属于被重建掉的商品）
require('dotenv').config({ quiet: true });

var fs = require('fs');
var path = require('path');
var mysql = require('mysql2');

var files = ['schema.sql', 'seed.sql'];

var conn = mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  charset: 'utf8mb4',
  multipleStatements: true
});

function clearUploads() {
  var dir = path.join(__dirname, '..', 'public', 'uploads');
  if (!fs.existsSync(dir)) {
    return;
  }
  fs.readdirSync(dir).forEach(function (name) {
    if (name !== '.gitkeep') {
      fs.unlinkSync(path.join(dir, name));
    }
  });
}

// 用 npm run import-students 导入过的真实名单（data/students.local.csv，不提交）在重建后自动导回
function importLocalRoster(done) {
  var roster = require('./import-students');
  if (!fs.existsSync(roster.LOCAL_FILE)) {
    return done();
  }
  var students = roster.extractStudents(roster.parseCsv(roster.readCsv(roster.LOCAL_FILE))).students;
  roster.importToDb(students, function (err, added) {
    if (err) {
      console.error('导入本地名单失败：' + err.message);
      process.exitCode = 1;
      return;
    }
    console.log('已导入本地学生名单 data/students.local.csv：' + added + ' 人');
    done();
  });
}

function runNext(index) {
  if (index >= files.length) {
    clearUploads();
    conn.end();
    return importLocalRoster(function () {
      console.log('数据库初始化完成：campus_market（已清空上传的图片）');
    });
  }
  var file = path.join(__dirname, '..', 'sql', files[index]);
  var sql = fs.readFileSync(file, 'utf8');
  conn.query(sql, function (err) {
    if (err) {
      console.error('执行 ' + files[index] + ' 失败：' + err.message);
      conn.end();
      process.exitCode = 1;
      return;
    }
    console.log('已执行 ' + files[index]);
    runNext(index + 1);
  });
}

conn.connect(function (err) {
  if (err) {
    console.error('无法连接 MySQL，请检查 .env 中的 DB_HOST、DB_USER、DB_PASSWORD：' + err.message);
    process.exitCode = 1;
    return;
  }
  runNext(0);
});
