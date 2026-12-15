// 忘记密码（F24）：用户提交申请 → 管理员核实后发放一次性重置码 → 用户凭码设置新密码
var db = require('../config/db');

var CODE_MINUTES = 30;   // 重置码有效时间
var MAX_ATTEMPTS = 5;    // 重置码输错这么多次后作废
var LIST_LIMIT = 200;

// 状态：0 待核实，1 已发码，2 已驳回，3 已使用，4 已作废（输错次数过多或被新码替换）
var STATUS = { PENDING: 0, ISSUED: 1, REJECTED: 2, USED: 3, VOID: 4 };

// 用户名、学号、真实姓名三项都对上的普通用户；对不上返回 null
function findMatchingUser(username, studentNo, realName, callback) {
  db.query(
    'SELECT u.id, u.status FROM users u JOIN students s ON s.student_no = u.student_no ' +
    'WHERE u.username = ? AND u.student_no = ? AND s.real_name = ? AND u.role = 0',
    [username, studentNo, realName],
    function (err, rows) {
      callback(err, rows && rows[0] ? rows[0] : null);
    }
  );
}

// 同一个用户同时只保留一条待核实的申请；callback(err, 是否新增)
function createIfNone(userId, note, callback) {
  db.query(
    'INSERT INTO password_resets (user_id, note) SELECT ?, ? FROM DUAL ' +
    'WHERE NOT EXISTS (SELECT 1 FROM password_resets WHERE user_id = ? AND status = 0)',
    [userId, note || null, userId],
    function (err, result) {
      callback(err, result ? result.affectedRows === 1 : false);
    }
  );
}

function findById(id, callback) {
  db.query(
    'SELECT r.*, u.username, u.nickname FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.id = ?',
    [id],
    function (err, rows) {
      callback(err, rows && rows[0] ? rows[0] : null);
    }
  );
}

function countPending(callback) {
  db.query('SELECT COUNT(*) AS n FROM password_resets WHERE status = 0', function (err, rows) {
    callback(err, rows ? rows[0].n : 0);
  });
}

// 后台列表：pending 为真时列出待核实的（最早的在前），否则列出处理过的（最新处理的在前）
function list(pending, callback) {
  db.query(
    'SELECT r.id, r.user_id, r.note, r.status, r.attempts, r.handle_note, r.created_at, r.handled_at, r.used_at, ' +
    'r.expires_at, (r.expires_at > NOW()) AS code_valid, ' +
    'u.username, u.nickname, u.student_no, u.status AS user_status, s.real_name, a.username AS handler_name ' +
    'FROM password_resets r ' +
    'JOIN users u ON u.id = r.user_id ' +
    'LEFT JOIN students s ON s.student_no = u.student_no ' +
    'LEFT JOIN users a ON a.id = r.handled_by ' +
    (pending ? 'WHERE r.status = 0 ORDER BY r.created_at, r.id' : 'WHERE r.status <> 0 ORDER BY r.handled_at DESC, r.id DESC') +
    ' LIMIT ?',
    [LIST_LIMIT],
    callback
  );
}

// 发放（或重新生成）重置码：只保存散列；同一用户其他未用的码一起作废。在事务连接 conn 上执行
function issue(conn, id, userId, adminId, codeHash, callback) {
  conn.query(
    'UPDATE password_resets SET status = 1, code_hash = ?, expires_at = NOW() + INTERVAL ' + CODE_MINUTES + ' MINUTE, ' +
    'attempts = 0, handled_by = ?, handled_at = NOW(), handle_note = NULL WHERE id = ? AND status IN (0, 1)',
    [codeHash, adminId, id],
    function (err, result) {
      if (err || result.affectedRows === 0) {
        return callback(err, 0);
      }
      conn.query(
        'UPDATE password_resets SET status = 4, code_hash = NULL WHERE user_id = ? AND id <> ? AND status IN (0, 1)',
        [userId, id],
        function (err) {
          callback(err, 1);
        }
      );
    }
  );
}

// 驳回待核实的申请，或作废已发出的码
function reject(conn, id, adminId, note, callback) {
  conn.query(
    'UPDATE password_resets SET status = 2, code_hash = NULL, handled_by = ?, handled_at = NOW(), handle_note = ? ' +
    'WHERE id = ? AND status IN (0, 1)',
    [adminId, note, id],
    function (err, result) {
      callback(err, result ? result.affectedRows : 0);
    }
  );
}

// 用户名对应的、最新一条已发码的申请（带是否过期、账号状态）
function findIssuedByUsername(username, callback) {
  db.query(
    'SELECT r.id, r.user_id, r.code_hash, r.attempts, (r.expires_at > NOW()) AS code_valid, u.status AS user_status ' +
    'FROM password_resets r JOIN users u ON u.id = r.user_id ' +
    'WHERE u.username = ? AND u.role = 0 AND r.status = 1 ORDER BY r.id DESC LIMIT 1',
    [username],
    function (err, rows) {
      callback(err, rows && rows[0] ? rows[0] : null);
    }
  );
}

// 输错一次；达到 MAX_ATTEMPTS 次时作废（SET 从左到右执行，第二项用的是加 1 之后的 attempts）
function addAttempt(id, callback) {
  db.query(
    'UPDATE password_resets SET attempts = attempts + 1, status = IF(attempts >= ?, 4, status), ' +
    'code_hash = IF(attempts >= ?, NULL, code_hash) WHERE id = ? AND status = 1',
    [MAX_ATTEMPTS, MAX_ATTEMPTS, id],
    callback
  );
}

// 用码设置新密码：码必须仍是“已发码”且未过期，标记为已使用后再改密码，两步在同一个事务里
function complete(id, userId, passwordHash, callback) {
  db.withTransaction(function (conn, done) {
    conn.query(
      'UPDATE password_resets SET status = 3, code_hash = NULL, used_at = NOW() WHERE id = ? AND status = 1 AND expires_at > NOW()',
      [id],
      function (err, result) {
        if (err || result.affectedRows === 0) {
          return done(err, 0);
        }
        conn.query('UPDATE users SET password_hash = ? WHERE id = ? AND role = 0', [passwordHash, userId], function (err) {
          done(err, 1);
        });
      }
    );
  }, callback);
}

module.exports = {
  CODE_MINUTES: CODE_MINUTES,
  MAX_ATTEMPTS: MAX_ATTEMPTS,
  LIST_LIMIT: LIST_LIMIT,
  STATUS: STATUS,
  findMatchingUser: findMatchingUser,
  createIfNone: createIfNone,
  findById: findById,
  countPending: countPending,
  list: list,
  issue: issue,
  reject: reject,
  findIssuedByUsername: findIssuedByUsername,
  addAttempt: addAttempt,
  complete: complete
};
