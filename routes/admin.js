// 管理后台（A01–A24），整个路由都要求管理员身份
var express = require('express');
var auth = require('../middlewares/auth');
var adminController = require('../controllers/adminController');
var upload = require('../utils/upload');
var checkId = require('./param');

var router = express.Router();
router.use(auth.requireAdmin);
router.param('id', checkId);

router.get('/', function (req, res) {
  res.redirect('/admin/categories');
});

router.get('/categories', adminController.categories);
router.post('/categories', adminController.createCategory);
router.post('/categories/:id/edit', adminController.updateCategory);
router.post('/categories/:id/toggle', adminController.toggleCategory);
router.post('/categories/:id/delete', adminController.deleteCategory);

router.get('/users', adminController.users);
router.get('/users/:id', adminController.userDetail);
router.post('/users/:id/ban', adminController.ban);
router.post('/users/:id/unban', adminController.unban);

router.get('/students', adminController.students);
router.post('/students/import', upload.rosterFile, adminController.importStudents);
router.post('/students/delete', adminController.deleteStudent);

router.get('/logs', adminController.logs);

router.post('/messages/:id/delete', adminController.deleteMessage);

router.get('/reports', adminController.reports);
router.post('/reports/:id/handle', adminController.handleReport);
router.post('/reports/:id/dismiss', adminController.dismissReport);

router.get('/resets', adminController.resets);
router.post('/resets/:id/issue', adminController.issueReset);
router.post('/resets/:id/reject', adminController.rejectReset);

router.get('/items', adminController.items);
router.post('/items/:id/takedown', adminController.takedown);
router.post('/items/:id/restore', adminController.restore);

module.exports = router;
