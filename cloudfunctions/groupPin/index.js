// 云函数 groupPin：置顶/取消置顶积分局（账号级，多端同步）
// 入参：{ groupId, pinned: true/false }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, pinned } = event;
    if (!groupId) throw new Error('缺少 groupId');
    const r = await db.collection('members').where({ groupId, openid: OPENID }).get();
    if (!r.data.length) throw new Error('你不是该局成员');
    await db.collection('members').doc(r.data[0]._id).update({ data: { pinned: !!pinned } });
    return { code: 0, data: {} };
  } catch (e) {
    console.error('groupPin 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
