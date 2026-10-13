// 云函数 gameRename：game admin 修改对局名称
// 入参：{ gameId, name }。仅 open 状态可改。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    const name = (event.name || '').trim();
    if (!gameId) throw new Error('缺少 gameId');
    if (!name) throw new Error('对局名称不能为空');
    if (name.length > 20) throw new Error('对局名称不能超过 20 个字');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    if (game.createdBy !== OPENID) throw new Error('只有该局 admin 可以操作');
    if (game.status !== 'open') throw new Error('该局已锁定，无法修改');
    await db.collection('games').doc(gameId).update({ data: { name } });
    return { code: 0, data: {} };
  } catch (e) {
    console.error('gameRename 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
