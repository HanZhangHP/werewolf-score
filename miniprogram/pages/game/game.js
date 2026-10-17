// 一局 game：填表 / admin 预览结算
const { call } = require('../../utils/api');

const WOLF_ROLES = ['小狼', '狼王', '机械狼', '狼美人', '石像鬼'];
const MECH_LEARNS = ['平民', '双刀狼', '通灵师', '女巫', '猎人', '守卫'];
const seatOptionsFor = n => Array.from({ length: n }, (_, i) => `${i + 1}号`);

const HELP = {
  poison: '毒杀狼 +0.5；毒杀神 -0.5。毒平民/盲毒不加不减（盲毒指首夜被首刀无信息开毒）。',
  hunter: '枪杀狼 +0.5；枪杀神 -0.5。枪平民/盲枪不加不减（盲枪指第一天被迫开枪）。',
  knight: '骑士决斗：命中狼人 +0.5；未命中 -0.5。',
  dream: '摄梦人：摄杀狼每匹 +0.5（死亡时带走狼同样 +0.5），摄杀神职每名 -0.5（摄死平民不扣分）；守中 N 次得 max(0,N-1) 分（0次不扣分，1次0分，2次+1分）。',
  magic: '魔术师：换中躲刀，每次 +0.5 分。',
  shield: '守中 N 次得 max(0,N-1) 分：0次不扣分，1次0分，2次+1分，3次+2分。',
  tubian: '刀刀走神/刀刀走民：狼人刀杀的好人全部在同一边，全为平民或全为神职，且本局狼人获胜，狼队每人 +1。',
  firstBlood: '狼人首刀刀中女巫，+0.5。',
  bounce: '机械狼（学了守卫）弹毒：机械狼 +1 分，女巫被弹死不扣分（女巫可填未开毒）。',
  bigBrother: '小狼误刀大哥：只扣小狼 -1 分，大哥不扣分。',
};

