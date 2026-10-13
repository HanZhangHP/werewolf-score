// 云函数 toggleDetailPublic：自己的个人数据公开/隐藏开关
// 入参：{ groupId, isPublic }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, isPublic } = event;
    if (!groupId) throw new Error('缺少 groupId');
    const r = await db.collection('members')
      .where({ groupId, _openid: OPENID })
      .update({ data: { isPublicDetail: !!isPublic } });
    if (!r.stats.updated) throw new Error('你不是该局成员');
    return { code: 0, data: {} };
  } catch (e) {
    console.error('toggleDetailPublic 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
