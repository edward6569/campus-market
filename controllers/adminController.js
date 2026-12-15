// 管理后台：F13 分类管理、F14 用户管理、F15 违规下架、F16 封禁用户、F17 学生名单、F19 操作记录、F22 举报处理、F23 删除留言、F24 密码重置
var db = require('../config/db');
var categoryModel = require('../models/categoryModel');
var userModel = require('../models/userModel');
var itemModel = require('../models/itemModel');
var adminLogModel = require('../models/adminLogModel');
var studentModel = require('../models/studentModel');
var messageModel = require('../models/messageModel');
var reportModel = require('../models/reportModel');
var resetModel = require('../models/passwordResetModel');
var resetController = require('./resetController');
var roster = require('../utils/roster');
var validate = require('../utils/validate');
var CONSTANTS = require('../utils/constants');

// ---------- F13 分类管理 ----------

function renderCategories(res, next, options) {
  categoryModel.listAll(function (err, categories) {
    if (err) {
      return next(err);
    }
    res.render('admin/categories', {
      title: '分类管理',
      categories: categories,
      error: options.error || null,
      form: options.form || {},
      editForm: options.editForm || null
    });
  });
}

function categoryForm(body) {
  var form = { name: validate.str(body.name), sortOrder: validate.str(body.sortOrder) };
  var error = null;
  if (!validate.between(form.name, 1, 10)) {
    error = '分类名称需要 1–10 个字';
  } else if (!/^\d{1,3}$/.test(form.sortOrder)) {
    error = '排序号需要是 0–999 的整数';
  }
  return { form: form, error: error };
}

function categories(req, res, next) {
  renderCategories(res, next, {});
}

function createCategory(req, res, next) {
  var parsed = categoryForm(req.body);
  if (parsed.error) {
    return renderCategories(res, next, { error: parsed.error, form: parsed.form });
  }
  categoryModel.nameTaken(parsed.form.name, 0, function (err, taken) {
    if (err) {
      return next(err);
    }
    if (taken) {
      return renderCategories(res, next, { error: '分类名称“' + parsed.form.name + '”已存在', form: parsed.form });
    }
    categoryModel.create(parsed.form.name, Number(parsed.form.sortOrder), function (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        return renderCategories(res, next, { error: '分类名称“' + parsed.form.name + '”已存在', form: parsed.form });
      }
      if (err) {
        return next(err);
      }
      req.flash('success', '已新增分类“' + parsed.form.name + '”');
      res.redirect('/admin/categories');
    });
  });
}

function updateCategory(req, res, next) {
  var id = validate.toId(req.params.id);
  categoryModel.findById(id, function (err, category) {
    if (err) {
      return next(err);
    }
    if (!category) {
      return res.status(404).render('404');
    }
    var parsed = categoryForm(req.body);
    var editForm = { id: category.id, name: parsed.form.name, sortOrder: parsed.form.sortOrder };
    if (parsed.error) {
      return renderCategories(res, next, { error: parsed.error, editForm: editForm });
    }
    categoryModel.nameTaken(parsed.form.name, category.id, function (err, taken) {
      if (err) {
        return next(err);
      }
      if (taken) {
        return renderCategories(res, next, { error: '分类名称“' + parsed.form.name + '”已存在', editForm: editForm });
      }
      categoryModel.update(category.id, parsed.form.name, Number(parsed.form.sortOrder), function (err) {
        if (err && err.code === 'ER_DUP_ENTRY') {
          return renderCategories(res, next, { error: '分类名称“' + parsed.form.name + '”已存在', editForm: editForm });
        }
        if (err) {
          return next(err);
        }
        req.flash('success', '分类已修改');
        res.redirect('/admin/categories');
      });
    });
  });
}

function toggleCategory(req, res, next) {
  var id = validate.toId(req.params.id);
  categoryModel.toggle(id, function (err, affected) {
    if (err) {
      return next(err);
    }
    if (affected === 0) {
      return res.status(404).render('404');
    }
    req.flash('success', '分类状态已切换');
    res.redirect('/admin/categories');
  });
}

