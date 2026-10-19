// gameMoveSeat：换座（只改座位号，不碰身份/MVP/SVP 等数据，防剧透）
// 入参：{ gameId, asOpenid（目标，未传=自己）, seat(1-N) }
// 权限：管理员可为他人换座；普通玩家只能为自己换座
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  try {
    const { OPENID } = cloud.getWXContext();
    const { gameId, seat } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const N = 0; // 下面从 game.playerCount 取
    const s = parseInt(seat, 10);
    if (!s || s < 1) throw new Error('座位号无效');

    const gRes = await db.collection('games').doc(gameId).get().catch(() => null);
    const game = gRes && gRes.data;
    if (!game) throw new Error('对局不存在');
    if (game.status !== 'open') throw new Error('对局已结算，不能换座');
    const pc = game.playerCount || 12;
    if (s < 1 || s > pc) throw new Error('座位号超出范围');

    // 权限：管理员可为他人换；普通人只能换自己的
    const grpRes = await db.collection('groups').doc(game.groupId).get().catch(() => null);
    const grp = (grpRes && grpRes.data) || {};
    const isAdmin = game.createdBy === OPENID || grp.ownerOpenid === OPENID || (grp.adminOpenids || []).includes(OPENID);
    let targetOpenid = OPENID;
    if (event.asOpenid && event.asOpenid !== OPENID) {
      if (!isAdmin) throw new Error('只有管理员可以为他人换座');
      targetOpenid = event.asOpenid;
    }

    const players = game.players || [];
    const idx = players.findIndex(p => p._openid === targetOpenid);
    if (idx < 0) throw new Error('目标未加入本局');
    if (players[idx].seat === s) throw new Error('已经在这个座位了');
    // 座位唯一性
    const taker = players.find((q, qi) => qi !== idx && q.seat === s);
    if (taker) throw new Error(`座位号 ${s} 已被 ${taker.name} 占用`);

    players[idx].seat = s;
    await db.collection('games').doc(gameId).update({ data: { players } });
    return { code: 0, data: {} };
  } catch (e) {
    console.error('gameMoveSeat 失败', e);
    return { code: 1, msg: e.message || '换座失败' };
  }
};
