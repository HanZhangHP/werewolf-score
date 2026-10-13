// 云函数 gameSetCamp：game admin 设置获胜阵营
// 入参：{ gameId, winnerCamp: 'wolf' | 'good' }。仅 open 状态可改。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId, winnerCamp } = event;
    if (!gameId) throw new Error('缺少 gameId');
    if (winnerCamp !== 'wolf' && winnerCamp !== 'good') throw new Error('获胜阵营参数错误');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    if (game.createdBy !== OPENID) throw new Error('只有该局 admin 可以操作');
    if (game.status !== 'open') throw new Error('该局已锁定，无法修改');
    await db.collection('games').doc(gameId).update({ data: { winnerCamp } });
    return { code: 0, data: {} };
  } catch (e) {
    console.error('gameSetCamp 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
