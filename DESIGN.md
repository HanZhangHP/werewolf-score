# 狼人杀积分小程序 — 产品设计（Han 口述，2026-10-12 起记录）

> 约定：动笔写代码前必须经 Han 明确说"写"，先完整理解并记录全部设计。
> v1 已于 2026-10-12 获准开工。写完通知 Han review；写作期间发现任何 bug 或设计问题，随时推送给 Han，不自己猜。
> v1 代码已于 2026-10-12 写完并交付（werewolf-miniprogram-v1.zip），17 个云函数 + 计分引擎 + 8 个前端页面，计分引擎已独立验算通过。待 Han 本机部署验证。GitHub 协作待 Han 建私有仓库后 set up（包内有 github-setup-guide.txt）。
> 待修清单（2026-10-12，攒着一次 apply，Han 明确要求不要零散改）：
> 1. 首次创建 bug：`groups` 集合不存在时 `count()` 直接报错（DATABASE_COLLECTION_NOT_EXIST），导致第一个积分局建不出来。修法：genInviteCode 里 catch 该错误视为 0。`add()` 会自动建集合，只有 `count()`/`get()` 查空集合会炸。→ v2 已修
> 2. 同类问题：`ensureBoards()` 里 `boards.count()` 第一次建 game 时也会炸，一起修。→ v2 已修
> 3. 删掉"我的" tab + tabBar。→ v2 已修（pages/mine 已删）
> 4. 创建/加入表单：微信一键头像 (chooseAvatar) + nickname 输入框点一下自动填微信昵称。→ v2 已修（type="nickname"）
> 5. （已发 fix1）输入框加高（改的是全局 .input，game/join/create 所有输入框全覆盖）、删掉"西雅图大师赛 S1"示例、报错改弹窗。
> 6. 选择头像后无预览：create/join 页只有"选择头像"按钮，没有已选头像的显示。→ v2 已修（加 avatar-preview）
> 7. 登录失败请重试：login 云函数里 `users.doc(OPENID).set()` 在 users 集合不存在时抛错（同根因）。→ v2 已修（改 update-then-add，add 自动建集合）
> 8. 登录仍失败（2026-10-12 23:42）：根因是三处云函数手动写入了 `_openid`（login、groupCreate、groupJoin）——这是数据库系统保留字段，自动填创建者，手动写直接报 DB 错。→ 已修（去掉手动写入，靠系统自动填），已 push。需重传 login、groupCreate、groupJoin。
> 9. groupList 加载失败（2026-10-12 23:47）：新用户 `members` 集合不存在，`.get()` 报错；groupDetail 里 `games` 集合同理（新局没建过 game）。→ 已修（safeGet 兜底返回空数组），已 push。需重传 groupList、groupDetail。
> 10. groupCreate 报 `collection.add:fail -502005`（2026-10-12 23:51）：纠正之前的错误认知——本环境 `add()` 并不会自动建集合。→ 已修：所有写操作前显式 `db.createCollection()`（login→users；groupCreate→groups/members；groupJoin→members；gameCreate→games；ensureBoards→boards），已 push。需重传 login、groupCreate、groupJoin、gameCreate、gameApply、gameApplyConfirm（后两个因内嵌 scoring 更新）。
> 11. groupDetail 报 `Cannot find module '../scoring/rules'`（2026-10-12 23:55）：云函数上传只包含自身目录文件，跨目录 require 传不上去。→ 已修：scoring 内嵌进 7 个引用它的函数（groupDetail、boards、gameCreate、gameDetail、gameSubmit、gameApply、gameApplyConfirm），require 改本地路径；加了 cloudfunctions/sync-scoring.sh 以后改规则一键同步。已 push。需重传 groupDetail、boards、gameCreate、gameDetail、gameSubmit。
> 12. groupDetail 报"你不是该局成员"（2026-10-12 23:59）：`_openid` 自动填充行为靠不住。→ 已修：members 集合顶层改用普通字段 `openid` 存身份（写入+查询全改，不依赖系统自动填）；game 内 players 数组里的嵌套 `_openid` 不动（嵌套字段不受影响）。已 push。相关函数基本都动了，重传全部 17 个最保险。注意：之前建的测试局（aaaa）数据查不到，可在云开发控制台→数据库里把 groups/members/users 集合删掉重来。
> 13. 点"记一场"卡在"加载板子中"（2026-10-13 00:02）：`boards` 加载失败被 `.catch()` 静默吞掉，boards 永远为空。→ 已修：失败直接弹窗显示真实错误；点记一场时若板子为空则现场重试一次。已 push，前端改动 pull 后自动编译生效。
> v2 包：werewolf-miniprogram-v2.zip（2026-10-12 23:08），需重新上传的云函数：login、groupCreate、gameApply、gameApplyConfirm。
> 待 Han 确认：①"狼王守卫"还是"狼枪守卫"→ 已确认为狼王守卫；②狼王守卫板子配置 → 已确认无误。

