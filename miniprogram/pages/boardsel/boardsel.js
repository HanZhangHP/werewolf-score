// 选板子页：列表展示所有板子（名称 + 角色配置），点选后建 game 进填表页
const { call } = require('../../utils/api');

Page({
  data: { groupId: '', boards: [] },

  onLoad(options) {
    this.setData({ groupId: options.groupId || '' });
    this.load();
  },

  async load() {
    wx.showLoading({ title: '加载板子中' });
    try {
      const b = await call('boards');
      const boards = ((b && b.list) || []).map(x => ({
        ...x,
        rolesText: (x.roles || []).join('、'),
      }));
      this.setData({ boards });
    } catch (e) { /* 已弹窗 */ }
    wx.hideLoading();
  },

  async onSelect(e) {
    const boardId = e.currentTarget.dataset.id;
    wx.showLoading({ title: '创建中' });
    try {
      const { gameId } = await call('gameCreate', { groupId: this.data.groupId, boardId });
      wx.hideLoading();
      wx.navigateTo({ url: `/pages/game/game?gameId=${gameId}` });
    } catch (err) { wx.hideLoading(); }
  },
});
