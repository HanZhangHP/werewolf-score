// 个人数据页：按角色统计 + 毒中率 + 投票正确率 + 守卫/猎人数据
// 受 public/private 开关控制；自己的页可切换开关
const { call } = require('../../utils/api');

Page({
  data: {
    groupId: '', targetOpenid: '',
    hidden: false, isMe: false, name: '',
    isPublicDetail: true,
    totalScore: 0, gamesPlayed: 0, mvps: 0, svps: 0,
    roleList: [], poison: { hit: 0, total: 0 },
    voteRate: { hit: 0, total: 0 }, shieldTotal: 0, hunterHits: 0,
  },

  onLoad(options) {
    this.setData({ groupId: options.groupId, targetOpenid: options.targetOpenid });
  },
  onShow() { this.load(); },

  async load() {
    try {
      const d = await call('memberDetail', { groupId: this.data.groupId, targetOpenid: this.data.targetOpenid });
      if (d.hidden) {
        this.setData({ hidden: true, name: d.name });
        wx.setNavigationBarTitle({ title: '详细数据' });
        return;
      }
      this.setData({ ...d, hidden: false });
      const vt = d.voteRate || { hit: 0, total: 0 };
      this.setData({ voteRateText: vt.total ? Math.round((vt.hit / vt.total) * 100) + '%' : '-' });
      wx.setNavigationBarTitle({ title: `${d.name} 的数据` });
    } catch (e) { /* 已 toast */ }
  },

  onTogglePublic(e) {
    const isPublic = e.detail.value;
    wx.showModal({
      title: '确认',
      content: isPublic ? '公开后，局内所有人可查看你的详细数据。' : '隐藏后，别人将无法查看你的详细数据（你自己仍可看）。',
      success: async (res) => {
        if (!res.confirm) { this.setData({ isPublicDetail: !isPublic }); return; }
        try {
          await call('toggleDetailPublic', { groupId: this.data.groupId, isPublic });
          wx.showToast({ title: isPublic ? '已公开' : '已隐藏', icon: 'none' });
        } catch (err) { this.setData({ isPublicDetail: !isPublic }); }
      },
    });
  },
});
