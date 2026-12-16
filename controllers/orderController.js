// F26 交易：买家提交购买请求，卖家同意后成交（商品自动变为已售出），线下当面付款
// F27 评价：成交后买卖双方各评价对方一次
var itemModel = require('../models/itemModel');
var orderModel = require('../models/orderModel');
var reviewModel = require('../models/reviewModel');
var itemController = require('./itemController');
var validate = require('../utils/validate');
var CONSTANTS = require('../utils/constants');

var ORDER = orderModel.STATUS;

// 买家提交购买请求
function buy(req, res, next) {
  var id = validate.toId(req.params.id);
  itemModel.findDetail(id, function (err, item) {
    if (err) {
      return next(err);
    }
    // 别人看不到的商品（已下架、违规下架、卖家被封禁）与不存在一样返回 404
    if (!item || !itemController.canView(item, req.user)) {
      return res.status(404).render('404');
    }
    var back = '/items/' + item.id;
    if (item.user_id === req.user.id) {
      req.flash('error', '不能购买自己发布的商品');
      return res.redirect(back);
    }
    if (item.status !== CONSTANTS.ITEM_STATUS.ON_SALE || item.seller_status !== CONSTANTS.USER_STATUS.NORMAL) {
      req.flash('error', '只能购买在售的商品');
      return res.redirect(back);
    }
    var note = validate.str(req.body.note);
    if (validate.charLen(note) > 100) {
      req.flash('error', '给卖家的留言不能超过 100 字');
      return res.redirect(back);
    }
    orderModel.create({
      itemId: item.id, buyerId: req.user.id, sellerId: item.user_id, price: item.price, note: note
    }, function (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        req.flash('error', '你已经提交过购买请求，请等待卖家确认');
        return res.redirect(back);
      }
      if (err) {
        return next(err);
      }
      req.flash('success', '已向卖家提交购买请求，卖家同意后即成交。请与卖家约好时间地点，当面验货付款');
      res.redirect(back);
    });
  });
}

// 影响 0 行时找原因：不存在 404，不是本人 403，否则是已经处理过
function explainUnchanged(req, res, next, id, side, back) {
  orderModel.findById(id, function (err, order) {
    if (err) {
      return next(err);
    }
    if (!order) {
      return res.status(404).render('404');
    }
    var ownerId = side === 'buyer' ? order.buyer_id : order.seller_id;
    if (ownerId !== req.user.id) {
      return res.status(403).render('403', { message: side === 'buyer' ? '只能处理自己提交的购买请求' : '只能处理自己商品的购买请求' });
    }
    req.flash('error', '这笔交易已经处理过了，当前状态：' + CONSTANTS.ORDER_STATUS_TEXT[order.status]);
    res.redirect(back);
  });
}

// 买家取消待确认的请求
function cancel(req, res, next) {
  var id = validate.toId(req.params.id);
  var back = req.body.back === 'item' ? null : '/orders/bought';
  orderModel.cancel(id, req.user.id, function (err, affected) {
    if (err) {
      return next(err);
    }
    if (affected === 1) {
      req.flash('success', '已取消购买请求');
      if (back) {
        return res.redirect(back);
      }
      return orderModel.findById(id, function (err, order) {
        if (err) {
          return next(err);
        }
        res.redirect('/items/' + order.item_id);
      });
    }
    explainUnchanged(req, res, next, id, 'buyer', back || '/orders/bought');
  });
}

// 卖家拒绝
function reject(req, res, next) {
  var id = validate.toId(req.params.id);
  orderModel.reject(id, req.user.id, function (err, affected) {
    if (err) {
      return next(err);
    }
    if (affected === 1) {
      req.flash('success', '已拒绝这个购买请求');
      return res.redirect('/orders/sold');
    }
    explainUnchanged(req, res, next, id, 'seller', '/orders/sold');
  });
}

