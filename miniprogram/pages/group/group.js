// 积分局 dashboard：同一张总榜，所有人看到的一样
// 列：排名(固定1-N) | 分数 | 局数 | 胜率 | MVP | SVP | 近况 | 个人入口
const { call } = require('../../utils/api');

Page({
  data: {
    groupId: '', groupName: '', inviteCode: '',
    overall: { totalGames: 0, goodWinRate: 0, wolfWinRate: 0 },
    members: [], recentGames: [], myRank: 0, isOwner: false,
    sortKey: 'totalScore', sortDesc: true,
    boards: [],
  },

  onLoad(options) { this.setData({ groupId: options.groupId }); },
  onShow() { this.load(); },
  onPullDownRefresh() { this.load().finally(() => wx.stopPullDownRefresh()); },

  async load() {
    const { groupId } = this.data;
    try {
      const d = await call('groupDetail', { groupId });
      this.setData({
        groupName: d.group.name, inviteCode: d.group.inviteCode,
        overall: d.overall, myRank: d.myRank, isOwner: d.isOwner,
        recentGames: d.recentGames || [],
      });
      this.setData({ members: d.members || [] });
      this.applySort();
      // 板子列表：失败直接弹窗（不吞掉），方便定位问题
      const b = await call('boards');
      this.setData({ boards: (b && b.list) || [] });
      wx.setNavigationBarTitle({ title: d.group.name });
    } catch (e) { /* 已 toast */ }
  },

  // 排序：点列头切换（排名列为固定行号，不参与排序）
  onSort(e) {
    const key = e.currentTarget.dataset.key;
    let { sortKey, sortDesc } = this.data;
    if (sortKey === key) sortDesc = !sortDesc;
    else { sortKey = key; sortDesc = true; }
    this.setData({ sortKey, sortDesc });
    this.applySort();
  },
  applySort() {
    const { members, sortKey, sortDesc } = this.data;
    const sorted = [...members].sort((a, b) => {
      const va = a[sortKey] || 0, vb = b[sortKey] || 0;
      return sortDesc ? vb - va : va - vb;
    });
    this.setData({ members: sorted });
  },

  copyCode() {
    wx.setClipboardData({ data: this.data.inviteCode, success: () => wx.showToast({ title: '邀请码已复制', icon: 'none' }) });
  },

  goMember(e) {
    const { openid, pub } = e.currentTarget.dataset;
    if (pub === '0') return wx.showToast({ title: '对方隐藏了详细数据', icon: 'none' });
    wx.navigateTo({ url: `/pages/member/member?groupId=${this.data.groupId}&targetOpenid=${openid}` });
  },

  // 记一场：选板子 -> 建 game -> 进填表页
  async recordGame() {
    let boards = this.data.boards;
    if (!boards.length) {
      // 板子还没加载出来 → 现场重试一次，而不是干等
      wx.showLoading({ title: '加载板子中' });
      try {
        const b = await call('boards');
        boards = (b && b.list) || [];
        this.setData({ boards });
      } catch (e) { wx.hideLoading(); return; } // 已弹窗显示真实错误
      wx.hideLoading();
    }
    if (!boards.length) return wx.showToast({ title: '暂无可用板子', icon: 'none' });
    wx.showActionSheet({
      itemList: boards.map(b => b.name),
      success: async (res) => {
        try {
          const { gameId } = await call('gameCreate', { groupId: this.data.groupId, boardId: boards[res.tapIndex].boardId });
          wx.navigateTo({ url: `/pages/game/game?gameId=${gameId}` });
        } catch (e) { /* 已 toast */ }
      },
    });
  },

  goGame(e) {
    wx.navigateTo({ url: `/pages/game/game?gameId=${e.currentTarget.dataset.id}` });
  },

  // 群主移除成员
  removeMember(e) {
    const { openid, name } = e.currentTarget.dataset;
    wx.showModal({
      title: '移除成员',
      content: `确定将 ${name} 移出本局吗？`,
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await call('groupRemoveMember', { groupId: this.data.groupId, targetOpenid: openid });
          wx.showToast({ title: '已移除', icon: 'none' });
          this.load();
        } catch (err) { /* 已 toast */ }
      },
    });
  },

  onShareAppMessage() {
    return {
      title: `加入「${this.data.groupName}」一起记分`,
      path: `/pages/join/join?code=${this.data.inviteCode}`,
    };
  },
});
