// 云函数 gameDetail：一局 game 的详情
// 入参：{ gameId, asOpenid? }（asOpenid 仅管理员代填时传入）
// 返回 { game, board, players（投票匿名：别人的 mvpSeat/svpSeat 隐藏，只显示是否已投；自己的完整返回）, myEntry, asEntry（管理员代填目标，完整返回）, unjoinedMembers（admin 可见）, isAdmin }
// MVP/SVP 投票在 apply 前对所有人保密（管理员代填目标除外）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureBoards, buildCustomBoard, voteCounts } = require('./scoring/rules');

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
    // 非局成员（比如点了分享链接但还没加入积分局）：不抛错，返回引导信息
    if (!me.data.length) {
      let gName = '';
      try {
        const g = await db.collection('groups').doc(game.groupId).get();
        gName = g.data.name || '';
      } catch (e) { /* 忽略 */ }
      return { code: 0, notMember: true, groupId: game.groupId, groupName: gName, status: game.status };
    }

    // 全体局成员：admin 代填未加入名单从这里派生
    const allM = await db.collection('members').where({ groupId: game.groupId }).get();
    const inGameSet = new Set((game.players || []).map(p => p._openid));
    const avatarMap = {};
    (allM.data || []).forEach(m => { avatarMap[m.openid] = m.avatarUrl || ''; });

    await ensureBoards(db);
    // 自定义板子：按 game.customBoard 动态拼装；正式板子走 boards 集合
    const board = game.boardId === 'custom'
      ? buildCustomBoard(game.customBoard)
      : (await db.collection('boards').where({ boardId: game.boardId }).get()).data[0]
        || { boardId: game.boardId, name: game.boardId, roles: [], generalRules: '', specialRules: '' };

    const players = (game.players || []).map(p => {
      const isMe = p._openid === OPENID;
      const pub = { ...p, avatar: avatarMap[p._openid] || '' };
      if (!isMe) {
        // 匿名：隐藏别人的投票对象，只保留是否已投
        pub.mvpVoted = !!p.mvpSeat;
        pub.svpVoted = !!p.svpSeat;
        delete pub.mvpSeat;
        delete pub.svpSeat;
      }
      return pub;
    });
    const myEntry = (game.players || []).find(p => p._openid === OPENID) || null;
    const isAdmin = game.createdBy === OPENID;
    // 能管理本局：创建者，或群房主/管理员（代填、结算）
    let canManage = isAdmin;
    try {
      const grpRes = await db.collection('groups').doc(game.groupId).get();
      const grp = (grpRes && grpRes.data) || {};
      if (grp.ownerOpenid === OPENID || (grp.adminOpenids || []).includes(OPENID)) canManage = true;
    } catch (e) { /* 忽略 */ }
    // 管理员代填：返回目标成员的完整记录（含其 MVP/SVP 投票对象，用于回填表单）
    // 目标未加入本局时返回占位（name 取自 members 表），代填提交时自动建档
    let asEntry = null;
    if (event.asOpenid && canManage) {
      asEntry = (game.players || []).find(p => p._openid === event.asOpenid) || null;
      if (!asEntry) {
        const mRes = await db.collection('members')
          .where({ groupId: game.groupId, openid: event.asOpenid }).get();
        if (mRes.data.length) {
          asEntry = { _openid: event.asOpenid, name: mRes.data[0].name, submitted: false };
        }
      }
    }
    // 未加入本局的成员名单（代填用）
    let unjoinedMembers = [];
    if (canManage && game.status === 'open') {
      unjoinedMembers = allM.data
        .filter(m => !inGameSet.has(m.openid))
        .map(m => ({ openid: m.openid, name: m.name }));
    }

    // 结算后才返回投票分布（匿名：只有每人得票数，不含谁投了谁）；结算前保密
    const applied = game.status === 'applied';
    return {
      code: 0,
      data: {
        game: {
          gameId, groupId: game.groupId, boardId: game.boardId,
          name: game.name || '', playerCount: game.playerCount || 12,
          date: game.date, status: game.status,
          adminData: game.adminData || { roles: {} },
          mvp: game.mvp || [], svp: game.svp || [],
          scoreDetails: applied ? (game.scoreDetails || []) : [],
          mvpVotes: applied ? voteCounts(game.players || [], 'mvpSeat') : [],
          svpVotes: applied ? voteCounts(game.players || [], 'svpSeat') : [],
        },
        board: {
          boardId: board.boardId, name: board.name, roles: board.roles || [],
          generalRules: board.generalRules || '', specialRules: board.specialRules || '',
        },
        players, myEntry, asEntry, unjoinedMembers,
        isAdmin: game.createdBy === OPENID,
        canManage, // 创建者或群房主/管理员：可代填、可结算
      },
    };
  } catch (e) {
    console.error('gameDetail 失败', e);
    return { code: 1, msg: e.message || '加载失败，请重试' };
  }
};
