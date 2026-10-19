// 云函数 gameDelete：删除一局进行中的 game（清理废对局用）
// 入参：{ gameId }
// 权限：group 群主或该局创建者可删。
// 仅允许删除 status='open' 的对局；已结算对局不允许删（删结算需回滚积分，另行处理），
// 避免不回滚直接删导致排行榜数据错乱。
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
    if (game.status !== 'open') throw new Error('已结算对局暂不支持删除');
    const grpRes = await db.collection('groups').doc(game.groupId).get();
    const group = grpRes.data || {};
    const isOwner = group.ownerOpenid === OPENID;
    const isCreator = game.createdBy === OPENID;
    const isGroupAdmin = isOwner || (group.adminOpenids || []).includes(OPENID);
    if (!isGroupAdmin && !isCreator) throw new Error('只有房主、管理员或建局者可以删除');
    await db.collection('games').doc(gameId).remove();
    return { code: 0, data: {} };
  } catch (e) {
    console.error('gameDelete 失败', e);
    return { code: 1, msg: e.message || '删除失败，请重试' };
  }
};
