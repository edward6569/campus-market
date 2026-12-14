// 公开留言（F8）
var db = require('../config/db');

function listByItem(itemId, callback) {
  db.query(
    'SELECT m.*, u.nickname FROM messages m JOIN users u ON u.id = m.user_id ' +
    'WHERE m.item_id = ? ORDER BY m.created_at, m.id',
    [itemId],
    callback
  );
}

function create(itemId, userId, content, callback) {
  db.query(
    'INSERT INTO messages (item_id, user_id, content) VALUES (?, ?, ?)',
    [itemId, userId, content],
    callback
  );
}

function findById(id, callback) {
  db.query('SELECT * FROM messages WHERE id = ?', [id], function (err, rows) {
    if (err) {
      return callback(err);
    }
    callback(null, rows[0] || null);
  });
}

// 只能删除自己的留言：条件里带 user_id
function removeOwn(id, userId, callback) {
  db.query(
    'DELETE FROM messages WHERE id = ? AND user_id = ?',
    [id, userId],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      callback(null, result.affectedRows);
    }
  );
}

module.exports = {
  listByItem: listByItem,
  create: create,
  findById: findById,
  removeOwn: removeOwn
};
