// 云函数 groupRemoveMember：群主踢人（开放加入的安全阀）
// 入参：{ groupId, targetOpenid }。仅建局者（owner）可操作，不能踢自己。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, targetOpenid } = event;
    if (!groupId || !targetOpenid) throw new Error('缺少参数');
    if (targetOpenid === OPENID) throw new Error('不能移除自己');
    const g = await db.collection('groups').doc(groupId).get();
    if (!g.data || g.data.ownerOpenid !== OPENID) throw new Error('只有群主可以移除成员');
    await db.collection('members').where({ groupId, _openid: targetOpenid }).remove();
    return { code: 0, data: {} };
  } catch (e) {
    console.error('groupRemoveMember 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
