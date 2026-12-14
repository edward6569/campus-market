// 管理后台：F13 分类管理、F14 用户管理、F15 违规下架、F16 封禁用户
var db = require('../config/db');
var categoryModel = require('../models/categoryModel');
var userModel = require('../models/userModel');
var itemModel = require('../models/itemModel');
var adminLogModel = require('../models/adminLogModel');
var studentModel = require('../models/studentModel');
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

module.exports = {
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
