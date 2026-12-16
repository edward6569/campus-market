// 交易评价（F27）：成交后买卖双方各评价对方一次，唯一键 uk_reviews_once 防止重复
var db = require('../config/db');

function create(data, callback) {
  db.query(
    'INSERT INTO reviews (order_id, reviewer_id, reviewee_id, rating, content) VALUES (?, ?, ?, ?, ?)',
    [data.orderId, data.reviewerId, data.revieweeId, data.rating, data.content || null],
    callback
  );
}

// 个人主页：收到的评价（最近 20 条）和平均分；评价人被封禁时仍显示评价
function summaryFor(userId, callback) {
  db.query(
    'SELECT COUNT(*) AS total, AVG(rating) AS avg_rating FROM reviews WHERE reviewee_id = ?',
    [userId],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      var total = Number(rows[0].total);
      db.query(
        'SELECT r.rating, r.content, r.created_at, r.reviewer_id, u.nickname AS reviewer_nickname, ' +
        'i.title, (o.buyer_id = r.reviewer_id) AS from_buyer ' +
        'FROM reviews r JOIN users u ON u.id = r.reviewer_id ' +
        'JOIN orders o ON o.id = r.order_id JOIN items i ON i.id = o.item_id ' +
        'WHERE r.reviewee_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 20',
        [userId],
        function (err, list) {
          if (err) {
            return callback(err);
          }
          callback(null, {
            total: total,
            average: total ? Math.round(Number(rows[0].avg_rating) * 10) / 10 : null,
            list: list
          });
        }
      );
    }
  );
}

module.exports = {
  create: create,
  summaryFor: summaryFor
};
