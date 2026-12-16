# 校园闲置集市（闲鱼校园版）

《后端开发技术》课程综合实训项目：基于 Node.js + Express + EJS + MySQL 的校园二手交易平台。只面向本校学生（注册时核对在校学生名单），支持发布闲置（每件最多 9 张图片）、搜索（分页）、想要（“我的想要”列表）、公开留言、私信、在线下单交易（买家提交购买请求、卖家同意后自动标记已售出，线下当面付款）和成交后互评、修改昵称、头像、手机号和密码（登录后能看到卖家手机号）、忘记密码（管理员核实后发放重置码），举报违规商品和留言；注册和登录需要填写图形验证码，以及管理后台的分类管理、用户管理、违规下架、封禁、举报处理、删除留言、密码重置、学生名单导入和操作记录查看。页面同时适配电脑和手机浏览器。

## 交付材料

| 编号 | 材料 | 状态 |
|---|---|---|
| M1 | [需求分析文档](M1-需求分析文档.md) | V1.0 定稿，客户已确认；之后按需求变更更新到 V1.11 |
| M2 | [概要设计文档](M2-概要设计文档.md)、[建库脚本](sql/schema.sql) | V1.0，之后按需求变更更新到 V1.11；schema.sql 已在 MySQL 8.4 和 8.0 上执行通过 |
| M3 | 源码、[演示数据](sql/seed.sql)、[冒烟测试](tests/smoke.js)、[代码审查记录](M3-代码审查记录.md)、[AI 使用说明](M3-AI使用说明.md) | 源码完成，冒烟测试 197 项全部通过；需求变更后的新代码已补充审查（R-15–R-32）；审查记录待组员 D 人工复核签字，AI 使用说明待各组员补充个人部分 |
| M4 | [测试用例表](M4-测试用例表.md)、[测试执行记录](M4-测试执行记录.md)、[测试脚本](tests/cases/) | 382 条用例；首轮发现 3 个缺陷，修复后复测全部通过；之后的需求变更（图片上传、F17 学生名单、首页分页、F18 我的想要、F19 操作记录、F20 修改资料、F21 修改密码、F22 举报、F23 管理员删除留言、F24 忘记密码、F25 手机号、V1.9 多张图片、密码规则和验证码、V1.10 昵称唯一、V1.11 交易与评价）均已补测；最近一轮 382 条中 381 条通过，未通过的 T-NF8-08 需要本机装有 Edge（见下文）；待组员 D 复核签字 |
| M5 | 答辩 PPT | 未开始 |

## 环境准备

- Node.js 18 及以上
- MySQL 8.x（开发环境为 8.4.9，MySQL 8.0 也已验证可用）
- 能访问外网：`npm install` 除了 npm 源，还要从 SheetJS 官方地址 `cdn.sheetjs.com` 下载 `xlsx`（读取 Excel 名单用；SheetJS 的新版本只在官方地址发布，npm 源上的版本停在有已知漏洞的 0.18.5）。如果网络访问不了这个域名，安装会报 403 或一直卡住，需要换一个能上网的网络

用 MySQL 的 root 账号登录：

- Windows / macOS 官方安装包：`mysql -u root -p`，输入安装时设置的 root 密码
- Ubuntu / Debian 用 apt 安装的：`sudo mysql`（这种安装方式下 root 不用密码，只能用 sudo 登录）

登录后执行下面两条语句，为项目创建一个账号（只需执行一次）：

```sql
CREATE USER 'campus'@'localhost' IDENTIFIED BY '你的密码';
GRANT ALL PRIVILEGES ON campus_market.* TO 'campus'@'localhost';
```

`campus_market` 数据库不用手动创建，`npm run initdb` 会自动建好。

然后把 `.env.example` 复制为 `.env`，填写上面的密码和一串随机的 `SESSION_SECRET`。

## 三步启动

```
npm install
npm run initdb
npm start
```

浏览器打开 http://localhost:3000 。`npm run initdb` 会**删除并重建** `campus_market` 数据库，再写入演示数据，可以随时用它恢复到初始状态。

## 演示账号

所有演示账号的密码都是 `123456`。登录时还要填写页面上的 4 位图形验证码（不区分大小写，看不清点“换一张”）。

| 用户名 | 昵称 | 身份 | 说明 |
|---|---|---|---|
| admin | 平台管理员 | 管理员 | 进入“管理后台” |
| zhangsan | 小张学长 | 普通用户 | 有 2 条未读私信 |
| lisi | 李同学 | 普通用户 | 与 zhangsan 互相操作，可演示越权返回 403 |
| wangwu | 五五开 | 普通用户 | 有一件违规下架的商品 |
| zhaoliu | 六六 | 已封禁 | 登录时显示封禁原因 |

