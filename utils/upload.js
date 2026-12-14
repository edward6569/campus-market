// 商品图片上传（F5 发布、F11 编辑）
// 图片先放在内存里，按文件开头的字节判断真实格式（不相信浏览器报的类型和文件名），
// 整张表单校验通过后才写入 public/uploads/，文件名随机生成。
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var multer = require('multer');

var UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');
var MAX_SIZE = 2 * 1024 * 1024;
var LOCAL_URL = /^\/uploads\/[a-f0-9]{32}\.(jpg|png|gif|webp)$/;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

var parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: 1, fields: 20, fieldSize: 20 * 1024 }
}).single('image');

// 解析 multipart 表单；文件过大等问题不直接报错，记在 req.uploadError 里，由表单校验统一提示
function itemImage(req, res, next) {
  parser(req, res, function (err) {
    if (!err) {
      return next();
    }
    if (err instanceof multer.MulterError) {
      req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? '图片不能超过 2MB' : '只能上传一张图片';
      return next();
    }
    next(err);
  });
}

// 按文件头判断格式，不是这四种图片返回 null
function detectType(buf) {
  if (!buf || buf.length < 12) {
    return null;
  }
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
    return 'jpg';
  }
  if (buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a') {
    return 'png';
  }
  if (buf.slice(0, 4).toString('ascii') === 'GIF8') {
    return 'gif';
  }
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    return 'webp';
  }
  return null;
}

// 校验上传结果，把错误写进 errors.image
function check(req, errors) {
  if (req.uploadError) {
    errors.image = req.uploadError;
  } else if (req.file && !detectType(req.file.buffer)) {
    errors.image = '只能上传 JPG、PNG、GIF、WEBP 格式的图片';
  }
}

// 写入磁盘，回调得到图片地址 /uploads/xxx.jpg
function save(file, callback) {
  var name = crypto.randomBytes(16).toString('hex') + '.' + detectType(file.buffer);
  fs.writeFile(path.join(UPLOAD_DIR, name), file.buffer, function (err) {
    callback(err, err ? null : '/uploads/' + name);
  });
}

// 删除本站上传的图片；其他地址（旧数据里的外部链接、默认图）不处理
function remove(url) {
  if (url && LOCAL_URL.test(url)) {
    fs.unlink(path.join(UPLOAD_DIR, url.slice('/uploads/'.length)), function () {});
  }
}

// F17 名单文件：只放内存，不落盘，最大 2MB
var rosterParser = multer({
  storage: multer.memoryStorage(),
  // 浏览器按 UTF-8 发送中文文件名（如“25级计应2年1班.xls”），操作记录里要显示原文件名
  defParamCharset: 'utf8',
  limits: { fileSize: MAX_SIZE, files: 1, fields: 5 }
}).single('file');

function rosterFile(req, res, next) {
  rosterParser(req, res, function (err) {
    if (!err) {
      return next();
    }
    if (err instanceof multer.MulterError) {
      req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? '名单文件不能超过 2MB' : '只能上传一个名单文件';
      return next();
    }
    next(err);
  });
}

module.exports = {
  UPLOAD_DIR: UPLOAD_DIR,
  itemImage: itemImage,
  rosterFile: rosterFile,
  detectType: detectType,
  check: check,
  save: save,
  remove: remove
};
