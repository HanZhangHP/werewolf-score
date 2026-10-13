# 狼人杀积分小助手 v1（MVP）

现实狼人杀聚会记分工具：微信小程序 + 微信云开发。
产品设计见 `DESIGN.md`（Han 亲口定的 5 个 section + 问答决议，代码严格按它实现）。

## 本机部署步骤（Han 操作）

1. **覆盖代码**：把本目录（`werewolf-miniprogram/`）下所有文件拷到本机开发者工具项目目录
   `/Users/chenyuning/WeChatProjects/狼人杀积分`，覆盖同名文件。
   - `project.config.json` 里 AppID 已填好（wx84a1163e74383f40），不用改。
   - `miniprogram/app.js` 里云环境 ID 已填好（cloud1-d3gt2r4m4e328a38e），不用改。
2. **部署云函数**：在开发者工具左侧目录树，对 `cloudfunctions/` 下每个云函数目录
   （login、groupCreate、groupJoin、groupList、groupDetail、boards、gameCreate、
   gameJoin、gameDetail、gameSubmit、gameSetCamp、gameApply、gameApplyConfirm、
   memberDetail、toggleDetailPublic、groupRemoveMember、gameDelete，共 17 个）
   右键 →「上传并部署：云端安装依赖」（package.json 已声明 wx-server-sdk，选云端安装依赖即可）。
   > 注意：`gameApply` / `gameApplyConfirm` 目录内自带 `scoring/` 计分引擎副本，不要删除。
3. **数据库权限**：本项目前端不直接读写数据库，所有读写都经云函数
   （云函数拥有管理员权限）。集合（users、groups、members、games、boards）
   会在首次写入时自动创建，无需手动建表。如需收紧权限：
   云开发控制台 → 数据库 → 选中集合 → 权限设置 → 自定义安全规则。
4. **预览/上传**：点工具栏「编译」即时预览；「上传」后在公众平台设为体验版，
   加朋友微信号即可真机体验。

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
  （yujiang 玉女猎白混 / langwang 狼王守卫 / jixielang 机械狼通灵师）；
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
