// 生成 M2 第 4 节的业务流程图（draw.io 格式）：docs/flowcharts/flow-4-N.drawio
// 用法：node scripts/gen-flowcharts-drawio.js
// 图形用 draw.io“流程图”形状：圆角矩形为开始/结束，矩形为处理步骤，菱形为判断，圆柱为数据库表；
// 三条泳道为浏览器、控制器、模型与数据库；红框为失败分支（M4 异常用例的来源），虚线为查询数据库。
// 生成后在 app.diagrams.net 中打开（附加 → 编辑绘图，粘贴文件内容），检查后导出 PNG。
var fs = require('fs');
var path = require('path');

var OUT_DIR = path.join(__dirname, '..', 'docs', 'flowcharts');

// 列中心 x：B 浏览器，X 控制器左列（失败分支），M 控制器主列，D 模型与数据库
var COL_X = { B: 130, X: 410, M: 670, D: 930 };
var LANES = [
  { name: '浏览器', x: 0, w: 260 },
  { name: '控制器', x: 260, w: 540 },
  { name: '模型与数据库', x: 800, w: 260 }
];
var TOP = 80;          // 泳道上边
var HEADER = 40;       // 泳道标题高度
var ROW_H = 110;

var STYLE = {
  start: 'rounded=1;whiteSpace=wrap;html=1;arcSize=50;fillColor=#D5E8D4;strokeColor=#82B366;fontSize=12;',
  end: 'rounded=1;whiteSpace=wrap;html=1;arcSize=50;fillColor=#D5E8D4;strokeColor=#82B366;fontSize=12;fontStyle=1;',
  step: 'rounded=0;whiteSpace=wrap;html=1;fillColor=#DAE8FC;strokeColor=#6C8EBF;fontSize=12;',
  input: 'shape=parallelogram;perimeter=parallelogramPerimeter;whiteSpace=wrap;html=1;fixedSize=1;size=14;fillColor=#FFF2CC;strokeColor=#D6B656;fontSize=12;',
  decision: 'rhombus;whiteSpace=wrap;html=1;fillColor=#FFE6CC;strokeColor=#D79B00;fontSize=12;',
  fail: 'rounded=0;whiteSpace=wrap;html=1;fillColor=#F8CECC;strokeColor=#B85450;fontSize=12;',
  db: 'shape=cylinder3;whiteSpace=wrap;html=1;boundedLbl=1;backgroundOutline=1;size=10;fillColor=#F5F5F5;strokeColor=#666666;fontSize=12;',
  lane: 'swimlane;whiteSpace=wrap;html=1;startSize=' + HEADER + ';fillColor=#F7F7F7;strokeColor=#999999;fontSize=14;fontStyle=1;swimlaneFillColor=#FCFCFC;',
  edge: 'edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=block;endFill=1;strokeColor=#333333;fontSize=12;labelBackgroundColor=#FFFFFF;',
  query: 'edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;dashed=1;endArrow=open;strokeColor=#777777;fontSize=11;fontColor=#555555;labelBackgroundColor=#FFFFFF;'
};
var SIZE = {
  start: [210, 50], end: [210, 50], step: [210, 56], input: [220, 56],
  decision: [220, 88], fail: [210, 56], db: [150, 66]
};

