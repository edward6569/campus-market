// 分类（F1、F13）
var db = require('../config/db');

function listEnabled(callback) {
  db.query(
    'SELECT id, name FROM categories WHERE is_enabled = 1 ORDER BY sort_order, id',
    [],
    callback
  );
}

function listAll(callback) {
  db.query(
    'SELECT c.*, (SELECT COUNT(*) FROM items i WHERE i.category_id = c.id) AS item_count ' +
    'FROM categories c ORDER BY c.sort_order, c.id',
    [],
    callback
  );
}

function findById(id, callback) {
  db.query('SELECT * FROM categories WHERE id = ?', [id], function (err, rows) {
    if (err) {
      return callback(err);
    }
    callback(null, rows[0] || null);
  });
}

// 查重名；excludeId 用于修改时排除自己
function nameTaken(name, excludeId, callback) {
  db.query(
    'SELECT id FROM categories WHERE name = ? AND id <> ?',
    [name, excludeId || 0],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      callback(null, rows.length > 0);
    }
  );
}

function create(name, sortOrder, callback) {
  db.query(
    'INSERT INTO categories (name, sort_order) VALUES (?, ?)',
    [name, sortOrder],
    callback
  );
}

function update(id, name, sortOrder, callback) {
  db.query(
    'UPDATE categories SET name = ?, sort_order = ? WHERE id = ?',
    [name, sortOrder, id],
    callback
  );
}

function toggle(id, callback) {
  db.query(
    'UPDATE categories SET is_enabled = 1 - is_enabled WHERE id = ?',
    [id],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      callback(null, result.affectedRows);
    }
  );
}

// 删除：分类下有商品时由外键拒绝（RESTRICT），返回 inUse
function remove(id, callback) {
  db.query('DELETE FROM categories WHERE id = ?', [id], function (err, result) {
    if (err && err.errno === 1451) {
      return callback(null, { inUse: true, affectedRows: 0 });
    }
    if (err) {
      return callback(err);
    }
    callback(null, { inUse: false, affectedRows: result.affectedRows });
  });
}

module.exports = {
  listEnabled: listEnabled,
  listAll: listAll,
  findById: findById,
  nameTaken: nameTaken,
  create: create,
  update: update,
  toggle: toggle,
  remove: remove
};
