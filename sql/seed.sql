-- 校园闲置集市 演示数据（在 schema.sql 之后执行）
-- 所有演示账号的密码都是 123456（bcryptjs 散列，10 轮）
USE campus_market;

-- 在校学生名单：2023001001–2023001004 已注册，2023001005 起留作现场演示注册
INSERT INTO students (student_no, real_name) VALUES
  ('2023001001', '张三'),
  ('2023001002', '李四'),
  ('2023001003', '王五'),
  ('2023001004', '赵六'),
  ('2023001005', '孙七'),
  ('2023001006', '周八'),
  ('2023001007', '吴九'),
  ('2023001008', '郑十'),
  ('2023001009', '陈小明'),
  ('2023001010', '林小红'),
  ('2023001011', '黄小刚'),
  ('2023001012', '何小美');

-- 用户：1 管理员（无学号）；2–4 普通用户；5 已封禁
-- 手机号是演示用的虚构号码（F25）
INSERT INTO users (id, student_no, username, password_hash, nickname, phone, role, status, ban_reason, banned_at, created_at) VALUES
  (1, NULL,         'admin',    '$2b$10$S/jiI3ZKgLHhrmsSBssavu7hSORV20fFIgzCiKmW7P4ei68adwCRy', '平台管理员', NULL,          1, 1, NULL, NULL, NOW() - INTERVAL 30 DAY),
  (2, '2023001001', 'zhangsan', '$2b$10$S/jiI3ZKgLHhrmsSBssavu7hSORV20fFIgzCiKmW7P4ei68adwCRy', '小张学长',   '13800001001', 0, 1, NULL, NULL, NOW() - INTERVAL 20 DAY),
  (3, '2023001002', 'lisi',     '$2b$10$S/jiI3ZKgLHhrmsSBssavu7hSORV20fFIgzCiKmW7P4ei68adwCRy', '李同学',     '13800001002', 0, 1, NULL, NULL, NOW() - INTERVAL 18 DAY),
  (4, '2023001003', 'wangwu',   '$2b$10$S/jiI3ZKgLHhrmsSBssavu7hSORV20fFIgzCiKmW7P4ei68adwCRy', '五五开',     '13800001003', 0, 1, NULL, NULL, NOW() - INTERVAL 15 DAY),
  (5, '2023001004', 'zhaoliu',  '$2b$10$S/jiI3ZKgLHhrmsSBssavu7hSORV20fFIgzCiKmW7P4ei68adwCRy', '六六',       '13800001004', 0, 0, '发布违规商品，多次提醒仍未整改', NOW() - INTERVAL 2 DAY, NOW() - INTERVAL 12 DAY);

-- 一个停用的分类（id 8），用来演示停用后首页不再显示
INSERT INTO categories (id, name, sort_order, is_enabled) VALUES (8, '票券卡券', 70, 0);

