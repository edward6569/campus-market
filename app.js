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

// nosniff：浏览器按扩展名对应的类型处理上传的图片，不自行猜测内容类型
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: function (res) {
    res.set('X-Content-Type-Options', 'nosniff');
  }
}));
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
app.use('/', require('./routes/orders'));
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
  // 请求体解析等发生在 loadUser 之前，补上导航需要的变量，避免渲染错误页时再次出错（M4 T-NF7-05）
  res.locals.currentUser = res.locals.currentUser || null;
  res.locals.unreadCount = res.locals.unreadCount || 0;
  res.locals.currentPath = res.locals.currentPath || '';
  res.locals.pendingReports = res.locals.pendingReports || 0;
  res.locals.pendingResets = res.locals.pendingResets || 0;
  res.locals.orderReminders = res.locals.orderReminders || { selling: 0, buying: 0 };
  if (err instanceof URIError || err.status === 400 || err.status === 404) {
    return res.status(404).render('404');
  }
  var status = err.status === 413 ? 413 : 500;
  res.status(status).render('error', function (renderErr, html) {
    if (renderErr) {
      console.error(renderErr);
      return res.type('text/plain; charset=utf-8').send('服务器出错了，请稍后再试');
    }
    res.send(html);
  });
});

var port = Number(process.env.PORT || 3000);
app.listen(port, function () {
  console.log('校园闲置集市已启动：http://localhost:' + port);
});
