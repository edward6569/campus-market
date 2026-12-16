// 登录相关中间件（NF4、NF11）
var userModel = require('../models/userModel');
var chatModel = require('../models/chatModel');
var reportModel = require('../models/reportModel');
var resetModel = require('../models/passwordResetModel');
var orderModel = require('../models/orderModel');
var crypto = require('crypto');
var CONSTANTS = require('../utils/constants');

// 密码指纹（F21）：登录时记在 session 里；改密码后散列值变化，其他设备上的旧登录随之失效
function passwordTag(hash) {
  return crypto.createHash('sha256').update(String(hash)).digest('hex').slice(0, 16);
}

// 一次性提示：上一个请求放进 session，这一个请求取出来显示
function flash(req, res, next) {
  // 顶部导航用来标出当前所在的页面
  res.locals.currentPath = req.path;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  req.flash = function (type, text) {
    req.session.flash = { type: type, text: text };
  };
  next();
}

// 每个请求都重新从数据库读取当前用户，被封禁时立即踢下线（NF11）
function loadUser(req, res, next) {
  req.user = null;
  res.locals.currentUser = null;
  res.locals.unreadCount = 0;
  res.locals.pendingReports = 0;
  res.locals.pendingResets = 0;
  res.locals.orderReminders = { selling: 0, buying: 0 };
  if (!req.session.userId) {
    return next();
  }
  userModel.findById(req.session.userId, function (err, user) {
    if (err) {
      return next(err);
    }
    if (!user) {
      delete req.session.userId;
      return next();
    }
    if (req.session.pwdTag !== passwordTag(user.password_hash)) {
      delete req.session.userId;
      delete req.session.pwdTag;
      req.flash('error', '密码已修改，请重新登录');
      return res.redirect('/login');
    }
    if (user.status === CONSTANTS.USER_STATUS.BANNED) {
      delete req.session.userId;
      req.flash('error', '账号已被封禁，原因：' + (user.ban_reason || '违反平台规定'));
      return res.redirect('/login');
    }
    req.user = user;
    res.locals.currentUser = user;
    chatModel.countUnread(user.id, function (err, n) {
      if (err) {
        return next(err);
      }
      res.locals.unreadCount = n;
      if (user.role !== CONSTANTS.ROLE.ADMIN) {
        // 交易提醒（F26）：作为卖家待处理的请求、作为买家有变化未查看的交易
        return orderModel.countReminders(user.id, function (err, reminders) {
          if (err) {
            return next(err);
          }
          res.locals.orderReminders = reminders;
          next();
        });
      }
      // 管理员：后台导航显示待处理的举报数（F22）
      reportModel.countPending(function (err, pending) {
        if (err) {
          return next(err);
        }
        res.locals.pendingReports = pending;
        // 待核实的忘记密码申请数（F24）
        resetModel.countPending(function (err, resets) {
          if (err) {
            return next(err);
          }
          res.locals.pendingResets = resets;
          next();
        });
      });
    });
  });
}

function isAdmin(user) {
  return !!user && user.role === CONSTANTS.ROLE.ADMIN;
}

function redirectToLogin(req, res) {
  var next = req.method === 'GET' ? req.originalUrl : '/';
  res.redirect('/login?next=' + encodeURIComponent(next));
}

// 需要登录
function requireLogin(req, res, next) {
  if (!req.user) {
    return redirectToLogin(req, res);
  }
  next();
}

// 需要登录的普通用户：管理员账号只用于管理后台，不发布商品、不留言、不私信
function requireMember(req, res, next) {
  if (!req.user) {
    return redirectToLogin(req, res);
  }
  if (isAdmin(req.user)) {
    return res.status(403).render('403', { message: '管理员账号只用于管理后台，不能使用这项功能' });
  }
  next();
}

// 需要管理员
function requireAdmin(req, res, next) {
  if (!req.user) {
    return redirectToLogin(req, res);
  }
  if (!isAdmin(req.user)) {
    return res.status(403).render('403', { message: '只有管理员可以访问管理后台' });
  }
  next();
}

module.exports = {
  passwordTag: passwordTag,
  flash: flash,
  loadUser: loadUser,
  isAdmin: isAdmin,
  requireLogin: requireLogin,
  requireMember: requireMember,
  requireAdmin: requireAdmin
};
