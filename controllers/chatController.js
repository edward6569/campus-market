// F12 私信
var itemModel = require('../models/itemModel');
var chatModel = require('../models/chatModel');
var validate = require('../utils/validate');
var CONSTANTS = require('../utils/constants');

// 详情页点“私信卖家”：找到已有对话，没有就新建
function start(req, res, next) {
  var itemId = validate.toId(req.params.id);
  itemModel.findDetail(itemId, function (err, item) {
    if (err) {
      return next(err);
    }
    if (!item) {
      return res.status(404).render('404');
    }
    var back = '/items/' + item.id;
    if (item.user_id === req.user.id) {
      req.flash('error', '不能给自己发私信');
      return res.redirect(back);
    }
    chatModel.findByItemAndBuyer(item.id, req.user.id, function (err, existing) {
      if (err) {
        return next(err);
      }
      if (existing) {
        return res.redirect('/chats/' + existing.id);
      }
      if (item.status !== CONSTANTS.ITEM_STATUS.ON_SALE || item.seller_status !== CONSTANTS.USER_STATUS.NORMAL) {
        req.flash('error', '宝贝已下架，不能发起新的私信');
        return res.redirect(back);
      }
      chatModel.create(item.id, req.user.id, item.user_id, function (err, chatId) {
        // 同时点两次时，唯一约束兜底，再查一次即可
        if (err && err.code === 'ER_DUP_ENTRY') {
          return chatModel.findByItemAndBuyer(item.id, req.user.id, function (err, again) {
            if (err || !again) {
              return next(err || new Error('conversation not found'));
            }
            res.redirect('/chats/' + again.id);
          });
        }
        if (err) {
          return next(err);
        }
        res.redirect('/chats/' + chatId);
      });
    });
  });
}

function list(req, res, next) {
  chatModel.listForUser(req.user.id, function (err, chats) {
    if (err) {
      return next(err);
    }
    res.render('chats', { title: '我的私信', chats: chats });
  });
}

// 取出对话并核对当前用户是不是对话双方之一
function loadOwnChat(req, res, next, callback) {
  var id = validate.toId(req.params.id);
  chatModel.findById(id, function (err, chat) {
    if (err) {
      return next(err);
    }
    if (!chat) {
      return res.status(404).render('404');
    }
    if (chat.buyer_id !== req.user.id && chat.seller_id !== req.user.id) {
      return res.status(403).render('403', { message: '只能查看自己的私信' });
    }
    callback(chat);
  });
}

function show(req, res, next) {
  loadOwnChat(req, res, next, function (chat) {
    chatModel.markRead(chat.id, req.user.id, function (err) {
      if (err) {
        return next(err);
      }
      chatModel.countUnread(req.user.id, function (err, n) {
        if (err) {
          return next(err);
        }
        res.locals.unreadCount = n;
        chatModel.listMessages(chat.id, function (err, messages) {
          if (err) {
            return next(err);
          }
          var isBuyer = chat.buyer_id === req.user.id;
          res.render('chat', {
            title: '私信',
            chat: chat,
            messages: messages,
            otherName: isBuyer ? chat.seller_name : chat.buyer_name,
            draft: '',
            error: null
          });
        });
      });
    });
  });
}

function send(req, res, next) {
  loadOwnChat(req, res, next, function (chat) {
    var content = validate.str(req.body.content);
    if (!validate.between(content, 1, 500)) {
      return chatModel.listMessages(chat.id, function (err, messages) {
        if (err) {
          return next(err);
        }
        var isBuyer = chat.buyer_id === req.user.id;
        res.render('chat', {
          title: '私信',
          chat: chat,
          messages: messages,
          otherName: isBuyer ? chat.seller_name : chat.buyer_name,
          draft: content,
          error: '消息需要 1–500 个字'
        });
      });
    }
    chatModel.send(chat, req.user.id, content, function (err) {
      if (err) {
        return next(err);
      }
      res.redirect('/chats/' + chat.id + '#bottom');
    });
  });
}

module.exports = {
  start: start,
  list: list,
  show: show,
  send: send
};
