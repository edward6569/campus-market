-- 校园闲置集市 建库脚本（MySQL 8）
-- 对应《M2 概要设计文档》第 3 节
-- 执行：mysql -u root -p < sql/schema.sql  或  npm run initdb

DROP DATABASE IF EXISTS campus_market;
CREATE DATABASE campus_market DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE campus_market;

-- 在校学生名单（F3、NF5）
CREATE TABLE students (
  student_no  VARCHAR(20) NOT NULL COMMENT '学号',
  real_name   VARCHAR(20) NOT NULL COMMENT '真实姓名',
  created_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '导入时间',
  PRIMARY KEY (student_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='在校学生名单';

-- 用户（F3、F4、F10、F14、F16）
CREATE TABLE users (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_no     VARCHAR(20)  NULL     COMMENT '学号，管理员为空；一个学号只能注册一个账号',
  username       VARCHAR(20)  NOT NULL COMMENT '用户名，4-20 位字母数字下划线',
  password_hash  CHAR(60)     NOT NULL COMMENT 'bcryptjs 散列',
  nickname       VARCHAR(12)  NOT NULL COMMENT '昵称，1-12 字，全站唯一（防止冒充他人）；本人可在“修改资料”中修改（F20）',
  avatar_url     VARCHAR(100) NULL     COMMENT '头像地址 /uploads/xxx.png；为空时显示昵称第一个字（F20）',
  phone          CHAR(11)     NULL     COMMENT '手机号，普通用户注册时必填，登录用户可见（F25）；管理员为空；一个号码只能注册一个账号',
  role           TINYINT      NOT NULL DEFAULT 0 COMMENT '0 普通用户，1 管理员',
  status         TINYINT      NOT NULL DEFAULT 1 COMMENT '1 正常，0 封禁',
  ban_reason     VARCHAR(100) NULL     COMMENT '封禁原因',
  banned_at      DATETIME     NULL     COMMENT '封禁时间',
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_users_username (username),
  UNIQUE KEY uk_users_student_no (student_no),
  UNIQUE KEY uk_users_phone (phone),
  UNIQUE KEY uk_users_nickname (nickname),
  CONSTRAINT fk_users_student FOREIGN KEY (student_no) REFERENCES students (student_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户';

-- 分类（F1、F13）
CREATE TABLE categories (
  id          INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  name        VARCHAR(10)       NOT NULL COMMENT '分类名称',
  sort_order  SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0-999，越小越靠前',
  is_enabled  TINYINT           NOT NULL DEFAULT 1 COMMENT '1 启用，0 停用',
  created_at  DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品分类';

-- 商品（F1、F2、F5、F6、F7、F11、F15）
CREATE TABLE items (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  user_id          INT UNSIGNED  NOT NULL COMMENT '发布人',
  category_id      INT UNSIGNED  NOT NULL COMMENT '分类',
  title            VARCHAR(30)   NOT NULL COMMENT '标题，2-30 字',
  price            DECIMAL(7,2)  NOT NULL COMMENT '0-99999.99，0 表示免费送',
  condition_level  TINYINT       NOT NULL COMMENT '1 全新，2 几乎全新，3 轻微使用痕迹，4 明显使用痕迹',
  image_url        VARCHAR(255)  NULL     COMMENT '封面图片（item_images 中排第一的图片），为空时显示默认图',
  description      VARCHAR(500)  NOT NULL COMMENT '描述，5-500 字',
  status           TINYINT       NOT NULL DEFAULT 1 COMMENT '1 在售，2 已售出，3 已下架，4 违规下架',
  takedown_reason  VARCHAR(100)  NULL     COMMENT '违规下架原因',
  views            INT UNSIGNED  NOT NULL DEFAULT 0 COMMENT '浏览量',
  created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '发布时间',
  updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_items_status_created (status, created_at),
  KEY idx_items_category (category_id),
  KEY idx_items_user (user_id),
  CONSTRAINT fk_items_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_items_category FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT,
  CONSTRAINT ck_items_price CHECK (price >= 0),
  CONSTRAINT ck_items_condition CHECK (condition_level BETWEEN 1 AND 4),
  CONSTRAINT ck_items_status CHECK (status BETWEEN 1 AND 4)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品';

-- 商品图片（F5、F11）：每件最多 9 张，按 sort_order 排列，第一张同时写入 items.image_url 作为封面
CREATE TABLE item_images (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id     INT UNSIGNED NOT NULL COMMENT '所属商品',
  url         VARCHAR(255) NOT NULL COMMENT '图片地址 /uploads/xxx.png',
  sort_order  TINYINT      NOT NULL COMMENT '显示顺序，从 0 开始',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_item_images_item (item_id, sort_order),
  CONSTRAINT fk_item_images_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品图片';

-- 公开留言（F8）
CREATE TABLE messages (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id     INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL COMMENT '留言人',
  content     VARCHAR(200) NOT NULL COMMENT '1-200 字',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_messages_item (item_id),
  CONSTRAINT fk_messages_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='公开留言';

-- 想要（F9），联合主键防止重复
CREATE TABLE favorites (
  user_id     INT UNSIGNED NOT NULL,
  item_id     INT UNSIGNED NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, item_id),
  KEY idx_favorites_item (item_id),
  CONSTRAINT fk_favorites_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_favorites_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='想要（收藏）';

-- 私信对话（F12），同一买家对同一商品只有一个对话
CREATE TABLE conversations (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id          INT UNSIGNED NOT NULL COMMENT '关于哪件商品',
  buyer_id         INT UNSIGNED NOT NULL COMMENT '发起私信的买家',
  seller_id        INT UNSIGNED NOT NULL COMMENT '商品发布人',
  buyer_unread     INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '买家未读数',
  seller_unread    INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '卖家未读数',
  last_message_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '最后一条消息时间',
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_conversations_item_buyer (item_id, buyer_id),
  KEY idx_conversations_buyer (buyer_id),
  KEY idx_conversations_seller (seller_id),
  CONSTRAINT fk_conversations_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE,
  CONSTRAINT fk_conversations_buyer FOREIGN KEY (buyer_id) REFERENCES users (id),
  CONSTRAINT fk_conversations_seller FOREIGN KEY (seller_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='私信对话';

-- 私信消息（F12）
CREATE TABLE private_messages (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id  INT UNSIGNED NOT NULL,
  sender_id        INT UNSIGNED NOT NULL COMMENT '发送人',
  content          VARCHAR(500) NOT NULL COMMENT '1-500 字',
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pm_conversation (conversation_id),
  CONSTRAINT fk_pm_conversation FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
  CONSTRAINT fk_pm_sender FOREIGN KEY (sender_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='私信消息';

-- 管理员操作记录（NF10）
CREATE TABLE admin_logs (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_id     INT UNSIGNED NOT NULL COMMENT '操作的管理员',
  action       VARCHAR(20)  NOT NULL COMMENT 'takedown、restore、ban、unban、import、delete_student、delete_message、dismiss_report、reset_issue、reset_reject',
  target_type  VARCHAR(10)  NOT NULL COMMENT 'item、user、student（target_id 为 0）、message 或 report',
  target_id    INT UNSIGNED NOT NULL COMMENT '商品 id 或用户 id；导入名单为 0',
  reason       VARCHAR(100) NULL     COMMENT '下架或封禁原因；导入名单时为文件名与人数',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_admin_logs_target (target_type, target_id),
  CONSTRAINT fk_admin_logs_admin FOREIGN KEY (admin_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='管理员操作记录';

-- 初始分类（之后由管理员在后台维护，F13）
INSERT INTO categories (name, sort_order) VALUES
  ('教材书籍', 10),
  ('数码电子', 20),
  ('生活用品', 30),
  ('服饰鞋包', 40),
  ('运动户外', 50),
  ('美妆个护', 60),
  ('其他', 999);

-- 举报（F22）：用户举报商品或留言；同一个人对同一个对象只能举报一次
CREATE TABLE reports (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  reporter_id  INT UNSIGNED NOT NULL COMMENT '举报人',
  target_type  VARCHAR(10)  NOT NULL COMMENT 'item 或 message',
  target_id    INT UNSIGNED NOT NULL COMMENT '商品 id 或留言 id（留言删除后仍保留举报记录，所以不设外键）',
  item_id      INT UNSIGNED NOT NULL COMMENT '所属商品，用于链接',
  target_text  VARCHAR(200) NOT NULL COMMENT '举报时的商品标题或留言内容（留言被删除后仍可查看）',
  reason       VARCHAR(10)  NOT NULL COMMENT '违禁物品、虚假信息、骚扰辱骂、广告引流、其他',
  detail       VARCHAR(200) NULL     COMMENT '补充说明',
  status       TINYINT      NOT NULL DEFAULT 0 COMMENT '0 待处理，1 已处理，2 已驳回',
  handled_by   INT UNSIGNED NULL     COMMENT '处理的管理员',
  handled_at   DATETIME     NULL,
  handle_note  VARCHAR(100) NULL     COMMENT '处理说明或驳回理由',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_reports_once (reporter_id, target_type, target_id),
  KEY idx_reports_status (status, created_at),
  KEY idx_reports_target (target_type, target_id),
  CONSTRAINT fk_reports_reporter FOREIGN KEY (reporter_id) REFERENCES users (id),
  CONSTRAINT fk_reports_item FOREIGN KEY (item_id) REFERENCES items (id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_admin FOREIGN KEY (handled_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='举报';

-- 忘记密码（F24）：用户提交申请，管理员当面核实后发放一次性重置码；重置码只保存 SHA-256 散列
CREATE TABLE password_resets (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL COMMENT '申请重置的用户',
  note         VARCHAR(100) NULL     COMMENT '用户填写的说明',
  status       TINYINT      NOT NULL DEFAULT 0 COMMENT '0 待核实，1 已发码，2 已驳回，3 已使用，4 已作废',
  code_hash    CHAR(64)     NULL     COMMENT '重置码的 SHA-256；用过、驳回或作废后清空',
  expires_at   DATETIME     NULL     COMMENT '重置码过期时间（发码后 30 分钟）',
  attempts     TINYINT      NOT NULL DEFAULT 0 COMMENT '重置码输错次数，达到 5 次作废',
  handled_by   INT UNSIGNED NULL     COMMENT '处理的管理员',
  handled_at   DATETIME     NULL,
  handle_note  VARCHAR(100) NULL     COMMENT '驳回理由',
  used_at      DATETIME     NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_resets_user (user_id, status),
  KEY idx_resets_status (status, created_at),
  CONSTRAINT fk_resets_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_resets_admin FOREIGN KEY (handled_by) REFERENCES users (id),
  CONSTRAINT ck_resets_status CHECK (status BETWEEN 0 AND 4)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='忘记密码申请';

-- 图形验证码（F3 注册、F4 登录）：每个会话每个场景只保留最新一张，5 分钟内有效，提交一次即作废
CREATE TABLE captchas (
  session_id  VARCHAR(64) NOT NULL COMMENT '会话 id',
  scene       VARCHAR(10) NOT NULL COMMENT 'login 登录，register 注册',
  code        CHAR(4)     NOT NULL COMMENT '验证码（小写）',
  expires_at  DATETIME    NOT NULL COMMENT '过期时间',
  PRIMARY KEY (session_id, scene),
  KEY idx_captchas_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='图形验证码';

-- 交易（F26）：买家提交购买请求，卖家同意后成交，商品自动变为已售出；线下当面付款，系统不经手钱款
-- pending_buyer 只在“待确认”时等于 buyer_id，配合唯一键保证同一买家对同一件商品只有一条待确认的请求
CREATE TABLE orders (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  item_id       INT UNSIGNED  NOT NULL,
  buyer_id      INT UNSIGNED  NOT NULL COMMENT '买家',
  seller_id     INT UNSIGNED  NOT NULL COMMENT '卖家（下单时商品的发布人）',
  price         DECIMAL(7,2)  NOT NULL COMMENT '下单时的价格',
  note          VARCHAR(100)  NULL     COMMENT '买家留言，如约定的时间地点',
  status        TINYINT       NOT NULL DEFAULT 0 COMMENT '0 待确认，1 已成交，2 卖家拒绝，3 买家取消，4 已关闭',
  close_reason  VARCHAR(50)   NULL     COMMENT '已关闭的原因，如“商品已卖给其他买家”',
  buyer_unread  TINYINT       NOT NULL DEFAULT 0 COMMENT '1 表示状态变化后买家还没查看（交易提醒）',
  pending_buyer INT UNSIGNED  AS (IF(status = 0, buyer_id, NULL)) STORED,
  handled_at    DATETIME      NULL     COMMENT '成交、拒绝、取消或关闭的时间',
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_orders_pending (item_id, pending_buyer),
  KEY idx_orders_buyer (buyer_id, created_at),
  KEY idx_orders_seller (seller_id, status),
  CONSTRAINT fk_orders_item FOREIGN KEY (item_id) REFERENCES items (id),
  CONSTRAINT fk_orders_buyer FOREIGN KEY (buyer_id) REFERENCES users (id),
  CONSTRAINT fk_orders_seller FOREIGN KEY (seller_id) REFERENCES users (id),
  CONSTRAINT ck_orders_status CHECK (status BETWEEN 0 AND 4)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='交易';

-- 交易评价（F27）：成交后买卖双方各评价对方一次
CREATE TABLE reviews (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id     INT UNSIGNED NOT NULL,
  reviewer_id  INT UNSIGNED NOT NULL COMMENT '评价人',
  reviewee_id  INT UNSIGNED NOT NULL COMMENT '被评价人',
  rating       TINYINT      NOT NULL COMMENT '1-5 分',
  content      VARCHAR(200) NULL     COMMENT '评价内容，0-200 字',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_reviews_once (order_id, reviewer_id),
  KEY idx_reviews_reviewee (reviewee_id, created_at),
  CONSTRAINT fk_reviews_order FOREIGN KEY (order_id) REFERENCES orders (id),
  CONSTRAINT fk_reviews_reviewer FOREIGN KEY (reviewer_id) REFERENCES users (id),
  CONSTRAINT fk_reviews_reviewee FOREIGN KEY (reviewee_id) REFERENCES users (id),
  CONSTRAINT ck_reviews_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='交易评价';
