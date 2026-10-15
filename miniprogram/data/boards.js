// 正式板子静态列表（选板子页秒开用，不再调云函数）
// 数据来源：cloudfunctions/**/scoring/rules.js 的 BOARDS（boardId/name/roles 原样拷贝）
// 约定：新增/修改板子角色时，同步更新此文件（加板子本来就是发版行为）。
module.exports = {
  BOARDS: [
  {
    "boardId": "yujiang",
    "name": "预女猎白混",
    "roles": [
      "预言家",
      "女巫",
      "猎人",
      "白痴",
      "混子",
      "平民",
      "小狼"
    ]
  },
  {
    "boardId": "langwang",
    "name": "狼王守卫",
    "roles": [
      "预言家",
      "女巫",
      "猎人",
      "守卫",
      "平民",
      "小狼",
      "狼王"
    ]
  },
  {
    "boardId": "jixielang",
    "name": "机械狼通灵师",
    "roles": [
      "通灵师",
      "女巫",
      "猎人",
      "守卫",
      "平民",
      "小狼",
      "机械狼"
    ]
  },
  {
    "boardId": "langmeirenshouwei",
    "name": "狼美人守卫",
    "roles": [
      "预言家",
      "女巫",
      "猎人",
      "守卫",
      "平民",
      "小狼",
      "狼美人"
    ]
  },
  {
    "boardId": "langmeirenqishi",
    "name": "狼美人骑士",
    "roles": [
      "预言家",
      "女巫",
      "骑士",
      "守卫",
      "平民",
      "小狼",
      "狼美人"
    ]
  },
  {
    "boardId": "shixiangui",
    "name": "石像鬼守墓人",
    "roles": [
      "预言家",
      "女巫",
      "猎人",
      "守墓人",
      "平民",
      "小狼",
      "石像鬼"
    ]
  },
  {
    "boardId": "shemengren",
    "name": "狼王摄梦人",
    "roles": [
      "预言家",
      "女巫",
      "猎人",
      "摄梦人",
      "平民",
      "小狼",
      "狼王"
    ]
  },
  {
    "boardId": "moshushi",
    "name": "狼王魔术师",
    "roles": [
      "预言家",
      "女巫",
      "猎人",
      "魔术师",
      "平民",
      "小狼",
      "狼王"
    ]
  },
  {
    "boardId": "mengyan",
    "name": "梦魇守卫",
    "roles": [
      "预言家",
      "女巫",
      "猎人",
      "守卫",
      "平民",
      "小狼",
      "梦魇"
    ]
  }
],
};