Page({
  data: {
    gameId: '', status: 'open', winnerCamp: '', playerCount: 12,
    loading: true, // 首次加载完成前不渲染加入按钮/表单，避免“加入本局”闪一下再跳走
    boardId: '', boardName: '', roles: [], generalRules: '', specialRules: '',
    players: [], myEntry: null, isAdmin: false, joined: false,
    // 管理员代填模式：asOpenid 为代填目标
    daifill: false, asOpenid: '', asName: '',
    // 点分享链接进来但还不是局成员
    notMember: false, groupId: '', groupName: '', inviteCode: '',
    showRules: true,
    // 表单
    roleIdx: -1, win: true,
    seatIdx: -1, mvpSeatIdx: -1, svpSeatIdx: 0,
    poisonResult: '', hunterResult: '', shieldHits: '', knightResult: '',
    dreamKills: '', dreamGods: '', dreamGuards: '',
    magicHits: '',
    firstBloodWitch: false, wolfTubian: false,
    mechIdx: -1, poisonBounce: false, hitBigBrother: false,
    submitting: false,
    editingName: false, renameDraft: '',
    mechLearns: MECH_LEARNS,
    joinName: '', joining: false, // 非成员一键加入：昵称 + 进行中状态
  },

  onLoad(options) {
    this.setData({ gameId: options.gameId, asOpenid: options.as || '' });
    this.load();
  },
  // 注意：onShow 不刷新。填表是本地状态，切 app 返回不能清空已填内容；
  // 下拉刷新也已禁用（会丢表单），数据靠进入页面时加载一次 + 提交/加入等操作后显式重载。

  async load(showLoading = true) {
    if (showLoading) this.setData({ loading: true });
    try {
      const d = await call('gameDetail', { gameId: this.data.gameId, asOpenid: this.data.asOpenid || undefined });
      // 点分享链接进来但还不是积分局成员：引导先加入
      if (d.notMember) {
        this.setData({ notMember: true, loading: false, groupName: d.groupName, inviteCode: d.inviteCode, groupId: d.groupId, status: d.status || 'open' });
        return;
      }
      const details = (d.game.scoreDetails || []).map(s => ({
        ...s,
        detailText: (s.parts || []).map(x => `${x.label}${x.delta > 0 ? '+' : ''}${x.delta}`).join(' · '),
      }));
      // 代填模式：表单对象为目标成员
      const daifill = !!d.asEntry;
      const formEntry = daifill ? d.asEntry : d.myEntry;
      // MVP/SVP 按座位号展示：N号 名字
      const seatName = n => {
        const p = (d.players || []).find(x => x.name === n);
        return p && p.seat ? `${p.seat}号 ${n}` : n;
      };
      this.setData({
        status: d.game.status, winnerCamp: d.game.winnerCamp,
        boardId: d.board.boardId, boardName: d.board.name, gameName: d.game.name || '', roles: d.board.roles,
        playerCount: d.game.playerCount || 12,
        generalRules: d.board.generalRules, specialRules: d.board.specialRules,
        players: d.players, myEntry: formEntry, isAdmin: d.isAdmin,
        joined: daifill || !!d.myEntry,
        daifill, asName: daifill ? d.asEntry.name : '',
        mvpList: d.game.mvp || [], svpList: d.game.svp || [],
        mvpText: (d.game.mvp || []).map(seatName).join('、'),
        svpText: (d.game.svp || []).map(seatName).join('、'),
        scoreDetails: details,
        seatOptions: seatOptionsFor(d.game.playerCount || 12),
        svpSeatOptions: ['不选', ...seatOptionsFor(d.game.playerCount || 12)],
      });
      wx.setNavigationBarTitle({ title: daifill ? `代填 · ${d.asEntry.name}` : `${d.game.name || d.board.name}（${d.players.length}/${d.game.playerCount || 12}）` });
      // 未加入本局时隐藏右上角原生分享，加入后才可分享
      if (d.myEntry && !daifill) wx.showShareMenu(); else wx.hideShareMenu();
      this.initForm(formEntry);
      this.refreshRoleFlags();
    } catch (e) { /* 已 toast */ }
    this.setData({ loading: false });
  },

  // 用已提交的数据回填表单（可修改）
  initForm(myEntry) {
    if (!myEntry) return;
    const roles = this.data.roles;
    const patch = {
      roleIdx: roles.indexOf(myEntry.role),
      win: !!myEntry.win,
      seatIdx: myEntry.seat ? myEntry.seat - 1 : -1,
      mvpSeatIdx: myEntry.mvpSeat ? myEntry.mvpSeat - 1 : -1,
      svpSeatIdx: myEntry.svpSeat ? myEntry.svpSeat : 0,
      poisonResult: myEntry.poisonResult || '',      hunterResult: myEntry.hunterResult || '',
      knightResult: myEntry.knightResult || '',
      dreamKills: myEntry.dreamKills ? String(myEntry.dreamKills) : '',
      dreamGods: myEntry.dreamGods ? String(myEntry.dreamGods) : '',
      dreamGuards: myEntry.dreamGuards ? String(myEntry.dreamGuards) : '',
      magicHits: myEntry.magicHits ? String(myEntry.magicHits) : '',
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
      await this.load(false); // 已在局内，不再闪加载态
      // 加入后自动收起积分规则，直接看到表单
      this.setData({ showRules: false });
    } catch (e) { /* 已 toast */ }
  },

  // 非积分局成员：一键「加入积分局 + 加入本局」
  onJoinNameInput(e) { this.setData({ joinName: e.detail.value }); },
  async joinBoth() {
    const name = (this.data.joinName || '').trim();
    if (!name) { wx.showToast({ title: '请填写你在局内的昵称', icon: 'none' }); return; }
    this.setData({ joining: true });
    try {
      await call('gameJoin', { gameId: this.data.gameId, memberName: name });
      // 若该局曾被从本机列表删除，重新加入时自动恢复显示（逻辑同 join 页）
      try {
        const hidden = wx.getStorageSync('hiddenGroups') || [];
        wx.setStorageSync('hiddenGroups', hidden.filter(x => x !== this.data.groupId));
      } catch (e) { /* 忽略 */ }
      wx.showToast({ title: '已加入', icon: 'none' });
      await this.load(false);
      this.setData({ showRules: false });
    } catch (e) { /* 已弹窗 */ }
    this.setData({ joining: false });
  },

  // ---- 表单 ----
  onRoleChange(e) { this.setData({ roleIdx: +e.detail.value }); this.refreshRoleFlags(); },
  onWinChange(e) { this.setData({ win: e.detail.value === '1' }); },
  onSeatChange(e) { this.setData({ seatIdx: +e.detail.value }); },
  onMvpSeatChange(e) { this.setData({ mvpSeatIdx: +e.detail.value }); },
  onSvpSeatChange(e) { this.setData({ svpSeatIdx: +e.detail.value }); },

  // 收起键盘：点页面空白处或输入法"完成"键；页面隐藏/卸载时强制收（防键盘卡在系统层）
  dismissKb() { wx.hideKeyboard(); },
  noop() {},
  onHide() { wx.hideKeyboard(); },
  onUnload() { wx.hideKeyboard(); },
  onPoison(e) { this.setData({ poisonResult: e.detail.value }); },
  onHunter(e) { this.setData({ hunterResult: e.detail.value }); },
  onKnight(e) { this.setData({ knightResult: e.detail.value }); },
  onDreamKills(e) { this.setData({ dreamKills: e.detail.value }); },
  onDreamGods(e) { this.setData({ dreamGods: e.detail.value }); },
  onDreamGuards(e) { this.setData({ dreamGuards: e.detail.value }); },
  onMagic(e) { this.setData({ magicHits: e.detail.value }); },
  onShield(e) { this.setData({ shieldHits: e.detail.value }); },
  onFirstBlood(e) { this.setData({ firstBloodWitch: (e.detail.value || []).includes('fb') }); },
  onTubian(e) { this.setData({ wolfTubian: (e.detail.value || []).includes('tb') }); },
  onMech(e) { this.setData({ mechIdx: +e.detail.value }); this.refreshRoleFlags(); },
  onBounce(e) { this.setData({ poisonBounce: (e.detail.value || []).includes('pb') }); },
  onBigBrother(e) { this.setData({ hitBigBrother: (e.detail.value || []).includes('bb') }); },

  curRole() {
    const i = this.data.roleIdx;
    return i >= 0 ? this.data.roles[i] : '';
  },

  // 根据身份显隐动态字段
  refreshRoleFlags() {
    const role = this.curRole();
    this.setData({
      showPoison: role === '女巫',
      showHunter: role === '猎人',
      showShield: role === '守卫',
      showKnight: role === '骑士',
      showDream: role === '摄梦人',
      showMagic: role === '魔术师',
      showWolf: WOLF_ROLES.includes(role),
      // 首刀女巫：小狼/狼王/狼美人能拿（参夜刀人）；机械狼与小狼不见面，不参与刀人
      showFirstBlood: role === '小狼' || role === '狼王' || role === '狼美人',
      showBigBrother: role === '小狼' && (this.data.roles || []).some(r => r === '机械狼' || r === '石像鬼'),
      showMech: role === '机械狼',
      showBounce: role === '机械狼' && this.data.mechIdx === MECH_LEARNS.indexOf('守卫'),
    });
  },

  async submit() {
    const d = this.data;
    const role = this.curRole();
    if (!role) return wx.showToast({ title: '请选择你的身份', icon: 'none' });
    if (d.seatIdx < 0) return wx.showToast({ title: '请选择座位号', icon: 'none' });
    if (d.mvpSeatIdx < 0) return wx.showToast({ title: 'MVP 投票必填', icon: 'none' });
    const payload = {
      gameId: d.gameId, role, win: d.win,
      seat: d.seatIdx + 1,
      mvpSeat: d.mvpSeatIdx + 1,
      svpSeat: d.svpSeatIdx > 0 ? d.svpSeatIdx : 0,
      poisonResult: d.poisonResult, hunterResult: d.hunterResult,
      knightResult: d.knightResult,
      dreamKills: d.dreamKills, dreamGods: d.dreamGods, dreamGuards: d.dreamGuards,
      magicHits: d.magicHits,
      shieldHits: d.shieldHits,
      firstBloodWitch: d.firstBloodWitch, wolfTubian: d.wolfTubian,
      mechLearn: d.mechIdx >= 0 ? MECH_LEARNS[d.mechIdx] : '',
      poisonBounce: d.poisonBounce, hitBigBrother: d.hitBigBrother,
    };
    if (d.daifill) payload.asOpenid = d.asOpenid;
    this.setData({ submitting: true });
    try {
      await call('gameSubmit', payload);
      if (d.daifill) {
        // 代填完成，返回公示页
        wx.navigateBack();
      } else {
        // 提交后进入公示页（reLaunch：公示页无系统返回键，修改走行内"修改"按钮）
        wx.reLaunch({ url: `/pages/submissions/submissions?gameId=${d.gameId}` });
      }
    } catch (e) { /* 已 toast */ }
    this.setData({ submitting: false });
  },

  // dropdown 展开时关掉其他 dropdown
  onDdOpen(e) {
    const name = e.detail.name;
    this.selectAllComponents('.dd').forEach(c => {
      if (c.data.name !== name) c.setData({ open: false });
    });
  },

  // ---- admin ----
  async setCamp(e) {
    const camp = e.currentTarget.dataset.camp;
    try {
      await call('gameSetCamp', { gameId: this.data.gameId, winnerCamp: camp });
      this.load();
    } catch (e) { /* 已 toast */ }
  },

  // ---- admin 改对局名 ----
  startRename() { this._renameDraft = undefined; this.setData({ editingName: true, renameDraft: this.data.gameName || '' }); },
  cancelRename() { this._renameDraft = undefined; this.setData({ editingName: false, renameDraft: '' }); },
  onRenameInput(e) { this._renameDraft = e.detail.value; },
  async saveRename() {
    const name = ((this._renameDraft !== undefined ? this._renameDraft : this.data.renameDraft) || '').trim();
    if (!name) { wx.showToast({ title: '名称不能为空', icon: 'none' }); return; }
    try {
      await call('gameRename', { gameId: this.data.gameId, name });
      this.setData({ editingName: false, renameDraft: '' });
      wx.showToast({ title: '已改名', icon: 'none' });
      this.load();
    } catch (e) { /* 已 toast */ }
  },

  // 点分享链接进来但还不是局成员：去加入积分局
  goJoinGroup() {
    wx.navigateTo({ url: `/pages/join/join?code=${this.data.inviteCode}&gameId=${this.data.gameId}` });
  },

  onShareAppMessage() {
    return {
      title: `狼人杀记分 · ${this.data.gameName || this.data.boardName}（${this.data.players.length}/${this.data.playerCount || 12}）`,
      path: `/pages/game/game?gameId=${this.data.gameId}`,
    };
  },
});
