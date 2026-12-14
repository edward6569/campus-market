// 私信（F12）：conversations 对话 + private_messages 消息
var db = require('../config/db');

function first(callback) {
  return function (err, rows) {
    if (err) {
      return callback(err);
    }
    callback(null, rows[0] || null);
  };
}

function findByItemAndBuyer(itemId, buyerId, callback) {
  db.query(
    'SELECT * FROM conversations WHERE item_id = ? AND buyer_id = ?',
    [itemId, buyerId],
    first(callback)
  );
}

function create(itemId, buyerId, sellerId, callback) {
  db.query(
    'INSERT INTO conversations (item_id, buyer_id, seller_id) VALUES (?, ?, ?)',
    [itemId, buyerId, sellerId],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      callback(null, result.insertId);
    }
  );
}

function findById(id, callback) {
  db.query(
    'SELECT c.*, i.title AS item_title, i.status AS item_status, i.price, i.image_url, ' +
    'b.nickname AS buyer_name, s.nickname AS seller_name ' +
    'FROM conversations c ' +
    'JOIN items i ON i.id = c.item_id ' +
    'JOIN users b ON b.id = c.buyer_id ' +
    'JOIN users s ON s.id = c.seller_id ' +
    'WHERE c.id = ?',
    [id],
    first(callback)
  );
}

// 我的私信：对方昵称、商品标题、最后一条消息、我的未读数
function listForUser(userId, callback) {
  db.query(
    'SELECT c.id, c.item_id, c.last_message_at, i.title AS item_title, ' +
    'CASE WHEN c.buyer_id = ? THEN s.nickname ELSE b.nickname END AS other_name, ' +
    'CASE WHEN c.buyer_id = ? THEN c.buyer_unread ELSE c.seller_unread END AS my_unread, ' +
    '(SELECT pm.content FROM private_messages pm WHERE pm.conversation_id = c.id ORDER BY pm.id DESC LIMIT 1) AS last_content ' +
    'FROM conversations c ' +
    'JOIN items i ON i.id = c.item_id ' +
    'JOIN users b ON b.id = c.buyer_id ' +
    'JOIN users s ON s.id = c.seller_id ' +
    'WHERE c.buyer_id = ? OR c.seller_id = ? ' +
    'ORDER BY c.last_message_at DESC, c.id DESC',
    [userId, userId, userId, userId],
    callback
  );
}

function listMessages(conversationId, callback) {
  db.query(
    'SELECT pm.*, u.nickname FROM private_messages pm JOIN users u ON u.id = pm.sender_id ' +
    'WHERE pm.conversation_id = ? ORDER BY pm.id',
    [conversationId],
    callback
  );
}

// 打开对话后，把“我”这一侧的未读数清零
function markRead(conversationId, userId, callback) {
  db.query(
    'UPDATE conversations SET ' +
    'buyer_unread = IF(buyer_id = ?, 0, buyer_unread), ' +
    'seller_unread = IF(seller_id = ?, 0, seller_unread) ' +
    'WHERE id = ?',
    [userId, userId, conversationId],
    callback
  );
}

// 发消息：同一个事务里插入消息，并给对方的未读数加 1
function send(conversation, senderId, content, callback) {
  var unreadColumn = senderId === conversation.buyer_id ? 'seller_unread' : 'buyer_unread';
  db.withTransaction(function (conn, done) {
    conn.query(
      'INSERT INTO private_messages (conversation_id, sender_id, content) VALUES (?, ?, ?)',
      [conversation.id, senderId, content],
      function (err) {
        if (err) {
          return done(err);
        }
        conn.query(
          'UPDATE conversations SET ' + unreadColumn + ' = ' + unreadColumn + ' + 1, last_message_at = NOW() WHERE id = ?',
          [conversation.id],
          done
        );
      }
    );
  }, callback);
}

// 导航栏显示的未读私信总数
function countUnread(userId, callback) {
  db.query(
    'SELECT COALESCE(SUM(CASE WHEN buyer_id = ? THEN buyer_unread ELSE seller_unread END), 0) AS n ' +
    'FROM conversations WHERE buyer_id = ? OR seller_id = ?',
    [userId, userId, userId],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      callback(null, Number(rows[0].n));
    }
  );
}

module.exports = {
  findByItemAndBuyer: findByItemAndBuyer,
  create: create,
  findById: findById,
  listForUser: listForUser,
  listMessages: listMessages,
  markRead: markRead,
  send: send,
  countUnread: countUnread
};
