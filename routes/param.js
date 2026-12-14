// 所有路由里的 :id 必须是正整数，否则直接 404
var validate = require('../utils/validate');

module.exports = function checkId(req, res, next, id) {
  if (validate.toId(id) === null) {
    return res.status(404).render('404');
  }
  next();
};
