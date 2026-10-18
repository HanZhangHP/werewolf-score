// 云函数 gameSubmit：提交/更新本局的信息（本人提交，或管理员代填）
// 入参：{ gameId, asOpenid?（管理员代填目标）, role, seat(1-N), mvpSeat(选填 1-N，0/不传=不投), svpSeat(选填 1-N),
//         poisonResult?, hunterResult?, shieldHits?, knightResult?, dreamKills?, dreamGods?, dreamGuards?, magicHits?,
//         firstBloodWitch?, wolfTubian?, mechLearn?, poisonBounce?, hitBigBrother? }
// 胜负由后端按 winnerCamp/hunziWin 推导（不再由玩家自报）。返回 { code: 0 }
//        以下为各身份专属字段（见各板子 rules.js）}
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
    const mvpSeat = parseInt(event.mvpSeat, 10) || 0;
    if (event.mvpSeat && (!mvpSeat || mvpSeat < 1 || mvpSeat > N)) throw new Error('MVP 投票座位号无效');
    const svpSeat = parseInt(event.svpSeat, 10) || 0;
    if (event.svpSeat && (!svpSeat || svpSeat < 1 || svpSeat > N)) throw new Error('SVP 投票座位号无效');

    // 胜负推导（不再由玩家自报）：admin 在创建时已指定获胜阵营 + 混子输赢
    // 狼身份 → 跟狼阵营；混子 → 跟 hunziWin；其余好人 → 跟好人阵营
    let win;
    if (event.role === '混子') win = !!game.hunziWin;
    else if (isWolfRole(event.role)) win = (game.winnerCamp === 'wolf');
    else win = (game.winnerCamp === 'good');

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
      win, // 后端按 winnerCamp/hunziWin 推导
      seat,
      mvpSeat,
      svpSeat,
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
