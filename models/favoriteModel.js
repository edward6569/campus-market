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

// F18 我的想要：最近想要的在前；带商品状态和卖家状态，用来判断还能不能查看
function listByUser(userId, callback) {
  db.query(
    'SELECT i.id, i.title, i.price, i.image_url, i.status, i.user_id, u.nickname, u.status AS seller_status, f.created_at AS fav_at, ' +
    '(SELECT COUNT(*) FROM favorites f2 WHERE f2.item_id = i.id) AS fav_count ' +
    'FROM favorites f JOIN items i ON i.id = f.item_id JOIN users u ON u.id = i.user_id ' +
    'WHERE f.user_id = ? ORDER BY f.created_at DESC, i.id DESC',
    [userId],
    callback
  );
}

module.exports = {
  listByUser: listByUser,
  exists: exists,
  add: add,
  remove: remove
};
