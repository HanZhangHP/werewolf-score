// 云函数 gameApplyConfirm：确认结算（落库）
// 入参：{ gameId }。仅 game admin。
// 校验 admin 对局数据 → 合并玩家提交与 admin 数据 → 重新跑 validation →
// 计算 MVP/SVP → 按规则引擎算每人分数 →
// 写 games（status=applied，存 mvp/svp/明细）→ 批量更新 members（totalScore/gamesPlayed/wins/mvps/svps/badges）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const { validateGame, validateAdminData, buildEffectivePlayers, calcMvpSvp, scoreGame, ensureBoards, buildCustomBoard, validateBadgeSeat } = require('./scoring/rules');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    // 能管理本局：创建者，或群房主/管理员
    {
      const grpRes = await db.collection('groups').doc(game.groupId).get().catch(() => null);
      const grp = (grpRes && grpRes.data) || {};
      const ok = game.createdBy === OPENID || grp.ownerOpenid === OPENID || (grp.adminOpenids || []).includes(OPENID);
      if (!ok) throw new Error('只有该局创建者、房主或管理员可以操作');
    }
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

    // 悍跳拿警徽：选了座位，该座位必须是狼（此时全员已提交，身份已知）
    const badgeErr = validateBadgeSeat(players, adminData.badgeSeat);
    if (badgeErr) throw new Error(badgeErr);

    const { mvp, svp } = calcMvpSvp(players);
    const results = scoreGame(players, mvp, svp);

    // 悍跳拿警徽（只记数，不计分）：admin 选的座位号 → 该座位玩家的 openid
    const badgeSeat = adminData.badgeSeat || 0;
    const badgeOpenid = badgeSeat
      ? (((players.find(p => p.seat === badgeSeat)) || {})._openid || '')
      : '';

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
      const isBadge = !!badgeOpenid && badgeOpenid === r._openid;
      await db.collection('members').where({ groupId: game.groupId, openid: r._openid }).update({
        data: {
          totalScore: _.inc(r.total),
          gamesPlayed: _.inc(1),
          wins: _.inc(r.win ? 1 : 0),
          mvps: _.inc(isMvp ? 1 : 0),
          svps: _.inc(isSvp ? 1 : 0),
          badges: _.inc(isBadge ? 1 : 0),
        },
      });
    }
    return { code: 0, data: { mvp, svp, count: results.length } };
  } catch (e) {
    console.error('gameApplyConfirm 失败', e);
    return { code: 1, msg: e.message || '结算失败，请重试' };
  }
};