function deleteCategory(req, res, next) {
  var id = validate.toId(req.params.id);
  categoryModel.remove(id, function (err, result) {
    if (err) {
      return next(err);
    }
    if (result.inUse) {
      req.flash('error', '该分类下还有商品，只能停用');
    } else if (result.affectedRows === 0) {
      return res.status(404).render('404');
    } else {
      req.flash('success', '分类已删除');
    }
    res.redirect('/admin/categories');
  });
}

// ---------- F17 学生名单 ----------

function students(req, res, next) {
  var q = validate.str(req.query.q).slice(0, 20);
  studentModel.stats(function (err, stat) {
    if (err) {
      return next(err);
    }
    studentModel.search(q, function (err, list) {
      if (err) {
        return next(err);
      }
      res.render('admin/students', { title: '学生名单', students: list, stat: stat, q: q, limit: studentModel.LIST_LIMIT });
    });
  });
}

// 上传教务系统导出的名单（xls / xlsx / csv），写入名单并记录操作
function importStudents(req, res, next) {
  function fail(message) {
    req.flash('error', message);
    res.redirect('/admin/students');
  }
  if (req.uploadError) {
    return fail(req.uploadError);
  }
  if (!req.file || !req.file.size) {
    return fail('请选择名单文件');
  }
  var parsed;
  try {
    parsed = roster.extractStudents(roster.toRows(req.file.buffer, req.file.originalname));
  } catch (e) {
    return fail(e.message);
  }
  if (!parsed.students.length) {
    return fail('名单里没有找到有效的学生（学号需为数字，姓名不能为空）');
  }
  var fileName = (req.file.originalname || '').slice(0, 40);
  db.withTransaction(function (conn, done) {
    studentModel.upsertMany(conn, parsed.students, function (err, added, updated) {
      if (err) {
        return done(err);
      }
      adminLogModel.create(conn, {
        adminId: req.user.id, action: 'import', targetType: 'student', targetId: 0,
        reason: ('导入名单 ' + fileName + '：新增 ' + added + '，更新 ' + updated).slice(0, 100)
      }, function (err) {
        done(err, { added: added, updated: updated });
      });
    });
  }, function (err, result) {
    if (err) {
      return next(err);
    }
    // 保存一份到 data/students.local.csv，npm run initdb 重建数据库后自动导回
    try {
      roster.saveLocal(parsed.students);
    } catch (e) {
      console.error(e);
    }
    var msg = '导入完成：名单共 ' + parsed.students.length + ' 人，新增 ' + result.added + ' 人，已存在（更新姓名）' + result.updated + ' 人';
    if (parsed.skipped.length) {
      msg += '；跳过 ' + parsed.skipped.length + ' 行（' + parsed.skipped.slice(0, 5).join('、') + (parsed.skipped.length > 5 ? ' 等' : '') + '）';
    }
    req.flash('success', msg);
    res.redirect('/admin/students');
  });
}

// F17：删除名单中还没注册的学生（导错名单时使用）
function deleteStudent(req, res, next) {
  var studentNo = validate.str(req.body.studentNo);
  if (!/^\d{1,20}$/.test(studentNo)) {
    return res.status(404).render('404');
  }
  studentModel.findWithUser(studentNo, function (err, student) {
    if (err) {
      return next(err);
    }
    if (!student) {
      return res.status(404).render('404');
    }
    if (student.user_id) {
      req.flash('error', '学号 ' + studentNo + ' 已经注册，不能从名单中删除（如需停用请封禁该用户）');
      return res.redirect('/admin/students');
    }
    db.withTransaction(function (conn, done) {
      studentModel.deleteUnregistered(conn, studentNo, function (err, deleted) {
        if (err || !deleted) {
          return done(err, 0);
        }
        adminLogModel.create(conn, {
          adminId: req.user.id, action: 'delete_student', targetType: 'student', targetId: 0,
          reason: ('删除名单学生 ' + student.student_no + ' ' + student.real_name).slice(0, 100)
        }, function (err) {
          done(err, 1);
        });
      });
    }, function (err, deleted) {
      if (err) {
        return next(err);
      }
      if (!deleted) {
        req.flash('error', '学号 ' + studentNo + ' 刚刚被注册，不能删除');
        return res.redirect('/admin/students');
      }
      try {
        roster.removeLocal(studentNo);
      } catch (e) {
        console.error(e);
      }
      req.flash('success', '已从名单中删除 ' + student.student_no + ' ' + student.real_name);
      res.redirect('/admin/students');
    });
  });
}

