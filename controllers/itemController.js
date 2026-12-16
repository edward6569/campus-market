// 商品：F2 详情、F5 发布、F6 我的发布、F7 状态流转、F11 编辑
var categoryModel = require('../models/categoryModel');
var itemModel = require('../models/itemModel');
var messageModel = require('../models/messageModel');
var favoriteModel = require('../models/favoriteModel');
var orderModel = require('../models/orderModel');
var validate = require('../utils/validate');
var upload = require('../utils/upload');
var auth = require('../middlewares/auth');
var CONSTANTS = require('../utils/constants');

var STATUS = CONSTANTS.ITEM_STATUS;

// F7 允许的状态变化，不在表里的一律拒绝
var TRANSITIONS = {
  sold: { from: STATUS.ON_SALE, to: STATUS.SOLD, text: '已标记为已售出' },
  off: { from: STATUS.ON_SALE, to: STATUS.OFF_SHELF, text: '已下架' },
  on: { from: STATUS.OFF_SHELF, to: STATUS.ON_SALE, text: '已重新上架' }
};

function isEditable(item) {
  return item.status === STATUS.ON_SALE || item.status === STATUS.OFF_SHELF;
}

// 发布人本人和管理员可以看到任何状态；其他人只能看在售和已售出，且卖家没被封禁
function canView(item, user) {
  if (user && (user.id === item.user_id || auth.isAdmin(user))) {
    return true;
  }
  var listed = item.status === STATUS.ON_SALE || item.status === STATUS.SOLD;
  return listed && item.seller_status === CONSTANTS.USER_STATUS.NORMAL;
}

// 渲染发布 / 编辑表单（同一个模板）；编辑时 options.images 为商品现有的图片
function renderForm(res, next, options) {
  categoryModel.listEnabled(function (err, categories) {
    if (err) {
      return next(err);
    }
    res.render('item-form', {
      title: options.item ? '编辑商品' : '发布闲置',
      item: options.item || null,
      images: options.images || [],
      maxImages: upload.MAX_ITEM_IMAGES,
      form: options.form,
      errors: options.errors,
      categories: categories
    });
  });
}

// 分类必须存在且启用
function checkCategory(form, errors, callback) {
  if (errors.categoryId) {
    return callback(null);
  }
  categoryModel.findById(Number(form.categoryId), function (err, category) {
    if (err) {
      return callback(err);
    }
    if (!category || category.is_enabled !== 1) {
      errors.categoryId = '请选择有效的分类';
    }
    callback(null);
  });
}

// 校验上传的图片（格式、大小、张数）；keptCount 为编辑时保留的旧图片张数。
// 表单其他内容有误时，提示重新选择（浏览器不会保留已选的文件）
function checkImages(req, errors, keptCount) {
  var files = req.files || [];
  upload.checkMany(req, errors);
  if (!errors.images && keptCount + files.length > upload.MAX_ITEM_IMAGES) {
    errors.images = '每件商品最多 ' + upload.MAX_ITEM_IMAGES + ' 张图片' +
      (keptCount ? '：已保留 ' + keptCount + ' 张，最多还能添加 ' + (upload.MAX_ITEM_IMAGES - keptCount) + ' 张' : '');
  }
  if (files.length && !errors.images && validate.hasErrors(errors)) {
    errors.images = '表单其他内容有误，请重新选择图片';
  }
}

function showPublish(req, res, next) {
  renderForm(res, next, { form: {}, errors: {} });
}

function publish(req, res, next) {
  var parsed = validate.itemForm(req.body);
  checkCategory(parsed.form, parsed.errors, function (err) {
    if (err) {
      return next(err);
    }
    checkImages(req, parsed.errors, 0);
    if (validate.hasErrors(parsed.errors)) {
      return renderForm(res, next, { form: parsed.form, errors: parsed.errors });
    }
    upload.saveAll(req.files || [], function (err, imageUrls) {
      if (err) {
        return next(err);
      }
      itemModel.create(req.user.id, parsed.form, imageUrls, function (err) {
        if (err) {
          imageUrls.forEach(upload.remove);
          return next(err);
        }
        req.flash('success', '发布成功');
        res.redirect('/items/my');
      });
    });
  });
}

function myItems(req, res, next) {
  itemModel.listByUser(req.user.id, function (err, items) {
    if (err) {
      return next(err);
    }
    // 每件商品待处理的购买请求数（F26）
    orderModel.countPendingByItem(req.user.id, function (err, pending) {
      if (err) {
        return next(err);
      }
      res.render('my-items', { title: '我的发布', items: items, pending: pending });
    });
  });
}

