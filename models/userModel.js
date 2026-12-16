// 用户（F3、F4、F10、F14、F16、F20、F21）
var db = require('../config/db');
var orderModel = require('./orderModel');
var validate = require('../utils/validate');

function first(callback) {
  return function (err, rows) {
    if (err) {
      return callback(err);
    }
    callback(null, rows[0] || null);
  };
}

function findById(id, callback) {
  db.query('SELECT * FROM users WHERE id = ?', [id], first(callback));
}

function findByUsername(username, callback) {
  db.query('SELECT * FROM users WHERE username = ?', [username], first(callback));
}

function findByStudentNo(studentNo, callback) {
  db.query('SELECT id FROM users WHERE student_no = ?', [studentNo], first(callback));
}

// F25：同一个手机号只能注册一个账号；exceptId 为修改资料时的本人
function findByPhone(phone, exceptId, callback) {
  db.query('SELECT id FROM users WHERE phone = ? AND id <> ?', [phone, exceptId || 0], first(callback));
}

// 昵称全站唯一（防止冒充他人）；exceptId 为修改资料时的本人。
// 比较跟随表的排序规则 utf8mb4_0900_ai_ci（不区分大小写、全角半角），与唯一索引的判断一致
function findByNickname(nickname, exceptId, callback) {
  db.query('SELECT id FROM users WHERE nickname = ? AND id <> ?', [nickname, exceptId || 0], first(callback));
}

function create(user, callback) {
  db.query(
    'INSERT INTO users (student_no, username, password_hash, nickname, phone) VALUES (?, ?, ?, ?, ?)',
    [user.studentNo, user.username, user.passwordHash, user.nickname, user.phone],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      callback(null, result.insertId);
    }
  );
}

// F21 修改密码
function updatePassword(id, hash, callback) {
  db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id], callback);
}

// F20 修改资料、F25 手机号：只改本人的昵称、头像和手机号
function updateProfile(id, nickname, avatarUrl, phone, callback) {
  db.query(
    'UPDATE users SET nickname = ?, avatar_url = ?, phone = ? WHERE id = ? AND role = 0',
    [nickname, avatarUrl, phone, id],
    function (err, result) {
      callback(err, result ? result.affectedRows : 0);
    }
  );
}

var ADMIN_SELECT =
  'SELECT u.id, u.student_no, s.real_name, u.username, u.nickname, u.phone, u.role, u.status, ' +
  'u.ban_reason, u.banned_at, u.created_at, ' +
  '(SELECT COUNT(*) FROM items i WHERE i.user_id = u.id) AS item_count ' +
  'FROM users u LEFT JOIN students s ON s.student_no = u.student_no ';

// F14：管理员查看用户列表，q 同时匹配学号、用户名、昵称；不列出管理员
function search(q, callback) {
  var sql = ADMIN_SELECT + 'WHERE u.role = 0';
  var params = [];
  if (q) {
    var like = validate.likeParam(q);
    sql += ' AND (u.student_no LIKE ? OR u.username LIKE ? OR u.nickname LIKE ?)';
    params.push(like, like, like);
  }
  sql += ' ORDER BY u.created_at DESC, u.id DESC';
  db.query(sql, params, callback);
}

function findDetailForAdmin(id, callback) {
  db.query(ADMIN_SELECT + 'WHERE u.id = ? AND u.role = 0', [id], first(callback));
}

// F16 封禁：只针对普通用户、且当前是正常状态；在事务连接 conn 上执行
function ban(conn, id, reason, callback) {
  conn.query(
    'UPDATE users SET status = 0, ban_reason = ?, banned_at = NOW() WHERE id = ? AND role = 0 AND status = 1',
    [reason, id],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      if (result.affectedRows === 0) {
        return callback(null, 0);
      }
      // 同时关闭他作为买家或卖家的待确认购买请求（F26）
      orderModel.closePendingByUser(conn, id, function (err) {
        callback(err, result.affectedRows);
      });
    }
  );
}

function unban(conn, id, callback) {
  conn.query(
    'UPDATE users SET status = 1, ban_reason = NULL, banned_at = NULL WHERE id = ? AND role = 0 AND status = 0',
    [id],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      callback(null, result.affectedRows);
    }
  );
}

module.exports = {
  updatePassword: updatePassword,
  updateProfile: updateProfile,
  findById: findById,
  findByUsername: findByUsername,
  findByStudentNo: findByStudentNo,
  findByPhone: findByPhone,
  findByNickname: findByNickname,
  create: create,
  search: search,
  findDetailForAdmin: findDetailForAdmin,
  ban: ban,
  unban: unban
};