## 核心概念：Group（积分局）
- 一个 group = 一个长期积分局，例如"西雅图大师赛 season one"，可跨数月（如打三个月）。
- 只记**标准局**：12 人一局。非 12 人局不记分。
- 一个 group 累计参与人数可达 20-30 人；每周约 10 人固定 + 2-3 人轮换。
- 通过分享加入 group；加入后该 group 出现在自己的列表里，可看积分 dashboard。

## 首页（打开小程序）
- 静默登录识别用户身份（无需手动登录）。
- Section 1：我加入的所有 group 列表（如微软的局、亚麻的局、谷歌的局）。点击进入该 group 的积分 dashboard。
- Section 2：Create group 按钮，自建新局。

## Section 2：积分 Dashboard（shared，所有人看同一张）
- 同一局内所有人看到同一张总榜。
- 成员 name 规则：加入局时自定义填写（不用微信名）；同一局内 name 必须 unique；**不可改名**（不做改名功能）。
- Dashboard 列：排名（固定行号 1-N，排序时行号不动、对应的人动）| 分数 | 局数 | 胜率 | MVP 数 | SVP 数 | 近况（近 5 场胜负，如 WWLWL） | 个人入口列；除个人入口外每列可点击排序。
- 个人入口列：自己那一行显示"查看个人数据"（永远可点）；别人的行是查看其 detail 的入口。
- **个人 detail 公开/隐藏开关**：每个 user 可设自己的 detail 为 public 或 private；设为 private 时，别人看他那一行显示"隐藏"/"无法查看"，点不进去；只有 public 才能点进去看。开关设置入口待定（可能在个人数据页）。
- 个人 detail 具体内容（含不同角色胜率、投票正确率等）后面单独 section 讲。

## Section 2 补充：Dashboard overall 数据（可选，整个局的数据，非个人）
- 总局数、好人胜率、狼人胜率等。不麻烦就加，麻烦可砍。

## Section 3：个人数据页（从 dashboard 点 link 进入的新界面）
- 按角色统计：各角色拿过多少局、各角色胜率（如女巫 X 局/胜率 Y%，平民…，狼…）。
- Overall 胜率个人页不重复（dashboard 上已有）。
- 所有数据只针对当前这一个积分局，不跨局合并。
- 女巫：毒中狼的概率。
- 投票正确率：只统计拿好人时（拿狼不统计）；例：投 10 票、8 票是狼 → 80%。
- 守卫：守中次数。猎人：开枪带对次数。
- 隐私：受 Section 2 的 public/private 开关控制。

## Section 4：记分流程（part 1）
**核心原则**：不能依赖 user 自己写分数（可能写错、可能不诚实），必须有 verify 机制。

