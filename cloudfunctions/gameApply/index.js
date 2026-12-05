// 云函数 gameApply：apply 前预览（只验证+计算，不落库）
// 入参：{ gameId }。仅 game admin。
// 先校验 admin 对局数据完整性，再合并玩家提交（身份/座位/投票）与 admin 数据，
// 跑 validation（人数、全员提交、阵营一致性等），不通过则 throw 中文 error；
// 通过后计算 MVP/SVP 并返回，供前端展示确认界面。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { validateGame, validateAdminData, buildEffectivePlayers, calcMvpSvp, ensureBoards, buildCustomBoard, validateBadgeSeat } = require('./scoring/rules');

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
    if (game.status !== 'open') throw new Error('该局已结算');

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

    const { mvp, svp, mvpCount, svpCount, mvpSeats, svpSeats } = calcMvpSvp(players);
    const seatName = s => {
      const p = players.find(x => x.seat === s);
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
