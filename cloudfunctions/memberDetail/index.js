// 云函数 memberDetail：个人数据页
// 入参：{ groupId, targetOpenid }
// 对方 isPublicDetail=false 且不是本人 → 返回 { hidden: true }
// 数据只针对当前积分局。
// 返回：{ hidden, isMe, name, avatarUrl, isPublicDetail,
//         totalScore, gamesPlayed, mvps, svps, badges（悍跳拿警徽次数）,
//         roles: [{ role, games, wins, rate, detail: [{label, value}] }] }
// roles 只包含该成员实际玩过的身份，按局数倒序；detail 为该身份专属数据。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { buildEffectivePlayers } = require('./scoring/rules');

// 集合可能尚不存在 → 视为查到空
async function safeGet(q) {
  try { return await q.get(); }
  catch (e) {
    const notExist = e && (e.errCode === -502005 ||
      /DATABASE_COLLECTION_NOT_EXIST/.test(String(e.message || e.errMsg || '')));
    if (notExist) return { data: [] };
    throw e;
  }
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { groupId, targetOpenid } = event;
    if (!groupId || !targetOpenid) throw new Error('缺少参数');

    // 两次成员查询并行，省一次往返
    const [me, tRes] = await Promise.all([
      db.collection('members').where({ groupId, openid: OPENID }).get(),
      db.collection('members').where({ groupId, openid: targetOpenid }).get(),
    ]);
    if (!me.data.length) throw new Error('你不是该局成员');

    if (!tRes.data.length) throw new Error('成员不存在');
    const target = tRes.data[0];
    const isMe = targetOpenid === OPENID;
    if (!target.isPublicDetail && !isMe) {
      return { code: 0, data: { hidden: true, name: target.name } };
    }

    // 只取聚合需要的字段：date（排序用）+ players + adminData；裁掉 scoreDetails 等大字段，省传输
    const gamesRes = await safeGet(db.collection('games')
      .where({ groupId, status: 'applied' })
      .orderBy('date', 'desc').limit(200)
      .field({ date: true, players: true, adminData: true }));

    // 按身份聚合
    const MECH_KEYS = ['平民', '双刀狼', '通灵师', '女巫', '猎人', '守卫'];
    const agg = {}; // role -> {games, wins, ...}
    const newAgg = () => ({
      games: 0, wins: 0,
      poisonHit: 0, firstBlooded: 0,   // 女巫：毒杀狼人、被首刀
      shots: 0, hunterHit: 0,          // 猎人：开枪、枪杀狼（算带对率）
      knightDuels: 0, knightHit: 0,    // 骑士：决斗、命中狼人（算命中率）
      dreamKills: 0, dreamGods: 0, dreamGuards: 0,    // 摄梦人：摄杀狼数、摄杀神职数、守中次数
      magicHits: 0,    // 魔术师：换中次数
      shieldHits: 0,                   // 守卫：守中总计
      wolfFirstBlood: 0, tubian: 0, hitBrother: 0,  // 小狼
      mech: null, bounce: 0,           // 机械狼：学到各身份次数、弹毒
    });

    for (const g of gamesRes.data) {
      // 玩家提交（身份/座位）+ admin 对局数据（角色计分/狼队开关/胜负）合并后再聚合
      const players = buildEffectivePlayers(g.players || [], g.adminData || {});
      const p = players.find(x => x._openid === targetOpenid);
      if (!p || !p.role) continue;
      const a = agg[p.role] || (agg[p.role] = newAgg());
      a.games += 1;
      if (p.win) a.wins += 1;

      if (p.role === '女巫') {
        if (p.poisonResult === 'hitWolf') a.poisonHit += 1;
        // 被首刀：本局有狼首刀女巫
        if (players.some(x => x.firstBloodWitch)) a.firstBlooded += 1;
      }
      if (p.role === '猎人') {
        if (p.hunterResult === 'hitWolf') { a.hunterHit += 1; a.shots += 1; }
        else if (p.hunterResult === 'hitGod' || p.hunterResult === 'blind') a.shots += 1;
      }
      if (p.role === '守卫') a.shieldHits += Math.max(0, parseInt(p.shieldHits || 0, 10) || 0);
      if (p.role === '骑士' && p.knightResult) {
        a.knightDuels += 1;
        if (p.knightResult === 'hitWolf') a.knightHit += 1;
      }
      if (p.role === '摄梦人') {
        a.dreamKills += Math.max(0, parseInt(p.dreamKills || 0, 10) || 0);
        a.dreamGods += Math.max(0, parseInt(p.dreamGods || 0, 10) || 0);
        a.dreamGuards += Math.max(0, parseInt(p.dreamGuards || 0, 10) || 0);
      }
      if (p.role === '魔术师') a.magicHits += Math.max(0, parseInt(p.magicHits || 0, 10) || 0);
      if (p.role === '小狼') {
        if (p.firstBloodWitch) a.wolfFirstBlood += 1;
        if (p.wolfTubian) a.tubian += 1;
        if (p.hitBigBrother) a.hitBrother += 1;
      }
      if (p.role === '机械狼') {
        if (!a.mech) a.mech = { '平民': 0, '双刀狼': 0, '通灵师': 0, '女巫': 0, '猎人': 0, '守卫': 0 };
        if (MECH_KEYS.includes(p.mechLearn)) a.mech[p.mechLearn] += 1;
        if (p.poisonBounce) a.bounce += 1;
      }
    }

    // 身份专属数据行
    function detailFor(role, a) {
      const d = [];
      const times = n => n + ' 次';
      if (role === '女巫') {
        d.push({ label: '毒杀狼人', value: times(a.poisonHit) });
        d.push({ label: '被首刀', value: times(a.firstBlooded) });
      } else if (role === '猎人') {
        d.push({ label: '带对率', value: pct(a.hunterHit, a.shots) });
      } else if (role === '守卫') {
        d.push({ label: '守中总计', value: times(a.shieldHits) });
      } else if (role === '骑士') {
        d.push({ label: '决斗命中率', value: pct(a.knightHit, a.knightDuels) });
      } else if (role === '摄梦人') {
        d.push({ label: '摄杀狼总计', value: times(a.dreamKills) });
        d.push({ label: '摄杀神总计', value: times(a.dreamGods) });
        d.push({ label: '守中总计', value: times(a.dreamGuards) });
      } else if (role === '魔术师') {
        d.push({ label: '换中总计', value: times(a.magicHits) });
      } else if (role === '小狼') {
        d.push({ label: '首刀女巫', value: times(a.wolfFirstBlood) });
        d.push({ label: '误刀大哥', value: times(a.hitBrother) });
        d.push({ label: '刀刀走神/刀刀走民', value: times(a.tubian) });
      } else if (role === '机械狼') {
        const m = a.mech || {};
        for (const k of MECH_KEYS) d.push({ label: '机械' + k, value: times(m[k] || 0) });
        d.push({ label: '弹毒', value: times(a.bounce) });
      }
      return d;
    }

    const roles = Object.keys(agg).map(role => {
      const a = agg[role];
      return {
        role, games: a.games, wins: a.wins,
        rate: a.games ? Math.round((a.wins / a.games) * 100) : 0,
        detail: detailFor(role, a),
      };
    }).sort((x, y) => y.games - x.games);

    return {
      code: 0,
      data: {
        hidden: false, isMe,
        name: target.name, avatarUrl: target.avatarUrl, motto: target.motto || '',
        isPublicDetail: !!target.isPublicDetail,
        totalScore: target.totalScore, gamesPlayed: target.gamesPlayed,
        mvps: target.mvps, svps: target.svps, badges: target.badges || 0,
        roles,
      },
    };
  } catch (e) {
    console.error('memberDetail 失败', e);
    return { code: 1, msg: e.message || '加载失败，请重试' };
  }
};
