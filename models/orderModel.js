// 交易（F26）：购买请求、卖家同意或拒绝、买家取消；成交时在一个事务里把商品改为已售出
var db = require('../config/db');

var STATUS = {
  PENDING: 0,
  DONE: 1,
  REJECTED: 2,
  CANCELLED: 3,
  CLOSED: 4
};

// 列表里每笔交易需要的字段：商品、买卖双方、评价情况（me 为当前用户 id）
var LIST_SELECT =
  'SELECT o.*, i.title, i.image_url, i.status AS item_status, ' +
  'b.nickname AS buyer_nickname, b.phone AS buyer_phone, b.status AS buyer_status, ' +
  's.nickname AS seller_nickname, s.phone AS seller_phone, s.status AS seller_status, ' +
  'mr.rating AS my_rating, mr.content AS my_review, tr.rating AS their_rating, tr.content AS their_review ' +
  'FROM orders o ' +
  'JOIN items i ON i.id = o.item_id ' +
  'JOIN users b ON b.id = o.buyer_id ' +
  'JOIN users s ON s.id = o.seller_id ' +
  'LEFT JOIN reviews mr ON mr.order_id = o.id AND mr.reviewer_id = ? ' +
  'LEFT JOIN reviews tr ON tr.order_id = o.id AND tr.reviewer_id <> ? ';

function affected(callback) {
  return function (err, result) {
    if (err) {
      return callback(err);
    }
    callback(null, result.affectedRows);
  };
}

function findById(id, callback) {
  db.query('SELECT * FROM orders WHERE id = ?', [id], function (err, rows) {
    if (err) {
      return callback(err);
    }
    callback(null, rows[0] || null);
  });
}

// 提交购买请求；同一买家对同一件商品已有待确认的请求时，唯一键 uk_orders_pending 拒绝（ER_DUP_ENTRY）
function create(data, callback) {
  db.query(
    'INSERT INTO orders (item_id, buyer_id, seller_id, price, note) VALUES (?, ?, ?, ?, ?)',
    [data.itemId, data.buyerId, data.sellerId, data.price, data.note || null],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      callback(null, result.insertId);
    }
  );
}

// 当前用户在这件商品上最近的一笔交易（详情页显示“等待卖家确认”或“你已买下”）
function findLatestForBuyer(itemId, buyerId, callback) {
  db.query(
    'SELECT * FROM orders WHERE item_id = ? AND buyer_id = ? ORDER BY id DESC LIMIT 1',
    [itemId, buyerId],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      callback(null, rows[0] || null);
    }
  );
}

// 买家取消：只能取消自己的、还在待确认的请求
function cancel(id, buyerId, callback) {
  db.query(
    'UPDATE orders SET status = 3, handled_at = NOW() WHERE id = ? AND buyer_id = ? AND status = 0',
    [id, buyerId],
    affected(callback)
  );
}

// 卖家拒绝：只能拒绝自己商品的、还在待确认的请求；买家收到提醒
function reject(id, sellerId, callback) {
  db.query(
    'UPDATE orders SET status = 2, buyer_unread = 1, handled_at = NOW() WHERE id = ? AND seller_id = ? AND status = 0',
    [id, sellerId],
    affected(callback)
  );
}

// 卖家同意：在一个事务里先锁住商品、再锁住这笔请求，商品改为已售出，这笔请求成交，同一商品其他待确认的请求自动关闭
// 先锁商品：同一件商品的几个“同意”请求在这里排队，避免各自锁住一笔请求后互相等待（死锁）
// 结果 result.code：ok 成交；not_found；forbidden；handled 请求已被处理；item 商品不在售；buyer 买家被封禁
function accept(id, sellerId, callback) {
  db.withTransaction(function (conn, done) {
    conn.query('SELECT item_id, seller_id FROM orders WHERE id = ?', [id], function (err, rows) {
      if (err) {
        return done(err);
      }
      if (!rows[0]) {
        return done(null, { code: 'not_found' });
      }
      if (rows[0].seller_id !== sellerId) {
        return done(null, { code: 'forbidden' });
      }
      conn.query('SELECT status FROM items WHERE id = ? FOR UPDATE', [rows[0].item_id], function (err, items) {
        if (err) {
          return done(err);
        }
        conn.query(
          'SELECT o.*, b.status AS buyer_status FROM orders o JOIN users b ON b.id = o.buyer_id WHERE o.id = ? FOR UPDATE',
          [id],
          function (err, orders) {
            if (err) {
              return done(err);
            }
            var order = orders[0];
            if (order.status !== STATUS.PENDING) {
              return done(null, { code: 'handled', order: order });
            }
            if (!items[0] || items[0].status !== 1) {
              return done(null, { code: 'item', order: order, itemStatus: items[0] ? items[0].status : null });
            }
            if (order.buyer_status !== 1) {
              return done(null, { code: 'buyer', order: order });
            }
            conn.query(
              'UPDATE items SET status = 2 WHERE id = ? AND user_id = ? AND status = 1',
              [order.item_id, sellerId],
              function (err, result) {
                if (err) {
                  return done(err);
                }
                if (result.affectedRows === 0) {
                  return done(null, { code: 'item', order: order, itemStatus: items[0].status });
                }
                conn.query(
                  'UPDATE orders SET status = 1, buyer_unread = 1, handled_at = NOW() WHERE id = ? AND status = 0',
                  [id],
                  function (err) {
                    if (err) {
                      return done(err);
                    }
                    closePending(conn, order.item_id, '商品已卖给其他买家', function (err, closed) {
                      done(err, { code: 'ok', order: order, closed: closed });
                    });
                  }
                );
              }
            );
          }
        );
      });
    });
  }, callback);
}

