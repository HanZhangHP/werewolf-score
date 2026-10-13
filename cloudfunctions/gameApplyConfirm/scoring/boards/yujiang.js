// 板子：玉女猎白混（预言家/女巫/猎人/白痴/混子/3平民/4小狼）
// 只有通用规则，无特殊规则。
const { GENERAL_RULES } = require('../common');

module.exports = {
  boardId: 'yujiang',
  name: '玉女猎白混',
  roles: ['预言家', '女巫', '猎人', '白痴', '混子', '平民', '小狼'],
  generalRules: GENERAL_RULES,
  specialRules: '• 本板子无特殊规则，全部使用通用规则。',
};