function detail(req, res, next) {
  var id = validate.toId(req.params.id);
  var user = req.user;
  itemModel.findDetail(id, function (err, item) {
    if (err) {
      return next(err);
    }
    if (!item) {
      return res.status(404).render('404');
    }
    if (!canView(item, user)) {
      return res.render('item-offline', { title: '宝贝已下架' });
    }
    var isOwner = !!user && user.id === item.user_id;
    var isAdmin = auth.isAdmin(user);

    // 浏览量：发布人本人和管理员查看不计入
    function countView(callback) {
      if (isOwner || isAdmin) {
        return callback(null);
      }
      itemModel.addView(item.id, function (err) {
        if (!err) {
          item.views = item.views + 1;
        }
        callback(err);
      });
    }

    countView(function (err) {
      if (err) {
        return next(err);
      }
      itemModel.listImages(item.id, function (err, images) {
        if (err) {
          return next(err);
        }
        // 没有图片记录但有封面地址时（早于多图功能的旧数据），把封面当作唯一一张
        if (!images.length && item.image_url) {
          images = [{ id: 0, url: item.image_url, sort_order: 0 }];
        }
        messageModel.listByItem(item.id, function (err, messages) {
          if (err) {
            return next(err);
          }
          function render(favorited, myOrder, pendingOrders) {
            res.render('item-detail', {
              title: item.title,
              item: item,
              images: images,
              messages: messages,
              isOwner: isOwner,
              isAdmin: isAdmin,
              favorited: favorited,
              myOrder: myOrder,
              pendingOrders: pendingOrders,
              onSale: item.status === STATUS.ON_SALE && item.seller_status === CONSTANTS.USER_STATUS.NORMAL
            });
          }
          if (!user || isAdmin) {
            return render(false, null, 0);
          }
          // 发布人：显示待处理的购买请求数（F26）
          if (isOwner) {
            return orderModel.countPendingByItem(user.id, function (err, map) {
              if (err) {
                return next(err);
              }
              render(false, null, map[item.id] || 0);
            });
          }
          favoriteModel.exists(user.id, item.id, function (err, favorited) {
            if (err) {
              return next(err);
            }
            // 买家：自己在这件商品上最近的一笔交易（等待确认、已买下等）
            orderModel.findLatestForBuyer(item.id, user.id, function (err, myOrder) {
              if (err) {
                return next(err);
              }
              render(favorited, myOrder, 0);
            });
          });
        });
      });
    });
  });
}

// 编辑前的检查：存在、本人、状态允许
function loadOwnEditable(req, res, next, callback) {
  var id = validate.toId(req.params.id);
  itemModel.findById(id, function (err, item) {
    if (err) {
      return next(err);
    }
    if (!item) {
      return res.status(404).render('404');
    }
    if (item.user_id !== req.user.id) {
      return res.status(403).render('403', { message: '只能编辑自己发布的商品' });
    }
    if (!isEditable(item)) {
      req.flash('error', '“' + CONSTANTS.STATUS_TEXT[item.status] + '”的商品不能编辑');
      return res.redirect('/items/my');
    }
    callback(item);
  });
}

function showEdit(req, res, next) {
  loadOwnEditable(req, res, next, function (item) {
    itemModel.listImages(item.id, function (err, images) {
      if (err) {
        return next(err);
      }
      renderForm(res, next, {
        item: item,
        images: images,
        form: {
          title: item.title,
          categoryId: String(item.category_id),
          price: item.price,
          conditionLevel: String(item.condition_level),
          description: item.description
        },
        errors: {}
      });
    });
  });
}

function edit(req, res, next) {
  loadOwnEditable(req, res, next, function (item) {
    itemModel.listImages(item.id, function (err, images) {
      if (err) {
        return next(err);
      }
      var parsed = validate.itemForm(req.body);
      var keptCount = images.filter(function (img) {
        return parsed.form.removeImages.indexOf(img.id) === -1;
      }).length;
      checkCategory(parsed.form, parsed.errors, function (err) {
        if (err) {
          return next(err);
        }
        checkImages(req, parsed.errors, keptCount);
        if (validate.hasErrors(parsed.errors)) {
          return renderForm(res, next, { item: item, images: images, form: parsed.form, errors: parsed.errors });
        }
        upload.saveAll(req.files || [], function (err, newUrls) {
          if (err) {
            return next(err);
          }
          itemModel.update(item.id, req.user.id, parsed.form, parsed.form.removeImages, newUrls, function (err, result) {
            if (err) {
              newUrls.forEach(upload.remove);
              return next(err);
            }
            if (result.affected === 0) {
              newUrls.forEach(upload.remove);
              req.flash('error', result.tooMany ? '图片已超过 ' + upload.MAX_ITEM_IMAGES + ' 张，未能保存，请重新编辑' : '商品状态已变化，未能保存');
              return res.redirect(result.tooMany ? '/items/' + item.id + '/edit' : '/items/my');
            }
            // 删除的旧图片在提交成功后才从磁盘删掉
            result.removedUrls.forEach(upload.remove);
            req.flash('success', '修改已保存');
            res.redirect('/items/' + item.id);
          });
        });
      });
    });
  });
}

// F7：UPDATE 条件同时带 user_id 和原状态；影响 0 行时再区分 404 / 403 / 状态不允许
function changeStatus(req, res, next) {
  var id = validate.toId(req.params.id);
  var action = validate.str(req.body.action);
  // 只认表里自己的键，避免 constructor、__proto__ 等原型链上的名字被当成合法操作（M4 T-F7-12）
  var transition = Object.prototype.hasOwnProperty.call(TRANSITIONS, action) ? TRANSITIONS[action] : null;
  if (!transition) {
    req.flash('error', '不支持的操作');
    return res.redirect('/items/my');
  }
  itemModel.changeStatus(id, req.user.id, transition.from, transition.to, function (err, affected) {
    if (err) {
      return next(err);
    }
    if (affected === 1) {
      req.flash('success', transition.text);
      return res.redirect('/items/my');
    }
    itemModel.findById(id, function (err, item) {
      if (err) {
        return next(err);
      }
      if (!item) {
        return res.status(404).render('404');
      }
      if (item.user_id !== req.user.id) {
        return res.status(403).render('403', { message: '只能修改自己发布的商品' });
      }
      req.flash('error', '“' + CONSTANTS.STATUS_TEXT[item.status] + '”的商品不能执行这个操作');
      res.redirect('/items/my');
    });
  });
}

module.exports = {
  canView: canView,
  showPublish: showPublish,
  publish: publish,
  myItems: myItems,
  detail: detail,
  showEdit: showEdit,
  edit: edit,
  changeStatus: changeStatus
};
