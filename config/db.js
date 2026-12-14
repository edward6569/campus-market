// 数据库连接池：账号密码从 .env 读取，不写在代码里（NF9）
var mysql = require('mysql2');

var pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'campus_market',
  charset: 'utf8mb4',
  timezone: '+08:00',
  dateStrings: true,
  waitForConnections: true,
  connectionLimit: 10
});

// 在一个事务里执行 work(conn, done)；done(err) 时回滚，否则提交
pool.withTransaction = function (work, callback) {
  pool.getConnection(function (err, conn) {
    if (err) {
      return callback(err);
    }
    conn.beginTransaction(function (err) {
      if (err) {
        conn.release();
        return callback(err);
      }
      work(conn, function (err, result) {
        if (err) {
          return conn.rollback(function () {
            conn.release();
            callback(err);
          });
        }
        conn.commit(function (err) {
          if (err) {
            return conn.rollback(function () {
              conn.release();
              callback(err);
            });
          }
          conn.release();
          callback(null, result);
        });
      });
    });
  });
};

module.exports = pool;
