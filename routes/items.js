// 商品、留言、想要、发起私信、购买请求（R08–R18、R34）
var express = require('express');
var auth = require('../middlewares/auth');
var upload = require('../utils/upload');
var itemController = require('../controllers/itemController');
var messageController = require('../controllers/messageController');
var favoriteController = require('../controllers/favoriteController');
var reportController = require('../controllers/reportController');
var chatController = require('../controllers/chatController');
var orderController = require('../controllers/orderController');
var checkId = require('./param');

var router = express.Router();
router.param('id', checkId);

// 注意：/items/publish、/items/my 必须写在 /items/:id 之前
router.get('/items/publish', auth.requireMember, itemController.showPublish);
router.post('/items', auth.requireMember, upload.itemImages, itemController.publish);
router.get('/items/my', auth.requireMember, itemController.myItems);

router.get('/items/:id', itemController.detail);
router.get('/items/:id/edit', auth.requireMember, itemController.showEdit);
router.post('/items/:id/edit', auth.requireMember, upload.itemImages, itemController.edit);
router.post('/items/:id/status', auth.requireMember, itemController.changeStatus);
router.post('/items/:id/messages', auth.requireMember, messageController.create);
router.post('/items/:id/favorite', auth.requireMember, favoriteController.toggle);
router.get('/favorites', auth.requireMember, favoriteController.list);
router.post('/items/:id/chat', auth.requireMember, chatController.start);
router.post('/items/:id/buy', auth.requireMember, orderController.buy);

router.post('/messages/:id/delete', auth.requireMember, messageController.remove);
router.post('/items/:id/report', auth.requireMember, reportController.reportItem);
router.post('/messages/:id/report', auth.requireMember, reportController.reportMessage);

module.exports = router;
