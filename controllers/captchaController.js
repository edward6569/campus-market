// 图形验证码图片（R33 GET /captcha/:scene，F3 注册、F4 登录）
var svgCaptcha = require('svg-captcha');
var captchaModel = require('../models/captchaModel');

var SCENES = { login: true, register: true };

// 生成 4 位验证码图片。字符画成路径而不是文字，页面源码里看不到答案；
// 去掉 0/o、1/l/i 等容易看错的字符；大小写不限
function image(req, res, next) {
  var scene = req.params.scene;
  if (!Object.prototype.hasOwnProperty.call(SCENES, scene)) {
    return res.status(404).render('404');
  }
  var captcha = svgCaptcha.create({
    size: 4,
    ignoreChars: '0oO1iIlLjJ9gqQ',
    noise: 2,
    color: false,
    background: '#fff8d6',
    width: 120,
    height: 44,
    fontSize: 46
  });
  // 记一个标记，让未登录的访客也有会话，验证码按会话 id 保存
  req.session.captcha = true;
  captchaModel.save(req.sessionID, scene, captcha.text.toLowerCase(), function (err) {
    if (err) {
      return next(err);
    }
    res.set({
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
    });
    res.send(captcha.data);
  });
}

module.exports = {
  image: image
};