// ---------- F19 操作记录 ----------

function logs(req, res, next) {
  var action = validate.str(req.query.action);
  if (!Object.prototype.hasOwnProperty.call(adminLogModel.ACTIONS, action)) {
    action = '';
  }
  var page = validate.toId(validate.str(req.query.page)) || 1;
  adminLogModel.list(action, page, function (err, result) {
    if (err) {
      return next(err);
    }
    res.render('admin/logs', {
      title: '操作记录',
      logs: result.logs,
      total: result.total,
      page: result.page,
      pages: result.pages,
      action: action,
      ACTIONS: adminLogModel.ACTIONS
    });
  });
}

// ---------- F14 用户管理 ----------

function users(req, res, next) {
  var q = validate.str(req.query.q).slice(0, 20);
  userModel.search(q, function (err, list) {
    if (err) {
      return next(err);
    }
    res.render('admin/users', { title: '用户管理', users: list, q: q });
  });
}

function userDetail(req, res, next) {
  var id = validate.toId(req.params.id);
  userModel.findDetailForAdmin(id, function (err, profile) {
    if (err) {
      return next(err);
    }
    if (!profile) {
      return res.status(404).render('404');
    }
    itemModel.listByUser(profile.id, function (err, items) {
      if (err) {
        return next(err);
      }
      res.render('admin/user-detail', { title: '用户详情', profile: profile, items: items });
    });
  });
}

// ---------- F16 封禁 / 解封 ----------

function readReason(req) {
  var reason = validate.str(req.body.reason);
  return validate.between(reason, 2, 100) ? reason : null;
}

function ban(req, res, next) {
  var id = validate.toId(req.params.id);
  var back = '/admin/users/' + id;
  userModel.findDetailForAdmin(id, function (err, target) {
    if (err) {
      return next(err);
    }
    // findDetailForAdmin 只查普通用户：管理员（包括自己）不能被封禁
    if (!target) {
      return res.status(404).render('404');
    }
    var reason = readReason(req);
    if (!reason) {
      req.flash('error', '封禁原因需要 2–100 个字');
      return res.redirect(back);
    }
    db.withTransaction(function (conn, done) {
      userModel.ban(conn, target.id, reason, function (err, affected) {
        if (err) {
          return done(err);
        }
        if (affected === 0) {
          return done(null, 0);
        }
        adminLogModel.create(conn, {
          adminId: req.user.id, action: 'ban', targetType: 'user', targetId: target.id, reason: reason
        }, function (err) {
          done(err, 1);
        });
      });
    }, function (err, changed) {
      if (err) {
        return next(err);
      }
      req.flash(changed ? 'success' : 'error', changed ? '已封禁用户“' + target.nickname + '”' : '该用户已经是封禁状态');
      res.redirect(back);
    });
  });
}

function unban(req, res, next) {
  var id = validate.toId(req.params.id);
  var back = '/admin/users/' + id;
  userModel.findDetailForAdmin(id, function (err, target) {
    if (err) {
      return next(err);
    }
    if (!target) {
      return res.status(404).render('404');
    }
    db.withTransaction(function (conn, done) {
      userModel.unban(conn, target.id, function (err, affected) {
        if (err) {
          return done(err);
        }
        if (affected === 0) {
          return done(null, 0);
        }
        adminLogModel.create(conn, {
          adminId: req.user.id, action: 'unban', targetType: 'user', targetId: target.id
        }, function (err) {
          done(err, 1);
        });
      });
    }, function (err, changed) {
      if (err) {
        return next(err);
      }
      req.flash(changed ? 'success' : 'error', changed ? '已解封用户“' + target.nickname + '”' : '该用户没有被封禁');
      res.redirect(back);
    });
  });
}

