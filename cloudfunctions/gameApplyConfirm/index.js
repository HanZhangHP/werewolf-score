// 云函数 gameApplyConfirm：确认结算（落库）
// 入参：{ gameId }。仅 game admin。
// 校验 admin 对局数据 → 合并玩家提交与 admin 数据 → 重新跑 validation →
// 计算 MVP/SVP → 按规则引擎算每人分数 →
// 写 games（status=applied，存 mvp/svp/明细）→ 批量更新 members（totalScore/gamesPlayed/wins/mvps/svps）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const { validateGame, validateAdminData, buildEffectivePlayers, calcMvpSvp, scoreGame, ensureBoards, buildCustomBoard } = require('./scoring/rules');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    if (game.createdBy !== OPENID) throw new Error('只有该局 admin 可以操作');
    if (game.status !== 'open') throw new Error('该局已结算，请勿重复提交');

    await ensureBoards(db);
    const boardRoles = game.boardId === 'custom'
      ? buildCustomBoard(game.customBoard).roles
      : (((await db.collection('boards').where({ boardId: game.boardId }).get()).data[0] || {}).roles || []);

    const adminData = game.adminData || {};
    const adminErrors = validateAdminData(adminData, boardRoles);
    if (adminErrors.length) throw new Error('对局数据未填完：' + adminErrors.join('；'));

    const players = buildEffectivePlayers(game.players || [], adminData);
    const errors = validateGame(players, adminData, game.playerCount || 12);
    if (errors.length) throw new Error(errors.join('；'));

    const { mvp, svp } = calcMvpSvp(players);
    const results = scoreGame(players, mvp, svp);

    await db.collection('games').doc(gameId).update({
      data: {
        status: 'applied', appliedAt: db.serverDate(),
        mvp, svp, scoreDetails: results,
      },
    });

    // 更新成员总分（原子 inc）
    for (const r of results) {
      const isMvp = mvp.includes(r.name);
      const isSvp = svp.includes(r.name);
      await db.collection('members').where({ groupId: game.groupId, openid: r._openid }).update({
        data: {
          totalScore: _.inc(r.total),
          gamesPlayed: _.inc(1),
          wins: _.inc(r.win ? 1 : 0),
          mvps: _.inc(isMvp ? 1 : 0),
          svps: _.inc(isSvp ? 1 : 0),
        },
      });
    }
    return { code: 0, data: { mvp, svp, count: results.length } };
  } catch (e) {
    console.error('gameApplyConfirm 失败', e);
    return { code: 1, msg: e.message || '结算失败，请重试' };
  }
};
