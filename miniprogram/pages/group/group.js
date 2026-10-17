// 积分局 dashboard：同一张总榜，所有人看到的一样
// 列：排名(固定1-N) | 分数 | 局数 | 胜率 | MVP | SVP | 近况 | 个人入口
const { call } = require('../../utils/api');

Page({
  data: {
    groupId: '', groupName: '', inviteCode: '',
    overall: { totalGames: 0, goodWinRate: 0, wolfWinRate: 0 },
    members: [], recentGames: [], myRank: 0, isOwner: false,
    sortKey: 'totalScore', sortDesc: true,
    tab: 'board',
    editingName: false, renameDraft: '',
  },

  switchTab(e) { this.setData({ tab: e.currentTarget.dataset.tab }); },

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

  goRules() { wx.navigateTo({ url: '/pages/rules/rules' }); },

  // 群主改积分局名称
  startRename() { this._renameDraft = undefined; this.setData({ editingName: true, renameDraft: this.data.groupName || '' }); },
  cancelRename() { this._renameDraft = undefined; this.setData({ editingName: false, renameDraft: '' }); },
  onRenameInput(e) { this._renameDraft = e.detail.value; },
  async saveRename() {
    const name = ((this._renameDraft !== undefined ? this._renameDraft : this.data.renameDraft) || '').trim();
    if (!name) { wx.showToast({ title: '名称不能为空', icon: 'none' }); return; }
    try {
      await call('groupRename', { groupId: this.data.groupId, name });
      this._renameDraft = undefined;
      this.setData({ editingName: false, renameDraft: '', groupName: name });
      wx.setNavigationBarTitle({ title: name });
      wx.showToast({ title: '已改名', icon: 'none' });
    } catch (e) { /* 已 toast */ }
  },

  goMember(e) {
    const { openid, pub } = e.currentTarget.dataset;
    if (pub === '0') return wx.showToast({ title: '对方隐藏了详细数据', icon: 'none' });
    wx.navigateTo({ url: `/pages/member/member?groupId=${this.data.groupId}&targetOpenid=${openid}` });
  },

  // 记一场：先选板子（独立页面，支持以后几十个板子），再建 game 进填表页
  recordGame() {
    wx.navigateTo({ url: `/pages/boardsel/boardsel?groupId=${this.data.groupId}` });
  },

  goGame(e) {
    // 历史对局（已结算）：进公示页看 MVP/SVP 与每人提交明细
    wx.navigateTo({ url: `/pages/submissions/submissions?gameId=${e.currentTarget.dataset.id}` });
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
