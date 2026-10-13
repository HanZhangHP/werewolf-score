// 云函数 login：静默登录，取 openid 并 upsert users
// 入参：{ nickName?, avatarUrl? }（首次可能为空，之后前端收集到再传）
// 注意：users 集合可能尚不存在（第一次使用），update 会抛错 → 用 add 创建（add 会自动建集合）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    // users 集合可能尚不存在 → 显式创建（本环境 add 不会自动建集合）
    try { await db.createCollection('users'); } catch (e) { /* 已存在，忽略 */ }
    const users = db.collection('users');
    const data = { updatedAt: db.serverDate() };
    if (event.nickName) data.nickName = event.nickName;
    if (event.avatarUrl) data.avatarUrl = event.avatarUrl;
    try {
      await users.doc(OPENID).update({ data });
    } catch (e) {
      // 文档不存在或集合不存在 → 用 add 创建（add 会自动建集合）
      await users.add({ data: Object.assign({ _id: OPENID, createdAt: db.serverDate() }, data) });
    }
    return { code: 0, data: { openid: OPENID } };
  } catch (e) {
    console.error('login 失败', e);
    return { code: 1, msg: '登录失败，请重试' };
  }
};