// ---------- F15 违规下架 / 恢复 ----------

function items(req, res, next) {
  itemModel.listTakenDown(function (err, list) {
    if (err) {
      return next(err);
    }
    res.render('admin/items', { title: '违规商品', items: list });
  });
}

function takedown(req, res, next) {
  var id = validate.toId(req.params.id);
  var back = validate.safeNext(req.body.back);
  itemModel.findById(id, function (err, item) {
    if (err) {
      return next(err);
    }
    if (!item) {
      return res.status(404).render('404');
    }
    var reason = readReason(req);
    if (!reason) {
      req.flash('error', '下架原因需要 2–100 个字');
      return res.redirect(back);
    }
    if (item.status === CONSTANTS.ITEM_STATUS.SOLD || item.status === CONSTANTS.ITEM_STATUS.TAKEN_DOWN) {
      req.flash('error', '“' + CONSTANTS.STATUS_TEXT[item.status] + '”的商品不能违规下架');
      return res.redirect(back);
    }
    db.withTransaction(function (conn, done) {
      itemModel.takedown(conn, item.id, reason, function (err, affected) {
        if (err) {
          return done(err);
        }
        if (affected === 0) {
          return done(null, 0);
        }
        adminLogModel.create(conn, {
          adminId: req.user.id, action: 'takedown', targetType: 'item', targetId: item.id, reason: reason
        }, function (err) {
          done(err, 1);
        });
      });
    }, function (err, changed) {
      if (err) {
        return next(err);
      }
      req.flash(changed ? 'success' : 'error', changed ? '已违规下架“' + item.title + '”' : '商品状态已变化，未能下架');
      res.redirect(back);
    });
  });
}

function restore(req, res, next) {
  var id = validate.toId(req.params.id);
  var back = validate.safeNext(req.body.back);
  itemModel.findById(id, function (err, item) {
    if (err) {
      return next(err);
    }
    if (!item) {
      return res.status(404).render('404');
    }
    db.withTransaction(function (conn, done) {
      itemModel.restore(conn, item.id, function (err, affected) {
        if (err) {
          return done(err);
        }
        if (affected === 0) {
          return done(null, 0);
        }
        adminLogModel.create(conn, {
          adminId: req.user.id, action: 'restore', targetType: 'item', targetId: item.id
        }, function (err) {
          done(err, 1);
        });
      });
    }, function (err, changed) {
      if (err) {
        return next(err);
      }
      req.flash(changed ? 'success' : 'error', changed ? '已恢复“' + item.title + '”，状态变为已下架' : '该商品不是违规下架状态');
      res.redirect(back);
    });
  });
}

// ---------- F23 管理员删除留言 ----------

// 删除留言并写操作记录，同时把针对这条留言的待处理举报标记为已处理；callback(err, 是否删除)
function removeMessage(adminId, message, reason, callback) {
  db.withTransaction(function (conn, done) {
    messageModel.removeByAdmin(conn, message.id, function (err, deleted) {
      if (err || !deleted) {
        return done(err, 0);
      }
      adminLogModel.create(conn, {
        adminId: adminId, action: 'delete_message', targetType: 'message', targetId: message.id,
        reason: (reason + '｜留言：' + message.content).slice(0, 100)
      }, function (err) {
        if (err) {
          return done(err);
        }
        reportModel.resolveTarget(conn, 'message', message.id, adminId, reason, function (err) {
          done(err, 1);
        });
      });
    });
  }, callback);
}

function deleteMessage(req, res, next) {
  var id = validate.toId(req.params.id);
  messageModel.findById(id, function (err, message) {
    if (err) {
      return next(err);
    }
    if (!message) {
      return res.status(404).render('404');
    }
    var back = '/items/' + message.item_id + '#messages';
    var reason = readReason(req);
    if (!reason) {
      req.flash('error', '删除原因需要 2–100 个字');
      return res.redirect(back);
    }
    removeMessage(req.user.id, message, reason, function (err, deleted) {
      if (err) {
        return next(err);
      }
      req.flash(deleted ? 'success' : 'error', deleted ? '已删除该留言' : '留言已经不存在');
      res.redirect(back);
    });
  });
}

