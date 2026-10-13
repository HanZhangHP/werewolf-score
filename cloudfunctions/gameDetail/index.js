// 云函数 gameDetail：一局 game 的详情
// 入参：{ gameId, asOpenid? }（asOpenid 仅管理员代填时传入）
// 返回 { game, board, players（投票匿名：别人的 mvpVote/svpVote 隐藏，只显示是否已投；自己的完整返回）, myEntry, asEntry（管理员代填目标，完整返回）, isAdmin }
// MVP/SVP 投票在 apply 前对所有人保密（管理员代填目标除外）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureBoards } = require('./scoring/rules');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');

    const me = await db.collection('members')
      .where({ groupId: game.groupId, openid: OPENID }).get();
    if (!me.data.length) throw new Error('你不是该局成员');

    await ensureBoards(db);
    const bRes = await db.collection('boards').where({ boardId: game.boardId }).get();
    const board = bRes.data[0] || { boardId: game.boardId, name: game.boardId, roles: [], generalRules: '', specialRules: '' };

    const players = (game.players || []).map(p => {
      const isMe = p._openid === OPENID;
      const pub = { ...p };
      if (!isMe) {
        // 匿名：隐藏别人的投票对象，只保留是否已投
        pub.mvpVoted = !!p.mvpVote;
        pub.svpVoted = !!p.svpVote;
        delete pub.mvpVote;
        delete pub.svpVote;
      }
      return pub;
    });
    const myEntry = (game.players || []).find(p => p._openid === OPENID) || null;
    const isAdmin = game.createdBy === OPENID;
    // 管理员代填：返回目标成员的完整记录（含其 MVP/SVP 投票对象，用于回填表单）
    let asEntry = null;
    if (event.asOpenid && isAdmin) {
      asEntry = (game.players || []).find(p => p._openid === event.asOpenid) || null;
    }

    return {
      code: 0,
      data: {
        game: {
          gameId, groupId: game.groupId, boardId: game.boardId,
          date: game.date, status: game.status, winnerCamp: game.winnerCamp,
          mvp: game.mvp || [], svp: game.svp || [],
          scoreDetails: game.status === 'applied' ? (game.scoreDetails || []) : [],
        },
        board: {
          boardId: board.boardId, name: board.name, roles: board.roles || [],
          generalRules: board.generalRules || '', specialRules: board.specialRules || '',
        },
        players, myEntry, asEntry,
        isAdmin: game.createdBy === OPENID,
      },
    };
  } catch (e) {
    console.error('gameDetail 失败', e);
    return { code: 1, msg: e.message || '加载失败，请重试' };
  }
};
