// 一局 game：表单 / dashboard / 只读（三态同页切换，不跳独立公示页）
// 数据模型（2026-10-18）：玩家只填身份/座位号/MVP/SVP；所有角色计分数据由 admin
// 在"对局数据"中统一填写；结算时后端合并两份数据算分。
const { call } = require('../../utils/api');

const WOLF_ROLES = ['小狼', '狼王', '机械狼', '狼美人', '石像鬼', '梦魇'];
const MECH_LEARNS = ['平民', '双刀狼', '通灵师', '女巫', '猎人', '守卫'];
const seatOptionsFor = n => Array.from({ length: n }, (_, i) => `${i + 1}号`);

// 票数分布文案（匿名）：[{ seat, name, votes }] → "3号 A 6票 · 7号 B 5票（共 11 票）"，无人投票返回 ''
function voteCountsText(list) {
  const arr = list || [];
  if (!arr.length) return '';
  const total = arr.reduce((s, x) => s + x.votes, 0);
  return arr.map(x => (x.name ? `${x.seat}号 ${x.name} ${x.votes}票` : `${x.seat}号 ${x.votes}票`)).join(' · ')
    + `（共 ${total} 票）`;
}

const POISON_TEXT = { hitWolf: '毒杀狼', hitGod: '毒杀神', blind: '毒平民/盲毒', none: '盲毒/毒平民/未开毒' };
const HUNTER_TEXT = { hitWolf: '枪杀狼', hitGod: '枪杀神', blind: '枪平民/盲枪', none: '盲枪/枪平民/未开枪' };
const KNIGHT_TEXT = { hitWolf: '命中狼人', miss: '未命中' };

// admin 对局数据：按板子角色动态生成的计分字段
const ADMIN_FIELDS = [
  { role: '女巫', key: 'poison', type: 'radio', ui: 'btn3', field: 'poisonResult',
    options: [['hitWolf', '+0.5（毒杀狼）'], ['hitGod', '-0.5（毒杀神）'], ['none', '+0（其他）']] },
  { role: '猎人', key: 'hunter', type: 'radio', ui: 'btn3', field: 'hunterResult',
    options: [['hitWolf', '+0.5（枪杀狼）'], ['hitGod', '-0.5（枪杀神）'], ['none', '+0（其他）']] },
  { role: '守卫', key: 'shield', type: 'number', field: 'shieldHits', placeholder: '守中几次' },
  { role: '骑士', key: 'knight', type: 'radio', ui: 'btn3', field: 'knightResult',
    options: [['hitWolf', '+0.5（命中狼人）'], ['miss', '-0.5（未命中）']] },
  { role: '摄梦人', key: 'dream', type: 'dream' },
  { role: '魔术师', key: 'magic', type: 'number', field: 'magicHits', placeholder: '换中几次' },
  { role: '机械狼', key: 'mech', type: 'mech' },
  // 带走未跳神：狼王开枪 / 狼美人死亡，带走未公开身份的神职 +0.5（带走人本人加分）
  { role: '狼王', key: 'gunnerTake', type: 'checkbox', field: 'tookHiddenGod', label: '带走未公开身份的神职（+0.5）' },
  { role: '狼美人', key: 'beautyTake', type: 'checkbox', field: 'tookHiddenGod', label: '带走未公开身份的神职（+0.5）' },
];

// dashboard 一人一行的明细（p 为玩家提交 + admin 对局数据合并后的对象；MVP/SVP 投票始终匿名，不在此展示）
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
  if ((p.role === '狼王' || p.role === '狼美人') && p.tookHiddenGod) lines.push('带走未跳神 +0.5');
  if (p.role === '机械狼' && p.mechLearn === '猎人' && p.tookHiddenGod) lines.push('带走未跳神 +0.5');
  return lines;
}