现场演示注册：在校学生名单里 `2023001005 孙七` 到 `2023001012 何小美` 还没有注册，可以用来演示学生认证注册（完整名单见 [sql/seed.sql](sql/seed.sql)）。注册时还要填一个 11 位手机号（不能与已有账号重复）；新密码须为 8–20 位，同时包含大写字母、小写字母和数字（例如 `Sunqi2023`）。演示账号的 `123456` 是规则加强前设置的，仍可登录，但修改密码时要改成符合新规则的密码。

演示交易：用 lisi 登录，在 zhangsan 的商品详情页点“我要买”提交请求；再用 zhangsan 登录，导航“交易”上会有数字，在“我卖出的”点“同意成交”，商品自动变为已售出。演示数据里还有两笔已成交的交易：zhangsan 在“我卖出的”里可以给买家五五开评价，评价会显示在对方的个人主页上。

## 导入真实学生名单

把教务系统导出的班级名单加入学生认证（表格里要有“学号”“姓名”两列）。推荐用管理员账号登录，在 **管理后台 → 学生名单** 选择文件导入，页面上能看到名单人数和每个学号是否已注册，导错的未注册学生可以直接删除。也可以用命令行：

```
npm run import-students -- "名单文件.xls"
```

- 支持 `.xls`、`.xlsx` 和 `.csv`（UTF-8 或 GBK），不超过 2MB；标题行、备注行会自动跳过。
- 学号已在名单里的只更新姓名，不影响已注册的账号；可以多次导入不同班级的名单。
- 整理后的名单保存在 `data/students.local.csv`。它含有真实姓名和学号，已加入 `.gitignore`，**不会提交到仓库**；`npm run initdb` 重建数据库后会自动重新导入；没有这个文件时（例如刚从 GitHub 下载代码），initdb 会提示“没有找到真实学生名单”并跳过，只保留演示名单，不影响启动和测试。

## 冒烟测试

服务启动后，另开一个终端执行：

```
npm run test:smoke
```

脚本按 F1–F16 和各条非功能需求逐项检查（197 项），会修改数据库，测完执行一次 `npm run initdb` 恢复演示数据。

## M4 测试用例

服务启动后，另开一个终端执行：

```
npm run test:cases
```

执行 `tests/cases/` 下全部 382 条用例（每组执行前自动重置数据库，执行完再重置一次）；`npm run test:cases f08` 只执行文件名包含 `f08` 的组。结果写入 `tests/results/latest.json`，再执行 `node scripts/gen-m4-doc.js` 重新生成 [M4-测试用例表.md](M4-测试用例表.md)。

部分页面适配用例要打开真实浏览器检查：T-NF8-04 需要 **Google Chrome**，T-NF8-08 需要 **Microsoft Edge**，T-NF4-08 需要两者之一。脚本会在 Windows、macOS 的默认安装位置和 Linux 的 `/usr/bin/google-chrome`、`/usr/bin/microsoft-edge` 查找；装在其他位置的，执行前用环境变量 `CHROME_PATH`、`EDGE_PATH` 指定可执行文件路径。没有对应浏览器的机器上，这几条会判为未通过（显示“未找到”），其余用例不受影响。

## 目录结构

```
app.js            入口：中间件、路由挂载、404 与错误处理
config/db.js      mysql2 连接池（含事务工具）
middlewares/      loadUser（每次请求核对封禁）、requireLogin、requireMember、requireAdmin
routes/           路径 → 控制器（/items/publish、/items/my 写在 /items/:id 之前）
controllers/      取参数、校验、核对归属、渲染页面或跳转
models/           SQL，全部使用 ? 占位符
utils/            表单校验（含密码规则）、常量、模板格式化函数、图片上传（upload.js）
views/            EJS 模板（admin/ 为管理后台）
public/           响应式样式、默认商品图；uploads/ 存放上传的商品图片和头像（不提交，initdb 时清空）
sql/              schema.sql 建库、seed.sql 演示数据
scripts/initdb.js npm run initdb（重建后自动导入 data/students.local.csv）
scripts/import-students.js npm run import-students，导入教务系统名单
scripts/gen-m4-doc.js 由用例说明和执行结果生成 M4 用例表
scripts/gen-er-drawio.js 原用于生成 docs/er-diagram.drawio（陈氏 ER 图）；该文件现已换成项目组提供的绘图，**不要再运行**，否则会被覆盖
scripts/gen-flowcharts-drawio.js 生成 docs/flowcharts/flow-4-1 … 4-5.drawio（M2 第 4 节的 draw.io 流程图）
tests/smoke.js    冒烟测试
tests/run-cases.js、lib.js  M4 用例执行器与公共函数
tests/cases/      M4 测试用例（按功能分组）
tests/case-meta.json  用例说明（编号、步骤、预期、来源）
```

## 写法约定

- 变量用 `var`，函数用 `function`，遍历用 `forEach`，不用箭头函数
- SQL 一律用 `?` 占位符传参，不把用户输入拼进 SQL 字符串
- 密码用 bcryptjs 加密后入库；数据库账号密码写在 `.env`，不提交到 git
