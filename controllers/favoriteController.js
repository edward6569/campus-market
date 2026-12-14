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
    var back = '/items/' + item.id;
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

module.exports = {
  toggle: toggle
};
