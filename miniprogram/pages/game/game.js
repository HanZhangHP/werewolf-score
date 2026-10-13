// 一局 game：填表 / 互相 verify / admin 预览结算
const { call } = require('../../utils/api');

const WOLF_ROLES = ['小狼', '狼王', '机械狼'];
const GOOD_ROLES = ['预言家', '女巫', '猎人', '守卫', '白痴', '平民', '通灵师'];
const MECH_LEARNS = ['平民', '双刀狼', '通灵师', '女巫', '猎人', '守卫'];

const HELP = {
  mvp: 'MVP 投票匿名。每人必须投。得票最高且≥4票者为 MVP（可多人并列）；无人达 4 票则本局无 MVP。',
  svp: 'SVP 投票匿名。可不投。得票≥5票者为 SVP（可多人并列）；无人达 5 票则本局无 SVP。',
  vote: '填"应投票数"而非"实投票数"（防弃票刷正确率）。拿狼时填 0。',
  poison: '毒中狼 +0.5；毒错神 -0.5（盲毒除外：仅首夜被首刀无信息开毒）；整局未开毒 +0。',
  hunter: '带走狼 +0.5；带走神 -0.5（盲开枪除外：第一天被迫开枪）。',
  shield: '守中 N 次得 max(0,N-1) 分：0次不扣分，1次0分，2次+1分，3次+2分。',
  tubian: '从第二刀起有效刀数≥3，且刀刀中神或刀刀中民，狼队每人 +1（仅狼人身份，混子不吃）。',
  firstBlood: '狼人首刀刀中女巫，+0.5。',
  bounce: '机械守卫守了女巫毒的同一人，女巫被反弹死，+1。',
  bigBrother: '小狼误刀大哥（小狼与大哥不见面），-1。',
};

function campOf(role) {
  if (WOLF_ROLES.includes(role)) return 'wolf';
  if (role === '混子') return 'flex';
  if (role) return 'good';
  return '';
}
function campText(c) {
  return c === 'wolf' ? '狼人阵营' : c === 'good' ? '好人阵营' : c === 'flex' ? '混子（自定输赢）' : '未选';
}