// ---------- F22 举报处理 ----------

function reports(req, res, next) {
  var status = ['0', '1', '2'].indexOf(validate.str(req.query.status)) === -1 ? 0 : Number(req.query.status);
  reportModel.stats(function (err, counts) {
    if (err) {
      return next(err);
    }
    reportModel.list(status, function (err, list) {
      if (err) {
        return next(err);
      }
      res.render('admin/reports', { title: '举报处理', reports: list, status: status, counts: counts, limit: reportModel.LIST_LIMIT });
    });
  });
}

// 处理举报：商品 → 违规下架；留言 → 删除。对象已经不在（已下架、已删除）时只标记为已处理
function handleReport(req, res, next) {
  var id = validate.toId(req.params.id);
  var back = '/admin/reports';
  reportModel.findById(id, function (err, report) {
    if (err) {
      return next(err);
    }
    if (!report) {
      return res.status(404).render('404');
    }
    if (report.status !== 0) {
      req.flash('error', '这条举报已经处理过了');
      return res.redirect(back);
    }
    var reason = readReason(req);
    if (!reason) {
      req.flash('error', '处理说明需要 2–100 个字');
      return res.redirect(back);
    }
    function finish(err, text) {
      if (err) {
        return next(err);
      }
      req.flash('success', text);
      res.redirect(back);
    }
    function onlyResolve(text) {
      db.withTransaction(function (conn, done) {
        reportModel.resolveTarget(conn, report.target_type, report.target_id, req.user.id, reason, done);
      }, function (err) {
        finish(err, text);
      });
    }
    if (report.target_type === 'message') {
      return messageModel.findById(report.target_id, function (err, message) {
        if (err) {
          return next(err);
        }
        if (!message) {
          return onlyResolve('留言已经被删除，举报已标记为已处理');
        }
        removeMessage(req.user.id, message, reason, function (err) {
          finish(err, '已删除被举报的留言，相关举报已处理');
        });
      });
    }
    itemModel.findById(report.target_id, function (err, item) {
      if (err) {
        return next(err);
      }
      if (!item || (item.status !== CONSTANTS.ITEM_STATUS.ON_SALE && item.status !== CONSTANTS.ITEM_STATUS.OFF_SHELF)) {
        return onlyResolve('商品当前为“' + (item ? CONSTANTS.STATUS_TEXT[item.status] : '不存在') + '”，举报已标记为已处理');
      }
      db.withTransaction(function (conn, done) {
        itemModel.takedown(conn, item.id, reason, function (err, affected) {
          if (err || !affected) {
            return done(err);
          }
          adminLogModel.create(conn, {
            adminId: req.user.id, action: 'takedown', targetType: 'item', targetId: item.id, reason: reason
          }, function (err) {
            if (err) {
              return done(err);
            }
            reportModel.resolveTarget(conn, 'item', item.id, req.user.id, reason, done);
          });
        });
      }, function (err) {
        finish(err, '已违规下架“' + item.title + '”，相关举报已处理');
      });
    });
  });
}

function dismissReport(req, res, next) {
  var id = validate.toId(req.params.id);
  var note = validate.str(req.body.note) || '经核实未发现违规';
  if (note.length > 100) {
    req.flash('error', '驳回理由不能超过 100 字');
    return res.redirect('/admin/reports');
  }
  reportModel.findById(id, function (err, report) {
    if (err) {
      return next(err);
    }
    if (!report) {
      return res.status(404).render('404');
    }
    db.withTransaction(function (conn, done) {
      reportModel.dismiss(conn, report.id, req.user.id, note, function (err, changed) {
        if (err || !changed) {
          return done(err, 0);
        }
        adminLogModel.create(conn, {
          adminId: req.user.id, action: 'dismiss_report', targetType: 'report', targetId: report.id, reason: note
        }, function (err) {
          done(err, 1);
        });
      });
    }, function (err, changed) {
      if (err) {
        return next(err);
      }
      req.flash(changed ? 'success' : 'error', changed ? '已驳回这条举报' : '这条举报已经处理过了');
      res.redirect('/admin/reports');
    });
  });
}