// 商品不再在售（卖家标记已售出、下架，管理员违规下架）时，关闭这件商品所有待确认的请求，并提醒买家
// conn 可以是事务连接，也可以是连接池
function closePending(conn, itemId, reason, callback) {
  conn.query(
    'UPDATE orders SET status = 4, close_reason = ?, buyer_unread = 1, handled_at = NOW() WHERE item_id = ? AND status = 0',
    [reason, itemId],
    affected(callback)
  );
}

// 封禁用户时：关闭他作为卖家或买家的待确认请求
function closePendingByUser(conn, userId, callback) {
  conn.query(
    'UPDATE orders SET status = 4, buyer_unread = 1, handled_at = NOW(), ' +
    'close_reason = IF(seller_id = ?, \'卖家账号已被封禁\', \'买家账号已被封禁\') ' +
    'WHERE status = 0 AND (seller_id = ? OR buyer_id = ?)',
    [userId, userId, userId],
    affected(callback)
  );
}

// 我买到的：自己提交过的全部请求，待确认的在前
function listBought(userId, callback) {
  db.query(
    LIST_SELECT + 'WHERE o.buyer_id = ? ORDER BY (o.status = 0) DESC, o.id DESC LIMIT 200',
    [userId, userId, userId],
    callback
  );
}

// 我卖出的：别人对我商品的请求，待确认的在前
function listSold(userId, callback) {
  db.query(
    LIST_SELECT + 'WHERE o.seller_id = ? ORDER BY (o.status = 0) DESC, o.id DESC LIMIT 200',
    [userId, userId, userId],
    callback
  );
}

// 买家打开“我买到的”后，提醒清零
function markBuyerRead(userId, callback) {
  db.query('UPDATE orders SET buyer_unread = 0 WHERE buyer_id = ? AND buyer_unread = 1', [userId], callback);
}

// 交易提醒：作为卖家待处理的请求数、作为买家有变化未查看的数
function countReminders(userId, callback) {
  db.query(
    'SELECT ' +
    '(SELECT COUNT(*) FROM orders WHERE seller_id = ? AND status = 0) AS selling, ' +
    '(SELECT COUNT(*) FROM orders WHERE buyer_id = ? AND buyer_unread = 1) AS buying',
    [userId, userId],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      callback(null, { selling: Number(rows[0].selling), buying: Number(rows[0].buying) });
    }
  );
}

// 我的发布：每件商品待确认的请求数
function countPendingByItem(sellerId, callback) {
  db.query(
    'SELECT item_id, COUNT(*) AS n FROM orders WHERE seller_id = ? AND status = 0 GROUP BY item_id',
    [sellerId],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      var map = {};
      rows.forEach(function (row) {
        map[row.item_id] = Number(row.n);
      });
      callback(null, map);
    }
  );
}

module.exports = {
  STATUS: STATUS,
  findById: findById,
  create: create,
  findLatestForBuyer: findLatestForBuyer,
  cancel: cancel,
  reject: reject,
  accept: accept,
  closePending: closePending,
  closePendingByUser: closePendingByUser,
  listBought: listBought,
  listSold: listSold,
  markBuyerRead: markBuyerRead,
  countReminders: countReminders,
  countPendingByItem: countPendingByItem
};