// 节点：[id, 列, 行, 类型, 文字]；连线：[起点, 终点, 文字, 方向]
// 方向：down 向下（从底部进顶部），left 向左进失败列，right 向右（查询数据库），
//       in 浏览器进控制器（从右侧出、从顶部进），back 控制器回到浏览器，up 回到上方失败框
var FLOWS = [
  {
    file: 'flow-4-1', title: '4.1 注册与登录（F3、F4、F25、NF1、NF5、NF11）',
    nodes: [
      ['A1', 'B', 0, 'start', '填写学号、姓名、手机号、<br>用户名、昵称、密码、验证码'],
      ['A2', 'B', 1, 'input', '提交 POST /register'],
      ['B1', 'M', 2, 'decision', '逐项格式校验通过?<br>（密码 8–20 位，<br>含大写、小写、数字）'],
      ['E1', 'X', 2, 'fail', '重新渲染注册页，逐项提示<br>保留除密码外的内容'],
      ['B0', 'M', 3, 'decision', '验证码正确<br>且未过期?'],
      ['E0', 'X', 3, 'fail', '提示“验证码错误或已过期”<br>换一张验证码'],
      ['D0', 'D', 3, 'db', 'captchas 表'],
      ['B2', 'M', 4, 'decision', '学号和姓名<br>在名单中?'],
      ['E2', 'X', 4, 'fail', '提示“学号与姓名不匹配”'],
      ['D2', 'D', 4, 'db', 'students 表'],
      ['B3', 'M', 5, 'decision', '学号已注册?'],
      ['E3', 'X', 5, 'fail', '提示“该学号已注册”'],
      ['D3', 'D', 5, 'db', 'users 表'],
      ['B4', 'M', 6, 'decision', '用户名已存在?'],
      ['E4', 'X', 6, 'fail', '提示“用户名已被注册”'],
      ['D4', 'D', 6, 'db', 'users 表'],
      ['BN', 'M', 7, 'decision', '昵称已被使用?<br>（不区分大小写）'],
      ['EN', 'X', 7, 'fail', '提示“昵称已被使用，请换一个”'],
      ['DN', 'D', 7, 'db', 'users 表'],
      ['B5', 'M', 8, 'decision', '手机号已注册?'],
      ['E5', 'X', 8, 'fail', '提示“该手机号已被注册”'],
      ['D5', 'D', 8, 'db', 'users 表'],
      ['B6', 'M', 9, 'step', 'bcryptjs 加密密码'],
      ['B7', 'M', 10, 'step', 'userModel.create 写入用户'],
      ['D7', 'D', 10, 'db', 'users 表'],
      ['B8', 'M', 11, 'end', '跳到 /login<br>提示“注册成功，请登录”'],
      ['L1', 'B', 12, 'start', '填写用户名、密码、验证码'],
      ['L2', 'B', 13, 'input', '提交 POST /login'],
      ['C0', 'M', 14, 'decision', '验证码正确<br>且未过期?'],
      ['F0', 'X', 14, 'fail', '提示“验证码错误或已过期”<br>保留用户名，换一张验证码'],
      ['DK', 'D', 14, 'db', 'captchas 表'],
      ['C1', 'M', 15, 'decision', '按用户名<br>查到用户?'],
      ['F1', 'X', 15, 'fail', '提示“用户名或密码错误”<br>保留用户名'],
      ['DC', 'D', 15, 'db', 'users 表'],
      ['C2', 'M', 16, 'decision', 'bcryptjs 比对<br>密码一致?'],
      ['C3', 'M', 17, 'decision', '账号被封禁?'],
      ['F2', 'X', 17, 'fail', '提示“账号已被封禁，<br>原因：……”'],
      ['C4', 'M', 18, 'step', 'session 保存 userId'],
      ['C5', 'M', 19, 'end', '跳到 next 地址或首页']
    ],
    edges: [
      ['A1', 'A2', '', 'down'], ['A2', 'B1', '', 'in'],
      ['B1', 'E1', '否', 'left'], ['B1', 'B0', '是', 'down'],
      ['B0', 'E0', '否', 'left'], ['B0', 'D0', '核对并作废', 'right'], ['B0', 'B2', '是', 'down'],
      ['B2', 'E2', '否', 'left'], ['B2', 'D2', '查询', 'right'], ['B2', 'B3', '是', 'down'],
      ['B3', 'E3', '是', 'left'], ['B3', 'D3', '查询', 'right'], ['B3', 'B4', '否', 'down'],
      ['B4', 'E4', '是', 'left'], ['B4', 'D4', '查询', 'right'], ['B4', 'BN', '否', 'down'],
      ['BN', 'EN', '是', 'left'], ['BN', 'DN', '查询', 'right'], ['BN', 'B5', '否', 'down'],
      ['B5', 'E5', '是', 'left'], ['B5', 'D5', '查询', 'right'], ['B5', 'B6', '否', 'down'],
      ['B6', 'B7', '', 'down'], ['B7', 'D7', 'INSERT', 'write'], ['B7', 'B8', '', 'down'],
      ['L1', 'L2', '', 'down'], ['L2', 'C0', '', 'in'],
      ['C0', 'F0', '否', 'left'], ['C0', 'DK', '核对并作废', 'right'], ['C0', 'C1', '是', 'down'],
      ['C1', 'F1', '否', 'left'], ['C1', 'DC', '查询', 'right'], ['C1', 'C2', '是', 'down'],
      ['C2', 'F1', '不一致', 'up'], ['C2', 'C3', '一致', 'down'],
      ['C3', 'F2', '是', 'left'], ['C3', 'C4', '否', 'down'], ['C4', 'C5', '', 'down']
    ]
  },
  {
    file: 'flow-4-2', title: '4.2 发布闲置（F5）',
    note: '编辑商品（F11）在这条流程前多一步：先核对商品是本人发布的（否则 403），且状态为在售或已下架；保存时在事务里锁住图片，保留的加新加的超过 9 张就回滚并提示，否则更新内容和封面、删除勾选的图片、追加新图片，提交后再删除旧图片文件。',
    nodes: [
      ['A1', 'B', 0, 'start', '访问 /items/publish'],
      ['G1', 'M', 1, 'decision', '已登录且未被封禁?<br>（loadUser）'],
      ['E1', 'X', 1, 'fail', '记下地址，跳到 /login'],
      ['P1', 'M', 2, 'step', '查询启用的分类，渲染发布页'],
      ['D1', 'D', 2, 'db', 'categories 表'],
      ['A3', 'B', 3, 'step', '填写标题、分类、价格、成色、<br>描述，选择图片（最多 9 张）'],
      ['A4', 'B', 4, 'input', '提交 POST /items'],
      ['V0', 'M', 5, 'step', '逐项校验标题、价格、成色、描述<br>图片 ≤ 9 张，每张 ≤ 2MB<br>格式 JPG/PNG/GIF/WEBP'],
      ['V1', 'M', 6, 'decision', '全部通过?'],
      ['E2', 'X', 6, 'fail', '重新渲染发布页，逐项提示<br>保留已填内容，不写库'],
      ['V2', 'M', 7, 'decision', '分类存在且启用?'],
      ['E3', 'X', 7, 'fail', '提示“请选择有效的分类”'],
      ['D2', 'D', 7, 'db', 'categories 表'],
      ['S0', 'M', 8, 'step', '选了图片时逐张保存到<br>public/uploads（随机文件名）'],
      ['S1', 'M', 9, 'step', 'itemModel.create（事务）<br>写入商品和图片，第一张为封面'],
      ['D3', 'D', 9, 'db', 'items、<br>item_images 表'],
      ['S2', 'M', 10, 'end', '跳到 /items/my']
    ],
    edges: [
      ['A1', 'G1', '', 'in'], ['G1', 'E1', '否', 'left'], ['G1', 'P1', '是', 'down'],
      ['P1', 'D1', '查询', 'right'], ['P1', 'A3', '', 'back'], ['A3', 'A4', '', 'down'],
      ['A4', 'V0', '', 'in'], ['V0', 'V1', '', 'down'],
      ['V1', 'E2', '否', 'left'], ['V1', 'V2', '是', 'down'],
      ['V2', 'E3', '否', 'left'], ['V2', 'D2', '查询', 'right'], ['V2', 'S0', '是', 'down'],
      ['S0', 'S1', '', 'down'], ['S1', 'D3', 'INSERT', 'write'], ['S1', 'S2', '', 'down']
    ]
  },
  {
    file: 'flow-4-3', title: '4.3 商品状态流转（F7、NF3）',
    nodes: [
      ['A1', 'B', 0, 'start', '在“我的发布”点<br>标记已售出 / 下架 / 重新上架'],
      ['A2', 'B', 1, 'input', 'POST /items/:id/status<br>action = sold / off / on'],
      ['G1', 'M', 2, 'decision', '已登录?'],
      ['E1', 'X', 2, 'fail', '跳到 /login'],
      ['V1', 'M', 3, 'decision', 'action 合法?'],
      ['E2', 'X', 3, 'fail', '提示“不支持的操作”<br>状态不变'],
      ['V2', 'M', 4, 'step', '查允许的变化：<br>sold 1→2，off 1→3，on 3→1'],
      ['U1', 'M', 5, 'step', 'itemModel.changeStatus<br>带归属和原状态条件更新'],
      ['D1', 'D', 5, 'db', 'items 表<br>WHERE id、user_id、status'],
      ['R1', 'M', 6, 'decision', '影响行数 = 1?'],
      ['OK', 'X', 6, 'end', '跳到 /items/my<br>状态已更新'],
      ['Q1', 'M', 7, 'step', '再查一次这件商品'],
      ['D2', 'D', 7, 'db', 'items 表'],
      ['R2', 'M', 8, 'decision', '商品存在?'],
      ['E3', 'X', 8, 'fail', '404'],
      ['R3', 'M', 9, 'decision', '是本人发布的?'],
      ['E4', 'X', 9, 'fail', '403，状态不变'],
      ['E5', 'M', 10, 'fail', '提示“当前状态不能执行这个操作”<br>（如已售出、违规下架）']
    ],
    edges: [
      ['A1', 'A2', '', 'down'], ['A2', 'G1', '', 'in'],
      ['G1', 'E1', '否', 'left'], ['G1', 'V1', '是', 'down'],
      ['V1', 'E2', '否', 'left'], ['V1', 'V2', '是', 'down'],
      ['V2', 'U1', '', 'down'], ['U1', 'D1', 'UPDATE', 'write'], ['U1', 'R1', '', 'down'],
      ['R1', 'OK', '是', 'left'], ['R1', 'Q1', '否', 'down'],
      ['Q1', 'D2', '查询', 'right'], ['Q1', 'R2', '', 'down'],
      ['R2', 'E3', '否', 'left'], ['R2', 'R3', '是', 'down'],
      ['R3', 'E4', '否', 'left'], ['R3', 'E5', '是', 'down']
    ]
  },
  {
    file: 'flow-4-4', title: '4.4 私信（F12）',
    nodes: [
      ['A1', 'B', 0, 'start', '详情页点“私信卖家”'],
      ['A2', 'B', 1, 'input', 'POST /items/:id/chat'],
      ['G1', 'M', 2, 'decision', '已登录?'],
      ['E1', 'X', 2, 'fail', '跳到 /login'],
      ['V1', 'M', 3, 'decision', '商品在售且<br>卖家未被封禁?'],
      ['E2', 'X', 3, 'fail', '提示“宝贝已下架”'],
      ['D1', 'D', 3, 'db', 'items、users 表'],
      ['V2', 'M', 4, 'decision', '是自己的商品?'],
      ['E3', 'X', 4, 'fail', '提示“不能给自己发私信”'],
      ['C1', 'M', 5, 'decision', '已有对话?'],
      ['C2', 'X', 5, 'step', '新建对话'],
      ['D2', 'D', 5, 'db', 'conversations 表'],
      ['C3', 'M', 6, 'step', '跳到对话页 /chats/:id'],
      ['B1', 'B', 7, 'step', '对话页输入消息'],
      ['B2', 'B', 8, 'input', 'POST /chats/:id/messages'],
      ['H1', 'M', 9, 'decision', '当前用户是<br>对话双方之一?'],
      ['E4', 'X', 9, 'fail', '403'],
      ['D3', 'D', 9, 'db', 'conversations 表'],
      ['H2', 'M', 10, 'decision', '内容 1–500 字?'],
      ['E5', 'X', 10, 'fail', '提示，保留已输入内容'],
      ['H3', 'M', 11, 'step', '事务：插入消息<br>+ 对方未读数加 1'],
      ['D4', 'D', 11, 'db', 'private_messages、<br>conversations 表'],
      ['H4', 'M', 12, 'end', '跳回对话页']
    ],
    edges: [
      ['A1', 'A2', '', 'down'], ['A2', 'G1', '', 'in'],
      ['G1', 'E1', '否', 'left'], ['G1', 'V1', '是', 'down'],
      ['V1', 'E2', '否', 'left'], ['V1', 'D1', '查询', 'right'], ['V1', 'V2', '是', 'down'],
      ['V2', 'E3', '是', 'left'], ['V2', 'C1', '否', 'down'],
      ['C1', 'C2', '没有', 'left'], ['C1', 'D2', '查询', 'right'], ['C1', 'C3', '有', 'down'],
      ['C2', 'C3', 'INSERT', 'toMain'],
      ['C3', 'B1', '', 'backDown'], ['B1', 'B2', '', 'down'], ['B2', 'H1', '', 'in'],
      ['H1', 'E4', '否', 'left'], ['H1', 'D3', '查询', 'right'], ['H1', 'H2', '是', 'down'],
      ['H2', 'E5', '否', 'left'], ['H2', 'H3', '是', 'down'],
      ['H3', 'D4', '写入', 'write'], ['H3', 'H4', '', 'down']
    ]
  },
  {
    file: 'flow-4-5', title: '4.5 管理员封禁用户（F16、NF10、NF11）',
    note: '违规下架（F15）与封禁流程相同：管理员身份检查 → 原因校验 → 商品存在且不是已售出 → 事务里更新 items.status = 4 和下架原因，并写 admin_logs。',
    nodes: [
      ['A1', 'B', 0, 'start', '管理员在用户详情页<br>填写原因，点“封禁”'],
      ['A2', 'B', 1, 'input', 'POST /admin/users/:id/ban'],
      ['G1', 'M', 2, 'decision', 'requireAdmin：<br>是管理员?'],
      ['E1', 'X', 2, 'fail', '403'],
      ['V1', 'M', 3, 'decision', '原因 2–100 字?'],
      ['E2', 'X', 3, 'fail', '提示，状态不变'],
      ['V2', 'M', 4, 'decision', '目标存在且<br>不是管理员?'],
      ['E3', 'X', 4, 'fail', '拒绝并提示'],
      ['D1', 'D', 4, 'db', 'users 表'],
      ['T1', 'M', 5, 'step', '事务：更新用户状态和封禁原因<br>+ 写操作记录'],
      ['D2', 'D', 5, 'db', 'users、admin_logs 表'],
      ['T2', 'M', 6, 'end', '跳回用户详情页'],
      ['U1', 'B', 7, 'start', '被封禁用户发起任意请求'],
      ['L1', 'M', 8, 'decision', 'loadUser 重新查询：<br>已被封禁?'],
      ['L3', 'X', 8, 'fail', '清除 session，跳到 /login<br>并显示封禁原因'],
      ['D3', 'D', 8, 'db', 'users 表'],
      ['L2', 'M', 9, 'end', '继续处理请求']
    ],
    edges: [
      ['A1', 'A2', '', 'down'], ['A2', 'G1', '', 'in'],
      ['G1', 'E1', '否', 'left'], ['G1', 'V1', '是', 'down'],
      ['V1', 'E2', '否', 'left'], ['V1', 'V2', '是', 'down'],
      ['V2', 'E3', '否', 'left'], ['V2', 'D1', '查询', 'right'], ['V2', 'T1', '是', 'down'],
      ['T1', 'D2', '写入', 'write'], ['T1', 'T2', '', 'down'],
      ['U1', 'L1', '', 'in'], ['L1', 'L3', '是', 'left'], ['L1', 'D3', '查询', 'right'], ['L1', 'L2', '否', 'down']
    ]
  },
  {
    file: 'flow-4-6', title: '4.6 交易（F26、F27）',
    note: '卖家拒绝（R39）、买家取消（R40）只改一笔待确认的请求。商品被卖家标记已售出、下架或被违规下架，买家或卖家被封禁时，在同一事务里关闭相关的待确认请求。成交后买卖双方可以在交易列表里互相评价（R41）。',
    nodes: [
      ['A1', 'B', 0, 'start', '在商品详情页点“我要买”<br>填写留言（选填）'],
      ['A2', 'B', 1, 'input', '提交 POST /items/:id/buy'],
      ['V1', 'M', 2, 'decision', '商品别人看得到?'],
      ['E1', 'X', 2, 'fail', '404'],
      ['V2', 'M', 3, 'decision', '在售、不是自己的、<br>留言 ≤ 100 字?'],
      ['E2', 'X', 3, 'fail', '提示原因，不写库'],
      ['V3', 'M', 4, 'decision', '写入待确认的请求<br>唯一键冲突?'],
      ['E3', 'X', 4, 'fail', '提示“你已经提交过<br>购买请求”'],
      ['D1', 'D', 4, 'db', 'orders 表'],
      ['N1', 'M', 5, 'step', '卖家导航“交易”提醒 +1'],
      ['B1', 'B', 6, 'start', '卖家在“我卖出的”<br>点“同意成交”'],
      ['B2', 'B', 7, 'input', '提交 POST /orders/:id/accept'],
      ['T1', 'M', 8, 'decision', '是这笔请求的卖家?'],
      ['E4', 'X', 8, 'fail', '403（不存在时 404）'],
      ['T2', 'M', 9, 'step', '事务：先锁商品，<br>再锁这笔请求（FOR UPDATE）'],
      ['D2', 'D', 9, 'db', 'items、orders 表'],
      ['T3', 'M', 10, 'decision', '请求仍待确认、商品在售、<br>买家未被封禁?'],
      ['E5', 'X', 10, 'fail', '提示原因<br>回滚，数据不变'],
      ['T4', 'M', 11, 'step', '商品改为已售出，请求成交，<br>同商品其他请求关闭'],
      ['D3', 'D', 11, 'db', 'items、orders 表'],
      ['T5', 'M', 12, 'end', '提交事务，跳到“我卖出的”<br>买家收到提醒']
    ],
    edges: [
      ['A1', 'A2', '', 'down'], ['A2', 'V1', '', 'in'],
      ['V1', 'E1', '否', 'left'], ['V1', 'V2', '是', 'down'],
      ['V2', 'E2', '否', 'left'], ['V2', 'V3', '是', 'down'],
      ['V3', 'E3', '是', 'left'], ['V3', 'D1', 'INSERT', 'write'], ['V3', 'N1', '否', 'down'],
      ['N1', 'B1', '', 'back'], ['B1', 'B2', '', 'down'], ['B2', 'T1', '', 'in'],
      ['T1', 'E4', '否', 'left'], ['T1', 'T2', '是', 'down'],
      ['T2', 'D2', '锁定', 'right'], ['T2', 'T3', '', 'down'],
      ['T3', 'E5', '否', 'left'], ['T3', 'T4', '是', 'down'],
      ['T4', 'D3', 'UPDATE', 'write'], ['T4', 'T5', '', 'down']
    ]
  }
];

