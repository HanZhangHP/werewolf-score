// 云函数 gameJoin：加入一局 game（人数上限 = 该局总人数）
// 入参：{ gameId, memberName? }。
// 非 group 成员时传 memberName，一步完成「加入积分局 + 加入本局」
// （昵称必填、局内唯一，逻辑同 groupJoin）；已是成员时 memberName 忽略。
// 返回 ok
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    if (game.status !== 'open') throw new Error('该局已锁定，无法加入');

    const players = game.players || [];
    if (players.some(p => p._openid === OPENID)) return { code: 0, data: {} }; // 幂等
    const N = game.playerCount || 12;
    if (players.length >= N) throw new Error(`人数已满（${N} 人）`);

    // 非积分局成员：用传来的昵称先加入积分局（再加入本局）
    let memberName;
    const me = await db.collection('members')
      .where({ groupId: game.groupId, openid: OPENID }).get();
    if (!me.data.length) {
      memberName = (event.memberName || '').trim();
      if (!memberName) throw new Error('请填写你在局内的昵称');
      const dup = await db.collection('members')
        .where({ groupId: game.groupId, name: memberName }).get();
      if (dup.data.length) throw new Error('该昵称已被占用，请换一个');
      // members 集合可能尚不存在 → 显式创建（本环境 add 不会自动建集合）
      try { await db.createCollection('members'); } catch (e) { /* 已存在，忽略 */ }
      await db.collection('members').add({
        data: {
          groupId: game.groupId, openid: OPENID, name: memberName,
          avatarUrl: '', motto: '',
          totalScore: 0, gamesPlayed: 0, wins: 0, mvps: 0, svps: 0,
          isPublicDetail: true, joinedAt: db.serverDate(),
        },
      });
    } else {
      memberName = me.data[0].name;
    }

    players.push({
      _openid: OPENID, name: memberName,
      role: '', win: false, mvpVote: '', svpVote: '',
      poisonResult: '', hunterResult: '', shieldHits: 0,
      firstBloodWitch: false, wolfTubian: false,
      mechLearn: '', poisonBounce: false, hitBigBrother: false,
      submitted: false, updated: db.serverDate(),
    });
    await db.collection('games').doc(gameId).update({ data: { players } });
    return { code: 0, data: {} };
  } catch (e) {
    console.error('gameJoin 失败', e);
    return { code: 1, msg: e.message || '加入失败，请重试' };
  }
};
