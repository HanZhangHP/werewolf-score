// 提交公示页：所有人提交的信息公开可查（MVP/SVP 投票除外，始终匿名）
// admin 在 12 人齐后：先"计算 MVP/SVP"（只验证+计算，不落库），再"确认并 Apply"（落库）
const { call } = require('../../utils/api');

const POISON_TEXT = { hitWolf: '毒中狼', hitGod: '毒错神', blind: '盲毒', none: '未开毒' };
const HUNTER_TEXT = { hitWolf: '带走狼', hitGod: '带走神', blind: '盲开枪', none: '未开枪' };

function detailLines(p) {
  const lines = [];
  if (p.role === '女巫' && p.poisonResult) lines.push('毒药：' + (POISON_TEXT[p.poisonResult] || p.poisonResult));
  if (p.role === '猎人' && p.hunterResult) lines.push('开枪：' + (HUNTER_TEXT[p.hunterResult] || p.hunterResult));
  if (p.role === '守卫' && p.shieldHits !== '' && p.shieldHits != null) lines.push('守中 ' + p.shieldHits + ' 次');
  if (p.firstBloodWitch) lines.push('首刀女巫 ✓');
  if (p.wolfTubian) lines.push('狼刀图边 ✓');
  if (p.hitBigBrother) lines.push('误刀大哥 ✓');
  if (p.role === '机械狼' && p.mechLearn) lines.push('学到：' + p.mechLearn);
  if (p.poisonBounce) lines.push('弹毒 ✓');
  if (p.voteTotal !== '' && p.voteTotal != null) lines.push('投票：投对 ' + (p.voteHit || 0) + ' / 应投 ' + p.voteTotal);
  return lines;
}

Page({
  data: {
    gameId: '', boardName: '', status: 'open',
    players: [], submittedCount: 0, isAdmin: false,
    reveal: null, mvpText: '', svpText: '',
  },

  onLoad(options) { this.setData({ gameId: options.gameId }); },
  onShow() { this.load(); },
  onPullDownRefresh() { this.load().finally(() => wx.stopPullDownRefresh()); },

  async load() {
    try {
      const d = await call('gameDetail', { gameId: this.data.gameId });
      const players = (d.players || []).map(p => ({
        ...p,
        detailLines: p.submitted ? detailLines(p) : [],
      }));
      this.setData({
        boardName: d.board.name,
        status: d.game.status,
        players,
        submittedCount: players.filter(p => p.submitted).length,
        isAdmin: d.isAdmin,
        mvpText: (d.game.mvp || []).join('、'),
        svpText: (d.game.svp || []).join('、'),
      });
      wx.setNavigationBarTitle({ title: '提交情况' });
    } catch (e) { /* 已 toast */ }
  },

  // admin 第一步：只验证+计算 MVP/SVP，不落库
  async revealMvpSvp() {
    try {
      const r = await call('gameApply', { gameId: this.data.gameId });
      this.setData({
        reveal: {
          ...r,
          mvpText: (r.mvp || []).join('、'),
          svpText: (r.svp || []).join('、'),
        },
      });
    } catch (e) { this.setData({ reveal: null }); }
  },

  // admin 第二步：确认后落库
  confirmApply() {
    wx.showModal({
      title: '确认结算',
      content: '结算后将按规则计算所有人分数并写入排行榜，是否继续？',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await call('gameApplyConfirm', { gameId: this.data.gameId });
          wx.showToast({ title: '结算成功', icon: 'none' });
          this.setData({ reveal: null });
          this.load();
        } catch (e) { /* 已 toast */ }
      },
    });
  },
});