// 卖家同意：成交，商品变为已售出，其他请求自动关闭
function accept(req, res, next) {
  var id = validate.toId(req.params.id);
  orderModel.accept(id, req.user.id, function (err, result) {
    if (err) {
      return next(err);
    }
    if (result.code === 'not_found') {
      return res.status(404).render('404');
    }
    if (result.code === 'forbidden') {
      return res.status(403).render('403', { message: '只能处理自己商品的购买请求' });
    }
    var messages = {
      handled: '这笔交易已经处理过了，当前状态：' + CONSTANTS.ORDER_STATUS_TEXT[result.order && result.order.status],
      item: '商品当前' + (result.itemStatus ? '为“' + CONSTANTS.STATUS_TEXT[result.itemStatus] + '”' : '不存在') + '，不能成交',
      buyer: '买家账号已被封禁，不能成交'
    };
    if (result.code !== 'ok') {
      req.flash('error', messages[result.code]);
      return res.redirect('/orders/sold');
    }
    req.flash('success', '已确认成交，商品已标记为已售出' + (result.closed ? '；其他 ' + result.closed + ' 个购买请求已自动关闭' : ''));
    res.redirect('/orders/sold');
  });
}

// /orders：有待处理的请求时先看“我卖出的”，否则看“我买到的”
function index(req, res) {
  var reminders = res.locals.orderReminders || { selling: 0 };
  res.redirect(reminders.selling > 0 ? '/orders/sold' : '/orders/bought');
}

function renderList(res, tab, orders) {
  res.render('orders', {
    title: tab === 'bought' ? '我买到的' : '我卖出的',
    tab: tab,
    orders: orders
  });
}

function bought(req, res, next) {
  orderModel.listBought(req.user.id, function (err, orders) {
    if (err) {
      return next(err);
    }
    // 打开后买家提醒清零；本页导航上的数字同步去掉
    orderModel.markBuyerRead(req.user.id, function (err) {
      if (err) {
        return next(err);
      }
      if (res.locals.orderReminders) {
        res.locals.orderReminders.buying = 0;
      }
      renderList(res, 'bought', orders);
    });
  });
}

function sold(req, res, next) {
  orderModel.listSold(req.user.id, function (err, orders) {
    if (err) {
      return next(err);
    }
    renderList(res, 'sold', orders);
  });
}

// F27 评价：评分 1–5 必选，内容 0–200 字
function review(req, res, next) {
  var id = validate.toId(req.params.id);
  var rating = validate.str(req.body.rating);
  var content = validate.str(req.body.content);
  orderModel.findById(id, function (err, order) {
    if (err) {
      return next(err);
    }
    if (!order) {
      return res.status(404).render('404');
    }
    var isBuyer = order.buyer_id === req.user.id;
    var isSeller = order.seller_id === req.user.id;
    if (!isBuyer && !isSeller) {
      return res.status(403).render('403', { message: '只能评价自己参与的交易' });
    }
    var back = isBuyer ? '/orders/bought' : '/orders/sold';
    if (order.status !== ORDER.DONE) {
      req.flash('error', '只有已成交的交易才能评价');
      return res.redirect(back);
    }
    if (!/^[1-5]$/.test(rating)) {
      req.flash('error', '请选择 1–5 分');
      return res.redirect(back);
    }
    if (validate.charLen(content) > 200) {
      req.flash('error', '评价内容不能超过 200 字');
      return res.redirect(back);
    }
    reviewModel.create({
      orderId: order.id,
      reviewerId: req.user.id,
      revieweeId: isBuyer ? order.seller_id : order.buyer_id,
      rating: Number(rating),
      content: content
    }, function (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        req.flash('error', '你已经评价过这笔交易');
        return res.redirect(back);
      }
      if (err) {
        return next(err);
      }
      req.flash('success', '评价已提交');
      res.redirect(back);
    });
  });
}

module.exports = {
  buy: buy,
  cancel: cancel,
  reject: reject,
  accept: accept,
  index: index,
  bought: bought,
  sold: sold,
  review: review
};
