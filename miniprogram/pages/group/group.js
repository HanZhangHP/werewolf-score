// 积分局 dashboard：同一张总榜，所有人看到的一样
// 列：排名(固定1-N) | 分数 | 局数 | 胜率 | MVP | SVP | 近况 | 个人入口
const { call } = require('../../utils/api');
const { BOARDS } = require('../../data/boards');

const CUSTOM_GROUPS = [
  { title: '神职', roles: ['预言家', '女巫', '猎人', '白痴', '守墓人', '守卫', '混子'] },
  { title: '平民', roles: ['平民'] },
  { title: '狼人', roles: ['小狼', '狼王', '石像鬼'] },
];

Page({
  data: {
    groupId: '', groupName: '',
    overall: { totalGames: 0, goodWinRate: 0, wolfWinRate: 0 },
    // 首次加载状态：loading → ok / error；未加载完不显示“还没有成员/对局”的空状态（#6）
    loadState: 'loading',
    members: [], recentGames: [], myRank: 0, isOwner: false, isAdmin: false,
    hasMoreGames: false, loadingMore: false,
    memberCount: 0, adminNames: [], adminText: '暂无',
    sortKey: 'totalScore', sortDesc: true,
    sortOptions: [
      { key: 'totalScore', label: '分数' }, { key: 'gamesPlayed', label: '局数' },
      { key: 'winRate', label: '胜率' }, { key: 'mvps', label: 'MVP' }, { key: 'svps', label: 'SVP' },
    ],
    tab: 'board',
    editingName: false, renameDraft: '',
    showAdminMgr: false,
    // 记一场创建弹窗
    showCreate: false, boards: [], boardOptions: [], selBoardIdx: -1,
    createName: '',
    nextGameSeq: 1, nextSeqPad: '01', creating: false,
    // 自定义板子配置弹窗
    customGroups: CUSTOM_GROUPS,
    customPopup: false, customName: '', customCounts: {}, popupTotal: 0, customError: '',
    customBoard: null, customTotal: 0, customRolesText: '',
  },

  noop() {},
  switchTab(e) { this.setData({ tab: e.currentTarget.dataset.tab }); },

  onLoad(options) { this.setData({ groupId: options.groupId, tab: options.tab || 'board' }); this.load(); },
  // 注意：onShow 不自动刷新数据（回来只看缓存，下拉刷新才 reload）；
  // 只处理从对局页返回时的 tab 切换（无闪屏 navigateBack 方案）
  onShow() {
    try {
      const tab = wx.getStorageSync('backTab');
      if (tab) { wx.removeStorageSync('backTab'); this.setData({ tab }); }
    } catch (e) {}
  },
  onPullDownRefresh() { this.load().finally(() => wx.stopPullDownRefresh()); },
  // 所有对局：加载更多（分页）
  async loadMoreGames() {
    if (this.data.loadingMore || !this.data.hasMoreGames) return;
    this.setData({ loadingMore: true });
    try {
      const r = await call('groupDetail', {
        groupId: this.data.groupId, gamesOnly: true,
        gamesSkip: this.data.recentGames.length, gamesLimit: 50,
      });
      const more = r.recentGames || [];
      this.setData({
        recentGames: [...this.data.recentGames, ...more],
        hasMoreGames: more.length >= 50,
      });
    } catch (e) { /* 已 toast */ }
    this.setData({ loadingMore: false });
  },

  async load() {
    const { groupId } = this.data;
    try {
      const d = await call('groupDetail', { groupId });
      const nextSeq = d.nextGameSeq || 1;
      const adminNames = d.adminNames || [];
      this.setData({
        groupName: d.group.name,
        overall: d.overall, myRank: d.myRank, isOwner: d.isOwner, isAdmin: !!d.isAdmin,
        memberCount: d.memberCount || 0,
        adminNames, adminText: this.fmtAdminText(adminNames),
        recentGames: d.recentGames || [],
        hasMoreGames: (d.recentGames || []).length >= 50,
        nextGameSeq: nextSeq, nextSeqPad: String(nextSeq).padStart(2, '0'),
      });
      // 近况拆成单字，逐个上色（W 绿 / L 红）
      const members = (d.members || []).map(m => ({ ...m, formArr: (m.form || '').split('').map((r, i) => ({ r, i })) }));
      this.setData({ members, loadState: 'ok' });
      this.applySort();
    } catch (e) {
      // 已弹窗；下拉刷新失败时保留已显示的数据
      if (this.data.loadState !== 'ok') this.setData({ loadState: 'error' });
    }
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

  // 管理员展示：≤2 人全列，>2 人显示前两个 + 等N人
  fmtAdminText(names) {
    if (!names.length) return '暂无';
    if (names.length <= 2) return names.join('、');
    return `${names.slice(0, 2).join('、')}等${names.length}人`;
  },

  // 管理员：管理管理员弹窗
  openAdminMgr() { this.setData({ showAdminMgr: true }); },
  closeAdminMgr() { this.setData({ showAdminMgr: false }); },

  // 管理员：任命 / 撤销管理员（管理弹窗里点，不关窗可连续操作）
  async toggleAdmin(e) {
    const { openid, name } = e.currentTarget.dataset;
    const isAdminNow = e.currentTarget.dataset.isadmin === true || e.currentTarget.dataset.isadmin === 'true';
    const action = isAdminNow ? '撤销' : '任命';
    const ok = await new Promise(resolve => {
      wx.showModal({
        title: `${action}管理员`, content: `确定${action}「${name}」为管理员吗？`,
        success: r => resolve(r.confirm),
      });
    });
    if (!ok) return;
    try {
      await call('groupSetAdmin', { groupId: this.data.groupId, targetOpenid: openid, isAdmin: !isAdminNow });
      wx.showToast({ title: '已更新', icon: 'none' });
      this.load();
    } catch (err) { /* 已 toast */ }
  },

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
      wx.showToast({ title: '已改名', icon: 'none' });
    } catch (e) { /* 已 toast */ }
  },

  goMember(e) {
    const { openid, pub } = e.currentTarget.dataset;
    if (pub === '0') return wx.showToast({ title: '对方隐藏了详细数据', icon: 'none' });
    // 积分榜已有的概要（名字/头像/分数）带给个人页，首次打开不用等云函数就能先显示
    getApp().globalData.memberPreview = this.data.members.find(m => m.targetOpenid === openid) || null;
    wx.navigateTo({ url: `/pages/member/member?groupId=${this.data.groupId}&targetOpenid=${openid}` });
  },

  // 记一场：弹窗创建（板子下拉 + 对局名），创建后直接进"所有对局"
  // 获胜阵营/混子输赢/角色计分由 admin 在 game 页"对局数据"中统一填写
  recordGame() {
    const boards = (BOARDS || []).map(x => ({ ...x, rolesText: (x.roles || []).join('、') }));
    this._createName = undefined;
    this.setData({
      showCreate: true, boards,
      boardOptions: [...boards.map(b => b.name), '自定义板子…'],
      selBoardIdx: -1, createName: '',
      customBoard: null, customTotal: 0, customRolesText: '',
    });
  },
  closeCreate() { this.setData({ showCreate: false }); },
  // 创建弹窗：对局名输入
  onCreateNameInput(e) { this._createName = e.detail.value; },

  // 创建弹窗：选板子（下拉）；最后一个选项是自定义板子
  onCreateBoard(e) {
    const idx = +e.detail.value;
    this.setData({ selBoardIdx: idx });
    if (idx === this.data.boards.length) {
      this._customName = undefined;
      if (!this.data.customBoard) this.setData({ customPopup: true, customError: '' });
    }
  },

  async onCreateGame() {
    const { boards, selBoardIdx, groupId, customBoard } = this.data;
    const isCustom = selBoardIdx === boards.length;
    if (selBoardIdx < 0) return wx.showToast({ title: '请选择板子', icon: 'none' });
    if (isCustom && !customBoard) return wx.showToast({ title: '请先配置自定义板子', icon: 'none' });
    this.setData({ creating: true });
    wx.showLoading({ title: '创建中' });
    try {
      await call('gameCreate', {
        groupId,
        boardId: isCustom ? 'custom' : boards[selBoardIdx].boardId,
        name: ((this._createName !== undefined ? this._createName : this.data.createName) || '').trim(),
        ...(isCustom ? { customBoard } : {}),
      });
      wx.hideLoading();
      this._createName = undefined;
      this.setData({ showCreate: false, creating: false, tab: 'history' });
      wx.showToast({ title: '已创建', icon: 'none' });
      await this.load();
    } catch (e) { wx.hideLoading(); this.setData({ creating: false }); }
  },

  // ---- 自定义板子配置（从 boardsel 搬过来） ----
  editCustomBoard() {
    const cb = this.data.customBoard || { name: '', counts: {} };
    this._customName = undefined;
    this.setData({
      customPopup: true, customError: '',
      customName: cb.name || '', customCounts: { ...(cb.counts || {}) },
      popupTotal: this.sumCounts(cb.counts),
    });
  },
  onCustomCancel() {
    this._customName = undefined;
    this.setData({ customPopup: false, ...(this.data.customBoard ? {} : { selBoardIdx: -1 }) });
  },
  // 拼音输入法组词期间不 setData（会打断候选词），只存变量，确定时再读
  onCustomNameInput(e) { this._customName = e.detail.value; },
  onCustomNameBlur(e) { this._customName = e.detail.value; },
  sumCounts(counts) {
    return Object.values(counts || {}).reduce((a, b) => a + (parseInt(b, 10) || 0), 0);
  },
  toggleRole(e) {
    const role = e.currentTarget.dataset.role;
    const counts = { ...this.data.customCounts };
    counts[role] = counts[role] > 0 ? 0 : 1;
    this.setData({ customCounts: counts, popupTotal: this.sumCounts(counts) });
  },
  stepRole(e) {
    const { role, delta } = e.currentTarget.dataset;
    const counts = { ...this.data.customCounts };
    const next = Math.max(0, Math.min(8, (counts[role] || 0) + parseInt(delta, 10)));
    counts[role] = next;
    this.setData({ customCounts: counts, popupTotal: this.sumCounts(counts) });
  },
  onCustomConfirm() {
    const name = ((this._customName !== undefined ? this._customName : this.data.customName) || '').trim();
    const counts = {};
    for (const [r, c] of Object.entries(this.data.customCounts)) {
      if (c > 0) counts[r] = c;
    }
    const total = this.sumCounts(counts);
    if (!name) return this.setData({ customError: '请填写自定义板子名' });
    if (![12, 13, 14, 15].includes(total)) return this.setData({ customError: `总人数须为 12/13/14/15（当前 ${total} 人）` });
    if (counts['石像鬼'] && !counts['守墓人']) return this.setData({ customError: '选石像鬼必须同时选守墓人' });
    const wolves = (counts['小狼'] || 0) + (counts['狼王'] || 0) + (counts['石像鬼'] || 0);
    if (!wolves) return this.setData({ customError: '至少需要 1 个狼人阵营' });
    const roles = [];
    for (const [r, c] of Object.entries(counts)) for (let i = 0; i < c; i++) roles.push(r);
    const rolesText = Object.entries(counts).map(([r, c]) => (c > 1 ? `${r}×${c}` : r)).join('、');
    this.setData({
      customBoard: { name, counts, roles }, customTotal: total, customRolesText: rolesText,
      customPopup: false, customError: '',
    });
  },

  goGame(e) {
    // 所有对局：进行中进 dashboard/表单，已结算进只读
    wx.navigateTo({ url: `/pages/game/game?gameId=${e.currentTarget.dataset.id}` });
  },

  // 群主删除废对局（仅进行中；已结算对局后端拒绝）
  deleteGame(e) {
    const { id, name } = e.currentTarget.dataset;
    wx.showModal({
      title: '删除对局',
      content: `确定删除「${name}」吗？删除后无法恢复。`,
      confirmColor: '#e64343',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await call('gameDelete', { gameId: id });
          wx.showToast({ title: '已删除', icon: 'none' });
          this.load();
        } catch (err) { /* 已 toast */ }
      },
    });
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
      path: `/pages/join/join?groupId=${this.data.groupId}&name=${encodeURIComponent(this.data.groupName || '')}`,
    };
  },
});
