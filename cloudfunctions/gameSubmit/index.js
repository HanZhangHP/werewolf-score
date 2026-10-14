// 云函数 gameSubmit：提交/更新本局的信息（本人提交，或管理员代填）
// 入参：{ gameId, asOpenid?（管理员代填目标）, role, win, seat(1-N), mvpSeat(必填 1-N), svpSeat(选填 1-N), voteHit, voteTotal,
//         poisonResult, hunterResult, shieldHits, firstBloodWitch, wolfTubian,
//         mechLearn, poisonBounce, hitBigBrother }
// N = 该局总人数（admin 创建时指定，12/13/14/15）。status=open 时可反复修改。返回 ok
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureBoards, isWolfRole, isGoodRole, MULTI_ROLES, buildCustomBoard } = require('./scoring/rules');

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    if (game.status !== 'open') throw new Error('该局已锁定，无法修改');

    await ensureBoards(db);
    // 自定义板子不在 boards 集合里，按 game.customBoard 动态拼
    let roles;
    if (game.boardId === 'custom') {
      roles = buildCustomBoard(game.customBoard).roles;
    } else {
      const bRes = await db.collection('boards').where({ boardId: game.boardId }).get();
      roles = (bRes.data[0] && bRes.data[0].roles) || [];
    }
    if (!event.role || !roles.includes(event.role)) throw new Error('请选择身份');
    const N = game.playerCount || 12;
    const seat = parseInt(event.seat, 10);
    if (!seat || seat < 1 || seat > N) throw new Error('请选择座位号');
    const mvpSeat = parseInt(event.mvpSeat, 10);
    if (!mvpSeat || mvpSeat < 1 || mvpSeat > N) throw new Error('MVP 投票必填');
    const svpSeat = parseInt(event.svpSeat, 10) || 0;
    if (event.svpSeat && (!svpSeat || svpSeat < 1 || svpSeat > N)) throw new Error('SVP 投票座位号无效');

    // 阵营输赢 vs admin 开局指定的获胜阵营（混子不校验）
    if (game.winnerCamp === 'good' || game.winnerCamp === 'wolf') {
      const win = !!event.win;
      if (isWolfRole(event.role) && win !== (game.winnerCamp === 'wolf'))
        throw new Error('身份为狼，输赢与获胜阵营矛盾');
      if (isGoodRole(event.role) && win !== (game.winnerCamp === 'good'))
        throw new Error('身份为好人，输赢与获胜阵营矛盾');
    }
    // 投票数：只有好人身份需要填；狼/混子强制为 0（防先选好人填数再切身份带入旧值）
    let voteHit = Math.max(0, parseInt(event.voteHit || 0, 10) || 0);
    let voteTotal = Math.max(0, parseInt(event.voteTotal || 0, 10) || 0);
    if (!isGoodRole(event.role)) { voteHit = 0; voteTotal = 0; }
    if (voteHit > voteTotal) throw new Error('投对票数不能超过应投票数');

    const players = game.players || [];
    // 代填：仅管理员可为他人提交；目标未加入本局时自动建档
    let targetOpenid = OPENID;
    if (event.asOpenid && event.asOpenid !== OPENID) {
      if (game.createdBy !== OPENID) throw new Error('只有管理员可以代填');
      targetOpenid = event.asOpenid;
    }
    let idx = players.findIndex(p => p._openid === targetOpenid);
    if (idx < 0) {
      if (targetOpenid === OPENID) throw new Error('你尚未加入本局');
      if (players.length >= N) throw new Error(`本局已满 ${N} 人`);
      const mRes = await db.collection('members')
        .where({ groupId: game.groupId, openid: targetOpenid }).get();
      if (!mRes.data.length) throw new Error('该成员不在积分局中');
      players.push({ _openid: targetOpenid, name: mRes.data[0].name, submitted: false });
      idx = players.length - 1;
    }

    // 座位号冲突：已被本局其他人占用
    const taker = players.find((q, qi) => qi !== idx && q.seat === seat);
    if (taker) throw new Error(`座位号 ${seat} 已被 ${taker.name} 占用`);

    // 唯一身份冲突：平民/小狼除外，其他身份每局只能有一人
    if (!MULTI_ROLES.includes(event.role)) {
      const dup = players.find((q, qi) => qi !== idx && q.role === event.role);
      if (dup) throw new Error(`${event.role}已由 ${dup.name} 选择`);
    }

    // SVP 只能投给失败方：目标已提交时当场校验（目标尚未提交时，结算时校验）
    if (svpSeat) {
      const svpTarget = players.find(q => q.seat === svpSeat);
      if (svpTarget && svpTarget.win) throw new Error(`SVP 只能投给失败方（${svpSeat}号 ${svpTarget.name} 获胜）`);
    }

    players[idx] = {
      ...players[idx],
      role: event.role,
      win: !!event.win,
      seat,
      mvpSeat,
      svpSeat,
      voteHit,
      voteTotal,
      poisonResult: event.poisonResult || '',
      hunterResult: event.hunterResult || '',
      shieldHits: Math.max(0, parseInt(event.shieldHits || 0, 10) || 0),
      firstBloodWitch: !!event.firstBloodWitch,
      wolfTubian: !!event.wolfTubian,
      mechLearn: event.mechLearn || '',
      poisonBounce: !!event.poisonBounce,
      hitBigBrother: !!event.hitBigBrother,
      submitted: true,
      updated: db.serverDate(),
    };
    await db.collection('games').doc(gameId).update({ data: { players } });
    return { code: 0, data: {} };
  } catch (e) {
    console.error('gameSubmit 失败', e);
    return { code: 1, msg: e.message || '提交失败，请重试' };
  }
};
