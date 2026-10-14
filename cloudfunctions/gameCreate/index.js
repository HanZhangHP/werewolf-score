// 云函数 gameCreate：在积分局下创建一局 game（选板子 + admin 指定获胜阵营 + 对局名称 + 总人数）
// 入参：{ groupId, boardId, winnerCamp: 'good' | 'wolf', name?, playerCount?: 12 | 13 | 14 | 15 }
// 建 game 者即为该 game 的 admin。返回 { gameId }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureBoards, ensureCollection, BOARDS, CUSTOM_POOL, CUSTOM_MULTI, CUSTOM_WOLVES } = require('./scoring/rules');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, boardId, winnerCamp } = event;
    if (!groupId) throw new Error('缺少 groupId');
    if (winnerCamp !== 'good' && winnerCamp !== 'wolf') throw new Error('请选择获胜阵营');
    const me = await db.collection('members').where({ groupId, openid: OPENID }).get();
    if (!me.data.length) throw new Error('你不是该局成员');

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

    // 对局名称：不填则按当天序号自动生成（如 1011-01）
    let name = (event.name || '').trim();
    if (!name) {
      const now = new Date();
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const c = await db.collection('games').where({
        groupId, createdAt: db.command.gte(dayStart),
      }).count();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      name = `${mm}${dd}-${String(c.total + 1).padStart(2, '0')}`;
    }

    // games 集合可能尚不存在 → 显式创建（本环境 add 不会自动建集合）
    await ensureCollection(db, 'games');

    const g = await db.collection('games').add({
      data: {
        groupId, boardId, name, playerCount, date: db.serverDate(), status: 'open',
        winnerCamp, players: [], mvp: [], svp: [], scoreDetails: [],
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
