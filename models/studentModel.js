// 在校学生名单（F3 学生认证）
var db = require('../config/db');

function findByNoAndName(studentNo, realName, callback) {
  db.query(
    'SELECT student_no, real_name FROM students WHERE student_no = ? AND real_name = ?',
    [studentNo, realName],
    function (err, rows) {
      if (err) {
        return callback(err);
      }
      callback(null, rows[0] || null);
    }
  );
}

module.exports = {
  findByNoAndName: findByNoAndName
};
