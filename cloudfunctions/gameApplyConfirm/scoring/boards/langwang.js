// 板子：狼王守卫（标准 12 人：狼王/3小狼/预言家/女巫/猎人/守卫/4平民）
// 与玉女猎白混的区别：含守卫，守卫计分按通用规则。
const { GENERAL_RULES } = require('../common');

module.exports = {
  boardId: 'langwang',
  name: '狼王守卫',
  roles: ['预言家', '女巫', '猎人', '守卫', '平民', '狼王', '小狼'],
  generalRules: GENERAL_RULES,
  specialRules: [
    '• 女巫：毒杀狼 +0.5 分；毒杀神 -0.5 分；整局未开毒 +0 分',
    '• 猎人：枪杀狼 +0.5 分；枪杀神 -0.5 分',
    '• 守卫：守中 N 次 +max(0, N-1) 分（0 次不扣分，1 次 0 分，2 次 +1 分，3 次 +2 分）',
    '• 其余全部使用通用规则。',
  ].join('\n'),
};
