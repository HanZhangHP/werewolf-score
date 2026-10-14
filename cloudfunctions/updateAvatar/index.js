// 云函数 updateAvatar：更新自己在局内的头像
// 入参：{ groupId, avatarUrl（云存储 fileID） }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, avatarUrl } = event;
    if (!groupId || !avatarUrl) throw new Error('缺少参数');
    const r = await db.collection('members')
      .where({ groupId, openid: OPENID })
      .update({ data: { avatarUrl } });
    if (!r.stats.updated) throw new Error('你不是该局成员');
    return { code: 0, data: {} };
  } catch (e) {
    console.error('updateAvatar 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