1. 创建积分局的人 = admin。
2. Admin 在 group 下创建新 game：创建时选择"板子"（如"机械狼"板子）；板子的计分规则 + 角色配置存后端数据库（各板子具体计分规则后面再讲）。
3. 一个 game 有且仅有 12 个人加入。
4. 12 人加入后，每人提交自己本局信息：身份（如守卫）、输赢、角色相关数据（守卫守中次数；女巫毒是否毒对狼；平民无此选项）、投票选本局 MVP。
5. **MVP 机制（已细化）**：得票最高者（可多人并列，如 4-4-4 则三人都是 MVP），且得票必须 ≥4 票；无人达 4 票则本局无 MVP（如 12 人全投自己）。
6. **SVP 机制**：非必须，可不选；得票 ≥5 者成为 SVP（可多人并列，如两人各 5 票则双 SVP）；无人达 5 票则本局无 SVP。
7. 每人提交后 = ready(publish)，信息变 public，所有人可见 → 所有人可 verify（如女巫毒没毒对人人皆知），保证信息正确。
8. 12 人全部 ready 后，admin 界面显示 "ready to apply"；admin 确认无误点 apply，才提交到后端。
9. 后端根据所有提交信息计算每人分数：先 apply 到总排行榜；个人数据可异步更新（eventual consistency）。
10. （part 2）
    - 提交后可 update：写错了（被别人 verify 发现）可以修改；必须有此功能。
    - MVP/SVP 投票匿名：提交后隐藏；身份、输赢、女巫毒谁等是公开可 verify 信息。
    - 好人额外提交投票数据：总共投了多少票、投对了多少票（用于个人投票正确率）；狼人无此项。
    - Admin 点 apply 前先生长预览/确认界面：
      a. 先跑 validation（basic checks）：是否 12 人、狼人输则好人必须赢、好人输则狼人必须赢等；不通过 throw error，阻止 apply。
      b. 通过后界面公布：根据匿名投票，MVP 是谁、SVP 是谁/有没有；不需要 show 每人具体分数（大家自己算得出来）。
      c. Admin 把结果通知大家，确认后点提交；此时不可再改信息，只是接受 → 后端 apply 分数。
    - 设计哲学：人工告诉系统关键结果（如女巫毒没毒对），系统据此算分；不是系统根据每晚/每天事件自动推导。因此个人数据不宜太复杂，否则录入负担太重。
    - Game 生命周期：apply 之后保留 history（数据量小，存 3-6 个月）；只有 admin 可修改已 apply 的 game：改 game 信息 → 重新提交 → reverse 旧分、重新 apply，重算总 dashboard 和个人数据。
    - 小程序只记分、不开局：现实中打完 12 人局才记分；admin 在局下 create game 后分享到微信小群，12 人进来填写。不存在凑不齐/中途退出的问题。
11. **表单 inline 帮助**：录入表单上每个需要解释的字段旁放一个小问号图标，点开显示该字段规则说明。如 MVP 旁：投票匿名、必须投票、≥4 票才产生、平票多人并列；SVP 旁：非必须、可不选、≥5 票才产生等。让 user 在填的时候就能看懂规则。

## Section 5：板子计分规则（最后一个 section）
**架构**：interface + 每个板子一个 class 实现；加板子 = 加新 class + 存入后端数据库，admin 选板子时可选。计分规则 = 通用部分 + 板子特有部分。

**通用规则**（所有板子）：
- 好人阵营赢：好人 +3；狼人阵营赢：狼 +3；输不加分。
- 狼人首刀女巫：+0.5
- 女巫毒中狼：+0.5
- 猎人带走狼：+0.5
- 守卫：守中 N 次 → +max(0, N-1) 分（0 次不扣分，1 次 = 0 分，2 次 = +1，3 次 = +2）
- MVP：+1；SVP：+1
- 预言家无特殊加分。
- **狼刀图边奖励**：从第二刀开始（首刀不算，会被女巫救）到最后一刀，有效刀数 ≥3，且刀的都是神 或 都是民（一刀不歪）→ 狼队每人 +1。user 输入 true/false，后端只 check。
- **女巫毒到神**：-0.5（盲毒除外）。
  - 盲毒定义：仅限首夜被首刀的女巫（首夜无信息被迫开毒，不能自救），此时毒中神不减分；其他轮次被刀死再毒错神要扣。
  - **女巫整局未开毒**：+0（不加不减）。Han 指出不开毒有时是正确打法（藏身份/保胜利），不能罚；"不开毒刷分"是否为 bug 待 Han 再想，目前按此执行。
