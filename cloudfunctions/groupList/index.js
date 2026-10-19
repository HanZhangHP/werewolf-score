// 云函数 groupList：我的积分局列表
// 返回 [{ groupId, name, myScore, myRank, memberCount }]，按加入时间倒序
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 集合可能尚不存在（新用户/新局）→ 查空集合会抛 DATABASE_COLLECTION_NOT_EXIST，视为查到空
async function safeGet(q) {
  try { return await q.get(); }
  catch (e) {
    const notExist = e && (e.errCode === -502005 ||
      /DATABASE_COLLECTION_NOT_EXIST/.test(String(e.message || e.errMsg || '')));
    if (notExist) return { data: [] };
    throw e;
  }
}

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  try {
    const myMembers = await safeGet(db.collection('members')
      .where({ openid: OPENID }).orderBy('joinedAt', 'desc'));
    // 并行查每个局：groups 详情 + 全员（算排名/人数），Promise.all 保持原顺序（joinedAt 倒序）
    const list = (await Promise.all(myMembers.data.map(async (m) => {
      const [g, all] = await Promise.all([
        db.collection('groups').doc(m.groupId).get().catch(() => null),
        safeGet(db.collection('members').where({ groupId: m.groupId }).orderBy('totalScore', 'desc')),
      ]);
      if (!g || !g.data) return null;
      const rank = all.data.findIndex(x => x.openid === OPENID) + 1;
      return {
        groupId: m.groupId, name: g.data.name,
        myScore: m.totalScore, myRank: rank, memberCount: all.data.length,
        pinned: !!m.pinned,
      };
    }))).filter(Boolean);
    // 置顶的排前面（稳定排序，其余保持加入时间倒序）
    list.sort((a, b) => (b.pinned - a.pinned));
    return { code: 0, data: { list } };
  } catch (e) {
    console.error('groupList 失败', e);
    return { code: 1, msg: '加载失败，请重试' };
  }
};
