// 云函数 groupRemoveMember：管理员踢人（开放加入的安全阀）
// 入参：{ groupId, targetOpenid }。管理员可操作，不能踢自己、不能踢房主。
// 被踢者若是管理员，一并移出 adminOpenids。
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
    if (!g.data) throw new Error('积分局不存在');
    const group = g.data;
    const isCallerAdmin = group.ownerOpenid === OPENID || (group.adminOpenids || []).includes(OPENID);
    if (!isCallerAdmin) throw new Error('只有管理员可以移除成员');
    if (targetOpenid === group.ownerOpenid) throw new Error('不能移除房主');
    await db.collection('members').where({ groupId, openid: targetOpenid }).remove();
    const nextAdmins = (group.adminOpenids || []).filter(oid => oid !== targetOpenid);
    if (nextAdmins.length !== (group.adminOpenids || []).length) {
      await db.collection('groups').doc(groupId).update({ data: { adminOpenids: nextAdmins } });
    }
    return { code: 0, data: {} };
  } catch (e) {
    console.error('groupRemoveMember 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
