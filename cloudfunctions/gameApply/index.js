// 云函数 gameApply：apply 前预览（只验证+计算，不落库）
// 入参：{ gameId }。仅 game admin。
// 先跑 validation（人数、全员提交、阵营一致性等），不通过则 throw 中文 error；
// 通过后计算 MVP/SVP 并返回，供前端展示确认界面。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { validateGame, calcMvpSvp } = require('./scoring/rules');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    if (game.createdBy !== OPENID) throw new Error('只有该局 admin 可以操作');
    if (game.status !== 'open') throw new Error('该局已结算');

    const errors = validateGame(game.players || [], game.winnerCamp, game.playerCount || 12);
    if (errors.length) throw new Error(errors.join('；'));

    const { mvp, svp, mvpCount, svpCount, mvpSeats, svpSeats } = calcMvpSvp(game.players);
    const seatName = s => {
      const p = (game.players || []).find(x => x.seat === s);
      return p ? `${s}号 ${p.name}` : `${s}号`;
    };
    return { code: 0, data: {
      mvp, svp, mvpCount, svpCount,
      mvpText: mvpSeats.map(seatName), svpText: svpSeats.map(seatName),
    } };
  } catch (e) {
    console.error('gameApply 失败', e);
    return { code: 1, msg: e.message || '操作失败，请重试' };
  }
};
