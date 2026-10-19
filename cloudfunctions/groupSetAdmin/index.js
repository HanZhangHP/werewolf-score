// 云函数 groupSetAdmin：管理员任命 / 撤销管理员
// 入参：{ groupId, targetOpenid, isAdmin(true 任命 / false 撤销) }
// 管理员可调用；房主默认是管理员，不可被撤销
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, targetOpenid, isAdmin } = event;
    if (!groupId || !targetOpenid) throw new Error('缺少参数');

    const g = await db.collection('groups').doc(groupId).get();
    const group = g.data;
    if (!group) throw new Error('积分局不存在');
    // 房主默认是管理员；兼容老数据（owner 可能不在 adminOpenids 里）
    const isCallerAdmin = group.ownerOpenid === OPENID || (group.adminOpenids || []).includes(OPENID);
    if (!isCallerAdmin) throw new Error('只有管理员可以管理管理员');
    if (targetOpenid === group.ownerOpenid) throw new Error('房主不可被撤销管理员');

    const me = await db.collection('members').where({ groupId, openid: targetOpenid }).get();
    if (!me.data.length) throw new Error('对方不是该局成员');

    const cur = group.adminOpenids || [];
    let next;
    if (isAdmin) {
      next = cur.includes(targetOpenid) ? cur : [...cur, targetOpenid];
    } else {
      next = cur.filter(oid => oid !== targetOpenid);
    }
    await db.collection('groups').doc(groupId).update({ data: { adminOpenids: next } });
    return { code: 0, data: { adminOpenids: next } };
  } catch (e) {
    console.error('groupSetAdmin 失败', e);
    return { code: 1, msg: e.message || '操作失败' };
  }
};
