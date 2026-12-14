// F22 举报：用户举报商品或留言（管理员的处理在 adminController）
var itemModel = require('../models/itemModel');
var messageModel = require('../models/messageModel');
var reportModel = require('../models/reportModel');
var validate = require('../utils/validate');
var CONSTANTS = require('../utils/constants');

// 别人能看到的商品才能举报：在售或已售出，并且卖家没有被封禁
function visible(item) {
  return (item.status === CONSTANTS.ITEM_STATUS.ON_SALE || item.status === CONSTANTS.ITEM_STATUS.SOLD) &&
    item.seller_status === CONSTANTS.USER_STATUS.NORMAL;
}

// 读取举报原因和补充说明；不合法时返回错误提示
function readForm(req) {
  var reason = validate.str(req.body.reason);
  var detail = validate.str(req.body.detail);
  if (CONSTANTS.REPORT_REASONS.indexOf(reason) === -1) {
    return { error: '请选择举报原因' };
  }
  if (detail.length > 200) {
    return { error: '补充说明不能超过 200 字' };
  }
  return { reason: reason, detail: detail };
}

function submit(req, res, next, report, back, ownText) {
  var form = readForm(req);
  if (form.error) {
    req.flash('error', form.error);
    return res.redirect(back);
  }
  if (report.ownerId === req.user.id) {
    req.flash('error', ownText);
    return res.redirect(back);
  }
  report.reporterId = req.user.id;
  report.reason = form.reason;
  report.detail = form.detail;
  reportModel.create(report, function (err, added) {
    if (err) {
      return next(err);
    }
    if (added) {
      req.flash('success', '举报已提交，管理员会尽快处理');
    } else {
      req.flash('error', '你已经举报过了，管理员会尽快处理');
    }
    res.redirect(back);
  });
}

function reportItem(req, res, next) {
  var id = validate.toId(req.params.id);
  itemModel.findDetail(id, function (err, item) {
    if (err) {
      return next(err);
    }
    if (!item || !visible(item)) {
      return res.status(404).render('404');
    }
    submit(req, res, next, {
      targetType: 'item', targetId: item.id, itemId: item.id, targetText: item.title, ownerId: item.user_id
    }, '/items/' + item.id, '不能举报自己发布的商品');
  });
}

function reportMessage(req, res, next) {
  var id = validate.toId(req.params.id);
  messageModel.findById(id, function (err, message) {
    if (err) {
      return next(err);
    }
    if (!message) {
      return res.status(404).render('404');
    }
    itemModel.findDetail(message.item_id, function (err, item) {
      if (err) {
        return next(err);
      }
      if (!item || !visible(item)) {
        return res.status(404).render('404');
      }
      submit(req, res, next, {
        targetType: 'message', targetId: message.id, itemId: item.id, targetText: message.content, ownerId: message.user_id
      }, '/items/' + item.id + '#messages', '不能举报自己的留言');
    });
  });
}

module.exports = {
  reportItem: reportItem,
  reportMessage: reportMessage
};
