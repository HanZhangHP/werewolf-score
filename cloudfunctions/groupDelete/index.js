// 云函数 groupDelete：删除整个积分局
// 入参：{ groupId }。仅群主（groups.ownerOpenid）可删。
// 级联删除该局的 members 和 games（所有成员都会失去该局，不可恢复，调用前前端已二次确认）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 分批删除（单次 get 最多 100 条）
async function removeAll(coll, where) {
  for (;;) {
    const r = await db.collection(coll).where(where).limit(100).get();
    if (!r.data.length) break;
    for (const d of r.data) await db.collection(coll).doc(d._id).remove();
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId } = event;
    if (!groupId) throw new Error('缺少 groupId');
    const gRes = await db.collection('groups').doc(groupId).get();
    const group = gRes.data;
    if (!group) throw new Error('该积分局不存在');
    if (group.ownerOpenid !== OPENID) throw new Error('只有群主可以删除积分局');
    await removeAll('members', { groupId });
    await removeAll('games', { groupId });
    await db.collection('groups').doc(groupId).remove();
    return { code: 0, data: {} };
  } catch (e) {
    console.error('groupDelete 失败', e);
    return { code: 1, msg: e.message || '删除失败，请重试' };
  }
};
