# 狼人杀积分小助手 v1（MVP）

现实狼人杀聚会记分工具：微信小程序 + 微信云开发。
产品设计见 `DESIGN.md`（Han 亲口定的 5 个 section + 问答决议，代码严格按它实现）。

## 本地开发与部署

### 前置条件

- 安装 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)（稳定版），用微信扫码登录。
- 你的微信号需是小程序 `wx84a1163e74383f40` 的开发者：请小程序管理员在
  [微信公众平台](https://mp.weixin.qq.com) → 成员管理 → 项目成员 中添加你（开发者权限）。
  > 测试号不支持云开发，无法运行本项目。

### 步骤

1. **获取代码并导入**：`git clone` 本仓库，在开发者工具中「导入项目」，目录选仓库根目录即可，无需拷贝文件。
   - `project.config.json` 里 AppID 已填好（wx84a1163e74383f40），并已指定 `miniprogram/` 与 `cloudfunctions/` 目录。
   - `miniprogram/app.js` 里云环境 ID 已填好（cloud1-d3gt2r4m4e328a38e）。
   - 若要部署到**自己的**小程序：注册小程序并开通云开发，把上面两处的 AppID 和云环境 ID 换成你自己的。
2. **部署云函数**：在开发者工具左侧目录树，对 `cloudfunctions/` 下每个云函数目录
   （`scoring/` 与 `sync-scoring.sh` 除外）右键 →「上传并部署：云端安装依赖」
   （package.json 已声明 wx-server-sdk，选云端安装依赖即可）。之后只需重新部署改动过的云函数。
   > 注意：部分云函数目录内自带 `scoring/` 计分引擎副本（云函数上传只包含自身目录，跨目录 require 传不上去），不要删除。
   > 修改 `cloudfunctions/scoring/` 后，运行 `bash cloudfunctions/sync-scoring.sh` 同步到各副本，再重新部署相关云函数。脚本依赖 GNU sed；macOS 用户需先安装 GNU sed，并将其 `gnubin` 目录加入 `PATH`，确保脚本中的 `sed` 使用 GNU 版本。
3. **数据库权限**：本项目前端不直接读写数据库，所有读写都经云函数
   （云函数拥有管理员权限）。集合（users、groups、members、games、boards）
   会在首次写入时自动创建，无需手动建表。如需收紧权限：
   云开发控制台 → 数据库 → 选中集合 → 权限设置 → 自定义安全规则。
4. **预览/上传**：
   - 模拟器：点工具栏「编译」（已开启热重载，保存文件后自动刷新）。
   - 真机：点「预览」用微信扫码，或「真机调试」。
   - 给朋友体验：点「上传」，在公众平台将该版本设为体验版，并添加对方为体验成员。

### 用其他编辑器开发（可选）

可以在 VS Code 等编辑器里改代码，同时用开发者工具打开同一目录做预览，热重载会自动生效（云函数仍需在开发者工具里重新部署）。
开发者工具也提供命令行：在 设置 → 安全设置 中开启「服务端口」后可用：

```bash
CLI=/Applications/wechatwebdevtools.app/Contents/MacOS/cli   # macOS 路径
$CLI preview --project "$(pwd)"                              # 生成预览二维码
$CLI upload  --project "$(pwd)" -v 1.0.1 -d "版本说明"
```

## 单元测试

计分引擎（`cloudfunctions/scoring/`）有单元测试，在 `test/` 下，用 Node 自带的 `node:test`，无需安装依赖（需 Node 22+）：

```bash
npm test
```

覆盖：胜负推导、admin 对局数据校验、各角色计分、MVP/SVP、整局校验、板子配置，以及各云函数内 `scoring/` 副本是否与主版本一致（不一致时先跑 `bash cloudfunctions/sync-scoring.sh`）。
改计分规则时请同步更新测试。

## 功能清单（v1 跑通主流程）

- 首页：我的积分局列表（局名、我的分、排名、人数）+ 创建/加入
- 局 dashboard：同一张总榜（排名固定1-N | 分数 | 局数 | 胜率 | MVP | SVP | 近况WWLWL | 个人入口），
  每列可点排序；overall 区（总局数、好人/狼人胜率）；历史对局；邀请码复制；分享邀请
- 加入：邀请码 + 局内昵称（局内唯一、不可改）；开放加入无审批，群主可踢人
- 记一场：admin 选板子建 game → 分享到微信群 → 12 人加入 → 每人填表
  （身份/输赢/角色数据/MVP必填/SVP选填/投票数）→ 提交即公开互相 verify → 可修改
  → 12 人齐后 admin 预览（validation + MVP/SVP 名单）→ 确认 Apply → 后端算分写榜
- 板子规则展示：通用积分规则 + 板子特殊规则，两 section
- 表单小问号：各字段旁点开展示规则说明
- 个人数据页：分角色战绩、毒中率、投票正确率、守卫/猎人数据；public/private 开关
- 计分引擎：`cloudfunctions/scoring/`，通用规则 + 每板子一个 board 文件
  （yujiang 预女猎白混 / langwang 狼王守卫 / jixielang 机械狼通灵师）；
  新增板子只需加一个 board 文件 + 在 rules.js 的 BOARDS 注册（boards 集合会自动同步）

## MVP 范围（明确未做）

- admin 代填未提交者（bonus，默认所有人都会提交）
- game 180 天自动清理（applied 的 game 目前保留，需手动删）
- apply 后修改 game（reverse 重算）：目前 admin 只能删除 game（gameDelete），
  删已结算 game 不会自动回滚分数，谨慎操作
- 「我的」页为占位页

## 已知简化点 / 假设

- 狼王守卫板子采用标准 12 人配置（狼王+3小狼+预言家+女巫+猎人+守卫+4平民）；
  如 Han 的实际配置不同，改 `scoring/boards/langwang.js` 的 roles 即可
- 混子输赢由本人申报，后端不校验阵营一致性；狼刀图边 +1 仅狼人身份，混子不吃
- 投票正确率分母 = 应投几票（表单有备注说明）；拿狼填 0
- 女巫整局未开毒 +0（Han 定：不开毒有时是正确打法，不罚）
- 总分允许负分；MVP/SVP 可兼得
- MVP/SVP 投票全程匿名，只公布结果名单
