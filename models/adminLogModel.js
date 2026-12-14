// 管理员操作记录（NF10）：和被记录的操作在同一个事务里写入
function create(conn, log, callback) {
  conn.query(
    'INSERT INTO admin_logs (admin_id, action, target_type, target_id, reason) VALUES (?, ?, ?, ?, ?)',
    [log.adminId, log.action, log.targetType, log.targetId, log.reason || null],
    callback
  );
}

module.exports = {
  create: create
};
