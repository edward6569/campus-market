// 想要（F9）：favorites 表的联合主键保证同一个人对同一件商品只有一条记录
var db = require('../config/db');

function exists(userId, itemId, callback) {
  db.query(
    'SELECT 1 FROM favorites WHERE user_id = ? AND item_id = ?',
    [userId, itemId],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      callback(null, rows.length > 0);
    }
  );
}

// INSERT IGNORE：连点两次时第二次不会报错，也不会多出一条
function add(userId, itemId, callback) {
  db.query(
    'INSERT IGNORE INTO favorites (user_id, item_id) VALUES (?, ?)',
    [userId, itemId],
    callback
  );
}

function remove(userId, itemId, callback) {
  db.query(
    'DELETE FROM favorites WHERE user_id = ? AND item_id = ?',
    [userId, itemId],
    callback
  );
}

module.exports = {
  exists: exists,
  add: add,
  remove: remove
};
