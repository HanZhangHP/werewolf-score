// 云函数 gameCreate：在积分局下创建一局 game（选板子 + admin 指定获胜阵营）
// 入参：{ groupId, boardId, winnerCamp: 'good' | 'wolf' }
// 建 game 者即为该 game 的 admin。返回 { gameId }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureBoards, ensureCollection, BOARDS } = require('./scoring/rules');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, boardId, winnerCamp } = event;
    if (!groupId) throw new Error('缺少 groupId');
    if (winnerCamp !== 'good' && winnerCamp !== 'wolf') throw new Error('请选择获胜阵营');
    const me = await db.collection('members').where({ groupId, openid: OPENID }).get();
    if (!me.data.length) throw new Error('你不是该局成员');

    await ensureBoards(db);
    if (!boardId || !BOARDS[boardId]) throw new Error('请选择板子');

    // games 集合可能尚不存在 → 显式创建（本环境 add 不会自动建集合）
    await ensureCollection(db, 'games');

    const g = await db.collection('games').add({
      data: {
        groupId, boardId, date: db.serverDate(), status: 'open',
        winnerCamp, players: [], mvp: [], svp: [], scoreDetails: [],
        createdBy: OPENID, createdAt: db.serverDate(),
      },
    });
    return { code: 0, data: { gameId: g._id } };
  } catch (e) {
    console.error('gameCreate 失败', e);
    return { code: 1, msg: e.message || '创建失败，请重试' };
  }
};
