// 模板里用到的格式化函数，挂到 app.locals 上
var CONSTANTS = require('./constants');

// 价格：0 显示“免费送”；整数不显示小数
function priceText(price) {
  var n = Number(price);
  if (n === 0) {
    return '免费送';
  }
  return '¥' + (n % 1 === 0 ? String(n) : n.toFixed(2));
}

function conditionText(level) {
  return CONSTANTS.CONDITIONS[level] || '';
}

function statusText(status) {
  return CONSTANTS.STATUS_TEXT[status] || '';
}

// “2026-12-14 10:30:00” 显示为 “2026-12-14 10:30”
function timeText(value) {
  return value ? String(value).slice(0, 16) : '';
}

function imageSrc(url) {
  return url || '/img/default-item.svg';
}

module.exports = {
  priceText: priceText,
  conditionText: conditionText,
  statusText: statusText,
  timeText: timeText,
  imageSrc: imageSrc,
  CONDITIONS: CONSTANTS.CONDITIONS,
  REPORT_REASONS: CONSTANTS.REPORT_REASONS,
  REPORT_STATUS_TEXT: CONSTANTS.REPORT_STATUS_TEXT,
  ITEM_STATUS: CONSTANTS.ITEM_STATUS
};
