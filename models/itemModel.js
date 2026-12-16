// 商品（F1、F2、F5、F6、F7、F10、F11、F15）
var db = require('../config/db');
var orderModel = require('./orderModel');

// 每件商品最多的图片张数（与 utils/upload.js 一致）
var MAX_IMAGES = 9;
var validate = require('../utils/validate');

// 带卖家、分类、想要人数的查询
var BASE_SELECT =
  'SELECT i.*, u.nickname, u.avatar_url AS seller_avatar, u.phone AS seller_phone, u.status AS seller_status, (u.student_no IS NOT NULL) AS seller_verified, ' +
  'c.name AS category_name, ' +
  '(SELECT COUNT(*) FROM favorites f WHERE f.item_id = i.id) AS fav_count ' +
  'FROM items i ' +
  'JOIN users u ON u.id = i.user_id ' +
  'JOIN categories c ON c.id = i.category_id ';

// 对外可见：在售，且卖家没有被封禁（首页、搜索、个人主页统一用这个条件）
var PUBLIC_CONDITION = 'i.status = 1 AND u.status = 1';

var ORDER_NEWEST = ' ORDER BY i.created_at DESC, i.id DESC';

function first(callback) {
  return function (err, rows) {
    if (err) {
      return callback(err);
    }
    callback(null, rows[0] || null);
  };
}

function affected(callback) {
  return function (err, result) {
    if (err) {
      return callback(err);
    }
    callback(null, result.affectedRows);
  };
}

// F1：首页列表，可按分类、关键字筛选
// F1 首页分页：每页 PAGE_SIZE 件；callback(err, { items, total })
var PAGE_SIZE = 20;

function listPublic(options, callback) {
  var where = 'WHERE ' + PUBLIC_CONDITION;
  var params = [];
  if (options.categoryId) {
    where += ' AND i.category_id = ?';
    params.push(options.categoryId);
  }
  if (options.q) {
    var like = validate.likeParam(options.q);
    where += ' AND (i.title LIKE ? OR i.description LIKE ?)';
    params.push(like, like);
  }
  db.query('SELECT COUNT(*) AS total FROM items i JOIN users u ON u.id = i.user_id ' + where, params, function (err, rows) {
    if (err) {
      return callback(err);
    }
    var total = rows[0].total;
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    // 页码超出范围时显示最后一页
    var page = Math.min(options.page || 1, pages);
    db.query(
      BASE_SELECT + where + ORDER_NEWEST + ' LIMIT ? OFFSET ?',
      params.concat([PAGE_SIZE, (page - 1) * PAGE_SIZE]),
      function (err, items) {
        callback(err, { items: items, total: total, page: page, pages: pages });
      }
    );
  });
}

function findDetail(id, callback) {
  db.query(BASE_SELECT + 'WHERE i.id = ?', [id], first(callback));
}

function findById(id, callback) {
  db.query('SELECT * FROM items WHERE id = ?', [id], first(callback));
}

// F6：自己发布的全部商品；F14：管理员查看某个用户的全部商品
function listByUser(userId, callback) {
  db.query(BASE_SELECT + 'WHERE i.user_id = ?' + ORDER_NEWEST, [userId], callback);
}

// F10：个人主页只显示对外可见的商品
function listPublicByUser(userId, callback) {
  db.query(
    BASE_SELECT + 'WHERE i.user_id = ? AND ' + PUBLIC_CONDITION + ORDER_NEWEST,
    [userId],
    callback
  );
}

// F10：管理员查看被封禁用户的主页时，列出其在售商品（不看卖家状态）
function listOnSaleByUser(userId, callback) {
  db.query(
    BASE_SELECT + 'WHERE i.user_id = ? AND i.status = 1' + ORDER_NEWEST,
    [userId],
    callback
  );
}

function countSoldByUser(userId, callback) {
  db.query(
    'SELECT COUNT(*) AS n FROM items WHERE user_id = ? AND status = 2',
    [userId],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      callback(null, Number(rows[0].n));
    }
  );
}

// F2、F11：商品的全部图片，按显示顺序
function listImages(itemId, callback) {
  db.query(
    'SELECT id, url, sort_order FROM item_images WHERE item_id = ? ORDER BY sort_order, id',
    [itemId],
    callback
  );
}

// 在事务连接上插入一组图片，sort_order 从 startOrder 开始
function insertImages(conn, itemId, urls, startOrder, callback) {
  if (!urls.length) {
    return callback(null);
  }
  var rows = urls.map(function (url, index) {
    return [itemId, url, startOrder + index];
  });
  conn.query('INSERT INTO item_images (item_id, url, sort_order) VALUES ?', [rows], function (err) {
    callback(err);
  });
}

// F5：发布，状态默认为 1 在售；商品和图片在同一个事务里写入，第一张图片作为封面
function create(userId, data, imageUrls, callback) {
  db.withTransaction(function (conn, done) {
    conn.query(
      'INSERT INTO items (user_id, category_id, title, price, condition_level, image_url, description) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, data.categoryId, data.title, data.price, data.conditionLevel, imageUrls[0] || null, data.description],
      function (err, result) {
        if (err) {
          return done(err);
        }
        insertImages(conn, result.insertId, imageUrls, 0, function (err) {
          done(err, result.insertId);
        });
      }
    );
  }, callback);
}

