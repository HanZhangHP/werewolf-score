// 云函数 groupCreate：创建积分局
// 入参：{ name（局名）, memberName（创建者在局内的昵称）, avatarUrl? }
// 昵称在局内唯一；创建者自动成为成员；返回 { groupId, inviteCode }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// 集合不存在错误（第一次创建时）：-502005 / DATABASE_COLLECTION_NOT_EXIST
function isCollectionNotExist(e) {
  if (!e) return false;
  return e.errCode === -502005 ||
    /DATABASE_COLLECTION_NOT_EXIST/.test(String(e.message || e.errMsg || ''));
}

async function genInviteCode() {
  const groups = db.collection('groups');
  for (let i = 0; i < 10; i++) {
    let code = '';
    for (let j = 0; j < 6; j++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    let total = 0;
    try {
      const r = await groups.where({ inviteCode: code }).count();
      total = r.total;
    } catch (e) {
      // 集合尚不存在（第一次创建积分局）→ 视为无重复；其他错误继续抛
      if (!isCollectionNotExist(e)) throw e;
    }
    if (total === 0) return code;
  }
  throw new Error('邀请码生成失败，请重试');
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const name = (event.name || '').trim();
    const memberName = (event.memberName || '').trim();
    if (!name) throw new Error('请填写积分局名称');
    if (!memberName) throw new Error('请填写你在局内的昵称');

    // groups/members 集合可能尚不存在 → 显式创建（本环境 add 不会自动建集合）
    for (const c of ['groups', 'members']) {
      try { await db.createCollection(c); } catch (e) { /* 已存在，忽略 */ }
    }

    const inviteCode = await genInviteCode();
    const g = await db.collection('groups').add({
      data: { name, ownerOpenid: OPENID, inviteCode, createdAt: db.serverDate() },
    });
    await db.collection('members').add({
      data: {
        groupId: g._id, openid: OPENID, name: memberName,
        avatarUrl: event.avatarUrl || '', motto: '',
        totalScore: 0, gamesPlayed: 0, wins: 0, mvps: 0, svps: 0,
        isPublicDetail: true, joinedAt: db.serverDate(),
      },
    });
    return { code: 0, data: { groupId: g._id, inviteCode } };
  } catch (e) {
    console.error('groupCreate 失败', e);
    return { code: 1, msg: e.message || '创建失败，请重试' };
  }
};
