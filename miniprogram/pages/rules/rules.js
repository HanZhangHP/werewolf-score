// 积分规则页：通用积分规则置顶 + 按角色查看专属积分规则
// 纯前端静态数据（data/roles.js），秒开；各处 link 跳转到此页
const { GENERAL_RULES, ROLE_RULES } = require('../../data/roles');

const ROLE_ICONS = {
  '预言家': 'yuyanjia.png', '女巫': 'nvwu.png', '猎人': 'lieren.png',
  '白痴': 'baichi.png', '混子': 'hunzi.png', '平民': 'pingmin.png',
  '小狼': 'xiaolang.png', '狼王': 'langwang.png', '守卫': 'shouwei.png',
  '通灵师': 'tonglingshi.png', '机械狼': 'jixielang.png', '狼美人': 'langmeiren.png', '骑士': 'qishi.png',
  '守墓人': 'shoumuren.png', '石像鬼': 'shixiangui.png', '摄梦人': 'shemengren.png', '魔术师': 'moshushi.png', '梦魇': 'mengyan.png',
};

Page({
  data: { generalRules: GENERAL_RULES, roles: [], showPopup: false, popupRole: '', popupRules: '' },

  onLoad() {
    this.setData({
      roles: ROLE_RULES.map(r => ({
        ...r,
        icon: '/images/roles/' + (ROLE_ICONS[r.role] || 'pingmin.png'),
      })),
    });
  },

  // 点头像：自定义弹窗看该角色规则（不用系统 showModal，看起来像报错）
  onSelect(e) {
    const r = this.data.roles[+e.currentTarget.dataset.idx];
    if (!r) return;
    this.setData({
      showPopup: true,
      popupRole: r.role,
      popupRules: r.rules || '无特殊积分规则，按通用规则计分',
    });
  },
  closePopup() { this.setData({ showPopup: false }); },
});
