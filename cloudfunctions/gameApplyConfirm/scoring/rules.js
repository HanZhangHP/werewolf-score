// 计分规则引擎（对应 DESIGN.md Section 5）
// 设计哲学：后端不推导对局过程，只根据 user 输入的 true/false 与数值算分。
// 新增板子：仿照 boards/ 下现有文件新增一个 board 文件，并在 BOARDS 注册，
// 再由 ensureBoards() 写入 boards 集合即可（呼应 interface + class 设计）。

const yujiang = require('./boards/yujiang');
const langwang = require('./boards/langwang');
const jixielang = require('./boards/jixielang');
const langmeirenshouwei = require('./boards/langmeirenshouwei');
const langmeirenqishi = require('./boards/langmeirenqishi');
const shixiangui = require('./boards/shixiangui');
const shemengren = require('./boards/shemengren');
const moshushi = require('./boards/moshushi');
const mengyan = require('./boards/mengyan');

const BOARDS = { yujiang, langwang, jixielang, langmeirenshouwei, langmeirenqishi, shixiangui, shemengren, moshushi, mengyan };

const { GENERAL_RULES } = require('./common');

// 自定义板子（初版）：角色池固定，admin 自由搭配；角色专属规则与正式板子保持 static 一致
const CUSTOM_POOL = ['预言家', '女巫', '猎人', '白痴', '守墓人', '守卫', '混子', '平民', '小狼', '狼王', '石像鬼'];
const CUSTOM_MULTI = ['平民', '小狼'];
const CUSTOM_WOLVES = ['小狼', '狼王', '石像鬼'];
// 身份展示顺序（全板子统一）：好人在前（神职→平民）、狼人在后（小狼→大狼）
// 神职：预言家/通灵师 → 女巫 → 猎人/骑士 → 守卫/白痴/守墓人/摄梦人/魔术师/混子
const ROLE_ORDER = ['预言家','通灵师','女巫','猎人','骑士','守卫','白痴','守墓人','摄梦人','魔术师','混子','平民','小狼','狼王','机械狼','狼美人','石像鬼','梦魇'];
function sortRoles(roles) {
  return [...roles].sort((a, b) => {
    const ia = ROLE_ORDER.indexOf(a), ib = ROLE_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}


function buildCustomBoard(cb) {
  const roles = sortRoles([...new Set((cb && cb.roles) || [])]);
  const has = r => roles.includes(r);
  const specials = [];
  if (has('女巫')) specials.push('• 女巫：毒杀狼 +0.5 分；毒杀神 -0.5 分（盲毒不扣分）');
  if (has('猎人')) specials.push('• 猎人：枪杀狼 +0.5 分；枪杀神 -0.5 分（盲开枪不扣分）');
  if (has('守卫')) specials.push('• 守卫：守中 N 次 +max(0, N-1) 分（0 次不扣分，1 次 0 分，2 次 +1 分，3 次 +2 分）');
  if (has('女巫')) specials.push('• 狼人首刀女巫 +0.5 分');
  specials.push('• 刀刀走神/刀刀走民：狼人刀杀的好人全部在同一边，全为平民或全为神职，且本局狼人获胜，狼队每人 +1 分');
  return {
    boardId: 'custom',
    name: (cb && cb.name) || '自定义',
    roles,
    generalRules: GENERAL_RULES,
    specialRules: specials.join('\n'),
  };
}

function resolveBoard(boardId, game) {
  if (boardId === 'custom' && game && game.customBoard) return buildCustomBoard(game.customBoard);
  return BOARDS[boardId];
}

const WOLF_ROLES = ['小狼', '狼王', '机械狼', '狼美人', '石像鬼', '梦魇'];
// 不见面的狼大哥（不入狼队）：不吃首刀女巫，但吃刀刀走神/走民（政策，全板子通用）
const LONE_WOLVES = ['机械狼', '石像鬼'];
const GOOD_ROLES = ['预言家', '女巫', '猎人', '守卫', '白痴', '平民', '通灵师', '骑士', '守墓人', '摄梦人', '魔术师'];
// 可重复的身份（其他身份每局只能有一人）
const MULTI_ROLES = ['平民', '小狼'];
// 混子：输赢由 admin 建局时指定（game.hunziWin），后端推导

function isWolfRole(role) { return WOLF_ROLES.includes(role); }
function isGoodRole(role) { return GOOD_ROLES.includes(role); }

// 集合可能尚不存在 → 显式创建（已存在则忽略报错）
// 注意：本环境 add() 不会自动建集合，必须先 createCollection，否则报 -502005
async function ensureCollection(db, name) {
  try { await db.createCollection(name); } catch (e) { /* 已存在，忽略 */ }
}

// 单人基础分：赢+3 / 输+0
function baseParts(p) {
  return [{ label: p.win ? '获胜' : '战败', delta: p.win ? 3 : 0 }];
}

// 单人角色加分，返回明细数组 [{label, delta}]
function bonusParts(p) {
  const parts = [];
  const r = p.role || '';
  if (r === '女巫') {
    if (p.poisonResult === 'hitWolf') parts.push({ label: '毒杀狼', delta: 0.5 });
    else if (p.poisonResult === 'hitGod') parts.push({ label: '毒杀神', delta: -0.5 });
    // blind（盲毒）/ none（未开毒）：+0
  }
  if (r === '猎人') {
    if (p.hunterResult === 'hitWolf') parts.push({ label: '枪杀狼', delta: 0.5 });
    else if (p.hunterResult === 'hitGod') parts.push({ label: '枪杀神', delta: -0.5 });
    // blind（盲枪）/ none（未开枪）：+0
  }
  if (r === '守卫') {
    const n = Math.max(0, parseInt(p.shieldHits || 0, 10) || 0);
    parts.push({ label: `守中${n}次`, delta: Math.max(0, n - 1) });
  }
  if (r === '骑士') {
    if (p.knightResult === 'hitWolf') parts.push({ label: '决斗命中狼人', delta: 0.5 });
    else if (p.knightResult === 'miss') parts.push({ label: '决斗未命中', delta: -0.5 });
  }
  if (r === '魔术师') {
    const n = Math.max(0, parseInt(p.magicHits || 0, 10) || 0);
    parts.push({ label: `换中${n}次`, delta: 0.5 * n });
  }
  if (r === '摄梦人') {
    const k = Math.max(0, parseInt(p.dreamKills || 0, 10) || 0);
    if (k > 0) parts.push({ label: `摄杀${k}匹狼`, delta: 0.5 * k });
    const g = Math.max(0, parseInt(p.dreamGods || 0, 10) || 0);
    if (g > 0) parts.push({ label: `摄杀${g}名神职`, delta: -0.5 * g });
    const n = Math.max(0, parseInt(p.dreamGuards || 0, 10) || 0);
    parts.push({ label: `守中${n}次`, delta: Math.max(0, n - 1) });
  }
  if (isWolfRole(r)) {
    // 首刀女巫：只有小狼/狼王能拿，机械狼不参与刀人不加分
    if (p.firstBloodWitch && !LONE_WOLVES.includes(r)) parts.push({ label: '首刀女巫', delta: 0.5 });
    // 刀刀走神/刀刀走民：仅狼人身份，混子不吃；且本局狼人获胜才生效
    if (p.wolfTubian && p.win) parts.push({ label: '刀刀走神/刀刀走民', delta: 1 });
    if (r === '小狼' && p.hitBigBrother) parts.push({ label: '误刀大哥', delta: -1 });
  }
  if (r === '机械狼' && p.mechLearn === '守卫' && p.poisonBounce) {
    parts.push({ label: '弹毒', delta: 1 });
  }
  return parts;
}

// MVP/SVP 计算（投票按 name 统计）
// MVP：得票最高且 ≥5 票，可多人并列；无人达标则空（MVP 投票为选填）
// SVP：得票 ≥5 票，可多人并列（选填）
// MVP/SVP 计算：投票对象为座位号（1-12），按座位号计票后映射回玩家名字
// MVP：得票最高且 ≥5 票（可并列）；SVP：得票 ≥5 票（可并列）
// 返回 { mvp（名字数组）, svp（名字数组）, mvpCount, svpCount, mvpSeats, svpSeats }
function calcMvpSvp(players) {
  const seatOf = new Map(players.map(p => [p.seat, p]));
  const mvpCount = {};
  const svpCount = {};
  players.forEach(p => {
    if (p.mvpSeat) mvpCount[p.mvpSeat] = (mvpCount[p.mvpSeat] || 0) + 1;
    if (p.svpSeat) svpCount[p.svpSeat] = (svpCount[p.svpSeat] || 0) + 1;
  });
  const maxMvp = Math.max(0, ...Object.values(mvpCount));
  const mvpSeats = maxMvp >= 5 ? Object.keys(mvpCount).filter(s => mvpCount[s] === maxMvp).map(Number) : [];
  const svpSeats = Object.keys(svpCount).filter(s => svpCount[s] >= 5).map(Number);
  const mvp = mvpSeats.map(s => seatOf.get(s)).filter(Boolean).map(p => p.name);
  const svp = svpSeats.map(s => seatOf.get(s)).filter(Boolean).map(p => p.name);
  return { mvp, svp, mvpCount, svpCount, mvpSeats, svpSeats };
}

// 整局算分，返回每人 { _openid, name, win, parts, total }
function scoreGame(players, mvpList, svpList) {
  return players.map(p => {
    const parts = [...baseParts(p), ...bonusParts(p)];
    if (mvpList.includes(p.name)) parts.push({ label: 'MVP', delta: 1 });
    if (svpList.includes(p.name)) parts.push({ label: 'SVP', delta: 1 });
    const total = parts.reduce((s, x) => s + x.delta, 0);
    return { _openid: p._openid, name: p.name, win: !!p.win, parts, total };
  });
}

// apply 前 validation，返回中文错误数组（空数组 = 通过）
function validateGame(players, winnerCamp, playerCount) {
  const N = playerCount || 12;
  const errors = [];
  if (players.length !== N) errors.push(`人数为 ${players.length}，必须为 ${N} 人`);
  if (!players.every(p => p.submitted)) errors.push('有人尚未提交');
  if (winnerCamp !== 'wolf' && winnerCamp !== 'good') errors.push('请先选择获胜阵营');
  const bySeat = new Map(players.map(p => [p.seat, p]));
  const seats = players.map(p => p.seat);
  if (seats.some(s => !s || s < 1 || s > N)) errors.push('有人未填座位号');
  if (new Set(seats).size !== players.length) errors.push('座位号重复');
  players.forEach(p => {
    if (!p.role) errors.push(`${p.name}：未填身份`);
    if (p.mvpSeat && (p.mvpSeat < 1 || p.mvpSeat > N)) errors.push(`${p.name}：MVP 投票座位号无效`);
    // 混子阵营自定，不校验；狼/好人身份的输赢必须与获胜阵营一致
    if (isWolfRole(p.role) && p.win !== (winnerCamp === 'wolf')) errors.push(`${p.name}：身份为狼，输赢与获胜阵营矛盾`);
    if (isGoodRole(p.role) && p.win !== (winnerCamp === 'good')) errors.push(`${p.name}：身份为好人，输赢与获胜阵营矛盾`);
    if (p.mvpSeat && !bySeat.has(p.mvpSeat)) errors.push(`${p.name}：MVP 投票的座位号不在本局`);
    if (p.svpSeat && !bySeat.has(p.svpSeat)) errors.push(`${p.name}：SVP 投票的座位号不在本局`);
    // SVP 只能投给失败方（按各自填报的输赢判定）
    if (p.svpSeat && bySeat.has(p.svpSeat) && bySeat.get(p.svpSeat).win) {
      const t = bySeat.get(p.svpSeat);
      errors.push(`${p.name}：SVP 只能投给失败方（${p.svpSeat}号 ${t.name} 获胜）`);
    }
  });

  // ---- 跨玩家一致性（结算时）----
  const wolves = players.filter(p => isWolfRole(p.role));
  const witch = players.find(p => p.role === '女巫');
  // 狼队对首刀女巫/刀刀走神/刀刀走民口径必须一致（首刀只看参夜刀人的狼：不见面的狼大哥不参与）
  const killWolves = players.filter(p => p.role === '小狼' || p.role === '狼王' || p.role === '狼美人');
  const fbw = killWolves.filter(p => p.firstBloodWitch);
  if (fbw.length > 0 && fbw.length < killWolves.length)
    errors.push('狼队对"首刀女巫"口径不一致（有人勾选、有人没选）');
  const tb = wolves.filter(p => p.wolfTubian);
  if (tb.length > 0 && tb.length < wolves.length)
    errors.push('狼队对"刀刀走神/刀刀走民"口径不一致（有人勾选、有人没选）');
  // 首刀女巫需要女巫在场
  if (fbw.length > 0 && !witch)
    errors.push('有人勾选"首刀女巫"，但本局没有女巫身份');
  // 女巫盲毒 ⟺ 狼首刀（注："毒平民/盲毒"为合并选项，无法区分毒平民与真盲毒，不校验）
  // 狼首刀 + 女巫毒杀神 ⟹ 矛盾（应选毒平民/盲毒）；毒杀狼不互斥
  if (witch && fbw.length > 0 && witch.poisonResult === 'hitGod')
    errors.push('狼队首刀女巫，女巫毒杀神应选"毒平民/盲毒"而非"毒杀神"');
  // 误刀大哥需要不见面的狼大哥（机械狼/石像鬼）在场
  if (players.some(p => p.hitBigBrother) && !players.some(p => LONE_WOLVES.includes(p.role)))
    errors.push('有人勾选"误刀大哥"，但本局没有机械狼或石像鬼');
  // 注：弹毒不校验女巫是否开毒——被弹死的女巫可以选"未开毒"（毒被弹回不算毒神）
  // 唯一身份不可重复（平民/小狼除外）
  const seenRole = {};
  players.forEach(p => {
    if (p.role && !MULTI_ROLES.includes(p.role)) {
      if (seenRole[p.role]) errors.push(`${p.role}重复（${seenRole[p.role]}、${p.name}）`);
      else seenRole[p.role] = p.name;
    }
  });

  return errors;
}

// 确保 boards 集合有三块板子配置（game 创建时调用，幂等）
async function ensureBoards(db) {
  await ensureCollection(db, 'boards');
  const col = db.collection('boards');
  for (const b of Object.values(BOARDS)) {
    const data = {
      boardId: b.boardId,
      name: b.name,
      roles: b.roles,
      generalRules: b.generalRules,
      specialRules: b.specialRules,
    };
    const cur = await col.where({ boardId: b.boardId }).get();
    if (cur.data.length) {
      // 已存在则按需更新，保证规则文字修改后自动生效
      const c = cur.data[0];
      const same = c.name === b.name
        && c.generalRules === b.generalRules
        && c.specialRules === b.specialRules
        && JSON.stringify(c.roles || []) === JSON.stringify(b.roles);
      if (!same) await col.doc(c._id).update({ data });
    } else {
      await col.add({ data });
    }
  }
}

module.exports = {
  BOARDS, WOLF_ROLES, GOOD_ROLES, MULTI_ROLES,
  CUSTOM_POOL, CUSTOM_MULTI, CUSTOM_WOLVES,
  ROLE_ORDER, sortRoles,
  isWolfRole, isGoodRole,
  baseParts, bonusParts, calcMvpSvp, scoreGame, validateGame,
  buildCustomBoard, resolveBoard,
  ensureBoards, ensureCollection,
};
