// F26 交易、F27 评价（R35–R41）
var express = require('express');
var auth = require('../middlewares/auth');
var orderController = require('../controllers/orderController');
var checkId = require('./param');

var router = express.Router();
router.param('id', checkId);

router.get('/orders', auth.requireMember, orderController.index);
router.get('/orders/bought', auth.requireMember, orderController.bought);
router.get('/orders/sold', auth.requireMember, orderController.sold);
router.post('/orders/:id/accept', auth.requireMember, orderController.accept);
router.post('/orders/:id/reject', auth.requireMember, orderController.reject);
router.post('/orders/:id/cancel', auth.requireMember, orderController.cancel);
router.post('/orders/:id/review', auth.requireMember, orderController.review);

module.exports = router;
