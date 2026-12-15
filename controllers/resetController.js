// F24 忘记密码：用户提交申请（R29、R30），凭管理员发放的重置码设置新密码（R31、R32）
// 管理员的核实、发码、驳回在 adminController
var crypto = require('crypto');
var bcrypt = require('bcryptjs');
var resetModel = require('../models/passwordResetModel');
var validate = require('../utils/validate');
var CONSTANTS = require('../utils/constants');

var BCRYPT_ROUNDS = 10;
// 重置码用的字符：去掉容易看错的 0、O、1、I、L
var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var CODE_LENGTH = 8;

// 生成 8 位重置码，显示为 XXXX-XXXX
function newCode() {
  var code = '';
  for (var i = 0; i < CODE_LENGTH; i++) {
    code += CODE_CHARS.charAt(crypto.randomInt(CODE_CHARS.length));
  }
  return code.slice(0, 4) + '-' + code.slice(4);
}

// 用户输入的码：去掉空格和短横线，转成大写
function normalizeCode(text) {
  return validate.str(text).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashCode(code) {
  return crypto.createHash('sha256').update(normalizeCode(code)).digest('hex');
}

function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// ---------- R29、R30 提交申请 ----------

function renderForgot(res, form, errors, status) {
  res.status(status || 200).render('forgot', { title: '忘记密码', form: form, errors: errors });
}

function showForgot(req, res) {
  if (req.user) {
    return res.redirect('/');
  }
  renderForgot(res, {}, {});
}

function submitForgot(req, res, next) {
  if (req.user) {
    return res.redirect('/');
  }
  var form = {
    username: validate.str(req.body.username),
    studentNo: validate.str(req.body.studentNo),
    realName: validate.str(req.body.realName),
    note: validate.str(req.body.note)
  };
  var errors = {};
  if (!validate.isUsername(form.username)) {
    errors.username = '请填写正确的用户名';
  }
  if (!validate.between(form.studentNo, 1, 20)) {
    errors.studentNo = '请填写学号';
  }
  if (!validate.between(form.realName, 1, 20)) {
    errors.realName = '请填写真实姓名';
  }
  if (validate.charLen(form.note) > 100) {
    errors.note = '说明不能超过 100 字';
  }
  if (validate.hasErrors(errors)) {
    return renderForgot(res, form, errors, 400);
  }
  // 三项对不上、账号已封禁、已有待核实的申请时都给出同样的提示，不透露哪个用户名存在
  function done() {
    req.flash('success', '申请已提交。信息无误时，请带上学生证联系管理员当面核实，领取重置码。');
    res.redirect('/reset');
  }
  resetModel.findMatchingUser(form.username, form.studentNo, form.realName, function (err, user) {
    if (err) {
      return next(err);
    }
    if (!user || user.status !== CONSTANTS.USER_STATUS.NORMAL) {
      return done();
    }
    resetModel.createIfNone(user.id, form.note, function (err) {
      if (err) {
        return next(err);
      }
      done();
    });
  });
}

// ---------- R31、R32 凭码重置 ----------

function renderReset(res, username, errors, status) {
  res.status(status || 200).render('reset', { title: '设置新密码', username: username, errors: errors });
}

function showReset(req, res) {
  if (req.user) {
    return res.redirect('/');
  }
  renderReset(res, '', {});
}

function submitReset(req, res, next) {
  if (req.user) {
    return res.redirect('/');
  }
  var username = validate.str(req.body.username);
  var code = normalizeCode(req.body.code);
  var newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
  var newPassword2 = typeof req.body.newPassword2 === 'string' ? req.body.newPassword2 : '';
  var errors = {};
  if (!validate.isUsername(username)) {
    errors.username = '请填写正确的用户名';
  }
  if (code.length !== CODE_LENGTH) {
    errors.code = '重置码是 8 位字母和数字';
  }
  if (newPassword.length < 6 || newPassword.length > 20) {
    errors.newPassword = '新密码需要 6–20 位';
  } else if (newPassword !== newPassword2) {
    errors.newPassword2 = '两次输入的新密码不一致';
  }
  if (validate.hasErrors(errors)) {
    return renderReset(res, username, errors, 400);
  }
  var invalid = { code: '重置码无效或已过期，请联系管理员重新核实' };
  resetModel.findIssuedByUsername(username, function (err, reset) {
    if (err) {
      return next(err);
    }
    if (!reset || !reset.code_valid || reset.user_status !== CONSTANTS.USER_STATUS.NORMAL) {
      return renderReset(res, username, invalid, 400);
    }
    if (!sameHash(hashCode(code), reset.code_hash)) {
      return resetModel.addAttempt(reset.id, function (err) {
        if (err) {
          return next(err);
        }
        renderReset(res, username, invalid, 400);
      });
    }
    bcrypt.hash(newPassword, BCRYPT_ROUNDS, function (err, hash) {
      if (err) {
        return next(err);
      }
      resetModel.complete(reset.id, reset.user_id, hash, function (err, changed) {
        if (err) {
          return next(err);
        }
        if (!changed) {
          return renderReset(res, username, invalid, 400);
        }
        // 密码散列变了，loadUser 比对密码指纹时会让所有已登录的设备退出
        req.flash('success', '密码已重置，请用新密码登录');
        res.redirect('/login');
      });
    });
  });
}

module.exports = {
  newCode: newCode,
  hashCode: hashCode,
  showForgot: showForgot,
  submitForgot: submitForgot,
  showReset: showReset,
  submitReset: submitReset
};
