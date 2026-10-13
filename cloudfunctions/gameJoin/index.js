// 云函数 gameJoin：加入一局 game（人数上限 = 该局总人数）
// 入参：{ gameId }。必须是 group 成员。返回 ok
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

    const me = await db.collection('members')
      .where({ groupId: game.groupId, openid: OPENID }).get();
    if (!me.data.length) throw new Error('请先加入该积分局');
    const member = me.data[0];

    const players = game.players || [];
    if (players.some(p => p._openid === OPENID)) return { code: 0, data: {} }; // 幂等
    const N = game.playerCount || 12;
    if (players.length >= N) throw new Error(`人数已满（${N} 人）`);

    players.push({
      _openid: OPENID, name: member.name,
      role: '', win: false, mvpVote: '', svpVote: '',
      voteHit: 0, voteTotal: 0,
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
