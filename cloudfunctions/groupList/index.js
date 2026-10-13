// 云函数 groupList：我的积分局列表
// 返回 [{ groupId, name, myScore, myRank, memberCount }]，按加入时间倒序
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  try {
    const myMembers = await db.collection('members')
      .where({ _openid: OPENID }).orderBy('joinedAt', 'desc').get();
    const list = [];
    for (const m of myMembers.data) {
      const g = await db.collection('groups').doc(m.groupId).get().catch(() => null);
      if (!g || !g.data) continue;
      const all = await db.collection('members')
        .where({ groupId: m.groupId }).orderBy('totalScore', 'desc').get();
      const rank = all.data.findIndex(x => x._openid === OPENID) + 1;
      list.push({
        groupId: m.groupId, name: g.data.name,
        myScore: m.totalScore, myRank: rank, memberCount: all.data.length,
      });
    }
    return { code: 0, data: { list } };
  } catch (e) {
    console.error('groupList 失败', e);
    return { code: 1, msg: '加载失败，请重试' };
  }
};
