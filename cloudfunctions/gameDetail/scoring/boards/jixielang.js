// 板子：机械狼通灵师（标准 12 人：机械狼/3小狼/通灵师/女巫/猎人/守卫/4平民）
// 特有规则：小狼误刀大哥 -1；机械狼学身份，学到守卫且弹到毒 +1。
const { GENERAL_RULES } = require('../common');

module.exports = {
  boardId: 'jixielang',
  name: '机械狼通灵师',
  roles: ['通灵师', '女巫', '猎人', '守卫', '平民', '机械狼', '小狼'],
  generalRules: GENERAL_RULES,
  specialRules: [
    '• 守卫：守中 N 次 +max(0, N-1) 分（0 次不扣分，1 次 0 分，2 次 +1 分，3 次 +2 分）',
    '• 小狼误刀大哥（小狼与大哥不见面）：-1 分',
    '• 机械守卫弹毒：+1 分',
  ].join('\n'),
};
