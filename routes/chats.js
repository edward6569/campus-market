// 我的私信、对话（R19–R21）
var express = require('express');
var auth = require('../middlewares/auth');
var chatController = require('../controllers/chatController');
var checkId = require('./param');

var router = express.Router();
router.param('id', checkId);

router.get('/chats', auth.requireMember, chatController.list);
router.get('/chats/:id', auth.requireMember, chatController.show);
router.post('/chats/:id/messages', auth.requireMember, chatController.send);

module.exports = router;
