// F1 首页：分类筛选、关键字搜索、分页
var categoryModel = require('../models/categoryModel');
var itemModel = require('../models/itemModel');
var validate = require('../utils/validate');

function index(req, res, next) {
  var q = validate.str(req.query.q).slice(0, 30);
  var categoryId = validate.toId(validate.str(req.query.category));
  var page = validate.toId(validate.str(req.query.page)) || 1;

  categoryModel.listEnabled(function (err, categories) {
    if (err) {
      return next(err);
    }
    itemModel.listPublic({ categoryId: categoryId, q: q, page: page }, function (err, result) {
      if (err) {
        return next(err);
      }
      res.render('index', {
        title: '首页',
        items: result.items,
        total: result.total,
        page: result.page,
        pages: result.pages,
        categories: categories,
        currentCategory: categoryId,
        q: q
      });
    });
  });
}

module.exports = {
  index: index
};
