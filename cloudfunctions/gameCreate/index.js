// 云函数 gameCreate：在积分局下创建一局 game
// 入参：{ groupId, boardId, name?, customBoard? }
// - 对局名：不填则用 group.gameSeq 序号（01、02…11、12…101），每建一局计数器+1
// - 创建时只选板子；获胜阵营/混子输赢/角色计分数据由 admin 在对局数据中统一填写（gameAdminUpdate）
// - 建局者自动加入本局为第 1 个玩家
// 建 game 者即为该 game 的 admin。返回 { gameId }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureBoards, ensureCollection, BOARDS, CUSTOM_POOL, CUSTOM_MULTI, CUSTOM_WOLVES } = require('./scoring/rules');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, boardId } = event;
    if (!groupId) throw new Error('缺少 groupId');
    const me = await db.collection('members').where({ groupId, openid: OPENID }).get();
    if (!me.data.length) throw new Error('你不是该局成员');
    // 只有房主/管理员可以记一场（创建对局）
    const grpRes = await db.collection('groups').doc(groupId).get();
    const grp = grpRes.data || {};
    const isOwner = grp.ownerOpenid === OPENID;
    const isAdmin = isOwner || (grp.adminOpenids || []).includes(OPENID);
    if (!isAdmin) throw new Error('只有房主或管理员可以记一场');

    await ensureBoards(db);

    // 自定义板子：boardId='custom'，customBoard={name, counts}
    let customBoard = null;
    if (boardId === 'custom') {
      const cb = event.customBoard || {};
      const name = (cb.name || '').trim();
      if (!name) throw new Error('请填写自定义板子名');
      if (name.length > 20) throw new Error('自定义板子名最多20个字');
      const counts = cb.counts || {};
      const roles = [];
      let total = 0, wolves = 0;
      for (const [role, n] of Object.entries(counts)) {
        if (!CUSTOM_POOL.includes(role)) throw new Error(`未知身份：${role}`);
        const c = parseInt(n, 10) || 0;
        if (c < 0) throw new Error(`${role}数量不能为负`);
        if (c > 1 && !CUSTOM_MULTI.includes(role)) throw new Error(`${role}每局只能有1个`);
        for (let i = 0; i < c; i++) roles.push(role);
        total += c;
        if (CUSTOM_WOLVES.includes(role)) wolves += c;
      }
      if (![12, 13, 14, 15].includes(total)) throw new Error(`自定义板子总人数须为12/13/14/15（当前${total}人）`);
      if (roles.includes('石像鬼') && !roles.includes('守墓人')) throw new Error('选石像鬼必须同时选守墓人');
      if (wolves < 1) throw new Error('自定义板子至少需要1个狼人阵营');
      customBoard = { name, counts, roles };
    } else if (!boardId || !BOARDS[boardId]) {
      throw new Error('请选择板子');
    }

    // 总人数：自定义板子由身份总数决定；正式板子只允许 12/13/14/15
    const playerCount = boardId === 'custom'
      ? customBoard.roles.length
      : (parseInt(event.playerCount, 10) || 12);
    if (![12, 13, 14, 15].includes(playerCount)) throw new Error('总人数只能是 12/13/14/15');

    // 对局序号：取 max(计数器+1, 现有最大序号+1)；删局后序号可回填（如删03后新建为03），删中间号不重用（如删02后新建为04）
    const gDoc = await db.collection('groups').doc(groupId).get();
    const counterSeq = ((gDoc.data && gDoc.data.gameSeq) || 0) + 1;
    let maxExisting = 0;
    try {
      const existRes = await db.collection('games').where({ groupId }).field({ name: true }).get();
      for (const g of (existRes.data || [])) {
        const m = String(g.name || '').match(/^0*(\d+)$/);
        if (m) maxExisting = Math.max(maxExisting, parseInt(m[1], 10));
      }
    } catch (e) { /* 忽略，沿用计数器 */ }
    const seq = Math.max(counterSeq, maxExisting + 1);
    await db.collection('groups').doc(groupId).update({ data: { gameSeq: seq } });
    let name = (event.name || '').trim();
    if (!name) name = String(seq).padStart(2, '0');

    // games 集合可能尚不存在 → 显式创建（本环境 add 不会自动建集合）
    await ensureCollection(db, 'games');

    // 建局者自动加入本局（第 1 个玩家；字段与 gameJoin 一致）
    const creator = me.data[0];
    const firstPlayer = {
      _openid: OPENID, name: creator.name,
      role: '', seat: 0, mvpSeat: 0, svpSeat: 0, win: false,
      submitted: false, updated: db.serverDate(),
    };

    const g = await db.collection('games').add({
      data: {
        groupId, boardId, name, playerCount, date: db.serverDate(), status: 'open',
        adminData: { roles: {} }, // admin 统一录入的对局数据（获胜阵营/角色计分/狼队开关）
        players: [firstPlayer], mvp: [], svp: [], scoreDetails: [],
        createdBy: OPENID, createdAt: db.serverDate(),
        ...(customBoard ? { customBoard } : {}),
      },
    });
    return { code: 0, data: { gameId: g._id } };
  } catch (e) {
    console.error('gameCreate 失败', e);
    return { code: 1, msg: e.message || '创建失败，请重试' };
  }
};
