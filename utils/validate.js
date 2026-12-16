// 表单校验公共函数
var CONSTANTS = require('./constants');

// 取表单字段：只接受字符串，去掉首尾空格；数组等其他类型一律当作空字符串
function str(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// 按字符计数（中文、表情都算 1 个字）
function charLen(text) {
  return Array.from(text || '').length;
}

function between(text, min, max) {
  var n = charLen(text);
  return n >= min && n <= max;
}

function isUsername(text) {
  return /^[A-Za-z0-9_]{4,20}$/.test(text);
}

// F25 手机号：去掉空格和短横线后，1 开头、第二位 3–9 的 11 位数字
function phone(value) {
  return str(value).replace(/[\s-]/g, '');
}

function isPhone(text) {
  return /^1[3-9][0-9]{9}$/.test(text);
}

// 密码（F3 注册、F21 修改密码、F24 重置密码）：8–20 位，同时包含大写字母、小写字母和数字；其他字符不限
var PASSWORD_RULE = '密码需要 8–20 位，且同时包含大写字母、小写字母和数字';

function isPassword(text) {
  return typeof text === 'string' && text.length >= 8 && text.length <= 20 &&
    /[A-Z]/.test(text) && /[a-z]/.test(text) && /[0-9]/.test(text);
}

// 0–99999.99，最多两位小数
function isPrice(text) {
  return /^\d{1,5}(\.\d{1,2})?$/.test(text);
}

// 路径参数里的 id：必须是正整数
function toId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) {
    return null;
  }
  var n = Number(value);
  return n <= 4294967295 ? n : null;
}

// 多选框提交的 id：可能是一个字符串，也可能是数组；只保留正整数 id，去掉重复
function idList(value) {
  var list = Array.isArray(value) ? value : [value];
  var ids = [];
  list.forEach(function (v) {
    var id = toId(v);
    if (id !== null && ids.indexOf(id) === -1) {
      ids.push(id);
    }
  });
  return ids;
}

// LIKE 查询参数：转义 % 和 _，再在两边加 %
function likeParam(text) {
  return '%' + text.replace(/[\\%_]/g, '\\$&') + '%';
}

// 登录后跳转的地址：只允许站内相对路径，防止跳到外站
function safeNext(value) {
  if (typeof value === 'string' && /^\/(?![\/\\])/.test(value) && value.indexOf('\\') === -1) {
    return value;
  }
  return '/';
}

// 商品表单（F5 发布、F11 编辑共用）
function itemForm(body) {
  var form = {
    title: str(body.title),
    categoryId: str(body.categoryId),
    price: str(body.price),
    conditionLevel: str(body.conditionLevel),
    // 编辑时勾选要删除的旧图片（可多选），只保留合法 id、去掉重复
    removeImages: idList(body.removeImages),
    description: str(body.description)
  };
  var errors = {};
  if (!between(form.title, 2, 30)) {
    errors.title = '标题需要 2–30 个字';
  }
  if (toId(form.categoryId) === null) {
    errors.categoryId = '请选择分类';
  }
  if (!isPrice(form.price)) {
    errors.price = '价格需为 0–99999.99 之间的数字，最多两位小数';
  }
  if (!CONSTANTS.CONDITIONS[form.conditionLevel]) {
    errors.conditionLevel = '请选择成色';
  }
  if (!between(form.description, 5, 500)) {
    errors.description = '描述需要 5–500 个字';
  }
  return { form: form, errors: errors };
}

function hasErrors(errors) {
  return Object.keys(errors).length > 0;
}

module.exports = {
  str: str,
  charLen: charLen,
  between: between,
  isUsername: isUsername,
  phone: phone,
  isPhone: isPhone,
  PASSWORD_RULE: PASSWORD_RULE,
  isPassword: isPassword,
  isPrice: isPrice,
  toId: toId,
  idList: idList,
  likeParam: likeParam,
  safeNext: safeNext,
  itemForm: itemForm,
  hasErrors: hasErrors
};
