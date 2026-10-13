// 云函数 gameDelete：删除一局 game
// 入参：{ gameId }。仅建该 game 的 admin 可删（含已结算的，用于纠错后重建）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    if (game.createdBy !== OPENID) throw new Error('只有该局 admin 可以删除');
    await db.collection('games').doc(gameId).remove();
    return { code: 0, data: {} };
  } catch (e) {
    console.error('gameDelete 失败', e);
    return { code: 1, msg: e.message || '删除失败，请重试' };
  }
};
