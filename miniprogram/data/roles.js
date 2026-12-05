// 积分规则库（展示用）：通用积分规则 + 按角色的专属积分规则
// 每个角色的规则跨板子 static，集中在这里维护；各处 link 到积分规则页展示。
// 新增角色：按 ROLE_ORDER 顺序加一行即可（以后计分引擎按角色走时也以此为准）。

const GENERAL_RULES = [
  '获胜阵营 +3 分，战败阵营 +0 分',
  'MVP +1 分：得票最高且≥5 票，可多人并列；无人达 5 票则本局无 MVP；选填，投票匿名',
  'SVP +1 分：得票最高且≥5 票，可多人并列；无人达 5 票则本局无 SVP；只能从失败方中选择；选填，投票匿名',
].join('\n');

// 狼队通用：刀刀走神/刀刀走民（所有狼人身份都吃，狼人获胜才生效）
const TUBIAN = '刀刀走神/刀刀走民：狼人刀杀的好人全部在同一边（全为平民或全为神职），且本局狼人获胜，狼队每人 +1 分';
// 刀刀判定包含带走的人：有带走能力的板子用这一版（append 在原句后面，不替代原句）
// 狼王/机械狼（学到猎人）开枪、狼美人死亡带走的人计入刀杀；石像鬼/梦魇板子没有带走角色，用原句
const TUBIAN_TAKE = TUBIAN + '；判定刀刀走神/刀刀走民时，狼王开枪带走的、狼美人死亡带走的人计入刀杀';
// 带走未跳神：带走人本人 +0.5（带走已公开身份的神职不加分；带走民不加分；混子不算神）
// 狼王 = Han 口中的"狼枪"，文案里写狼王；机械狼学枪就是狼枪，归入狼王一条，不另写
const GUN_TAKE = '开枪带走未公开身份的神职 +0.5 分（已公开身份的神职不加分）';
const BEAUTY_TAKE = '死亡带走未公开身份的神职 +0.5 分（已公开身份的神职不加分）';
const MECH_TAKE = '学到猎人时，开枪带走未公开身份的神职 +0.5 分（已公开身份的神职不加分）';
// 首刀女巫：只有和小狼见面的狼吃（小狼/狼王/狼美人/梦魇）；机械狼/石像鬼不见面，不吃
const FIRST_BLOOD = '狼人首刀女巫 +0.5 分';

// 展示顺序：好人在前（神职→平民）、狼人在后（小狼→大狼），与 ROLE_ORDER 一致
// rules 为 null 表示无专属积分规则（按通用规则计分）
const ROLE_RULES = [
  { role: '预言家', rules: null },
  { role: '通灵师', rules: null },
  { role: '女巫', rules: '毒杀狼 +0.5 分；毒杀神 -0.5 分（盲毒不扣分）' },
  { role: '猎人', rules: '枪杀狼 +0.5 分；枪杀神 -0.5 分（盲开枪不扣分）' },
  { role: '骑士', rules: '决斗命中狼人 +0.5 分；未命中 -0.5 分' },
  { role: '守卫', rules: '守中 N 次得 max(0, N-1) 分（0 次不扣分，1 次 0 分，2 次 +1 分）' },
  { role: '白痴', rules: null },
  { role: '守墓人', rules: null },
  { role: '摄梦人', rules: '摄杀狼每匹 +0.5 分（死亡时带走狼同样 +0.5），摄杀神职每名 -0.5 分；守中 N 次得 max(0, N-1) 分' },
  { role: '魔术师', rules: '换中躲刀，每次 +0.5 分' },
  { role: '混子', rules: null },
  { role: '平民', rules: null },
  { role: '小狼', rules: [FIRST_BLOOD, '小狼误刀大哥：小狼 -1 分，大哥不扣分', TUBIAN_TAKE].join('\n') },
  { role: '狼王', rules: [FIRST_BLOOD, GUN_TAKE, TUBIAN_TAKE].join('\n') },
  { role: '机械狼', rules: ['机械狼弹毒：机械狼 +1 分，女巫被弹死不扣分', MECH_TAKE, TUBIAN_TAKE].join('\n') },
  { role: '狼美人', rules: [FIRST_BLOOD, BEAUTY_TAKE, TUBIAN_TAKE].join('\n') },
  { role: '石像鬼', rules: TUBIAN },
  { role: '梦魇', rules: [FIRST_BLOOD, TUBIAN].join('\n') },
];

module.exports = { GENERAL_RULES, ROLE_RULES };
