// 云函数 gameAdminUpdate：统一录入/修改对局数据（对局事实，12 个人谁都可以填）
// 入参：{ gameId, adminData: {
//   winnerCamp: 'good' | 'wolf'（必填）,
//   hunziWin?: boolean（板子含混子时必填）,
//   roles?: { '女巫': { poisonResult }, '猎人': { hunterResult }, '守卫': { shieldHits },
//             '骑士': { knightResult }, '摄梦人': { dreamKills, dreamGods, dreamGuards },
//             '魔术师': { magicHits }, '机械狼': { mechLearn, poisonBounce, tookHiddenGod },
//             '狼王': { tookHiddenGod }, '狼美人': { tookHiddenGod } },
//   firstBloodWitch?: boolean,  // 首刀女巫（狼队开关）
//   wolfTubian?: boolean,       // 刀刀走神/刀刀走民（狼队开关）
//   hitBigBrother?: boolean,    // 误刀大哥（狼队开关）
//   badgeSeat?: number,         // 悍跳拿警徽的座位号，0/缺省=无人（只记数，不计分）
// } }
// 局内所有成员可填（谁知道谁填），game 须为 open 状态。每次全量替换 adminData。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const {
  ensureBoards, buildCustomBoard,
  ADMIN_ROLE_FIELDS, ADMIN_RADIO_FIELDS, MECH_LEARNS, validateBadgeSeat,
} = require('./scoring/rules');

const num = v => Math.max(0, parseInt(v || 0, 10) || 0);

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  try {
    const { gameId } = event;
    if (!gameId) throw new Error('缺少 gameId');
    const gRes = await db.collection('games').doc(gameId).get();
    const game = gRes.data;
    if (!game) throw new Error('该局不存在');
    // 对局数据 12 个人谁都可以填：只要是局内成员
    const me = await db.collection('members').where({ groupId: game.groupId, openid: OPENID }).get();
    if (!me.data.length) throw new Error('你不是该局成员');
    if (game.status !== 'open') throw new Error('该局已锁定，无法修改');

    await ensureBoards(db);
    let boardRoles;
    if (game.boardId === 'custom') {
      boardRoles = buildCustomBoard(game.customBoard).roles;
    } else {
      const bRes = await db.collection('boards').where({ boardId: game.boardId }).get();
      boardRoles = (bRes.data[0] && bRes.data[0].roles) || [];
    }

    const ad = event.adminData || {};
    if (ad.winnerCamp !== 'good' && ad.winnerCamp !== 'wolf') throw new Error('请选择获胜阵营');
    let hunziWin = null;
    if (boardRoles.includes('混子')) {
      if (typeof ad.hunziWin !== 'boolean') throw new Error('请选择混子是获胜还是失败');
      hunziWin = ad.hunziWin;
    }

    // 按板子角色校验并归一化角色计分字段（只保留板子里有的角色）
    const roles = {};
    for (const [role, fields] of Object.entries(ADMIN_ROLE_FIELDS)) {
      if (!boardRoles.includes(role)) continue;
      const src = (ad.roles || {})[role] || {};
      const d = {};
      for (const f of fields) {
        if (ADMIN_RADIO_FIELDS[f]) {
          if (src[f] && !ADMIN_RADIO_FIELDS[f].includes(src[f])) throw new Error(`${role}：${f} 取值无效`);
          d[f] = ADMIN_RADIO_FIELDS[f].includes(src[f]) ? src[f] : '';
        } else if (f === 'mechLearn') {
          if (src[f] && !MECH_LEARNS.includes(src[f])) throw new Error('机械狼：学到什么身份取值无效');
          d[f] = MECH_LEARNS.includes(src[f]) ? src[f] : '';
        } else if (f === 'poisonBounce' || f === 'tookHiddenGod') {
          d[f] = !!src[f];
        } else {
          // 数字类：shieldHits / dreamKills / dreamGods / dreamGuards / magicHits
          d[f] = num(src[f]);
        }
      }
      roles[role] = d;
    }

    // 悍跳拿警徽：座位号，0/缺省=无人；须在 1..人数 范围内（数字类走 num() 归一化）
    const badgeSeat = num(ad.badgeSeat);
    if (badgeSeat && (badgeSeat < 1 || badgeSeat > (game.playerCount || 12))) {
      throw new Error('悍跳拿警徽：座位号无效');
    }
    // 选了座位：该座位必须是狼（身份已提交时校验；未提交先放行，结算时再校验）
    const badgeErr = validateBadgeSeat(game.players || [], badgeSeat);
    if (badgeErr) throw new Error(badgeErr);

    const adminData = {
      winnerCamp: ad.winnerCamp,
      hunziWin,
      roles,
      firstBloodWitch: !!ad.firstBloodWitch,
      wolfTubian: !!ad.wolfTubian,
      hitBigBrother: !!ad.hitBigBrother,
      badgeSeat,
      updated: db.serverDate(),
    };
    await db.collection('games').doc(gameId).update({ data: { adminData } });
    return { code: 0, data: { adminData } };
  } catch (e) {
    console.error('gameAdminUpdate 失败', e);
    return { code: 1, msg: e.message || '保存失败，请重试' };
  }
};
