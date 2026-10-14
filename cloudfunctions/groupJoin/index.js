// 云函数 groupJoin：凭邀请码加入积分局
// 入参：{ inviteCode, memberName, avatarUrl? }
// 昵称在局内唯一（重复则报错让换）；已在局内则直接返回 groupId（幂等）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const inviteCode = (event.inviteCode || '').trim().toUpperCase();
    const memberName = (event.memberName || '').trim();
    if (!inviteCode) throw new Error('请填写邀请码');
    if (!memberName) throw new Error('请填写你在局内的昵称');

    const gRes = await db.collection('groups').where({ inviteCode }).get();
    if (!gRes.data.length) throw new Error('邀请码不存在，请检查');
    const group = gRes.data[0];

    const members = db.collection('members');
    const mine = await members.where({ groupId: group._id, openid: OPENID }).get();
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
