// 云函数 boards：板子列表（game 创建时选择）
// 返回 [{ boardId, name }]
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureBoards, BOARDS } = require('./scoring/rules');

exports.main = async () => {
  try {
    await ensureBoards(db);
    const res = await db.collection('boards').get();
    const list = res.data.length
      ? res.data.map(b => ({ boardId: b.boardId, name: b.name, roles: b.roles || [] }))
      : Object.values(BOARDS).map(b => ({ boardId: b.boardId, name: b.name, roles: b.roles || [] }));
    return { code: 0, data: { list } };
  } catch (e) {
    console.error('boards 失败', e);
    return { code: 1, msg: '加载失败，请重试' };
  }
};