- **协作方式**：GitHub 选 B（私有仓库协同），v1 写完后再 set up，届时给 Han instruction。
- **猎人带走神牌**：-0.5（盲开枪除外）。
  - 盲开枪定义：第一天就被迫开枪的情况，如女巫没救人狼刀中枪、或狼刀中枪+守卫守了枪+女巫救了仍出局开枪，此时带走神不减分。
- **投票正确率**：分母 = 应投几票（防弃票刷正确率），不是实投几票；user 输入"投对几票 / 应投几票"；狼人填 0；表单上加备注说明（不是小问号，直接备注：填应投票数而非实投票数）。
- **核心哲学**：后端不推导局里发生了什么，只 check user 输入的 true/false；但计分规则说明要写清楚逻辑。
- **板子计分规则展示**：分两个 section —— 通用积分规则 + 板子特殊积分规则。
- MVP 投票必填，SVP 投票选填。
- 狼刀图边 +1 只给狼人身份，混子不吃（即使混狼）。

## 问答决议（2026-10-12）
- Game 的 12 人必须是 group 成员；新人先加 group 再进 game。
- 成员唯一标识 = 微信 openid（换号=新人）；name 跨 group 可重复，group 内 unique、不可改；group 靠 group ID 做 unique。
- Admin 代填未提交者 = bonus 功能，MVP 先不做，默认所有人都会提交。
- 总分允许负分；MVP/SVP 可兼得（各 +1）。
- 云环境：体验版到期后原地升级/续费即可，环境 ID 和数据保留，不用换环境不用迁移（腾讯云官方：到期"可自选保留套餐数据或者选择特惠升级"）。

**混子**：混到狼跟狼算输赢，混到好人跟好人算输赢；混子自己输入赢/输，后端只按赢输加分，不理解底层逻辑。

**首批 onboard 三个板子**：
1. 玉女猎白混：预言家、女巫、猎人、白痴、1 混子、3 平民、4 小狼。只有通用规则，无特殊（无守卫）。
2. 狼王枪守卫：与玉女猎白混唯一区别 = 多了守卫（守卫计分 detail）。
3. 机械狼通灵师：
   - 小狼刀中大哥（不见面误伤）：-1（暂定，可调）。
   - 机械狼学到 6 种可能：机械平民、机械双刀狼、机械通灵师、机械女巫、机械猎人、机械守卫；选机械守卫才出现"是否弹到毒"问题（机械守卫守人+女巫毒同一人→女巫被反弹死），弹到 +1。
   - 其余与通用相同。

**首批 onboard 三个板子**：
1. 玉女烈白混：预言家、女巫、猎人、白痴、1 混子、3 平民、4 小狼。只有通用规则，无特殊。
2. 狼王枪守卫（标准 12 人狼王守卫板，细节可查）。
3. 机械狼通灵师：板子特有规则，如机械狼学到守卫、谈到毒（？）→ 机械狼额外 +1。

**流程**：admin 选板子 → 分享到群 → 12 人加入 → 界面显示该板子计分规则（通用+特有）→ 再填信息。

**待讲**：各板子 detail 加分减分小规则（Han 说还有）。

## 已定事项
- Season = 新建一个独立的积分局（flat 结构，不嵌套）。例：season two 就是 create 一个新局，只是名字不同。
- 流程约定：Han 分 5-6 个 section 讲完所有设计，讲完后我统一提问。
- 可见性：只有局里的人能看到积分信息。
- 加入流程：开放加入（凭邀请码/链接直接进），无审批；群主（admin）可踢人。

## 待澄清（已问 Han，等答复）
1. ~~Season 归属~~ → 已定：新赛季 = 新建局。
2. 积分 dashboard 是否所有人看同一张总榜？（后面 section 会 cover）
3. 谁有权限记分：群主一人，还是所有成员？（后面 section 会 cover）

## 术语建议
- 中文名建议叫"积分局"，比 group 好懂；英文内部仍可用 group。
