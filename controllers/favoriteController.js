// F9 想要：点一次加入，再点一次取消
var itemModel = require('../models/itemModel');
var favoriteModel = require('../models/favoriteModel');
var validate = require('../utils/validate');
var CONSTANTS = require('../utils/constants');

function toggle(req, res, next) {
  var itemId = validate.toId(req.params.id);
  itemModel.findDetail(itemId, function (err, item) {
    if (err) {
      return next(err);
    }
    if (!item) {
      return res.status(404).render('404');
    }
    // 从“我的想要”页取消时回到该页；其他情况回到商品详情
    var back = req.body.back === '/favorites' ? '/favorites' : '/items/' + item.id;
    if (item.user_id === req.user.id) {
      req.flash('error', '不能“想要”自己发布的商品');
      return res.redirect(back);
    }
    favoriteModel.exists(req.user.id, item.id, function (err, favorited) {
      if (err) {
        return next(err);
      }
      if (favorited) {
        return favoriteModel.remove(req.user.id, item.id, function (err) {
          if (err) {
            return next(err);
          }
          req.flash('success', '已取消想要');
          res.redirect(back);
        });
      }
      if (item.status !== CONSTANTS.ITEM_STATUS.ON_SALE || item.seller_status !== CONSTANTS.USER_STATUS.NORMAL) {
        req.flash('error', '只能“想要”在售的商品');
        return res.redirect(back);
      }
      favoriteModel.add(req.user.id, item.id, function (err) {
        if (err) {
          return next(err);
        }
        req.flash('success', '已加入想要');
        res.redirect(back);
      });
    });
  });
}

// F18 我的想要
function list(req, res, next) {
  favoriteModel.listByUser(req.user.id, function (err, items) {
    if (err) {
      return next(err);
    }
    items.forEach(function (item) {
      // 已下架、违规下架或卖家被封禁时，别人看不到商品详情
      item.visible = (item.status === CONSTANTS.ITEM_STATUS.ON_SALE || item.status === CONSTANTS.ITEM_STATUS.SOLD) &&
        item.seller_status === CONSTANTS.USER_STATUS.NORMAL;
    });
    res.render('favorites', { title: '我的想要', items: items });
  });
}

module.exports = {
  toggle: toggle,
  list: list
};