// ---------- F24 密码重置 ----------

function resets(req, res, next) {
  var pending = validate.str(req.query.view) !== 'done';
  resetModel.list(pending, function (err, list) {
    if (err) {
      return next(err);
    }
    res.render('admin/resets', {
      title: '密码重置', resets: list, pending: pending, limit: resetModel.LIST_LIMIT,
      codeMinutes: resetModel.CODE_MINUTES, maxAttempts: resetModel.MAX_ATTEMPTS
    });
  });
}

// 核实通过：生成重置码，只在这一次的提示里显示；已发过码的可以重新生成（旧码作废）
function issueReset(req, res, next) {
  var id = validate.toId(req.params.id);
  var back = '/admin/resets';
  resetModel.findById(id, function (err, reset) {
    if (err) {
      return next(err);
    }
    if (!reset) {
      return res.status(404).render('404');
    }
    var code = resetController.newCode();
    db.withTransaction(function (conn, done) {
      resetModel.issue(conn, reset.id, reset.user_id, req.user.id, resetController.hashCode(code), function (err, changed) {
        if (err || !changed) {
          return done(err, 0);
        }
        adminLogModel.create(conn, {
          adminId: req.user.id, action: 'reset_issue', targetType: 'user', targetId: reset.user_id,
          reason: '申请 #' + reset.id + '，核实后发放重置码'
        }, function (err) {
          done(err, 1);
        });
      });
    }, function (err, changed) {
      if (err) {
        return next(err);
      }
      if (!changed) {
        req.flash('error', '这条申请已经处理完了，不能发放重置码');
        return res.redirect(back);
      }
      req.flash('success', '已为“' + reset.nickname + '（' + reset.username + '）”生成重置码 ' + code + '，' +
        resetModel.CODE_MINUTES + ' 分钟内有效，只显示这一次，请当面告知本人');
      res.redirect(back + '?view=done');
    });
  });
}

function rejectReset(req, res, next) {
  var id = validate.toId(req.params.id);
  var back = '/admin/resets';
  var note = validate.str(req.body.note) || '未能核实是本人';
  if (validate.charLen(note) > 100) {
    req.flash('error', '驳回理由不能超过 100 字');
    return res.redirect(back);
  }
  resetModel.findById(id, function (err, reset) {
    if (err) {
      return next(err);
    }
    if (!reset) {
      return res.status(404).render('404');
    }
    db.withTransaction(function (conn, done) {
      resetModel.reject(conn, reset.id, req.user.id, note, function (err, changed) {
        if (err || !changed) {
          return done(err, 0);
        }
        adminLogModel.create(conn, {
          adminId: req.user.id, action: 'reset_reject', targetType: 'user', targetId: reset.user_id,
          reason: ('申请 #' + reset.id + '：' + note).slice(0, 100)
        }, function (err) {
          done(err, 1);
        });
      });
    }, function (err, changed) {
      if (err) {
        return next(err);
      }
      req.flash(changed ? 'success' : 'error', changed ? '已驳回这条申请，已发出的重置码同时作废' : '这条申请已经处理完了');
      res.redirect(back);
    });
  });
}

module.exports = {
  resets: resets,
  issueReset: issueReset,
  rejectReset: rejectReset,
  deleteMessage: deleteMessage,
  reports: reports,
  handleReport: handleReport,
  dismissReport: dismissReport,
  students: students,
  importStudents: importStudents,
  deleteStudent: deleteStudent,
  logs: logs,
  categories: categories,
  createCategory: createCategory,
  updateCategory: updateCategory,
  toggleCategory: toggleCategory,
  deleteCategory: deleteCategory,
  users: users,
  userDetail: userDetail,
  ban: ban,
  unban: unban,
  items: items,
  takedown: takedown,
  restore: restore
};
