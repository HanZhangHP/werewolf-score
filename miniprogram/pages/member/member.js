// 个人数据页：顶部总览 + 按身份查看专属数据
// 身份列表只包含该成员实际玩过的身份；受 public/private 开关控制
const { call, uploadAvatar } = require('../../utils/api');
const { avatarSrc } = require('../../utils/avatar');

// 身份 -> 头像文件（miniprogram/images/roles/，图上已带名字）
const ROLE_ICONS = {
  '预言家': 'yuyanjia.png', '女巫': 'nvwu.png', '猎人': 'lieren.png',
  '白痴': 'baichi.png', '混子': 'hunzi.png', '平民': 'pingmin.png',
  '小狼': 'xiaolang.png', '狼王': 'langwang.png', '守卫': 'shouwei.png',
  '通灵师': 'tonglingshi.png', '机械狼': 'jixielang.png', '狼美人': 'langmeiren.png', '骑士': 'qishi.png',
  '守墓人': 'shoumuren.png', '石像鬼': 'shixiangui.png', '摄梦人': 'shemengren.png', '魔术师': 'moshushi.png', '梦魇': 'mengyan.png',
};

Page({
  data: {
    groupId: '', targetOpenid: '',
    hidden: false, isMe: false, name: '', nameInitial: '', avatarUrl: '', motto: '',
    editingMotto: false, editingName: false,    isPublicDetail: true,
    totalScore: 0, gamesPlayed: 0, mvps: 0, svps: 0, badges: 0,
    roles: [], selIdx: 0, loadingRoles: true, rolesLoadError: false,
  },

  // 秒开：先用本机缓存（上次看过）或积分榜带过来的概要渲染，再后台拉最新数据覆盖
  onLoad(options) {
    this.setData({ groupId: options.groupId, targetOpenid: options.targetOpenid });
    this._cacheKey = `memberDetail:${options.groupId}:${options.targetOpenid}`;
    let cached = null;
    try { cached = wx.getStorageSync(this._cacheKey) || null; } catch (e) { /* 忽略 */ }
    const app = getApp();
    const preview = app.globalData.memberPreview;
    app.globalData.memberPreview = null;
    if (cached) {
      this.render(cached);
    } else if (preview && preview.targetOpenid === options.targetOpenid) {
      this.setData({
        isMe: preview.isMe, name: preview.name, nameInitial: (preview.name || '').slice(0, 1),
        avatarUrl: avatarSrc(preview.avatarUrl), isPublicDetail: preview.isPublicDetail,
        totalScore: preview.totalScore, gamesPlayed: preview.gamesPlayed,
        mvps: preview.mvps, svps: preview.svps,
        navTitle: `${preview.name} 的数据`,
      });
    }
  },
  onShow() { this.load(); },

  async load() {
    const profileVersion = this._profileVersion || 0;
    try {
      const d = await call('memberDetail', { groupId: this.data.groupId, targetOpenid: this.data.targetOpenid });
      if (profileVersion !== (this._profileVersion || 0)) {
        this.load();
        return;
      }
      this.render(d);
      try { wx.setStorageSync(this._cacheKey, d); } catch (e) { /* 忽略 */ }
    } catch (e) {
      if (profileVersion !== (this._profileVersion || 0)) {
        this.load();
        return;
      }
      if (e.message === '你不是该局成员' || e.message === '成员不存在') {
        try { wx.removeStorageSync(this._cacheKey); } catch (err) { /* 忽略 */ }
        this.setData({
          hidden: false, isMe: false, name: '', nameInitial: '', avatarUrl: '', motto: '',
          editingMotto: false, editingName: false, isPublicDetail: false,
          totalScore: 0, gamesPlayed: 0, mvps: 0, svps: 0, badges: 0,
          roles: [], selIdx: 0, navTitle: '详细数据',
        });
      }
      this.setData({ loadingRoles: false, rolesLoadError: true });
    }
  },

  refreshAfterProfileUpdate() {
    this._profileVersion = (this._profileVersion || 0) + 1;
    this.load();
  },

  onRetryLoad() {
    this.setData({ loadingRoles: true, rolesLoadError: false });
    this.load();
  },

  render(d) {
    if (d.hidden) {
      this.setData({ hidden: true, name: d.name, navTitle: '详细数据', loadingRoles: false, rolesLoadError: false });
      return;
    }
    const roles = (d.roles || []).map(r => ({
      ...r,
      icon: '/images/roles/' + (ROLE_ICONS[r.role] || 'pingmin.png'),
    }));
    this.setData({
      hidden: false,
      isMe: d.isMe, name: d.name, nameInitial: (d.name || '').slice(0, 1), avatarUrl: avatarSrc(d.avatarUrl), motto: d.motto || '',
      isPublicDetail: d.isPublicDetail,
      totalScore: d.totalScore, gamesPlayed: d.gamesPlayed,
      mvps: d.mvps, svps: d.svps, badges: d.badges || 0,
      roles, loadingRoles: false, rolesLoadError: false,
      // 后台刷新时保留当前选中的身份（缓存先渲染，用户可能已经点了别的身份）
      selIdx: Math.max(0, roles.findIndex(r => r.role === (this.data.roles[this.data.selIdx] || {}).role)),
      navTitle: `${d.name} 的数据`,
    });
  },

  onSelectRole(e) {
    this.setData({ selIdx: +e.currentTarget.dataset.idx || 0 });
  },

  // 本人更换头像：传云存储 → 更新局内成员记录 + 全局资料
  async onChooseAvatar(e) {
    const temp = e.detail.avatarUrl;
    if (!temp) return;
    try {
      const fileID = await uploadAvatar(temp);
      await call('updateAvatar', { groupId: this.data.groupId, avatarUrl: fileID });
      getApp().updateProfile('', fileID);
      this.setData({ avatarUrl: fileID });
      this.refreshAfterProfileUpdate();
      wx.showToast({ title: '头像已更新', icon: 'success' });
    } catch (err) { /* 已弹窗 */ }
  },

  // 本人编辑宣言：25字内，可清空；输入时不 setData（拼音组词保护），保存时读变量
  startEditMotto() {
    this._mottoDraft = undefined;
    this.setData({ editingMotto: true, editingName: false, mottoDraft: this.data.motto || '' });
  },
  cancelEditMotto() {
    this._mottoDraft = undefined;
    this.setData({ editingMotto: false });
  },
  onMottoInput(e) { this._mottoDraft = e.detail.value; },
  async saveMotto() {
    const motto = ((this._mottoDraft !== undefined ? this._mottoDraft : this.data.mottoDraft) || '').trim();
    if (motto.length > 25) return wx.showToast({ title: '宣言最多25个字', icon: 'none' });
    try {
      await call('updateMotto', { groupId: this.data.groupId, motto });
      this._mottoDraft = undefined;
      this.setData({ motto, editingMotto: false });
      this.refreshAfterProfileUpdate();
      wx.showToast({ title: motto ? '宣言已更新' : '宣言已清空', icon: 'none' });
    } catch (err) { /* 已弹窗 */ }
  },

  // 本人改名：局内唯一；输入时不 setData（拼音组词保护），保存时读变量
  startEditName() {
    this._nameDraft = undefined;
    this.setData({ editingName: true, editingMotto: false, nameDraft: this.data.name || '' });
  },
  cancelEditName() {
    this._nameDraft = undefined;
    this.setData({ editingName: false });
  },
  onNameInput(e) { this._nameDraft = e.detail.value; },
  async saveName() {
    const name = ((this._nameDraft !== undefined ? this._nameDraft : this.data.nameDraft) || '').trim();
    if (!name) return wx.showToast({ title: '昵称不能为空', icon: 'none' });
    if (name.length > 20) return wx.showToast({ title: '昵称不能超过20个字', icon: 'none' });
    if (name === this.data.name) {
      this._nameDraft = undefined;
      this.setData({ editingName: false });
      return;
    }
    try {
      await call('memberRename', { groupId: this.data.groupId, name });
      this._nameDraft = undefined;
      this.setData({ name, nameInitial: name.slice(0, 1), editingName: false, navTitle: `${name} 的数据` });
      this.refreshAfterProfileUpdate();
      wx.showToast({ title: '昵称已更新', icon: 'success' });
    } catch (err) { /* 已弹窗 */ }
  },

  onTogglePublic(e) {
    const isPublic = e.detail.value;
    wx.showModal({
      title: '确认',
      content: isPublic ? '公开后，局内所有人可查看你的详细数据。' : '隐藏后，别人将无法查看你的详细数据（你自己仍可看）。',
      success: async (res) => {
        if (!res.confirm) { this.setData({ isPublicDetail: !isPublic }); return; }
        try {
          await call('toggleDetailPublic', { groupId: this.data.groupId, isPublic });
          this.refreshAfterProfileUpdate();
          wx.showToast({ title: isPublic ? '已公开' : '已隐藏', icon: 'none' });
        } catch (err) { this.setData({ isPublicDetail: !isPublic }); }
      },
    });
  },
});
