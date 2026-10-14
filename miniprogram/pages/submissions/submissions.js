// 提交公示页：所有人提交的信息公开可查（MVP/SVP 投票始终匿名，显示为"隐藏"）
// admin 在全员齐后点"结算"（只验证+计算，不落库），再"确认结算"（落库）
const { call } = require('../../utils/api');

const POISON_TEXT = { hitWolf: '毒杀狼', hitGod: '毒杀神', blind: '盲毒', none: '未开毒' };
const HUNTER_TEXT = { hitWolf: '枪杀狼', hitGod: '枪杀神', blind: '盲枪', none: '未开枪' };
const KNIGHT_TEXT = { hitWolf: '命中狼人', miss: '未命中' };

function detailLines(p) {
  const lines = [];
  if (p.role === '女巫' && p.poisonResult) lines.push('毒药：' + (POISON_TEXT[p.poisonResult] || p.poisonResult));
  if (p.role === '猎人' && p.hunterResult) lines.push('开枪：' + (HUNTER_TEXT[p.hunterResult] || p.hunterResult));
  if (p.role === '骑士' && p.knightResult) lines.push('决斗：' + (KNIGHT_TEXT[p.knightResult] || p.knightResult));
  if (p.role === '摄梦人') {
    if (p.dreamKills) lines.push('摄杀 ' + p.dreamKills + ' 匹狼');
    if (p.dreamGods) lines.push('摄杀 ' + p.dreamGods + ' 名神职');
    if (p.dreamGuards !== '' && p.dreamGuards != null) lines.push('守中 ' + p.dreamGuards + ' 次');
  }
  if (p.role === '魔术师' && p.magicHits !== '' && p.magicHits != null) lines.push('换中 ' + p.magicHits + ' 次');
  if (p.role === '守卫' && p.shieldHits !== '' && p.shieldHits != null) lines.push('守中 ' + p.shieldHits + ' 次');
  if (p.firstBloodWitch) lines.push('首刀女巫 ✓');
  if (p.wolfTubian) lines.push('刀刀走神/刀刀走民 ✓');
  if (p.hitBigBrother) lines.push('误刀大哥 ✓');
  if (p.role === '机械狼' && p.mechLearn) lines.push('学到：' + p.mechLearn);
  if (p.poisonBounce) lines.push('弹毒 ✓');
  if (p.voteTotal !== '' && p.voteTotal != null) lines.push('投票：投对 ' + (p.voteHit || 0) + ' / 应投 ' + p.voteTotal);
  return lines;
}

Page({
  data: {
    gameId: '', groupId: '', boardName: '', gameName: '', playerCount: 12, status: 'open',
    players: [], submittedCount: 0, isAdmin: false, canSettle: false,
    unjoinedMembers: [], showUnjoined: false, myOpenid: '', reveal: null, mvpText: '', svpText: '',
    showSettleModal: false,
  },

  onLoad(options) {
    this.setData({ gameId: options.gameId });
    this.load();
  },
  // 注意：onShow 不自动刷新，靠用户下拉手动刷新（提交情况页顶部有"下拉可刷新"提示）。
  onPullDownRefresh() { this.load().finally(() => wx.stopPullDownRefresh()); },

  async load() {
    try {
      const d = await call('gameDetail', { gameId: this.data.gameId });
      if (d.notMember) {
        wx.showModal({ title: '提示', content: '你还不是该积分局成员', showCancel: false,
          success: () => wx.navigateBack() });
        return;
      }
      const players = (d.players || []).map(p => {
        const lines = p.submitted ? detailLines(p) : [];
        if (p.submitted) lines.push('MVP/SVP 隐藏');
        return { ...p, oneLine: lines.join(' · ') };
      });
      const submittedCount = players.filter(p => p.submitted).length;
      // MVP/SVP 按座位号展示：N号 名字
      const seatName = n => {
        const p = players.find(x => x.name === n);
        return p && p.seat ? `${p.seat}号 ${n}` : n;
      };
      this.setData({
        boardName: d.board.name,
        gameName: d.game.name || '',
        playerCount: d.game.playerCount || 12,
        groupId: d.game.groupId,
        status: d.game.status,
        players,
        submittedCount,
        isAdmin: d.isAdmin,
        canSettle: d.isAdmin && d.game.status === 'open' && submittedCount >= (d.game.playerCount || 12),
        unjoinedMembers: d.unjoinedMembers || [],
        myOpenid: (d.myEntry && d.myEntry._openid) || '',
        mvpText: (d.game.mvp || []).map(seatName).join('、'),
        svpText: (d.game.svp || []).map(seatName).join('、'),
      });
      wx.setNavigationBarTitle({ title: '提交情况' });
      // 加入本局后才可分享（与 game 页一致）
      if (d.myEntry) wx.showShareMenu(); else wx.hideShareMenu();
    } catch (e) { /* 已 toast */ }
  },

  // admin 代填：进入 game 页代填模式
  goDaifill(e) {
    const { openid } = e.currentTarget.dataset;
    // 收起未加入名单（回来时默认收起）
    this.setData({ showUnjoined: false });
    wx.navigateTo({ url: `/pages/game/game?gameId=${this.data.gameId}&as=${openid}` });
  },

  // admin 代填未加入本局的成员：展开名单选人
  toggleUnjoined() { this.setData({ showUnjoined: !this.data.showUnjoined }); },
  goDaifillUnjoined(e) {
    const { openid } = e.currentTarget.dataset;
    this.setData({ showUnjoined: false });
    wx.navigateTo({ url: `/pages/game/game?gameId=${this.data.gameId}&as=${openid}` });
  },

  // 自己行内的"修改"：回 game 页改表单
  goEdit() {
    wx.navigateTo({ url: `/pages/game/game?gameId=${this.data.gameId}` });
  },

  // 完成：离开公示页，回到积分局
  finish() {
    wx.reLaunch({ url: `/pages/group/group?groupId=${this.data.groupId}` });
  },

  // admin 结算：全员齐后可点，只验证+计算 MVP/SVP，不落库
  onSettle() {
    if (!this.data.canSettle) {
      const N = this.data.playerCount || 12;
      wx.showToast({ title: `还有 ${N - this.data.submittedCount} 人未提交`, icon: 'none' });
      return;
    }
    this.revealMvpSvp();
  },

  async revealMvpSvp() {
    try {
      const r = await call('gameApply', { gameId: this.data.gameId });
      this.setData({
        reveal: {
          ...r,
          mvpText: (r.mvpText || []).join('、'),
          svpText: (r.svpText || []).join('、'),
        },
        showSettleModal: true,
      });
    } catch (e) { this.setData({ reveal: null, showSettleModal: false }); }
  },

  closeSettleModal() { this.setData({ showSettleModal: false }); },
  noop() {},

  // admin 第二步：弹窗里确认后落库
  async confirmApply() {
    try {
      await call('gameApplyConfirm', { gameId: this.data.gameId });
      wx.showToast({ title: '结算成功', icon: 'none' });
      this.setData({ reveal: null, showSettleModal: false });
      this.load();
    } catch (e) { /* 已 toast */ }
  },

  // 分享本局：有人找不到链接时可在此重发
  onShareAppMessage() {
    return {
      title: `狼人杀记分 · ${this.data.gameName || this.data.boardName}（${this.data.submittedCount}/${this.data.playerCount || 12}）`,
      path: `/pages/game/game?gameId=${this.data.gameId}&from=share`,
    };
  },
});
