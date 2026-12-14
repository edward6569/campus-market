// F8 公开留言
var itemModel = require('../models/itemModel');
var messageModel = require('../models/messageModel');
var validate = require('../utils/validate');
var CONSTANTS = require('../utils/constants');

function create(req, res, next) {
  var itemId = validate.toId(req.params.id);
  var content = validate.str(req.body.content);
  itemModel.findDetail(itemId, function (err, item) {
    if (err) {
      return next(err);
    }
    if (!item) {
      return res.status(404).render('404');
    }
    var back = '/items/' + item.id + '#messages';
    if (item.status !== CONSTANTS.ITEM_STATUS.ON_SALE || item.seller_status !== CONSTANTS.USER_STATUS.NORMAL) {
      req.flash('error', '只能对在售的商品留言');
      return res.redirect(back);
    }
    if (!validate.between(content, 1, 200)) {
      req.flash('error', '留言需要 1–200 个字');
      return res.redirect(back);
    }
    messageModel.create(item.id, req.user.id, content, function (err) {
      if (err) {
        return next(err);
      }
      res.redirect(back);
    });
  });
}

function remove(req, res, next) {
  var id = validate.toId(req.params.id);
  messageModel.findById(id, function (err, message) {
    if (err) {
      return next(err);
    }
    if (!message) {
      return res.status(404).render('404');
    }
    messageModel.removeOwn(message.id, req.user.id, function (err, affected) {
      if (err) {
        return next(err);
      }
      if (affected === 0) {
        return res.status(403).render('403', { message: '只能删除自己的留言' });
      }
      req.flash('success', '留言已删除');
      res.redirect('/items/' + message.item_id + '#messages');
    });
  });
}

module.exports = {
  create: create,
  remove: remove
};
