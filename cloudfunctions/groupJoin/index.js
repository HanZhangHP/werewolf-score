// 云函数 groupJoin：加入积分局（分享链接直连）
// 入参：{ groupId, memberName?, avatarUrl?, inviteCode? }
// 昵称在局内唯一（重复则报错让换）；已在局内则直接返回 groupId（幂等）
// 不传 memberName 时只查身份：返回 { groupId, isMember }，不建成员
// （join 页用：已加入的人点分享直接进局，不用再填名字头像）
// inviteCode 参数已废弃（老分享链接兼容保留）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const groupId = (event.groupId || '').trim();

    let group = null;
    if (groupId) {
      const gRes = await db.collection('groups').doc(groupId).get().catch(() => null);
      if (gRes && gRes.data) group = gRes.data;
    } else if (event.inviteCode) {
      // 老分享链接兼容：凭邀请码找局
      const code = String(event.inviteCode).trim().toUpperCase();
      const gRes = await db.collection('groups').where({ inviteCode: code }).get();
      if (gRes.data.length) group = gRes.data[0];
    }
    if (!group) throw new Error('积分局不存在，分享链接可能已失效');

    const members = db.collection('members');
    const mine = await members.where({ groupId: group._id, openid: OPENID }).get();

    // 只查身份：不传昵称时不建成员，仅返回是否已在局内
    const memberName = (event.memberName || '').trim();
    if (!memberName) {
      return { code: 0, data: { groupId: group._id, isMember: !!mine.data.length } };
    }
    if (mine.data.length) return { code: 0, data: { groupId: group._id } }; // 已在局内

    const dup = await members.where({ groupId: group._id, name: memberName }).get();
    if (dup.data.length) throw new Error('该昵称已被占用，请换一个');

    // members 集合可能尚不存在 → 显式创建（本环境 add 不会自动建集合）
    try { await db.createCollection('members'); } catch (e) { /* 已存在，忽略 */ }

    await members.add({
      data: {
        groupId: group._id, openid: OPENID, name: memberName,
        avatarUrl: event.avatarUrl || '', motto: '',
        totalScore: 0, gamesPlayed: 0, wins: 0, mvps: 0, svps: 0,
        isPublicDetail: true, joinedAt: db.serverDate(),
      },
    });
    return { code: 0, data: { groupId: group._id } };
  } catch (e) {
    console.error('groupJoin 失败', e);
    return { code: 1, msg: e.message || '加入失败，请重试' };
  }
};
