// 云函数 groupRename：群主修改积分局名称
// 入参：{ groupId, name }。仅群主（groups.ownerOpenid）可改。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId } = event;
    const name = (event.name || '').trim();
    if (!groupId) throw new Error('缺少 groupId');
    if (!name) throw new Error('积分局名称不能为空');
    if (name.length > 20) throw new Error('积分局名称不能超过 20 个字');
    const gRes = await db.collection('groups').doc(groupId).get();
    const group = gRes.data;
    if (!group) throw new Error('该积分局不存在');
    if (group.ownerOpenid !== OPENID) throw new Error('只有群主可以改名');
    await db.collection('groups').doc(groupId).update({ data: { name } });
    return { code: 0, data: {} };
  } catch (e) {
    console.error('groupRename 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
