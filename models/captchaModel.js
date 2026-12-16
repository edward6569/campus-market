// 图形验证码（F3 注册、F4 登录）：按会话和场景保存，5 分钟内有效，提交一次即作废
var db = require('../config/db');

var TTL_MINUTES = 5;

// 保存新验证码，替换本会话同一场景的旧验证码；顺便清理已过期的记录
function save(sessionId, scene, code, callback) {
  db.query('DELETE FROM captchas WHERE expires_at < NOW()', [], function (err) {
    if (err) {
      return callback(err);
    }
    db.query(
      'REPLACE INTO captchas (session_id, scene, code, expires_at) VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE)',
      [sessionId, scene, code, TTL_MINUTES],
      function (err) {
        callback(err);
      }
    );
  });
}

// 核对验证码，callback(err, 是否正确)。用一条 DELETE 判断并作废，同一张验证码只能成功使用一次；
// 填错、过期时也删除，必须换一张重新填写，不能对同一张反复猜
function verify(sessionId, scene, input, callback) {
  var code = String(input || '').toLowerCase();
  db.query(
    'DELETE FROM captchas WHERE session_id = ? AND scene = ? AND code = ? AND expires_at >= NOW()',
    [sessionId, scene, code],
    function (err, result) {
      if (err) {
        return callback(err);
      }
      if (result.affectedRows === 1) {
        return callback(null, true);
      }
      db.query('DELETE FROM captchas WHERE session_id = ? AND scene = ?', [sessionId, scene], function (err) {
        callback(err, false);
      });
    }
  );
}

module.exports = {
  TTL_MINUTES: TTL_MINUTES,
  save: save,
  verify: verify
};
