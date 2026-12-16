// 用户模块：F3 注册、F4 登录与退出、F10 个人主页、F20 修改资料、F21 修改密码、F25 手机号
var bcrypt = require('bcryptjs');
var studentModel = require('../models/studentModel');
var userModel = require('../models/userModel');
var captchaModel = require('../models/captchaModel');
var reviewModel = require('../models/reviewModel');
var itemModel = require('../models/itemModel');
var validate = require('../utils/validate');
var auth = require('../middlewares/auth');
var CONSTANTS = require('../utils/constants');
var upload = require('../utils/upload');

var BCRYPT_ROUNDS = 10;
// 用户名不存在时也做一次同样耗时的比对，避免通过响应时间猜出哪些用户名已注册
var DUMMY_HASH = bcrypt.hashSync('campus-market-dummy-password', BCRYPT_ROUNDS);

var NICKNAME_TAKEN = '昵称已被使用，请换一个';

// 唯一约束冲突时 MySQL 的报错形如 Duplicate entry 'x' for key 'users.uk_users_phone'，取出索引名
function dupKey(err) {
  var m = /for key '(?:[^'.]+\.)?([^']+)'$/.exec(err.message || '');
  return m ? m[1] : '';
}

function showRegister(req, res) {
  res.render('register', { title: '注册', form: {}, errors: {} });
}

function register(req, res, next) {
  var form = {
    studentNo: validate.str(req.body.studentNo),
    realName: validate.str(req.body.realName),
    username: validate.str(req.body.username),
    nickname: validate.str(req.body.nickname),
    phone: validate.phone(req.body.phone)
  };
  // 密码不去空格，原样使用
  var password = typeof req.body.password === 'string' ? req.body.password : '';
  var password2 = typeof req.body.password2 === 'string' ? req.body.password2 : '';
  var errors = {};

  if (!validate.between(form.studentNo, 1, 20)) {
    errors.studentNo = '请填写学号';
  }
  if (!validate.between(form.realName, 1, 20)) {
    errors.realName = '请填写真实姓名';
  }
  if (!validate.isUsername(form.username)) {
    errors.username = '用户名需要 4–20 位，只能是字母、数字、下划线';
  }
  if (!validate.between(form.nickname, 1, 12)) {
    errors.nickname = '昵称需要 1–12 个字';
  }
  if (!validate.isPhone(form.phone)) {
    errors.phone = '请填写 11 位手机号';
  }
  if (!validate.isPassword(password)) {
    errors.password = validate.PASSWORD_RULE;
  } else if (password !== password2) {
    errors.password2 = '两次输入的密码不一致';
  }

  function fail() {
    res.render('register', { title: '注册', form: form, errors: errors });
  }

  // 先核对验证码（不论对错都作废），通过后才查询学生名单和账号，防止用程序批量试探学号
  captchaModel.verify(req.sessionID, 'register', validate.str(req.body.captcha), function (err, captchaOk) {
    if (err) {
      return next(err);
    }
    if (!captchaOk) {
      errors.captcha = validate.str(req.body.captcha) ? '验证码错误或已过期，请重新输入' : '请输入验证码';
    }
    if (validate.hasErrors(errors)) {
      return fail();
    }
    checkAndCreate();
  });

  function checkAndCreate() {
    studentModel.findByNoAndName(form.studentNo, form.realName, function (err, student) {
      if (err) {
        return next(err);
      }
      if (!student) {
        errors.studentNo = '学号与姓名不匹配，只有本校在校学生可以注册';
        return fail();
      }
      userModel.findByStudentNo(form.studentNo, function (err, existing) {
        if (err) {
          return next(err);
        }
        if (existing) {
          errors.studentNo = '该学号已注册';
          return fail();
        }
        userModel.findByUsername(form.username, function (err, sameName) {
          if (err) {
            return next(err);
          }
          if (sameName) {
            errors.username = '用户名已被注册';
            return fail();
          }
          userModel.findByNickname(form.nickname, 0, function (err, sameNickname) {
            if (err) {
              return next(err);
            }
            if (sameNickname) {
              errors.nickname = NICKNAME_TAKEN;
              return fail();
            }
            checkPhoneAndCreate();
          });
        });
      });
    });
  }

  function checkPhoneAndCreate() {
    userModel.findByPhone(form.phone, 0, function (err, samePhone) {
      if (err) {
        return next(err);
      }
      if (samePhone) {
        errors.phone = '该手机号已被注册';
        return fail();
      }
      bcrypt.hash(password, BCRYPT_ROUNDS, function (err, hash) {
        if (err) {
          return next(err);
        }
        userModel.create({
          studentNo: form.studentNo,
          username: form.username,
          passwordHash: hash,
          nickname: form.nickname,
          phone: form.phone
        }, function (err) {
          // 两人同时提交时，由唯一约束兜底；按冲突的索引名判断是哪一项
          if (err && err.code === 'ER_DUP_ENTRY') {
            var key = dupKey(err);
            if (key === 'uk_users_student_no') {
              errors.studentNo = '该学号已注册';
            } else if (key === 'uk_users_phone') {
              errors.phone = '该手机号已被注册';
            } else if (key === 'uk_users_nickname') {
              errors.nickname = NICKNAME_TAKEN;
            } else {
              errors.username = '用户名已被注册';
            }
            return fail();
          }
          if (err) {
            return next(err);
          }
          req.flash('success', '注册成功，请登录');
          res.redirect('/login');
        });
      });
    });
  }
}

function showLogin(req, res) {
  if (req.user) {
    return res.redirect('/');
  }
  res.render('login', {
    title: '登录',
    error: null,
    username: '',
    next: validate.safeNext(req.query.next)
  });
}

function login(req, res, next) {
  var username = validate.str(req.body.username);
  var password = typeof req.body.password === 'string' ? req.body.password : '';
  var nextUrl = validate.safeNext(req.body.next);

  function fail(message) {
    res.render('login', { title: '登录', error: message, username: username, next: nextUrl });
  }

  // 先核对验证码（不论对错都作废），通过后才比对密码，防止用程序反复猜密码
  captchaModel.verify(req.sessionID, 'login', validate.str(req.body.captcha), function (err, captchaOk) {
    if (err) {
      return next(err);
    }
    if (!captchaOk) {
      return fail(validate.str(req.body.captcha) ? '验证码错误或已过期，请重新输入' : '请输入验证码');
    }
    if (!username || !password) {
      return fail('请输入用户名和密码');
    }
    checkPassword();
  });

  function checkPassword() {
    userModel.findByUsername(username, function (err, user) {
      if (err) {
        return next(err);
      }
      if (!user) {
        return bcrypt.compare(password, DUMMY_HASH, function () {
          fail('用户名或密码错误');
        });
      }
      bcrypt.compare(password, user.password_hash, function (err, ok) {
        if (err) {
          return next(err);
        }
        if (!ok) {
          return fail('用户名或密码错误');
        }
        if (user.status === CONSTANTS.USER_STATUS.BANNED) {
          return fail('账号已被封禁，原因：' + (user.ban_reason || '违反平台规定'));
        }
        // 登录成功后换一个新的 session id，防止会话固定攻击
        req.session.regenerate(function (err) {
          if (err) {
            return next(err);
          }
          req.session.userId = user.id;
          req.session.pwdTag = auth.passwordTag(user.password_hash);
          res.redirect(nextUrl);
        });
      });
    });
  }
}

function logout(req, res, next) {
  req.session.destroy(function (err) {
    if (err) {
      return next(err);
    }
    res.clearCookie('connect.sid');
    res.redirect('/');
  });
}

// F10 个人主页
function home(req, res, next) {
  var id = validate.toId(req.params.id);
  userModel.findById(id, function (err, user) {
    if (err) {
      return next(err);
    }
    if (!user || user.role === CONSTANTS.ROLE.ADMIN) {
      return res.status(404).render('404');
    }
    var banned = user.status === CONSTANTS.USER_STATUS.BANNED;
    if (banned && !auth.isAdmin(req.user)) {
      return res.render('user-home', { title: user.nickname, profile: user, banned: true, items: [], soldCount: 0, reviews: null });
    }
    // 管理员查看被封禁用户时，仍显示其在售商品（M1 F10“除管理员外”；M4 T-F10-06）
    var listItems = banned ? itemModel.listOnSaleByUser : itemModel.listPublicByUser;
    listItems(user.id, function (err, items) {
      if (err) {
        return next(err);
      }
      itemModel.countSoldByUser(user.id, function (err, soldCount) {
        if (err) {
          return next(err);
        }
        // 收到的交易评价（F27）
        reviewModel.summaryFor(user.id, function (err, reviews) {
          if (err) {
            return next(err);
          }
          res.render('user-home', {
            title: user.nickname,
            profile: user,
            banned: banned,
            items: items,
            soldCount: soldCount,
            reviews: reviews
          });
        });
      });
    });
  });
}

// ---------- F21 修改密码 ----------

function renderPassword(res, errors, status) {
  res.status(status || 200).render('password', { title: '修改密码', errors: errors });
}

function showPassword(req, res) {
  renderPassword(res, {});
}

function changePassword(req, res, next) {
  // 密码不去空格，原样使用；出错时不回显任何密码
  function field(name) {
    return typeof req.body[name] === 'string' ? req.body[name] : '';
  }
  var oldPassword = field('oldPassword');
  var newPassword = field('newPassword');
  var newPassword2 = field('newPassword2');
  var errors = {};
  if (!oldPassword) {
    errors.oldPassword = '请输入原密码';
  }
  if (!validate.isPassword(newPassword)) {
    errors.newPassword = '新' + validate.PASSWORD_RULE;
  } else if (newPassword === oldPassword) {
    errors.newPassword = '新密码不能与原密码相同';
  } else if (newPassword !== newPassword2) {
    errors.newPassword2 = '两次输入的新密码不一致';
  }
  if (validate.hasErrors(errors)) {
    return renderPassword(res, errors, 400);
  }
  bcrypt.compare(oldPassword, req.user.password_hash, function (err, ok) {
    if (err) {
      return next(err);
    }
    if (!ok) {
      return renderPassword(res, { oldPassword: '原密码不正确' }, 400);
    }
    bcrypt.hash(newPassword, BCRYPT_ROUNDS, function (err, hash) {
      if (err) {
        return next(err);
      }
      userModel.updatePassword(req.user.id, hash, function (err) {
        if (err) {
          return next(err);
        }
        // 当前这次登录换上新的指纹，继续有效；其他设备上的登录在下一次访问时退出
        req.session.pwdTag = auth.passwordTag(hash);
        req.flash('success', '密码已修改，其他设备上的登录已失效');
        res.redirect(auth.isAdmin(req.user) ? '/admin' : '/users/' + req.user.id);
      });
    });
  });
}

// ---------- F20 修改资料 ----------

function renderProfile(res, form, errors, status) {
  res.status(status || 200).render('profile', { title: '修改资料', form: form, errors: errors });
}

function showProfile(req, res) {
  renderProfile(res, { nickname: req.user.nickname, phone: req.user.phone || '' }, {});
}

function updateProfile(req, res, next) {
  var form = {
    nickname: validate.str(req.body.nickname),
    phone: validate.phone(req.body.phone),
    removeAvatar: req.body.removeAvatar === '1'
  };
  var errors = {};
  if (!validate.between(form.nickname, 1, 12)) {
    errors.nickname = '昵称需要 1–12 个字';
  }
  if (!validate.isPhone(form.phone)) {
    errors.phone = '请填写 11 位手机号';
  }
  upload.check(req, errors);
  if (req.file && !errors.image && validate.hasErrors(errors)) {
    errors.image = '表单其他内容有误，请重新选择头像';
  }
  if (validate.hasErrors(errors)) {
    return renderProfile(res, form, errors, 400);
  }
  var oldAvatar = req.user.avatar_url;
  // 昵称或手机号已被别的账号使用：都提示出来，头像需要重新选择
  function taken(nicknameTaken, phoneTaken) {
    if (nicknameTaken) {
      errors.nickname = NICKNAME_TAKEN;
    }
    if (phoneTaken) {
      errors.phone = '该手机号已被其他账号使用';
    }
    if (req.file) {
      errors.image = '表单其他内容有误，请重新选择头像';
    }
    renderProfile(res, form, errors, 400);
  }
  function saved(err, newUrl) {
    if (err) {
      return next(err);
    }
    var avatarUrl = newUrl || (form.removeAvatar ? null : oldAvatar);
    userModel.updateProfile(req.user.id, form.nickname, avatarUrl, form.phone, function (err) {
      // 两人同时改成同一个昵称或号码时，由唯一约束兜底
      if (err && err.code === 'ER_DUP_ENTRY') {
        upload.remove(newUrl);
        return taken(dupKey(err) === 'uk_users_nickname', dupKey(err) === 'uk_users_phone');
      }
      if (err) {
        upload.remove(newUrl);
        return next(err);
      }
      if (oldAvatar && oldAvatar !== avatarUrl) {
        upload.remove(oldAvatar);
      }
      req.flash('success', '资料已保存');
      res.redirect('/users/' + req.user.id);
    });
  }
  userModel.findByNickname(form.nickname, req.user.id, function (err, sameNickname) {
    if (err) {
      return next(err);
    }
    userModel.findByPhone(form.phone, req.user.id, function (err, samePhone) {
      if (err) {
        return next(err);
      }
      if (sameNickname || samePhone) {
        return taken(!!sameNickname, !!samePhone);
      }
      if (req.file) {
        return upload.save(req.file, saved);
      }
      saved(null, null);
    });
  });
}

module.exports = {
  showPassword: showPassword,
  changePassword: changePassword,
  showProfile: showProfile,
  updateProfile: updateProfile,
  showRegister: showRegister,
  register: register,
  showLogin: showLogin,
  login: login,
  logout: logout,
  home: home
};
