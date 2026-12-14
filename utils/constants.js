// 状态与成色的取值，和 sql/schema.sql 的注释保持一致
var ITEM_STATUS = {
  ON_SALE: 1,
  SOLD: 2,
  OFF_SHELF: 3,
  TAKEN_DOWN: 4
};

var STATUS_TEXT = {
  1: '在售',
  2: '已售出',
  3: '已下架',
  4: '违规下架'
};

var CONDITIONS = {
  1: '全新',
  2: '几乎全新',
  3: '轻微使用痕迹',
  4: '明显使用痕迹'
};

var ROLE = {
  USER: 0,
  ADMIN: 1
};

var USER_STATUS = {
  BANNED: 0,
  NORMAL: 1
};

// F22 举报原因（固定选项）
var REPORT_REASONS = ['违禁物品', '虚假信息', '骚扰辱骂', '广告引流', '其他'];

var REPORT_STATUS_TEXT = {
  0: '待处理',
  1: '已处理',
  2: '已驳回'
};

module.exports = {
  REPORT_REASONS: REPORT_REASONS,
  REPORT_STATUS_TEXT: REPORT_STATUS_TEXT,
  ITEM_STATUS: ITEM_STATUS,
  STATUS_TEXT: STATUS_TEXT,
  CONDITIONS: CONDITIONS,
  ROLE: ROLE,
  USER_STATUS: USER_STATUS
};
