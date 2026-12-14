// 首页（R01）
var express = require('express');
var homeController = require('../controllers/homeController');

var router = express.Router();

router.get('/', homeController.index);

module.exports = router;
