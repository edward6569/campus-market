// 在校学生名单（F3 学生认证、F17 名单管理）
var db = require('../config/db');
var validate = require('../utils/validate');

var LIST_LIMIT = 200;

function findByNoAndName(studentNo, realName, callback) {
  db.query(
    'SELECT student_no, real_name FROM students WHERE student_no = ? AND real_name = ?',
    [studentNo, realName],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      callback(null, rows[0] || null);
    }
  );
}

// F17：名单列表，带注册情况；按学号或姓名搜索，最多显示 LIST_LIMIT 条
function search(q, callback) {
  var sql = 'SELECT s.student_no, s.real_name, s.created_at, u.id AS user_id, u.username, u.status AS user_status ' +
    'FROM students s LEFT JOIN users u ON u.student_no = s.student_no';
  var params = [];
  if (q) {
    var like = validate.likeParam(q);
    sql += ' WHERE (s.student_no LIKE ? OR s.real_name LIKE ?)';
    params.push(like, like);
  }
  sql += ' ORDER BY s.created_at DESC, s.student_no LIMIT ' + LIST_LIMIT;
  db.query(sql, params, callback);
}

// 名单总人数、已注册人数
function stats(callback) {
  db.query(
    'SELECT COUNT(*) AS total, COUNT(u.id) AS registered FROM students s LEFT JOIN users u ON u.student_no = s.student_no',
    function (err, rows) {
      callback(err, rows && rows[0]);
    }
  );
}

// F17：批量写入名单，学号已存在时只更新姓名（不影响已注册的账号）。
// conn 为事务连接或普通连接；callback(err, 新增人数, 更新人数)
function upsertMany(conn, students, callback) {
  if (!students.length) {
    return callback(null, 0, 0);
  }
  conn.query('SELECT COUNT(*) AS n FROM students', function (err, before) {
    if (err) {
      return callback(err);
    }
    conn.query(
      'INSERT INTO students (student_no, real_name) VALUES ? ON DUPLICATE KEY UPDATE real_name = VALUES(real_name)',
      [students],
      function (err) {
        if (err) {
          return callback(err);
        }
        conn.query('SELECT COUNT(*) AS n FROM students', function (err, after) {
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

// 某个学号及其注册情况
function findWithUser(studentNo, callback) {
  db.query(
    'SELECT s.student_no, s.real_name, u.id AS user_id FROM students s LEFT JOIN users u ON u.student_no = s.student_no WHERE s.student_no = ?',
    [studentNo],
    function (err, rows) {
      callback(err, rows && rows[0] ? rows[0] : null);
    }
  );
}

// F17：只删除还没注册的学生（已注册的学号要保留，否则账号就没有对应的学生了）；callback(err, 删除行数)
function deleteUnregistered(conn, studentNo, callback) {
  conn.query(
    'DELETE FROM students WHERE student_no = ? AND NOT EXISTS (SELECT 1 FROM users WHERE users.student_no = ?)',
    [studentNo, studentNo],
    function (err, result) {
      callback(err, result ? result.affectedRows : 0);
    }
  );
}

module.exports = {
  LIST_LIMIT: LIST_LIMIT,
  findWithUser: findWithUser,
  deleteUnregistered: deleteUnregistered,
  findByNoAndName: findByNoAndName,
  search: search,
  stats: stats,
  upsertMany: upsertMany
};
