// 选板子页：列表展示所有板子（名称 + 角色配置），点选后建 game 进填表页
// 自定义板子：popup 里配身份+人数（boardId='custom'），总人数由身份总数决定
const { call } = require('../../utils/api');

const CUSTOM_GROUPS = [
  { title: '神职', roles: ['预言家', '女巫', '猎人', '白痴', '守墓人', '守卫', '混子'] },
  { title: '平民', roles: ['平民'] },
  { title: '狼人', roles: ['小狼', '狼王', '石像鬼'] },
];
const CUSTOM_STEPPERS = ['平民', '小狼'];

Page({
  data: {
    groupId: '', boards: [], selectedBoardId: '', winnerCamp: '', gameName: '',
    customGroups: CUSTOM_GROUPS,
    customPopup: false, customName: '', customCounts: {}, popupTotal: 0, customError: '',
    customBoard: null, customTotal: 0, customRolesText: '',
  },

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

  // 自定义板子卡片：选中；未配置过则直接弹配置窗
  onCustomCard() {
    this._customName = undefined;
    this.setData({ selectedBoardId: 'custom' });
    if (!this.data.customBoard) this.setData({ customPopup: true, customError: '' });
  },

  // 打开配置窗（修改时带回现有配置）
  editCustom() {
    const cb = this.data.customBoard || { name: '', counts: {} };
    this._customName = undefined;
    this.setData({
      customPopup: true, customError: '',
      customName: cb.name || '', customCounts: { ...cb.counts },
      popupTotal: this.sumCounts(cb.counts),
    });
  },

  onCustomCancel() {
    this._customName = undefined;
    // 没配完就取消：顺手取消选中，避免卡在不可创建状态
    this.setData({ customPopup: false, ...(this.data.customBoard ? {} : { selectedBoardId: '' }) });
  },

  noop() {},

  // 拼音输入法组词期间不 setData（会打断候选词），只存变量，确定时再读
  onCustomNameInput(e) { this._customName = e.detail.value; },
  // 失焦时同步一次（点确定会先失焦），双保险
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
    const rolesText = Object.entries(counts).map(([r, c]) => (c > 1 ? `${r}×${c}` : r)).join('、');
    this.setData({
      customBoard: { name, counts }, customTotal: total, customRolesText: rolesText,
      customPopup: false, customError: '',
    });
  },

  // 第二步：选获胜阵营（admin 开局指定，single source）
  setCamp(e) {
    this.setData({ winnerCamp: e.currentTarget.dataset.camp });
  },

  onNameInput(e) { this._gameName = e.detail.value; },

  // 第三步：创建
  async onCreate() {
    const { selectedBoardId, winnerCamp, groupId, gameName, customBoard } = this.data;
    if (!selectedBoardId) return wx.showToast({ title: '请先选择板子', icon: 'none' });
    if (selectedBoardId === 'custom' && !customBoard) return wx.showToast({ title: '请先配置自定义板子', icon: 'none' });
    if (!winnerCamp) return wx.showToast({ title: '请选择获胜阵营', icon: 'none' });
    const isCustom = selectedBoardId === 'custom';
    wx.showLoading({ title: '创建中' });
    try {
      const { gameId } = await call('gameCreate', {
        groupId, boardId: selectedBoardId, winnerCamp,
        name: (((this._gameName !== undefined ? this._gameName : gameName)) || '').trim(),
        // 正式板子固定 12 人；自定义板子总人数=身份总数
        playerCount: isCustom ? this.sumCounts(customBoard.counts) : 12,
        ...(isCustom ? { customBoard } : {}),
      });
      wx.hideLoading();
      wx.navigateTo({ url: `/pages/game/game?gameId=${gameId}` });
    } catch (err) { wx.hideLoading(); }
  },
});
