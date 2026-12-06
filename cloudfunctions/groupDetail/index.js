// 云函数 groupDetail：积分局 dashboard 数据
// 入参：{ groupId }
// 返回 { group, overall{总局数，好人胜率，狼人胜率}, members（按总分倒序，含排名与近5场）, myRank, recentGames, isOwner }
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureBoards, buildEffectivePlayers } = require('./scoring/rules');

// 集合可能尚不存在（新局还没建过 game）→ 查空集合会抛 DATABASE_COLLECTION_NOT_EXIST，视为查到空
async function safeGet(q) {
  try { return await q.get(); }
  catch (e) {
    const notExist = e && (e.errCode === -502005 ||
      /DATABASE_COLLECTION_NOT_EXIST/.test(String(e.message || e.errMsg || '')));
    if (notExist) return { data: [] };
    throw e;
  }
}

// 对局列表（分页）：按 date 倒序，DB 层排序+分页
async function fetchGameList(db, groupId, skip, limit) {
  const campOf = x => (x.adminData && x.adminData.winnerCamp) || x.winnerCamp;
  const boardsRes = await safeGet(db.collection('boards'));
  const boardNameMap = {};
  boardsRes.data.forEach(b => { boardNameMap[b.boardId] = b.name; });
  const res = await safeGet(db.collection('games')
    .where({ groupId }).orderBy('date', 'desc').skip(skip).limit(limit));
  return res.data.map(x => {
    const ps = x.players || [];
    return {
      gameId: x._id, name: x.name || '', date: x.date,
      boardName: (x.customBoard && x.customBoard.name) || boardNameMap[x.boardId] || x.boardId,
      status: x.status, winnerCamp: campOf(x),
      playerCount: x.playerCount || 12,
      joinedCount: ps.length,
      submittedCount: ps.filter(p => p.submitted).length,
      mvpText: (x.mvp || []).join('、'), svpText: (x.svp || []).join('、'),
    };
  });
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId } = event;
    if (!groupId) throw new Error('缺少 groupId');

    const me = await db.collection('members').where({ groupId, openid: OPENID }).get();
    if (!me.data.length) throw new Error('你不是该局成员');

    // 分页模式：只返回对局列表（"加载更多"用，不查成员/统计）
    if (event.gamesOnly) {
      const skip = parseInt(event.gamesSkip, 10) || 0;
      const limit = Math.min(parseInt(event.gamesLimit, 10) || 50, 100);
      const recentGames = await fetchGameList(db, groupId, skip, limit);
      return { code: 0, data: { recentGames } };
    }

    const g = await db.collection('groups').doc(groupId).get();
    const group = g.data;
    const adminOpenids = group.adminOpenids || [];

    const membersRes = await db.collection('members')
      .where({ groupId }).orderBy('totalScore', 'desc').get();
    const members = membersRes.data;

    // 近5场走势：取最近 30 场 applied game
    const gamesRes = await safeGet(db.collection('games')
      .where({ groupId, status: 'applied' })
      .orderBy('date', 'desc').limit(30));
    const formMap = {};
    members.forEach(m => { formMap[m.openid] = []; });
    for (const game of gamesRes.data) {
      // 新模型胜负由 admin 获胜阵营推导，玩家提交里没有 win → 需合并 adminData 后再取
      buildEffectivePlayers(game.players || [], game.adminData || {}).forEach(p => {
        if (formMap[p._openid] && formMap[p._openid].length < 5) {
          formMap[p._openid].push(p.win ? 'W' : 'L');
        }
      });
    }

    const membersOut = members.map((m, i) => ({
      name: m.name, avatarUrl: m.avatarUrl,
      totalScore: m.totalScore, gamesPlayed: m.gamesPlayed, wins: m.wins,
      winRate: m.gamesPlayed ? Math.round((m.wins / m.gamesPlayed) * 100) : 0,
      mvps: m.mvps, svps: m.svps,
      form: (formMap[m.openid] || []).reverse().join(''), // 左旧右新：最右边是最近一场
      isPublicDetail: !!m.isPublicDetail,
      isMe: m.openid === OPENID,
      isOwnerMember: m.openid === group.ownerOpenid,
      isAdminMember: m.openid === group.ownerOpenid || adminOpenids.includes(m.openid),
      targetOpenid: m.openid,
      rank: i + 1,
    }));

    // 整局 overall
    const allGames = await safeGet(db.collection('games')
      .where({ groupId, status: 'applied' }));
    const total = allGames.data.length;
    // winnerCamp 新模型在 adminData 里，老对局在顶层；统一取
    const campOf = x => (x.adminData && x.adminData.winnerCamp) || x.winnerCamp;
    const goodWins = allGames.data.filter(x => campOf(x) === 'good').length;
    const wolfWins = allGames.data.filter(x => campOf(x) === 'wolf').length;
    const overall = {
      totalGames: total,
      goodWinRate: total ? Math.round((goodWins / total) * 100) : 0,
      wolfWinRate: total ? Math.round((wolfWins / total) * 100) : 0,
    };

    // 全部对局（含进行中）：recentGames 改走"所有对局"（overall 统计仍只看已结算）
    const recentGames = await fetchGameList(db, groupId, 0, 50);

    const isOwner = group.ownerOpenid === OPENID;
    const isAdmin = isOwner || adminOpenids.includes(OPENID);
    const ownerMember = members.find(m => m.openid === group.ownerOpenid);
    // 管理员名单：房主默认在首位（兼容老数据 owner 不在 adminOpenids 里）
    const adminOidSet = new Set([group.ownerOpenid, ...adminOpenids]);
    const adminNames = [...adminOidSet]
      .map(oid => { const m = members.find(x => x.openid === oid); return m ? m.name : ''; })
      .filter(Boolean);

    return {
      code: 0,
      data: {
        group: { groupId, name: group.name },
        overall, members: membersOut,
        myRank: membersOut.findIndex(m => m.isMe) + 1,
        recentGames,
        nextGameSeq: (group.gameSeq || 0) + 1, // 创建弹窗默认对局名用
        isOwner,
        isAdmin, // 房主或管理员：可见"记一场"
        ownerName: ownerMember ? ownerMember.name : '',
        adminNames, // 管理员昵称列表（不含房主）
        memberCount: members.length,
      },
    };
  } catch (e) {
    console.error('groupDetail 失败', e);
    return { code: 1, msg: e.message || '加载失败，请重试' };
  }
};