Page({
  data: {
    gameId: '', status: 'open', winnerCamp: '',
    boardId: '', boardName: '', roles: [], generalRules: '', specialRules: '',
    players: [], myEntry: null, isAdmin: false, joined: false,
    showRules: false,
    // 表单
    roleIdx: -1, win: true,
    mvpIdx: -1, svpIdx: 0,
    voteHit: '', voteTotal: '',
    poisonResult: '', hunterResult: '', shieldHits: '',
    firstBloodWitch: false, wolfTubian: false,
    mechIdx: -1, poisonBounce: false, hitBigBrother: false,
    preview: null, submitting: false,
    mechLearns: MECH_LEARNS,
  },

  onLoad(options) { this.setData({ gameId: options.gameId }); },
  onShow() { this.load(); },
  onPullDownRefresh() { this.load().finally(() => wx.stopPullDownRefresh()); },

  async load() {
    try {
      const d = await call('gameDetail', { gameId: this.data.gameId });
      const names = d.players.map(p => p.name);
      const details = (d.game.scoreDetails || []).map(s => ({
        ...s,
        detailText: (s.parts || []).map(x => `${x.label}${x.delta > 0 ? '+' : ''}${x.delta}`).join(' · '),
      }));
      this.setData({
        status: d.game.status, winnerCamp: d.game.winnerCamp,
        boardId: d.board.boardId, boardName: d.board.name, roles: d.board.roles,
        generalRules: d.board.generalRules, specialRules: d.board.specialRules,
        players: d.players, myEntry: d.myEntry, isAdmin: d.isAdmin,
        joined: !!d.myEntry,
        mvpList: d.game.mvp || [], svpList: d.game.svp || [],
        mvpText: (d.game.mvp || []).join('、'), svpText: (d.game.svp || []).join('、'),
        scoreDetails: details,
        playerNames: names,
        svpOptions: ['不选', ...names],
      });
      wx.setNavigationBarTitle({ title: `${d.board.name}（${d.players.length}/12）` });
      this.initForm(d.myEntry, names);
      this.refreshRoleFlags();
    } catch (e) { /* 已 toast */ }
  },

  // 用已提交的数据回填表单（可修改）
  initForm(myEntry, names) {
    if (!myEntry) return;
    const roles = this.data.roles;
    const patch = {
      roleIdx: roles.indexOf(myEntry.role),
      win: !!myEntry.win,
      mvpIdx: names.indexOf(myEntry.mvpVote),
      svpIdx: myEntry.svpVote ? names.indexOf(myEntry.svpVote) + 1 : 0,
      voteHit: myEntry.voteHit ? String(myEntry.voteHit) : '',
      voteTotal: myEntry.voteTotal ? String(myEntry.voteTotal) : '',
      poisonResult: myEntry.poisonResult || '',
      hunterResult: myEntry.hunterResult || '',
      shieldHits: myEntry.shieldHits ? String(myEntry.shieldHits) : '',
      firstBloodWitch: !!myEntry.firstBloodWitch,
      wolfTubian: !!myEntry.wolfTubian,
      mechIdx: MECH_LEARNS.indexOf(myEntry.mechLearn),
      poisonBounce: !!myEntry.poisonBounce,
      hitBigBrother: !!myEntry.hitBigBrother,
    };
    this.setData(patch);
  },

  showHelp(e) {
    const key = e.currentTarget.dataset.key;
    wx.showModal({ title: '规则说明', content: HELP[key] || '', showCancel: false });
  },
  toggleRules() { this.setData({ showRules: !this.data.showRules }); },

  // ---- 加入 ----
  async joinGame() {
    try {
      await call('gameJoin', { gameId: this.data.gameId });
      wx.showToast({ title: '已加入', icon: 'none' });
      this.load();
    } catch (e) { /* 已 toast */ }
  },

  // ---- 表单 ----
  onRoleChange(e) { this.setData({ roleIdx: +e.detail.value }); this.refreshRoleFlags(); },
  onWinChange(e) { this.setData({ win: e.detail.value === '1' }); },
  onMvpChange(e) { this.setData({ mvpIdx: +e.detail.value }); },
  onSvpChange(e) { this.setData({ svpIdx: +e.detail.value }); },
  onVoteHit(e) { this.setData({ voteHit: e.detail.value }); },
  onVoteTotal(e) { this.setData({ voteTotal: e.detail.value }); },
  onPoison(e) { this.setData({ poisonResult: e.detail.value }); },
  onHunter(e) { this.setData({ hunterResult: e.detail.value }); },
  onShield(e) { this.setData({ shieldHits: e.detail.value }); },
  onFirstBlood(e) { this.setData({ firstBloodWitch: e.detail.checked }); },
  onTubian(e) { this.setData({ wolfTubian: e.detail.checked }); },
  onMech(e) { this.setData({ mechIdx: +e.detail.value }); this.refreshRoleFlags(); },
  onBounce(e) { this.setData({ poisonBounce: e.detail.checked }); },
  onBigBrother(e) { this.setData({ hitBigBrother: e.detail.checked }); },

  curRole() {
    const i = this.data.roleIdx;
    return i >= 0 ? this.data.roles[i] : '';
  },

  // 根据身份显隐动态字段
  refreshRoleFlags() {
    const role = this.curRole();
    this.setData({
      campText: campText(campOf(role)),
      showPoison: role === '女巫',
      showHunter: role === '猎人',
      showShield: role === '守卫',
      showWolf: WOLF_ROLES.includes(role),
      showBigBrother: role === '小狼' && this.data.boardId === 'jixielang',
      showMech: role === '机械狼',
      showBounce: role === '机械狼' && this.data.mechIdx === MECH_LEARNS.indexOf('守卫'),
      showVote: GOOD_ROLES.includes(role),
    });
  },

  async submit() {
    const d = this.data;
    const role = this.curRole();
    if (!role) return wx.showToast({ title: '请选择你的身份', icon: 'none' });
    if (d.mvpIdx < 0) return wx.showToast({ title: 'MVP 投票必填', icon: 'none' });
    const payload = {
      gameId: d.gameId, role, win: d.win,
      mvpVote: d.playerNames[d.mvpIdx],
      svpVote: d.svpIdx > 0 ? d.playerNames[d.svpIdx - 1] : '',
      voteHit: d.voteHit, voteTotal: d.voteTotal,
      poisonResult: d.poisonResult, hunterResult: d.hunterResult,
      shieldHits: d.shieldHits,
      firstBloodWitch: d.firstBloodWitch, wolfTubian: d.wolfTubian,
      mechLearn: d.mechIdx >= 0 ? MECH_LEARNS[d.mechIdx] : '',
      poisonBounce: d.poisonBounce, hitBigBrother: d.hitBigBrother,
    };
    this.setData({ submitting: true });
    try {
      await call('gameSubmit', payload);
      wx.showToast({ title: d.myEntry && d.myEntry.submitted ? '已更新' : '提交成功', icon: 'none' });
      this.load();
    } catch (e) { /* 已 toast */ }
    this.setData({ submitting: false });
  },

  // ---- admin ----
  async setCamp(e) {
    const camp = e.currentTarget.dataset.camp;
    try {
      await call('gameSetCamp', { gameId: this.data.gameId, winnerCamp: camp });
      this.load();
    } catch (e) { /* 已 toast */ }
  },

  async previewApply() {
    try {
      const r = await call('gameApply', { gameId: this.data.gameId });
      this.setData({
        preview: {
          ...r,
          mvpText: (r.mvp || []).join('、'),
          svpText: (r.svp || []).join('、'),
        },
      });
    } catch (e) { this.setData({ preview: null }); }
  },

  confirmApply() {
    wx.showModal({
      title: '确认结算',
      content: '结算后将按规则计算所有人分数并写入排行榜，是否继续？',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await call('gameApplyConfirm', { gameId: this.data.gameId });
          wx.showToast({ title: '结算成功', icon: 'none' });
          this.setData({ preview: null });
          this.load();
        } catch (e) { /* 已 toast */ }
      },
    });
  },

  deleteGame() {
    wx.showModal({
      title: '删除本局',
      content: '确定删除这一局吗？已结算的分数不会自动回滚，请谨慎。',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await call('gameDelete', { gameId: this.data.gameId });
          wx.navigateBack();
        } catch (e) { /* 已 toast */ }
      },
    });
  },
});