-- 商品：每个分类至少 2 件；状态 1 在售、2 已售出、3 已下架、4 违规下架都有
INSERT INTO items (id, user_id, category_id, title, price, condition_level, image_url, description, status, takedown_reason, views, created_at) VALUES
  (1,  2, 1, '高等数学 同济第七版 上下册',       25.00,  3, NULL, '大一用过的高数教材，上下册一起出。有少量笔记和划线，不影响阅读。可在图书馆门口当面交易。', 1, NULL, 36, NOW() - INTERVAL 2 HOUR),
  (2,  3, 1, '考研英语真题黄皮书 2010-2024',     0.00,   4, NULL, '考完研了，真题书免费送给有需要的学弟学妹，前几年的题做过，后面的是新的。', 1, NULL, 58, NOW() - INTERVAL 5 HOUR),
  (3,  4, 1, '大学物理实验报告册（全新未写）',   8.00,   1, NULL, '多买了一本，全新未写，和学校发的是同一版。', 2, NULL, 12, NOW() - INTERVAL 3 DAY),
  (4,  2, 2, '罗技 M330 静音鼠标',               45.00,  2, NULL, '宿舍夜里用很安静，电池续航好，附带接收器。买了新鼠标所以出掉。', 1, NULL, 21, NOW() - INTERVAL 8 HOUR),
  (5,  3, 2, 'iPad 第九代 64G 深空灰',           1350.00, 2, NULL, '去年买的，一直贴膜带壳，无磕碰，电池健康 92%。送 Apple Pencil 一代兼容笔。', 1, NULL, 140, NOW() - INTERVAL 1 DAY),
  (6,  4, 2, '二手机械键盘 青轴',                60.00,  3, NULL, '青轴声音比较大，宿舍用怕吵到舍友，先下架了。', 3, NULL, 9, NOW() - INTERVAL 6 DAY),
  (7,  2, 3, '宿舍小台灯 USB 充电',              15.00,  2, NULL, '三档亮度，可以夹在床边，充一次电能用一周。', 1, NULL, 17, NOW() - INTERVAL 10 HOUR),
  (8,  4, 3, '收纳箱 三个打包',                  20.00,  3, NULL, '毕业清宿舍，大号收纳箱三个一起出，可以叠放。只在东区宿舍楼下交易。', 1, NULL, 8, NOW() - INTERVAL 1 DAY),
  (9,  3, 4, '学士服（拍照用一次）',             30.00,  2, NULL, '毕业照只穿过一次，已洗干净，适合 170 左右的身高。', 1, NULL, 25, NOW() - INTERVAL 30 HOUR),
  (10, 2, 4, '白色帆布鞋 39 码',                 50.00,  1, NULL, '买大了一码，全新只试穿过。', 2, NULL, 30, NOW() - INTERVAL 4 DAY),
  (11, 4, 5, '尤尼克斯羽毛球拍 一对',            120.00, 3, NULL, '用了一年，线是半年前新拉的，送一桶球。', 1, NULL, 44, NOW() - INTERVAL 14 HOUR),
  (12, 3, 5, '加厚瑜伽垫 10mm',                  25.00,  2, NULL, '体育课买的，用过几次，已清洗。', 1, NULL, 11, NOW() - INTERVAL 2 DAY),
  (13, 2, 6, '未拆封洗面奶 两支',                30.00,  1, NULL, '活动送的，没拆封，保质期到明年。', 1, NULL, 15, NOW() - INTERVAL 20 HOUR),
  (14, 4, 6, '防晒喷雾 用过一次',                20.00,  2, NULL, '用过一次，不太适合我的肤质。', 4, '商品描述与实物不符，多名同学反馈', 19, NOW() - INTERVAL 5 DAY),
  (15, 5, 7, '各类视频会员账号低价出',           9.90,   1, NULL, '各平台会员账号，低价出，量大从优。', 1, NULL, 66, NOW() - INTERVAL 7 DAY),
  (16, 3, 7, '捷安特二手自行车',                 280.00, 4, NULL, '骑了两年，刹车灵敏，车筐和锁一起送。有些掉漆，介意勿拍。', 1, NULL, 52, NOW() - INTERVAL 3 HOUR);

-- 公开留言（含卖家回复）
INSERT INTO messages (item_id, user_id, content, created_at) VALUES
  (1, 3, '还在吗？可以便宜点吗？', NOW() - INTERVAL 90 MINUTE),
  (1, 2, '在的，23 出给你～', NOW() - INTERVAL 80 MINUTE),
  (5, 4, '有划痕吗？屏幕有没有坏点？', NOW() - INTERVAL 20 HOUR),
  (5, 3, '没有，一直贴膜带壳，可以当面验机。', NOW() - INTERVAL 19 HOUR),
  (16, 2, '车座可以调高吗？我 180。', NOW() - INTERVAL 2 HOUR);

-- 想要
INSERT INTO favorites (user_id, item_id) VALUES
  (3, 1), (4, 1), (4, 5), (2, 5), (2, 12), (3, 11), (4, 9), (2, 16), (4, 16);