Page({
  data: {
    gameId: '', status: 'open', playerCount: 12,
    loading: true, // 首次加载完成前不渲染加入按钮/表单，避免“加入本局”闪一下再跳走
    boardId: '', boardName: '', roles: [],
    players: [], myEntry: null, isAdmin: false, joined: false,
    // 管理员代填模式：asOpenid 为代填目标
    daifill: false, asOpenid: '', asName: '',
    // 点分享链接进来但还不是局成员
    notMember: false, groupId: '', groupName: '',
    // 视图：form（填表）/ dash（提交后的 dashboard）；daifill 代填时固定 form
    view: 'form', mySubmitted: false,
    // dashboard
    submittedCount: 0, seatGrid: [], unjoinedMembers: [], showUnjoined: false, myOpenid: '',
    // 管理员代填选人弹窗
    showPickMember: false, pickCandidates: [], pickSeat: 0,
    canSettle: false, reveal: null, showSettleModal: false,
    // 玩家表单（只填身份/座位号/MVP/SVP）
    roleIdx: -1,
    seatIdx: -1, mvpSeatIdx: -1, svpSeatIdx: 0,
    submitting: false,
    editingName: false, renameDraft: '',
    mechLearns: MECH_LEARNS,
    joinName: '', joining: false, // 非成员一键加入：昵称 + 进行中状态
    // ---- admin 对局数据（局内成员谁都可以填）----
    adminData: null,
    adminDataDone: false, editingAdmin: false, adminDisplay: [], adminExpanded: true,
    adWinnerCamp: '', adHunziWin: null,
    adFirstBlood: false, adTubian: false, adBigBrother: false,
    adBadgeSeat: 0, // 悍跳拿警徽：0=不选（无人），否则为座位号
    adMechIdx: -1,
    adminFieldList: [], // 按板子角色过滤后的 ADMIN_FIELDS（值直接带在项上）
    showAdHunzi: false, showAdFirstBlood: false, showAdTubian: false, showAdBigBrother: false, showAdBounce: false, showAdMechTake: false,
    adminHint: '',
  },

  onLoad(options) {
    // game 分享已下线：禁掉右上角原生分享，只保留局分享入口
    wx.hideShareMenu();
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
        this.setData({ notMember: true, loading: false, groupName: d.groupName, groupId: d.groupId, status: d.status || 'open' });
        return;
      }
      const details = (d.game.scoreDetails || []).map(s => ({
        ...s,
        detailText: (s.parts || []).map(x => x.delta === 0 ? x.label : `${x.label}${x.delta > 0 ? '+' : ''}${x.delta}`).join(' · '),
      }));
      // 代填模式：表单对象为目标成员
      const daifill = !!d.asEntry;
      const formEntry = daifill ? d.asEntry : d.myEntry;
      const mySubmitted = !daifill && !!(d.myEntry && d.myEntry.submitted);
      const adminData = d.game.adminData || { roles: {} };
      const isNewModel = adminData.winnerCamp === 'good' || adminData.winnerCamp === 'wolf';
      // dashboard：一人一行（玩家提交 + admin 对局数据合并；MVP/SVP 匿名显示"隐藏"，胜负不展示）
      // 兼容老数据：无 adminData.winnerCamp 的对局沿用玩家自带的字段
      const players = (d.players || []).map(p => {
        const eff = {
          ...p,
          ...((adminData.roles || {})[p.role] || {}),
          firstBloodWitch: isNewModel ? !!adminData.firstBloodWitch : !!p.firstBloodWitch,
          wolfTubian: isNewModel ? !!adminData.wolfTubian : !!p.wolfTubian,
          hitBigBrother: isNewModel ? !!adminData.hitBigBrother : !!p.hitBigBrother,
        };
        const lines = p.submitted ? detailLines(eff) : [];
        if (p.submitted) lines.push('MVP/SVP 隐藏');
        return { ...p, oneLine: lines.join(' · ') };
      });
      const submittedCount = players.filter(p => p.submitted).length;
      const pc = d.game.playerCount || 12;
      const roles = d.board.roles || [];
      // 座位格：1..N，每个格关联已提交该座位的玩家（若有）；不展示身份（防剧透），只显示头像+名字
      const seatGrid = [];
      for (let s = 1; s <= pc; s++) {
        const pl = players.find(p => p.seat === s);
        const nm = pl ? pl.name : '';
        seatGrid.push({
          seat: s,
          name: nm,
          nameInitial: nm ? nm[0] : '',
          avatar: pl ? (pl.avatar || '') : '',
          submitted: !!(pl && pl.submitted),
          openid: pl ? pl._openid : '',
          isMine: !!(pl && pl._openid === ((d.myEntry && d.myEntry._openid) || '')),
        });
      }
      // admin 对局数据表单：按板子角色过滤字段
      const adminFieldList = ADMIN_FIELDS.filter(f => roles.includes(f.role));
      // MVP/SVP 按座位号展示：N号 名字
      const seatName = n => {
        const p = players.find(x => x.name === n);
        return p && p.seat ? `${p.seat}号 ${n}` : n;
      };
      this.setData({
        status: d.game.status,
        boardId: d.board.boardId, boardName: d.board.name, gameName: d.game.name || '', roles,
        playerCount: pc, groupId: d.game.groupId,
        players, myEntry: formEntry, isAdmin: d.isAdmin, canManage: !!d.canManage,
        joined: daifill || !!d.myEntry,
        daifill, asName: daifill ? d.asEntry.name : '',
        mySubmitted,
        view: daifill ? 'form' : 'dash',
        submittedCount,
        seatGrid,
        unjoinedMembers: d.unjoinedMembers || [],
        myOpenid: (d.myEntry && d.myEntry._openid) || '',
        canSettle: d.canManage && d.game.status === 'open' && submittedCount >= pc,
        mvpList: d.game.mvp || [], svpList: d.game.svp || [],
        mvpText: (d.game.mvp || []).map(seatName).join('、'),
        svpText: (d.game.svp || []).map(seatName).join('、'),
        mvpVotesText: voteCountsText(d.game.mvpVotes),
        svpVotesText: voteCountsText(d.game.svpVotes),
        scoreDetails: details,
        seatOptions: seatOptionsFor(pc),
        svpSeatOptions: ['不选', ...seatOptionsFor(pc)],
        badgeSeatOptions: ['不选', ...seatOptionsFor(pc)],
        adminData, adminFieldList,
        showAdHunzi: roles.includes('混子'),
        showAdFirstBlood: roles.some(r => ['小狼', '狼王', '狼美人', '梦魇'].includes(r)),
        showAdTubian: roles.some(r => WOLF_ROLES.includes(r)),
        showAdBigBrother: roles.includes('小狼') && (roles.includes('机械狼') || roles.includes('石像鬼')),
        adminHint: this.adminHintText(adminData, roles),
        adminDataDone: this.adminHintText(adminData, roles) === '对局数据已填完',
        adminDisplay: this.adminDisplayList(adminData, roles, players),
      });
      this.setData({ navTitle: daifill ? `代填 · ${d.asEntry.name}` : `${d.game.name || d.board.name}（${d.players.length}/${d.game.playerCount || 12}）` });
      this.initForm(formEntry, roles);
      this.initAdminForm(adminData, roles);
    } catch (e) { /* 已 toast */ }
    this.setData({ loading: false });
  },

  // 对局数据只读展示（一行 label + text）
  adminDisplayList(adminData, roles, players) {
    const ad = adminData || {};
    const r = ad.roles || {};
    const list = [];
    if (ad.winnerCamp) list.push({ label: '获胜阵营', text: ad.winnerCamp === 'good' ? '好人阵营胜' : '狼人阵营胜' });
    if ((roles || []).includes('混子') && typeof ad.hunziWin === 'boolean') {
      list.push({ label: '混子', text: ad.hunziWin ? '获胜' : '失败' });
    }
    const w = r['女巫'] || {};
    if (w.poisonResult) list.push({ label: '女巫', text: POISON_TEXT[w.poisonResult] || w.poisonResult });
    const h = r['猎人'] || {};
    if (h.hunterResult) list.push({ label: '猎人', text: HUNTER_TEXT[h.hunterResult] || h.hunterResult });
    const k = r['骑士'] || {};
    if (k.knightResult) list.push({ label: '骑士', text: k.knightResult === 'hitWolf' ? '+0.5（命中狼人）' : '-0.5（未命中）' });
    const s = r['守卫'] || {};
    if (s.shieldHits !== '' && s.shieldHits != null) list.push({ label: '守卫', text: `守中 ${s.shieldHits} 次` });
    const d = r['摄梦人'] || {};
    if (d.dreamKills) list.push({ label: '摄梦人', text: `摄杀 ${d.dreamKills} 匹狼（+0.5/匹）` });
    if (d.dreamGods) list.push({ label: '摄梦人', text: `摄杀 ${d.dreamGods} 名神职（-0.5/名）` });
    if (d.dreamGuards !== '' && d.dreamGuards != null) list.push({ label: '摄梦人', text: `守中 ${d.dreamGuards} 次` });
    const m = r['魔术师'] || {};
    if (m.magicHits !== '' && m.magicHits != null) list.push({ label: '魔术师', text: `换中 ${m.magicHits} 次（+0.5/次）` });
    const mw = r['机械狼'] || {};
    if (mw.mechLearn) list.push({ label: '机械狼', text: `学到${mw.mechLearn}${mw.poisonBounce ? '，弹毒（+1）' : ''}` });
    if (mw.mechLearn === '猎人' && mw.tookHiddenGod) list.push({ label: '机械狼', text: '带走未跳神（+0.5）' });
    const gw = r['狼王'] || {};
    if (gw.tookHiddenGod) list.push({ label: '狼王', text: '带走未跳神（+0.5）' });
    const bm = r['狼美人'] || {};
    if (bm.tookHiddenGod) list.push({ label: '狼美人', text: '带走未跳神（+0.5）' });
    const wolf = [];
    if (ad.firstBloodWitch) wolf.push('首刀女巫（第一夜睁眼的狼 +0.5）');
    if (ad.wolfTubian) wolf.push('刀刀走神/刀刀走民（狼队 +1）');
    if (ad.hitBigBrother) wolf.push('误刀大哥（所有小狼 -1）');
    if (wolf.length) list.push({ label: '狼队', text: wolf.join('；') });
    if (ad.badgeSeat) {
      const bp = (players || []).find(x => x.seat === ad.badgeSeat);
      list.push({ label: '悍跳拿警徽', text: bp ? `${bp.seat}号 ${bp.name}` : `${ad.badgeSeat}号` });
    }
    return list;
  },

  // admin 对局数据完成度提示
  adminHintText(adminData, roles) {
    const ad = adminData || {};
    const missing = [];
    if (ad.winnerCamp !== 'good' && ad.winnerCamp !== 'wolf') missing.push('获胜阵营');
    if ((roles || []).includes('混子') && typeof ad.hunziWin !== 'boolean') missing.push('混子输赢');
    const radioNeeded = { '女巫': 'poisonResult', '猎人': 'hunterResult', '骑士': 'knightResult' };
    for (const [role, f] of Object.entries(radioNeeded)) {
      if ((roles || []).includes(role) && !((ad.roles || {})[role] || {})[f]) missing.push(role);
    }
    if ((roles || []).includes('机械狼') && !(((ad.roles || {})['机械狼'] || {}).mechLearn)) missing.push('机械狼');
    return missing.length ? `待填写：${missing.join('、')}` : '对局数据已填完';
  },

  // 用已提交的数据回填玩家表单（只回填身份/座位号/MVP/SVP）
  initForm(myEntry, roles) {
    if (!myEntry) return;
    this.setData({
      roleIdx: (roles || []).indexOf(myEntry.role),
      seatIdx: myEntry.seat ? myEntry.seat - 1 : -1,
      mvpSeatIdx: myEntry.mvpSeat ? myEntry.mvpSeat - 1 : -1,
      svpSeatIdx: myEntry.svpSeat ? myEntry.svpSeat : 0,
    });
  },

  // 用已保存的对局数据回填 admin 表单（字段值直接带在列表项上，wxml 无需动态 key）
  initAdminForm(adminData, roles) {
    const ad = adminData || {};
    const list = ADMIN_FIELDS.filter(f => (roles || []).includes(f.role)).map(f => {
      const saved = ((ad.roles || {})[f.role]) || {};
      const item = { ...f, value: '' };
      if (f.type === 'radio') item.value = saved[f.field] || '';
      else if (f.type === 'checkbox') item.value = !!saved[f.field];
      else if (f.type === 'number') item.value = (saved[f.field] != null && saved[f.field] !== '') ? String(saved[f.field]) : '';
      else if (f.key === 'dream') {
        item.dreamKills = (saved.dreamKills != null && saved.dreamKills !== '') ? String(saved.dreamKills) : '';
        item.dreamGods = (saved.dreamGods != null && saved.dreamGods !== '') ? String(saved.dreamGods) : '';
        item.dreamGuards = (saved.dreamGuards != null && saved.dreamGuards !== '') ? String(saved.dreamGuards) : '';
      } else if (f.key === 'mech') {
        item.mechLearn = saved.mechLearn || '';
        item.poisonBounce = !!saved.poisonBounce;
        item.tookHiddenGod = !!saved.tookHiddenGod;
      }
      return item;
    });
    this.setData({
      adWinnerCamp: ad.winnerCamp || '',
      adHunziWin: typeof ad.hunziWin === 'boolean' ? ad.hunziWin : null,
      adFirstBlood: !!ad.firstBloodWitch,
      adTubian: !!ad.wolfTubian,
      adBigBrother: !!ad.hitBigBrother,
      adBadgeSeat: ad.badgeSeat || 0,
      adMechIdx: MECH_LEARNS.indexOf((((ad.roles || {})['机械狼']) || {}).mechLearn || ''),
      adminFieldList: list,
      showAdBounce: (((ad.roles || {})['机械狼']) || {}).mechLearn === '守卫',
      showAdMechTake: (((ad.roles || {})['机械狼']) || {}).mechLearn === '猎人',
    });
  },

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

  // ---- 玩家表单（只填身份/座位号/MVP/SVP）----
  onRoleChange(e) { this.setData({ roleIdx: +e.detail.value }); },
  onMvpSeatChange(e) { this.setData({ mvpSeatIdx: +e.detail.value }); },
  onSvpSeatChange(e) { this.setData({ svpSeatIdx: +e.detail.value }); },

  // 收起键盘：点页面空白处或输入法"完成"键；页面隐藏/卸载时强制收（防键盘卡在系统层）
  dismissKb() { wx.hideKeyboard(); },
  noop() {},
  onHide() { wx.hideKeyboard(); },
  onUnload() { wx.hideKeyboard(); },

  curRole() {
    const i = this.data.roleIdx;
    return i >= 0 ? this.data.roles[i] : '';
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

  // ---- admin 对局数据（局内成员谁都可以填）----
  // 已填完后 canManage 点修改进编辑态；切到表单视图以便用提交按钮保存
  editAdminData() {
    const patch = { editingAdmin: true };
    if (this.data.view === 'dash') patch.view = 'form';
    this.setData(patch);
  },
  cancelEditAdmin() {
    this.initAdminForm(this.data.adminData, this.data.roles);
    this.setData({ editingAdmin: false });
  },
  // 下拉刷新
  onPullDownRefresh() {
    this.load(false).finally(() => wx.stopPullDownRefresh());
  },
  onAdCamp(e) { this.setData({ adWinnerCamp: e.currentTarget.dataset.camp }); },
  onAdHunzi(e) { this.setData({ adHunziWin: e.currentTarget.dataset.win === '1' }); },
  _updateAdField(role, field, patch) {
    const list = this.data.adminFieldList.map(f =>
      (f.role === role && (field ? f.field === field : true)) ? { ...f, ...patch } : f);
    this.setData({ adminFieldList: list });
  },
  // 角色单选：data-role / data-field
  onAdRadio(e) {
    const { role, field } = e.currentTarget.dataset;
    this._updateAdField(role, field, { value: e.detail.value });
  },
  // 三按钮选项（女巫/猎人）：data-role / data-field / data-value
  onAdOption(e) {
    const { role, field, value } = e.currentTarget.dataset;
    this._updateAdField(role, field, { value });
  },
  // 角色数字：data-role / data-field
  onAdNumber(e) {
    const { role, field } = e.currentTarget.dataset;
    this._updateAdField(role, field, { value: e.detail.value });
  },
  // 摄梦人三项数字：data-sub
  onAdDream(e) {
    const sub = e.currentTarget.dataset.sub;
    const list = this.data.adminFieldList.map(f =>
      f.key === 'dream' ? { ...f, [sub]: e.detail.value } : f);
    this.setData({ adminFieldList: list });
  },
  // 机械狼学到什么
  onAdMech(e) {
    const idx = +e.detail.value;
    const list = this.data.adminFieldList.map(f =>
      f.key === 'mech' ? { ...f, mechLearn: idx >= 0 ? MECH_LEARNS[idx] : '' } : f);
    this.setData({
      adminFieldList: list,
      adMechIdx: idx,
      showAdBounce: idx >= 0 && MECH_LEARNS[idx] === '守卫',
      showAdMechTake: idx >= 0 && MECH_LEARNS[idx] === '猎人',
    });
  },
  onAdBounce(e) {
    const list = this.data.adminFieldList.map(f =>
      f.key === 'mech' ? { ...f, poisonBounce: (e.detail.value || []).includes('pb') } : f);
    this.setData({ adminFieldList: list });
  },
  // 机械狼（学到猎人）带走未跳神：只在学到猎人时出现
  onAdMechTake(e) {
    const list = this.data.adminFieldList.map(f =>
      f.key === 'mech' ? { ...f, tookHiddenGod: (e.detail.value || []).includes('tk') } : f);
    this.setData({ adminFieldList: list });
  },
  // 角色勾选框（狼王/狼美人带走未跳神）：data-role / data-field
  onAdCheckbox(e) {
    const { role, field } = e.currentTarget.dataset;
    this._updateAdField(role, field, { value: (e.detail.value || []).includes('1') });
  },
  // 狼队开关
  onAdFirstBlood(e) { this.setData({ adFirstBlood: (e.detail.value || []).includes('fb') }); },
  onAdTubian(e) { this.setData({ adTubian: (e.detail.value || []).includes('tb') }); },
  onAdBigBrother(e) { this.setData({ adBigBrother: (e.detail.value || []).includes('bb') }); },
  // 悍跳拿警徽：选座位号，0=不选（无人）
  onAdBadgeSeat(e) { this.setData({ adBadgeSeat: +e.detail.value }); },

  // 对局数据保存实现（静默返回成功与否；随个人提交一起调用）
  async saveAdminDataImpl() {    const d = this.data;
    if (d.adWinnerCamp !== 'good' && d.adWinnerCamp !== 'wolf') {
      wx.showToast({ title: '请选择获胜阵营', icon: 'none' });
      return false;
    }
    try {
      const roles = {};
      for (const f of (d.adminFieldList || [])) {
        const dst = {};
        if (f.type === 'radio') dst[f.field] = f.value || '';
        else if (f.type === 'checkbox') dst[f.field] = !!f.value;
        else if (f.type === 'number') dst[f.field] = f.value || '';
        else if (f.key === 'dream') {
          dst.dreamKills = f.dreamKills || ''; dst.dreamGods = f.dreamGods || ''; dst.dreamGuards = f.dreamGuards || '';
        } else if (f.key === 'mech') {
          dst.mechLearn = f.mechLearn || ''; dst.poisonBounce = !!f.poisonBounce; dst.tookHiddenGod = !!f.tookHiddenGod;
        }
        roles[f.role] = dst;
      }
      await call('gameAdminUpdate', {
        gameId: d.gameId,
        adminData: {
          winnerCamp: d.adWinnerCamp,
          ...(d.showAdHunzi ? { hunziWin: d.adHunziWin } : {}),
          roles,
          firstBloodWitch: !!d.adFirstBlood,
          wolfTubian: !!d.adTubian,
          hitBigBrother: !!d.adBigBrother,
          badgeSeat: d.adBadgeSeat > 0 ? d.adBadgeSeat : 0,
        },
      });
      this.setData({ editingAdmin: false });
      return true;
    } catch (e) { /* 已 toast */ return false; }
  },

  // 对局数据独立保存按钮
  async saveAdminData() {
    const ok = await this.saveAdminDataImpl();
    if (ok) {
      await this.load(false); // 刷新，切换到只读展示（跟普通玩家看到的一样）
      wx.showToast({ title: '对局数据已保存', icon: 'success' });
    }
  },

  // 对局数据收起/展开（默认展开）
  toggleAdminExpanded() {
    this.setData({ adminExpanded: !this.data.adminExpanded });
  },

  // ---- 座位格 ----
  // 防剧透：占位只可点自己的格（改自己的）；别人的格谁都点不了（含管理员）
  // 换座：入座后可点其他空位，提交后旧座自动释放
  onSeatTap(e) {
    const seat = +e.currentTarget.dataset.seat;
    const grid = this.data.seatGrid || [];
    const cell = grid.find(x => x.seat === seat);
    if (!cell) return;
    const isAdmin = this.data.canManage;
    if (cell.isMine) { this.goEdit(); return; }
    if (cell.openid) return; // 别人的格：谁都点不了（静默），防剧透
    // 空位
    if (!isAdmin) {
      // 普通玩家：没座位→占座；有座位→换座（新座位预填，提交后旧座释放）
      this.setData({ view: 'form', seatIdx: seat - 1 });
      this.initForm(this.data.myEntry, this.data.roles);
      this.setData({ seatIdx: seat - 1 });
      return;
    }
    // 管理员点空位：先问给自己填还是代填（独立弹窗）
    wx.showModal({
      title: `${seat}号座位`,
      content: '给自己填写，还是为他人代填？（仅管理员可见）',
      confirmText: '代填他人',
      cancelText: '给自己填',
      success: (res) => {
        if (res.confirm) {
          // 代填：只列还没入座的人（局里未占位的成员 + 群里未进局的成员）；已入座的不进列表
          const candidates = [];
          (this.data.players || []).forEach(p => {
            if (!p.seat && p._openid !== this.data.myOpenid) candidates.push({ openid: p._openid, name: p.name });
          });
          (this.data.unjoinedMembers || []).forEach(m => {
            candidates.push({ openid: m.openid, name: m.name });
          });
          if (!candidates.length) {
            wx.showToast({ title: '没有可代填的人', icon: 'none' });
            return;
          }
          this.setData({ showPickMember: true, pickCandidates: candidates, pickSeat: seat });
        } else if (res.cancel) {
          // 给自己填：没座位→占座；有座位→换座
          this.setData({ view: 'form', seatIdx: seat - 1 });
          this.initForm(this.data.myEntry, this.data.roles);
          this.setData({ seatIdx: seat - 1 });
        }
      },
    });
  },
  goEdit() {
    this.initForm(this.data.myEntry, this.data.roles);
    this.setData({ view: 'form' });
  },
  // navbar 返回：代填模式下取消代填回座位格；普通表单回座位格；否则走默认
  onNavBack() {
    if (this.data.daifill) {
      this.cancelDaifill();
      return;
    }
    if (this.data.view === 'form') {
      this.backToDash();
      return;
    }
    // 非表单视图：手动执行默认返回逻辑
    try { wx.setStorageSync('backTab', 'history'); } catch (e) {}
    wx.navigateBack();
  },
  // 表单里的"返回"：不改了，回 dashboard
  backToDash() { this.setData({ view: 'dash' }); },

  // admin 代填：本页内切代填模式（不再跳页面）
  async goDaifill(e) {
    const { openid, seat } = e.currentTarget.dataset;
    // 先清空表单，避免残留上次的选择（如平民）；座位号按点的格预填
    // 注意：load() 里的 initForm 会用 asEntry 回填覆盖 seatIdx，所以等 load 完再设一次
    this.setData({
      daifill: true, asOpenid: openid, showUnjoined: false, view: 'form',
      roleIdx: -1, seatIdx: -1, mvpSeatIdx: -1, svpSeatIdx: 0,
    });
    await this.load(false);
    if (seat) this.setData({ seatIdx: +seat - 1 });
  },
  // 代填选人弹窗：选人 / 取消
  onPickMember(e) {
    const openid = e.currentTarget.dataset.openid;
    const seat = this.data.pickSeat;
    this.setData({ showPickMember: false, pickCandidates: [], pickSeat: 0 });
    this.goDaifill({ currentTarget: { dataset: { openid, seat } } });
  },
  onPickMemberCancel() {
    this.setData({ showPickMember: false, pickCandidates: [], pickSeat: 0 });
  },
  cancelDaifill() {
    this.setData({ daifill: false, asOpenid: '' });
    this.load(false);
  },
  // admin 代填未加入本局的成员：展开名单选人
  toggleUnjoined() { this.setData({ showUnjoined: !this.data.showUnjoined }); },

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

  // 点分享链接进来但还不是局成员：去加入积分局（老分享链接兜底；game 分享已下线）
  goJoinGroup() {
    wx.navigateTo({ url: `/pages/join/join?groupId=${this.data.groupId}&gameId=${this.data.gameId}` });
  },
});
