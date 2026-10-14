// 板子：玉女猎白混（预言家/女巫/猎人/白痴/混子/3平民/4小狼）
// 只有通用规则，无特殊规则。
const { GENERAL_RULES } = require('../common');

module.exports = {
  boardId: 'yujiang',
  name: '玉女猎白混',
  roles: ['预言家', '女巫', '猎人', '白痴', '混子', '平民', '小狼'],
  generalRules: GENERAL_RULES,
  specialRules: [
    '• 女巫：毒杀狼 +0.5 分；毒杀神 -0.5 分',
    '• 猎人：枪杀狼 +0.5 分；枪杀神 -0.5 分',
    '• 狼人首刀女巫 +0.5 分',
    '• 纯屠边：狼人刀杀的好人全部在同一边，全为平民或全为神职，且本局狼人获胜，狼队每人 +1 分',
  ].join('\n'),
};