var PORTS = {
  down: 'exitX=0.5;exitY=1;entryX=0.5;entryY=0;',
  left: 'exitX=0;exitY=0.5;entryX=1;entryY=0.5;',
  right: 'exitX=1;exitY=0.5;entryX=0;entryY=0.5;',
  write: 'exitX=1;exitY=0.5;entryX=0;entryY=0.5;',
  in: 'exitX=1;exitY=0.5;entryX=0.5;entryY=0;',
  back: 'exitX=0;exitY=0.5;entryX=0.5;entryY=0;',
  backDown: 'exitX=0.5;exitY=1;entryX=0.5;entryY=0;',
  up: 'exitX=0;exitY=0.5;entryX=0.5;entryY=1;',
  toMain: 'exitX=0.5;exitY=1;entryX=0;entryY=0.5;'
};

function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function rowY(row) {
  return TOP + HEADER + 20 + row * ROW_H + ROW_H / 2 - 20;
}

function build(flow) {
  var cells = [];
  var rows = 0;
  var ids = {};
  flow.nodes.forEach(function (n) {
    if (ids[n[0]]) throw new Error(flow.file + ' 节点重复：' + n[0]);
    ids[n[0]] = true;
    rows = Math.max(rows, n[2] + 1);
  });
  var laneH = HEADER + 20 + rows * ROW_H;
  LANES.forEach(function (lane, i) {
    cells.push('<mxCell id="lane' + i + '" value="' + esc(lane.name) + '" style="' + STYLE.lane + '" vertex="1" parent="1">' +
      '<mxGeometry x="' + lane.x + '" y="' + TOP + '" width="' + lane.w + '" height="' + laneH + '" as="geometry"/></mxCell>');
  });
  flow.nodes.forEach(function (n) {
    var size = SIZE[n[3]];
    var cx = COL_X[n[1]];
    var cy = rowY(n[2]);
    cells.push('<mxCell id="' + n[0] + '" value="' + esc(n[4]) + '" style="' + STYLE[n[3]] + '" vertex="1" parent="1">' +
      '<mxGeometry x="' + (cx - size[0] / 2) + '" y="' + (cy - size[1] / 2) + '" width="' + size[0] + '" height="' + size[1] + '" as="geometry"/></mxCell>');
  });
  flow.edges.forEach(function (e, i) {
    if (!ids[e[0]] || !ids[e[1]]) throw new Error(flow.file + ' 连线引用了不存在的节点：' + e[0] + ' → ' + e[1]);
    var isQuery = e[3] === 'right' || e[3] === 'write';
    var style = (isQuery ? STYLE.query : STYLE.edge) + PORTS[e[3]];
    cells.push('<mxCell id="e' + i + '" value="' + esc(e[2]) + '" style="' + style + '" edge="1" parent="1" source="' + e[0] + '" target="' + e[1] + '">' +
      '<mxGeometry relative="1" as="geometry"/></mxCell>');
  });
  cells.push('<mxCell id="title" value="' + esc(flow.title) + '" style="text;html=1;fontSize=18;fontStyle=1;align=left;verticalAlign=middle;" vertex="1" parent="1">' +
    '<mxGeometry x="0" y="0" width="1060" height="36" as="geometry"/></mxCell>');
  cells.push('<mxCell id="legend" value="' + esc('绿色圆角框为开始/结束，黄色平行四边形为提交请求，橙色菱形为判断，红框为失败分支（M4 异常用例的来源），虚线为读写数据库。') +
    '" style="text;html=1;fontSize=12;align=left;verticalAlign=middle;fontColor=#555555;whiteSpace=wrap;" vertex="1" parent="1">' +
    '<mxGeometry x="0" y="36" width="1060" height="36" as="geometry"/></mxCell>');
  if (flow.note) {
    cells.push('<mxCell id="note" value="' + esc(flow.note) + '" style="shape=note;whiteSpace=wrap;html=1;size=14;align=left;spacingLeft=8;fontSize=12;fillColor=#FFFDE7;strokeColor=#BDB76B;" vertex="1" parent="1">' +
      '<mxGeometry x="0" y="' + (TOP + laneH + 20) + '" width="1060" height="50" as="geometry"/></mxCell>');
  }
  return '<mxfile host="campus-market" type="device">\n  <diagram id="' + flow.file + '" name="' + esc(flow.title) + '">\n' +
    '    <mxGraphModel dx="1200" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0">\n' +
    '      <root>\n        <mxCell id="0"/>\n        <mxCell id="1" parent="0"/>\n        ' + cells.join('\n        ') +
    '\n      </root>\n    </mxGraphModel>\n  </diagram>\n</mxfile>\n';
}

fs.mkdirSync(OUT_DIR, { recursive: true });
FLOWS.forEach(function (flow) {
  fs.writeFileSync(path.join(OUT_DIR, flow.file + '.drawio'), build(flow));
});
console.log('已生成 docs/flowcharts 下 ' + FLOWS.length + ' 张流程图：' + FLOWS.map(function (f) { return f.file; }).join('、'));
