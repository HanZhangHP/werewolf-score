// 云函数 updateMotto：更新自己在局内的宣言（个人签名，最多25字，可清空）
// 入参：{ groupId, motto }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId } = event;
    const motto = (event.motto || '').trim();
    if (!groupId) throw new Error('缺少参数');
    if (motto.length > 25) throw new Error('宣言最多25个字');
    const r = await db.collection('members')
      .where({ groupId, openid: OPENID })
      .update({ data: { motto } });
    if (!r.stats.updated) throw new Error('你不是该局成员');
    return { code: 0, data: {} };
  } catch (e) {
    console.error('updateMotto 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
