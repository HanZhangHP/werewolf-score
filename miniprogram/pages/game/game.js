// 一局 game：表单 / dashboard / 只读（三态同页切换，不跳独立公示页）
// 胜负全部由后端按 winnerCamp/hunziWin 推导，表单无胜负选项
const { call } = require('../../utils/api');

const WOLF_ROLES = ['小狼', '狼王', '机械狼', '狼美人', '石像鬼'];
const MECH_LEARNS = ['平民', '双刀狼', '通灵师', '女巫', '猎人', '守卫'];
const seatOptionsFor = n => Array.from({ length: n }, (_, i) => `${i + 1}号`);

const POISON_TEXT = { hitWolf: '毒杀狼', hitGod: '毒杀神', blind: '盲毒', none: '未开毒' };
const HUNTER_TEXT = { hitWolf: '枪杀狼', hitGod: '枪杀神', blind: '盲枪', none: '未开枪' };
const KNIGHT_TEXT = { hitWolf: '命中狼人', miss: '未命中' };

// dashboard 一人一行的明细（MVP/SVP 投票始终匿名，不在此展示）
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
  return lines;
}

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
    boardId: '', boardName: '', roles: [],
    players: [], myEntry: null, isAdmin: false, joined: false,
    // 管理员代填模式：asOpenid 为代填目标
    daifill: false, asOpenid: '', asName: '',
    // 点分享链接进来但还不是局成员
    notMember: false, groupId: '', groupName: '', inviteCode: '',
    // 视图：form（填表）/ dash（提交后的 dashboard）；daifill 代填时固定 form
    view: 'form', mySubmitted: false,
    // dashboard
    submittedCount: 0, unjoinedMembers: [], showUnjoined: false, myOpenid: '',
    canSettle: false, reveal: null, showSettleModal: false,
    // 表单
    roleIdx: -1,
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
      const mySubmitted = !daifill && !!(d.myEntry && d.myEntry.submitted);
      // dashboard：一人一行（MVP/SVP 匿名显示"隐藏"，胜负不展示）
      const players = (d.players || []).map(p => {
        const lines = p.submitted ? detailLines(p) : [];
        if (p.submitted) lines.push('MVP/SVP 隐藏');
        return { ...p, oneLine: lines.join(' · ') };
      });
      const submittedCount = players.filter(p => p.submitted).length;
      const pc = d.game.playerCount || 12;
      // MVP/SVP 按座位号展示：N号 名字
      const seatName = n => {
        const p = players.find(x => x.name === n);
        return p && p.seat ? `${p.seat}号 ${n}` : n;
      };
      this.setData({
        status: d.game.status, winnerCamp: d.game.winnerCamp,
        boardId: d.board.boardId, boardName: d.board.name, gameName: d.game.name || '', roles: d.board.roles,
        playerCount: pc, groupId: d.game.groupId,
        players, myEntry: formEntry, isAdmin: d.isAdmin,
        joined: daifill || !!d.myEntry,
        daifill, asName: daifill ? d.asEntry.name : '',
        mySubmitted,
        view: daifill ? 'form' : (mySubmitted ? 'dash' : 'form'),
        submittedCount,
        unjoinedMembers: d.unjoinedMembers || [],
        myOpenid: (d.myEntry && d.myEntry._openid) || '',
        canSettle: d.isAdmin && d.game.status === 'open' && submittedCount >= pc,
        mvpList: d.game.mvp || [], svpList: d.game.svp || [],
        mvpText: (d.game.mvp || []).map(seatName).join('、'),
        svpText: (d.game.svp || []).map(seatName).join('、'),
        scoreDetails: details,
        seatOptions: seatOptionsFor(pc),
        svpSeatOptions: ['不选', ...seatOptionsFor(pc)],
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
  goRules() { wx.navigateTo({ url: '/pages/rules/rules' }); },

  // ---- 加入 ----
  async joinGame() {
    try {
      await call('gameJoin', { gameId: this.data.gameId });
      wx.showToast({ title: '已加入', icon: 'none' });
      await this.load(false); // 已在局内，不再闪加载态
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
    } catch (e) { /* 已弹窗 */ }
    this.setData({ joining: false });
  },

  // ---- 表单 ----
  onRoleChange(e) { this.setData({ roleIdx: +e.detail.value }); this.refreshRoleFlags(); },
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
    const payload = {
      gameId: d.gameId, role,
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
        // 代填完成：回 dashboard
        this.setData({ daifill: false, asOpenid: '', view: 'dash' });
        await this.load(false);
      } else {
        // 提交后留在本页，切到 dashboard（不再跳独立公示页）
        wx.showToast({ title: '已提交', icon: 'none' });
        await this.load(false);
      }
    } catch (e) { /* 已 toast */ }
    this.setData({ submitting: false });
  },

  // ---- dashboard ----
  // 自己行内的"修改"：切回表单（表单用已提交数据回填）
  goEdit() {
    this.initForm(this.data.myEntry);
    this.refreshRoleFlags();
    this.setData({ view: 'form' });
  },
  // 表单里的"返回"：不改了，回 dashboard
  backToDash() { this.setData({ view: 'dash' }); },
  // dashboard 手动刷新（看别人提交进度）
  refreshDash() { this.load(false); },

  // admin 代填：本页内切代填模式（不再跳页面）
  goDaifill(e) {
    const { openid } = e.currentTarget.dataset;
    this.setData({ daifill: true, asOpenid: openid, showUnjoined: false, view: 'form' });
    this.load(false);
  },
  // 代填模式取消：回 dashboard/表单（按自己是否已提交）
  cancelDaifill() {
    this.setData({ daifill: false, asOpenid: '' });
    this.load(false);
  },
  // admin 代填未加入本局的成员：展开名单选人
  toggleUnjoined() { this.setData({ showUnjoined: !this.data.showUnjoined }); },

  // 完成：回积分局"所有对局"
  finish() {
    wx.reLaunch({ url: `/pages/group/group?groupId=${this.data.groupId}&tab=history` });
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

  // admin 第二步：弹窗里确认后落库
  async confirmApply() {
    try {
      await call('gameApplyConfirm', { gameId: this.data.gameId });
      wx.showToast({ title: '结算成功', icon: 'none' });
      this.setData({ reveal: null, showSettleModal: false });
      this.load();
    } catch (e) { /* 已 toast */ }
  },

  // dropdown 展开时关掉其他 dropdown
  onDdOpen(e) {
    const name = e.detail.name;
    this.selectAllComponents('.dd').forEach(c => {
      if (c.data.name !== name) c.setData({ open: false });
    });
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