// F11：编辑。条件里带 user_id（归属）和状态（只能编辑在售、已下架）；
// removeIds 为要删除的旧图片 id（只删本商品的），newUrls 为新上传的图片，排在保留的图片后面。
// callback(err, { affected, tooMany, removedUrls })：affected 为 0 表示商品状态已变化，什么都没改；
// tooMany 表示保留的加上新增的超过 9 张，也什么都没改
function update(id, userId, data, removeIds, newUrls, callback) {
  db.withTransaction(function (conn, done) {
    // 锁住本商品的图片行，避免同时提交的两次编辑把张数加到 9 张以上
    conn.query(
      'SELECT id, url, sort_order FROM item_images WHERE item_id = ? ORDER BY sort_order, id FOR UPDATE',
      [id],
      function (err, images) {
        if (err) {
          return done(err);
        }
        var kept = images.filter(function (img) {
          return removeIds.indexOf(img.id) === -1;
        });
        var removed = images.filter(function (img) {
          return removeIds.indexOf(img.id) !== -1;
        });
        if (kept.length + newUrls.length > MAX_IMAGES) {
          return done(null, { affected: 0, tooMany: true, removedUrls: [] });
        }
        var cover = kept.length ? kept[0].url : (newUrls[0] || null);
        conn.query(
          'UPDATE items SET category_id = ?, title = ?, price = ?, condition_level = ?, image_url = ?, description = ? ' +
          'WHERE id = ? AND user_id = ? AND status IN (1, 3)',
          [data.categoryId, data.title, data.price, data.conditionLevel, cover, data.description, id, userId],
          function (err, result) {
            if (err) {
              return done(err);
            }
            if (result.affectedRows === 0) {
              return done(null, { affected: 0, tooMany: false, removedUrls: [] });
            }
            function addNew() {
              var start = kept.length ? kept[kept.length - 1].sort_order + 1 : 0;
              insertImages(conn, id, newUrls, start, function (err) {
                done(err, {
                  affected: 1,
                  tooMany: false,
                  removedUrls: removed.map(function (img) { return img.url; })
                });
              });
            }
            if (!removed.length) {
              return addNew();
            }
            conn.query(
              'DELETE FROM item_images WHERE item_id = ? AND id IN (?)',
              [id, removed.map(function (img) { return img.id; })],
              function (err) {
                if (err) {
                  return done(err);
                }
                addNew();
              }
            );
          }
        );
      }
    );
  }, callback);
}

// F7：状态流转，条件里同时带 user_id 和原状态
// 商品不再在售（标记已售出、下架）时，在同一事务里关闭它所有待确认的购买请求（F26）
var CLOSE_REASON = { 2: '卖家已将商品标记为已售出', 3: '卖家已下架商品' };

function changeStatus(id, userId, fromStatus, toStatus, callback) {
  db.withTransaction(function (conn, done) {
    conn.query(
      'UPDATE items SET status = ? WHERE id = ? AND user_id = ? AND status = ?',
      [toStatus, id, userId, fromStatus],
      function (err, result) {
        if (err) {
          return done(err);
        }
        if (result.affectedRows === 0 || !CLOSE_REASON[toStatus]) {
          return done(null, result.affectedRows);
        }
        orderModel.closePending(conn, id, CLOSE_REASON[toStatus], function (err) {
          done(err, result.affectedRows);
        });
      }
    );
  }, callback);
}

function addView(id, callback) {
  db.query('UPDATE items SET views = views + 1 WHERE id = ?', [id], affected(callback));
}

// F15：违规下架（在售或已下架的商品才可以）；在事务连接 conn 上执行
// 同时关闭这件商品待确认的购买请求（F26）
function takedown(conn, id, reason, callback) {
  conn.query(
    'UPDATE items SET status = 4, takedown_reason = ? WHERE id = ? AND status IN (1, 3)',
    [reason, id],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      if (result.affectedRows === 0) {
        return callback(null, 0);
      }
      orderModel.closePending(conn, id, '商品已被违规下架', function (err) {
        callback(err, result.affectedRows);
      });
    }
  );
}

// F15：恢复，变回“已下架”，由发布人自己决定是否重新上架
function restore(conn, id, callback) {
  conn.query(
    'UPDATE items SET status = 3, takedown_reason = NULL WHERE id = ? AND status = 4',
    [id],
    affected(callback)
  );
}

// F15：违规商品列表，带最近一次下架的时间和管理员
function listTakenDown(callback) {
  db.query(
    'SELECT i.id, i.title, i.price, i.image_url, i.takedown_reason, i.user_id, u.nickname, l.created_at AS taken_at, a.username AS admin_name ' +
    'FROM items i ' +
    'JOIN users u ON u.id = i.user_id ' +
    'LEFT JOIN admin_logs l ON l.id = (' +
    '  SELECT MAX(l2.id) FROM admin_logs l2 WHERE l2.target_type = \'item\' AND l2.target_id = i.id AND l2.action = \'takedown\'' +
    ') ' +
    'LEFT JOIN users a ON a.id = l.admin_id ' +
    'WHERE i.status = 4 ORDER BY l.created_at DESC, i.id DESC',
    [],
    callback
  );
}

module.exports = {
  PAGE_SIZE: PAGE_SIZE,
  MAX_IMAGES: MAX_IMAGES,
  listImages: listImages,
  listPublic: listPublic,
  findDetail: findDetail,
  findById: findById,
  listByUser: listByUser,
  listPublicByUser: listPublicByUser,
  listOnSaleByUser: listOnSaleByUser,
  countSoldByUser: countSoldByUser,
  create: create,
  update: update,
  changeStatus: changeStatus,
  addView: addView,
  takedown: takedown,
  restore: restore,
  listTakenDown: listTakenDown
};
