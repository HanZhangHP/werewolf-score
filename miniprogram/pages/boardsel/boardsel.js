// 选板子页：列表展示所有板子（名称 + 角色配置），点选后建 game 进填表页
const { call } = require('../../utils/api');

Page({
  data: { groupId: '', boards: [], selectedBoardId: '', winnerCamp: '', gameName: '', playerCount: 12 },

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

  // 第一步：选板子（只选中，不立即创建）
  onSelect(e) {
    this.setData({ selectedBoardId: e.currentTarget.dataset.id });
  },

  // 第二步：选获胜阵营（admin 开局指定，single source）
  setCamp(e) {
    this.setData({ winnerCamp: e.currentTarget.dataset.camp });
  },

  onNameInput(e) { this.setData({ gameName: e.detail.value }); },

  setCount(e) { this.setData({ playerCount: parseInt(e.currentTarget.dataset.n, 10) || 12 }); },

  // 第三步：创建
  async onCreate() {
    const { selectedBoardId, winnerCamp, groupId, gameName, playerCount } = this.data;
    if (!selectedBoardId) return wx.showToast({ title: '请先选择板子', icon: 'none' });
    if (!winnerCamp) return wx.showToast({ title: '请选择获胜阵营', icon: 'none' });
    wx.showLoading({ title: '创建中' });
    try {
      const { gameId } = await call('gameCreate', { groupId, boardId: selectedBoardId, winnerCamp, name: (gameName || '').trim(), playerCount });
      wx.hideLoading();
      wx.navigateTo({ url: `/pages/game/game?gameId=${gameId}` });
    } catch (err) { wx.hideLoading(); }
  },
});