-- 私信：对话 1 李同学 ↔ 小张学长（关于高数教材），卖家有 1 条未读
INSERT INTO conversations (id, item_id, buyer_id, seller_id, buyer_unread, seller_unread, last_message_at, created_at) VALUES
  (1, 1, 3, 2, 0, 1, NOW() - INTERVAL 30 MINUTE, NOW() - INTERVAL 70 MINUTE),
  (2, 4, 4, 2, 0, 1, NOW() - INTERVAL 6 HOUR,   NOW() - INTERVAL 6 HOUR);

INSERT INTO private_messages (conversation_id, sender_id, content, created_at) VALUES
  (1, 3, '学长你好，高数书周五下午可以在图书馆门口交易吗？', NOW() - INTERVAL 70 MINUTE),
  (1, 2, '可以，四点在图书馆正门见。', NOW() - INTERVAL 60 MINUTE),
  (1, 3, '好的，到时候带现金，谢谢学长！', NOW() - INTERVAL 30 MINUTE),
  (2, 4, '鼠标还在吗？今晚能在食堂门口拿吗？', NOW() - INTERVAL 6 HOUR);

-- 管理员操作记录（NF10）
INSERT INTO admin_logs (admin_id, action, target_type, target_id, reason, created_at) VALUES
  (1, 'takedown', 'item', 14, '商品描述与实物不符，多名同学反馈', NOW() - INTERVAL 4 DAY),
  (1, 'ban',      'user', 5,  '发布违规商品，多次提醒仍未整改', NOW() - INTERVAL 2 DAY);

-- 举报（F22）：一条待处理（演示后台处理），一条已处理（对应商品 14 的违规下架）
INSERT INTO reports (reporter_id, target_type, target_id, item_id, target_text, reason, detail, status, handled_by, handled_at, handle_note, created_at) VALUES
  (3, 'item', 7, 7, '宿舍小台灯 USB 充电', '虚假信息', '图片像是网上找的，问卖家要实拍图没有回复', 0, NULL, NULL, NULL, NOW() - INTERVAL 3 HOUR),
  (3, 'item', 14, 14, '防晒喷雾 用过一次', '虚假信息', '描述说用过一次，实际剩一半', 1, 1, NOW() - INTERVAL 4 DAY, '商品描述与实物不符，多名同学反馈', NOW() - INTERVAL 5 DAY);

-- 忘记密码申请（F24）：五五开的一条待核实申请，演示后台发放重置码
INSERT INTO password_resets (user_id, note, created_at) VALUES
  (4, '换了新手机，浏览器没保存密码', NOW() - INTERVAL 40 MINUTE);

-- 交易（F26）与评价（F27）：两笔已成交的交易，演示“我买到的”“我卖出的”和个人主页的评价
-- 订单 1：李同学向五五开买下实验报告册（商品 3），双方已互评
-- 订单 2：五五开向小张学长买下帆布鞋（商品 10），买家已评价，卖家小张学长还没评价
INSERT INTO orders (id, item_id, buyer_id, seller_id, price, note, status, handled_at, created_at) VALUES
  (1, 3, 3, 4, 8.00, '明天中午食堂门口见', 1, NOW() - INTERVAL 3 DAY + INTERVAL 1 HOUR, NOW() - INTERVAL 3 DAY + INTERVAL 30 MINUTE),
  (2, 10, 4, 2, 50.00, NULL, 1, NOW() - INTERVAL 4 DAY + INTERVAL 2 HOUR, NOW() - INTERVAL 4 DAY + INTERVAL 1 HOUR);

INSERT INTO reviews (order_id, reviewer_id, reviewee_id, rating, content, created_at) VALUES
  (1, 3, 4, 5, '全新的，和描述一致，卖家很准时。', NOW() - INTERVAL 2 DAY),
  (1, 4, 3, 5, '买家爽快，沟通顺利。', NOW() - INTERVAL 2 DAY),
  (2, 4, 2, 4, '鞋子是新的，约时间稍微等了一会儿。', NOW() - INTERVAL 3 DAY);
