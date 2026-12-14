// 商品：F2 详情、F5 发布、F6 我的发布、F7 状态流转、F11 编辑
var categoryModel = require('../models/categoryModel');
var itemModel = require('../models/itemModel');
var messageModel = require('../models/messageModel');
var favoriteModel = require('../models/favoriteModel');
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

// 渲染发布 / 编辑表单（同一个模板）
function renderForm(res, next, options) {
  categoryModel.listEnabled(function (err, categories) {
    if (err) {
      return next(err);
    }
    res.render('item-form', {
      title: options.item ? '编辑商品' : '发布闲置',
      item: options.item || null,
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

// 校验上传的图片；表单其他内容有误时，提示重新选择（浏览器不会保留已选的文件）
function checkImage(req, errors) {
  upload.check(req, errors);
  if (req.file && !errors.image && validate.hasErrors(errors)) {
    errors.image = '表单其他内容有误，请重新选择图片';
  }
}

// 有新图片时写入磁盘，回调得到地址；没有时得到 null
function saveImage(file, callback) {
  if (!file) {
    return callback(null, null);
  }
  upload.save(file, callback);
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
    checkImage(req, parsed.errors);
    if (validate.hasErrors(parsed.errors)) {
      return renderForm(res, next, { form: parsed.form, errors: parsed.errors });
    }
    saveImage(req.file, function (err, imageUrl) {
      if (err) {
        return next(err);
      }
      parsed.form.imageUrl = imageUrl;
      itemModel.create(req.user.id, parsed.form, function (err) {
        if (err) {
          upload.remove(imageUrl);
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
    res.render('my-items', { title: '我的发布', items: items });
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
      messageModel.listByItem(item.id, function (err, messages) {
        if (err) {
          return next(err);
        }
        function render(favorited) {
          res.render('item-detail', {
            title: item.title,
            item: item,
            messages: messages,
            isOwner: isOwner,
            isAdmin: isAdmin,
            favorited: favorited,
            onSale: item.status === STATUS.ON_SALE && item.seller_status === CONSTANTS.USER_STATUS.NORMAL
          });
        }
        if (!user || isAdmin) {
          return render(false);
        }
        favoriteModel.exists(user.id, item.id, function (err, favorited) {
          if (err) {
            return next(err);
          }
          render(favorited);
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
    renderForm(res, next, {
      item: item,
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
}

function edit(req, res, next) {
  loadOwnEditable(req, res, next, function (item) {
    var parsed = validate.itemForm(req.body);
    checkCategory(parsed.form, parsed.errors, function (err) {
      if (err) {
        return next(err);
      }
      checkImage(req, parsed.errors);
      if (validate.hasErrors(parsed.errors)) {
        return renderForm(res, next, { item: item, form: parsed.form, errors: parsed.errors });
      }
      saveImage(req.file, function (err, newUrl) {
        if (err) {
          return next(err);
        }
        // 换了新图或勾选删除时，旧图不再使用；否则保留原图
        var dropOld = !!newUrl || parsed.form.removeImage;
        parsed.form.imageUrl = newUrl || (dropOld ? null : item.image_url);
        itemModel.update(item.id, req.user.id, parsed.form, function (err, affected) {
          if (err) {
            upload.remove(newUrl);
            return next(err);
          }
          if (affected === 0) {
            upload.remove(newUrl);
            req.flash('error', '商品状态已变化，未能保存');
            return res.redirect('/items/my');
          }
          if (dropOld) {
            upload.remove(item.image_url);
          }
          req.flash('success', '修改已保存');
          res.redirect('/items/' + item.id);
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
