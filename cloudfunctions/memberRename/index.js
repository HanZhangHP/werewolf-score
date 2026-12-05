// 云函数 memberRename：修改自己在局内的昵称
// 入参：{ groupId, name }。昵称在局内唯一（与加入时同一规则）；改回自己当前的名字视为通过。
// 各处名字按 openid 从 members 表实时取，改名后历史对局也显示新名字。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId } = event;
    const name = (event.name || '').trim();
    if (!groupId) throw new Error('缺少参数');
    if (!name) throw new Error('昵称不能为空');
    if (name.length > 20) throw new Error('昵称不能超过 20 个字');
    const members = db.collection('members');
    const dup = await members.where({ groupId, name }).get();
    if (dup.data.length && dup.data.some(m => m.openid !== OPENID)) {
      throw new Error('该昵称已被占用，请换一个');
    }
    const r = await members.where({ groupId, openid: OPENID }).update({ data: { name } });
    if (!r.stats.updated) throw new Error('你不是该局成员');
    return { code: 0, data: {} };
  } catch (e) {
    console.error('memberRename 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
