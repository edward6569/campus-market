# 校园闲置集市（闲鱼校园版）

《后端开发技术》课程综合实训项目：基于 Node.js + Express + EJS + MySQL 的校园二手交易平台。

## 交付材料

| 编号 | 材料 | 状态 |
|---|---|---|
| M1 | [需求分析文档](M1-需求分析文档.md) | V1.0 定稿，客户已确认 |
| M2 | [概要设计文档](M2-概要设计文档.md)、[建库脚本](sql/schema.sql) | V1.0，schema.sql 已在 MySQL 8.4 上执行通过 |
| M3 | 源码、AI 使用说明、代码审查记录 | 未开始 |
| M4 | 测试用例表与执行记录 | 未开始 |
| M5 | 答辩 PPT | 未开始 |

## 环境准备

- Node.js 18 及以上
- MySQL 8.x（开发环境为 8.4.9）

在 MySQL 里为项目创建一个账号（用 root 执行一次）：

```sql
CREATE USER 'campus'@'localhost' IDENTIFIED BY '你的密码';
GRANT ALL PRIVILEGES ON campus_market.* TO 'campus'@'localhost';
```

然后把 `.env.example` 复制为 `.env`，填写上面的密码和一串随机的 `SESSION_SECRET`。

## 启动方式

源码完成后补充：`npm install`、`npm run initdb`、`npm start` 三步启动。

在源码完成前，可以先手动建库：

```
mysql -u campus -p < sql/schema.sql
```
