// 管理员操作记录（NF10）：和被记录的操作在同一个事务里写入；F19 在后台分页查看
var db = require('../config/db');

var PAGE_SIZE = 30;

// 操作名称（页面显示用）
var ACTIONS = {
  takedown: '违规下架',
  restore: '恢复商品',
  ban: '封禁用户',
  unban: '解封用户',
  import: '导入名单',
  delete_student: '删除名单学生',
  delete_message: '删除留言',
  dismiss_report: '驳回举报',
  reset_issue: '发放重置码',
  reset_reject: '驳回重置申请'
};
function create(conn, log, callback) {
  conn.query(
    'INSERT INTO admin_logs (admin_id, action, target_type, target_id, reason) VALUES (?, ?, ?, ?, ?)',
    [log.adminId, log.action, log.targetType, log.targetId, log.reason || null],
    callback
  );
}

// F19：按操作类型筛选，最新在前；页码超出范围时显示最后一页；callback(err, { logs, total, page, pages })
function list(action, page, callback) {
  var where = '';
  var params = [];
  if (action) {
    where = ' WHERE l.action = ?';
    params.push(action);
  }
  db.query('SELECT COUNT(*) AS total FROM admin_logs l' + where, params, function (err, rows) {
    if (err) {
      return callback(err);
    }
    var total = rows[0].total;
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    page = Math.min(page, pages);
    db.query(
      'SELECT l.*, a.username AS admin_name, i.title AS item_title, u.nickname AS user_nickname ' +
      'FROM admin_logs l ' +
      'JOIN users a ON a.id = l.admin_id ' +
      "LEFT JOIN items i ON l.target_type = 'item' AND i.id = l.target_id " +
      "LEFT JOIN users u ON l.target_type = 'user' AND u.id = l.target_id" +
      where + ' ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?',
      params.concat([PAGE_SIZE, (page - 1) * PAGE_SIZE]),
      function (err, logs) {
        callback(err, { logs: logs, total: total, page: page, pages: pages });
      }
    );
  });
}

module.exports = {
  PAGE_SIZE: PAGE_SIZE,
  ACTIONS: ACTIONS,
  create: create,
  list: list
};
