// 图片上传：商品图片（F5 发布、F11 编辑，每件最多 9 张）和头像（F20，1 张）
// 图片先放在内存里，按文件开头的字节判断真实格式（不相信浏览器报的类型和文件名），
// 整张表单校验通过后才写入 public/uploads/，文件名随机生成。
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var multer = require('multer');

var UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');
var MAX_SIZE = 2 * 1024 * 1024;
var MAX_ITEM_IMAGES = 9;
var LOCAL_URL = /^\/uploads\/[a-f0-9]{32}\.(jpg|png|gif|webp)$/;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// 头像（F20）：字段 image，1 张
var avatarParser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: 1, fields: 20, fieldSize: 20 * 1024 }
}).single('image');

// 商品图片（F5、F11）：字段 images，最多 9 张；编辑时要删除的旧图片 id 放在 removeImages 字段里
var itemParser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: MAX_ITEM_IMAGES, fields: 40, fieldSize: 20 * 1024 }
}).array('images', MAX_ITEM_IMAGES);

// 解析 multipart 表单；文件过大、张数过多等问题不直接报错，记在 req.uploadError 里，由表单校验统一提示
function avatarImage(req, res, next) {
  avatarParser(req, res, function (err) {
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

function itemImages(req, res, next) {
  itemParser(req, res, function (err) {
    if (!err) {
      return next();
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        req.uploadError = '每张图片不能超过 2MB';
      } else if (err.code === 'LIMIT_FILE_COUNT') {
        req.uploadError = '每件商品最多 ' + MAX_ITEM_IMAGES + ' 张图片';
      } else {
        req.uploadError = '图片上传失败，请重新选择';
      }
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

// 校验头像上传结果，把错误写进 errors.image
function check(req, errors) {
  if (req.uploadError) {
    errors.image = req.uploadError;
  } else if (req.file && !detectType(req.file.buffer)) {
    errors.image = '只能上传 JPG、PNG、GIF、WEBP 格式的图片';
  }
}

// 校验商品图片上传结果（每一张都按文件头判断格式），把错误写进 errors.images
function checkMany(req, errors) {
  if (req.uploadError) {
    errors.images = req.uploadError;
    return;
  }
  (req.files || []).some(function (file, index) {
    if (!detectType(file.buffer)) {
      errors.images = '只能上传 JPG、PNG、GIF、WEBP 格式的图片（第 ' + (index + 1) + ' 张不是）';
      return true;
    }
    return false;
  });
}

// 写入磁盘，回调得到图片地址 /uploads/xxx.jpg
function save(file, callback) {
  var name = crypto.randomBytes(16).toString('hex') + '.' + detectType(file.buffer);
  fs.writeFile(path.join(UPLOAD_DIR, name), file.buffer, function (err) {
    callback(err, err ? null : '/uploads/' + name);
  });
}

// 依次写入多张图片，回调得到地址数组；中途失败时删掉已写入的
function saveAll(files, callback) {
  var urls = [];
  function next(index) {
    if (index >= files.length) {
      return callback(null, urls);
    }
    save(files[index], function (err, url) {
      if (err) {
        urls.forEach(remove);
        return callback(err);
      }
      urls.push(url);
      next(index + 1);
    });
  }
  next(0);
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
  MAX_ITEM_IMAGES: MAX_ITEM_IMAGES,
  avatarImage: avatarImage,
  itemImages: itemImages,
  rosterFile: rosterFile,
  detectType: detectType,
  check: check,
  checkMany: checkMany,
  save: save,
  saveAll: saveAll,
  remove: remove
};
