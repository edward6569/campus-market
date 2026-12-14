// 注册、登录、退出、个人主页（R02–R07）
var express = require('express');
var userController = require('../controllers/userController');
var checkId = require('./param');

var router = express.Router();
router.param('id', checkId);

router.get('/register', userController.showRegister);
router.post('/register', userController.register);
router.get('/login', userController.showLogin);
router.post('/login', userController.login);
router.post('/logout', userController.logout);
router.get('/users/:id', userController.home);

module.exports = router;
