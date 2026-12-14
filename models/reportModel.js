// 举报（F22）：用户举报商品或留言，管理员处理或驳回
var db = require('../config/db');

var LIST_LIMIT = 200;

// 同一个人对同一个对象只能举报一次（reports 表的唯一键）；callback(err, 是否新增)
function create(report, callback) {
  db.query(
    'INSERT INTO reports (reporter_id, target_type, target_id, item_id, target_text, reason, detail) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [report.reporterId, report.targetType, report.targetId, report.itemId, report.targetText, report.reason, report.detail || null],
    function (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        return callback(null, false);
      }
      callback(err, !err);
    }
  );
}

function findById(id, callback) {
  db.query('SELECT * FROM reports WHERE id = ?', [id], function (err, rows) {
    callback(err, rows && rows[0] ? rows[0] : null);
  });
}

function countPending(callback) {
  db.query('SELECT COUNT(*) AS n FROM reports WHERE status = 0', function (err, rows) {
    callback(err, rows ? rows[0].n : 0);
  });
}

// 各状态的数量：{ 0: 待处理, 1: 已处理, 2: 已驳回 }
function stats(callback) {
  db.query('SELECT status, COUNT(*) AS n FROM reports GROUP BY status', function (err, rows) {
    var result = { 0: 0, 1: 0, 2: 0 };
    (rows || []).forEach(function (r) {
      result[r.status] = r.n;
    });
    callback(err, result);
  });
}

// 后台列表：待处理的最早的在前（先来先处理），其余最新处理的在前
function list(status, callback) {
  db.query(
    'SELECT r.*, u.nickname AS reporter_name, i.title AS item_title, i.status AS item_status, ' +
    'm.id AS message_id, a.username AS handler_name ' +
    'FROM reports r ' +
    'JOIN users u ON u.id = r.reporter_id ' +
    'LEFT JOIN items i ON i.id = r.item_id ' +
    "LEFT JOIN messages m ON r.target_type = 'message' AND m.id = r.target_id " +
    'LEFT JOIN users a ON a.id = r.handled_by ' +
    'WHERE r.status = ? ' +
    (status === 0 ? 'ORDER BY r.created_at, r.id' : 'ORDER BY r.handled_at DESC, r.id DESC') +
    ' LIMIT ?',
    [status, LIST_LIMIT],
    callback
  );
}

// 处理完某个对象后，把针对它的所有待处理举报一起标记为“已处理”；在事务连接 conn 上执行
function resolveTarget(conn, targetType, targetId, adminId, note, callback) {
  conn.query(
    'UPDATE reports SET status = 1, handled_by = ?, handled_at = NOW(), handle_note = ? ' +
    'WHERE target_type = ? AND target_id = ? AND status = 0',
    [adminId, note, targetType, targetId],
    function (err, result) {
      callback(err, result ? result.affectedRows : 0);
    }
  );
}

// 驳回一条举报（只针对待处理的）
function dismiss(conn, id, adminId, note, callback) {
  conn.query(
    'UPDATE reports SET status = 2, handled_by = ?, handled_at = NOW(), handle_note = ? WHERE id = ? AND status = 0',
    [adminId, note, id],
    function (err, result) {
      callback(err, result ? result.affectedRows : 0);
    }
  );
}

module.exports = {
  LIST_LIMIT: LIST_LIMIT,
  create: create,
  findById: findById,
  countPending: countPending,
  stats: stats,
  list: list,
  resolveTarget: resolveTarget,
  dismiss: dismiss
};
