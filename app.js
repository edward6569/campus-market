// 入口：中间件、路由挂载、404 与错误处理
require('dotenv').config({ quiet: true });

var path = require('path');
var express = require('express');
var session = require('express-session');
var auth = require('./middlewares/auth');
var viewHelpers = require('./utils/view-helpers');

if (!process.env.SESSION_SECRET) {
  console.error('缺少 SESSION_SECRET：请把 .env.example 复制为 .env 并填写一串随机字符');
  process.exit(1);
}

var app = express();

// 不在响应头里暴露使用的框架
app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
Object.keys(viewHelpers).forEach(function (name) {
  app.locals[name] = viewHelpers[name];
});

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  // 不设 maxAge：登录状态保持到退出或关闭浏览器（F4）
  cookie: { httpOnly: true, sameSite: 'lax' }
}));
app.use(auth.flash);
app.use(auth.loadUser);

app.use('/', require('./routes/index'));
app.use('/', require('./routes/users'));
app.use('/', require('./routes/items'));
app.use('/', require('./routes/chats'));
app.use('/admin', require('./routes/admin'));

// 404（NF7）
app.use(function (req, res) {
  res.status(404).render('404');
});

// 错误处理：记录日志，不把程序错误信息显示给用户
app.use(function (err, req, res, next) {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  res.status(500).render('error');
});

var port = Number(process.env.PORT || 3000);
app.listen(port, function () {
  console.log('校园闲置集市已启动：http://localhost:' + port);
});
