// 云函数 memberDetail：个人数据页
// 入参：{ groupId, targetOpenid }
// 对方 isPublicDetail=false 且不是本人 → 返回 { hidden: true }
// 数据只针对当前积分局。投票正确率 = Σ投对 / Σ应投（好人对局，狼填0）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, targetOpenid } = event;
    if (!groupId || !targetOpenid) throw new Error('缺少参数');

    const me = await db.collection('members').where({ groupId, _openid: OPENID }).get();
    if (!me.data.length) throw new Error('你不是该局成员');

    const tRes = await db.collection('members').where({ groupId, _openid: targetOpenid }).get();
    if (!tRes.data.length) throw new Error('成员不存在');
    const target = tRes.data[0];
    const isMe = targetOpenid === OPENID;
    if (!target.isPublicDetail && !isMe) {
      return { code: 0, data: { hidden: true, name: target.name } };
    }

    const gamesRes = await db.collection('games')
      .where({ groupId, status: 'applied' })
      .orderBy('date', 'desc').limit(200).get();

    const roleStats = {}; // role -> {games, wins}
    let poisonHit = 0, poisonTotal = 0;
    let voteHitSum = 0, voteTotalSum = 0;
    let shieldTotal = 0, hunterHits = 0;

    for (const g of gamesRes.data) {
      const p = (g.players || []).find(x => x._openid === targetOpenid);
      if (!p) continue;
      const rs = roleStats[p.role] || (roleStats[p.role] = { games: 0, wins: 0 });
      rs.games += 1;
      if (p.win) rs.wins += 1;
      if (p.role === '女巫') {
        if (p.poisonResult === 'hitWolf') { poisonHit += 1; poisonTotal += 1; }
        else if (p.poisonResult === 'hitGod' || p.poisonResult === 'blind') poisonTotal += 1;
      }
      voteHitSum += p.voteHit || 0;
      voteTotalSum += p.voteTotal || 0;
      if (p.role === '守卫') shieldTotal += Math.max(0, parseInt(p.shieldHits || 0, 10) || 0);
      if (p.role === '猎人' && p.hunterResult === 'hitWolf') hunterHits += 1;
    }

    const roleList = Object.keys(roleStats).map(role => ({
      role, games: roleStats[role].games, wins: roleStats[role].wins,
      rate: roleStats[role].games ? Math.round((roleStats[role].wins / roleStats[role].games) * 100) : 0,
    })).sort((a, b) => b.games - a.games);

    return {
      code: 0,
      data: {
        hidden: false, isMe,
        name: target.name, avatarUrl: target.avatarUrl,
        isPublicDetail: !!target.isPublicDetail,
        totalScore: target.totalScore, gamesPlayed: target.gamesPlayed,
        mvps: target.mvps, svps: target.svps,
        roleList,
        poison: { hit: poisonHit, total: poisonTotal },
        voteRate: { hit: voteHitSum, total: voteTotalSum },
        shieldTotal, hunterHits,
      },
    };
  } catch (e) {
    console.error('memberDetail 失败', e);
    return { code: 1, msg: e.message || '加载失败，请重试' };
  }
};
