// 计分引擎单元测试（cloudfunctions/scoring/）
// 运行：npm test（Node 18+ 自带 node:test，无需安装依赖）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const R = require('../cloudfunctions/scoring/rules');

// 预女猎白混标准 12 人：座位 1-12，好人在前、狼在后
const YUJIANG_12 = ['预言家', '女巫', '猎人', '白痴', '混子', '平民', '平民', '平民', '小狼', '小狼', '小狼', '小狼'];

function makePlayers(roles, extra = {}) {
  return roles.map((role, i) => ({
    _openid: `oid${i + 1}`, name: `P${i + 1}`, seat: i + 1, role, submitted: true,
    ...(extra[i + 1] || {}),
  }));
}

const sumOf = parts => parts.reduce((s, x) => s + x.delta, 0);
const labelsOf = parts => parts.map(x => x.label);

// ---------- 胜负推导 ----------

test('deriveWin：狼跟狼阵营，好人跟好人阵营，混子跟 hunziWin', () => {
  for (const wolf of R.WOLF_ROLES) {
    assert.equal(R.deriveWin(wolf, 'wolf'), true, wolf);
    assert.equal(R.deriveWin(wolf, 'good'), false, wolf);
  }
  for (const good of R.GOOD_ROLES) {
    assert.equal(R.deriveWin(good, 'good'), true, good);
    assert.equal(R.deriveWin(good, 'wolf'), false, good);
  }
  assert.equal(R.deriveWin('混子', 'good', true), true);
  assert.equal(R.deriveWin('混子', 'good', false), false);
  assert.equal(R.deriveWin('混子', 'wolf', undefined), false);
});

test('buildEffectivePlayers 新模型：按获胜阵营推导 win，合并角色数据，分发狼队开关', () => {
  const players = makePlayers(YUJIANG_12);
  const ad = {
    winnerCamp: 'wolf', hunziWin: true,
    firstBloodWitch: true, wolfTubian: true, hitBigBrother: false,
    roles: { '女巫': { poisonResult: 'hitWolf' } },
  };
  const eff = R.buildEffectivePlayers(players, ad);
  assert.equal(eff[0].win, false);           // 预言家
  assert.equal(eff[4].win, true);            // 混子跟 hunziWin
  assert.equal(eff[8].win, true);            // 小狼
  assert.equal(eff[1].poisonResult, 'hitWolf');
  assert.equal(eff[0].poisonResult, undefined);
  assert.ok(eff.every(p => p.firstBloodWitch === true && p.wolfTubian === true && p.hitBigBrother === false));
  // 不修改原数组
  assert.equal(players[1].poisonResult, undefined);
  assert.equal(players[0].win, undefined);
});

test('buildEffectivePlayers 老模型（无 winnerCamp）：沿用玩家自带的 win 与开关', () => {
  const players = makePlayers(['预言家', '小狼'], {
    1: { win: true }, 2: { win: false, firstBloodWitch: true },
  });
  const eff = R.buildEffectivePlayers(players, {});
  assert.deepEqual(eff.map(p => p.win), [true, false]);
  assert.equal(eff[1].firstBloodWitch, true);
  assert.equal(eff[0].firstBloodWitch, false);
});

test('buildEffectivePlayers：缺省参数不报错', () => {
  assert.deepEqual(R.buildEffectivePlayers(undefined, undefined), []);
  assert.equal(R.buildEffectivePlayers([{ role: '平民', win: true }], null)[0].win, true);
});

// ---------- admin 对局数据校验 ----------

test('validateAdminData：未选获胜阵营报错', () => {
  assert.deepEqual(R.validateAdminData({}, ['预言家', '小狼']), ['请先选择获胜阵营']);
});

test('validateAdminData：板子有混子时必须选混子输赢，没有则不要求', () => {
  assert.ok(R.validateAdminData({ winnerCamp: 'good' }, ['混子']).includes('请选择混子是获胜还是失败'));
  assert.deepEqual(R.validateAdminData({ winnerCamp: 'good', hunziWin: false }, ['混子']), []);
  assert.deepEqual(R.validateAdminData({ winnerCamp: 'good' }, ['平民']), []);
});

test('validateAdminData：按板子角色要求单选字段', () => {
  const errs = R.validateAdminData({ winnerCamp: 'good' }, ['女巫', '猎人', '骑士']);
  assert.deepEqual(errs, ['女巫：请选择毒药结果', '猎人：请选择开枪结果', '骑士：请选择决斗结果']);
  const ok = R.validateAdminData({
    winnerCamp: 'good',
    roles: { '女巫': { poisonResult: 'none' }, '猎人': { hunterResult: 'blind' }, '骑士': { knightResult: 'miss' } },
  }, ['女巫', '猎人', '骑士']);
  assert.deepEqual(ok, []);
  // 非法取值也算未选
  assert.deepEqual(
    R.validateAdminData({ winnerCamp: 'good', roles: { '女巫': { poisonResult: 'xxx' } } }, ['女巫']),
    ['女巫：请选择毒药结果'],
  );
});

test('validateAdminData：机械狼必须选学到的身份，数字/开关字段可缺省', () => {
  assert.deepEqual(R.validateAdminData({ winnerCamp: 'wolf' }, ['机械狼']), ['机械狼：请选择学到什么身份']);
  assert.deepEqual(R.validateAdminData({ winnerCamp: 'wolf', roles: { '机械狼': { mechLearn: '守卫' } } }, ['机械狼']), []);
  assert.deepEqual(R.validateAdminData({ winnerCamp: 'good' }, ['守卫', '摄梦人', '魔术师', '狼王', '狼美人']), []);
});

// ---------- 单人计分 ----------

test('baseParts：赢 +3，输 +0', () => {
  assert.deepEqual(R.baseParts({ win: true }), [{ label: '获胜', delta: 3 }]);
  assert.deepEqual(R.baseParts({ win: false }), [{ label: '战败', delta: 0 }]);
});

test('女巫/猎人：中狼 +0.5，中神 -0.5，盲/未开 0', () => {
  const cases = [['hitWolf', 0.5], ['hitGod', -0.5], ['blind', 0], ['none', 0], [undefined, 0]];
  for (const [res, want] of cases) {
    assert.equal(sumOf(R.bonusParts({ role: '女巫', poisonResult: res })), want, `女巫 ${res}`);
    assert.equal(sumOf(R.bonusParts({ role: '猎人', hunterResult: res })), want, `猎人 ${res}`);
  }
});

test('守卫：守中 N 次 +max(0, N-1)，非法输入按 0', () => {
  const cases = [[0, 0], [1, 0], [2, 1], [3, 2], ['3', 2], [-2, 0], ['abc', 0], [undefined, 0]];
  for (const [n, want] of cases) {
    assert.equal(sumOf(R.bonusParts({ role: '守卫', shieldHits: n })), want, `shieldHits=${n}`);
  }
});

test('骑士：决斗命中狼 +0.5，未命中 -0.5', () => {
  assert.equal(sumOf(R.bonusParts({ role: '骑士', knightResult: 'hitWolf' })), 0.5);
  assert.equal(sumOf(R.bonusParts({ role: '骑士', knightResult: 'miss' })), -0.5);
  assert.equal(sumOf(R.bonusParts({ role: '骑士' })), 0);
});

test('魔术师：每换中一次 +0.5', () => {
  assert.equal(sumOf(R.bonusParts({ role: '魔术师', magicHits: 0 })), 0);
  assert.equal(sumOf(R.bonusParts({ role: '魔术师', magicHits: 3 })), 1.5);
});

test('摄梦人：摄杀狼 +0.5/只，摄杀神 -0.5/名，守中按守卫规则', () => {
  assert.equal(sumOf(R.bonusParts({ role: '摄梦人', dreamKills: 2, dreamGods: 1, dreamGuards: 3 })), 1 - 0.5 + 2);
  assert.equal(sumOf(R.bonusParts({ role: '摄梦人' })), 0);
});

test('首刀女巫：见面狼 +0.5，机械狼/石像鬼不吃，好人不吃', () => {
  for (const r of ['小狼', '狼王', '狼美人', '梦魇']) {
    assert.ok(labelsOf(R.bonusParts({ role: r, firstBloodWitch: true })).includes('首刀女巫'), r);
  }
  for (const r of ['机械狼', '石像鬼', '预言家', '混子']) {
    assert.ok(!labelsOf(R.bonusParts({ role: r, firstBloodWitch: true })).includes('首刀女巫'), r);
  }
});

test('刀刀走神/走民：仅狼人且狼胜才 +1（含不见面的大狼，混子不吃）', () => {
  assert.equal(sumOf(R.bonusParts({ role: '小狼', wolfTubian: true, win: true })), 1);
  assert.equal(sumOf(R.bonusParts({ role: '机械狼', wolfTubian: true, win: true })), 1);
  assert.equal(sumOf(R.bonusParts({ role: '小狼', wolfTubian: true, win: false })), 0);
  assert.equal(sumOf(R.bonusParts({ role: '混子', wolfTubian: true, win: true })), 0);
});

test('误刀大哥：只有小狼 -1', () => {
  assert.equal(sumOf(R.bonusParts({ role: '小狼', hitBigBrother: true })), -1);
  assert.equal(sumOf(R.bonusParts({ role: '机械狼', hitBigBrother: true })), 0);
  assert.equal(sumOf(R.bonusParts({ role: '狼王', hitBigBrother: true })), 0);
});

test('机械狼：学到守卫且弹毒 +1；学到猎人且带走未跳神 +0.5', () => {
  assert.equal(sumOf(R.bonusParts({ role: '机械狼', mechLearn: '守卫', poisonBounce: true })), 1);
  assert.equal(sumOf(R.bonusParts({ role: '机械狼', mechLearn: '女巫', poisonBounce: true })), 0);
  assert.equal(sumOf(R.bonusParts({ role: '机械狼', mechLearn: '猎人', tookHiddenGod: true })), 0.5);
  assert.equal(sumOf(R.bonusParts({ role: '机械狼', mechLearn: '守卫', tookHiddenGod: true })), 0);
});

test('带走未跳神：狼王/狼美人 +0.5，其他身份不吃', () => {
  assert.equal(sumOf(R.bonusParts({ role: '狼王', tookHiddenGod: true })), 0.5);
  assert.equal(sumOf(R.bonusParts({ role: '狼美人', tookHiddenGod: true })), 0.5);
  assert.equal(sumOf(R.bonusParts({ role: '小狼', tookHiddenGod: true })), 0);
  assert.equal(sumOf(R.bonusParts({ role: '猎人', tookHiddenGod: true })), 0);
});

test('平民/预言家/白痴等无专属规则', () => {
  for (const r of ['平民', '预言家', '白痴', '通灵师', '守墓人', '混子']) {
    assert.deepEqual(R.bonusParts({ role: r }), [], r);
  }
});

// ---------- MVP / SVP ----------

function votes(mvpSeats, svpSeats = []) {
  // 第 i 位玩家投 mvpSeats[i]/svpSeats[i]
  return makePlayers(YUJIANG_12, Object.fromEntries(YUJIANG_12.map((_, i) => [i + 1, {
    mvpSeat: mvpSeats[i] || 0, svpSeat: svpSeats[i] || 0,
  }])));
}

test('calcMvpSvp：最高票且 ≥5 票当选，按座位映射回名字', () => {
  const r = R.calcMvpSvp(votes([1, 1, 1, 1, 1, 2, 2, 2], [9, 9, 9, 9, 9]));
  assert.deepEqual(r.mvp, ['P1']);
  assert.deepEqual(r.mvpSeats, [1]);
  assert.deepEqual(r.svp, ['P9']);
  assert.equal(r.mvpCount[1], 5);
});

test('calcMvpSvp：最高票不足 5 票则无人当选', () => {
  const r = R.calcMvpSvp(votes([1, 1, 1, 1, 2, 2, 2, 2]));
  assert.deepEqual(r.mvp, []);
  assert.deepEqual(r.svp, []);
});

test('calcMvpSvp：并列最高且都 ≥5 票，全部当选', () => {
  const r = R.calcMvpSvp(votes([1, 1, 1, 1, 1, 2, 2, 2, 2, 2]));
  assert.deepEqual(r.mvp.sort(), ['P1', 'P2']);
});

test('voteCounts：按票数倒序，同票按座位升序', () => {
  const players = votes([3, 3, 1, 1, 2]);
  assert.deepEqual(R.voteCounts(players, 'mvpSeat'), [
    { seat: 1, name: 'P1', votes: 2 },
    { seat: 3, name: 'P3', votes: 2 },
    { seat: 2, name: 'P2', votes: 1 },
  ]);
  assert.deepEqual(R.voteCounts(undefined, 'mvpSeat'), []);
});

// ---------- 悍跳拿警徽 ----------

test('validateBadgeSeat：未选放行，座位须有人且是狼', () => {
  const players = makePlayers(YUJIANG_12);
  assert.equal(R.validateBadgeSeat(players, 0), '');
  assert.equal(R.validateBadgeSeat(players, 9), '');
  assert.equal(R.validateBadgeSeat(players, 1), '悍跳拿警徽：1号 P1 不是狼人');
  assert.equal(R.validateBadgeSeat(players.slice(0, 5), 9), '悍跳拿警徽：9号座位暂无人');
  // 身份未提交时先放行
  assert.equal(R.validateBadgeSeat([{ seat: 3, name: 'X' }], 3), '');
});

// ---------- 整局 ----------

test('scoreGame：基础分 + 角色分 + MVP/SVP 各 +1', () => {
  const players = [
    { _openid: 'a', name: 'A', role: '女巫', win: true, poisonResult: 'hitWolf' },
    { _openid: 'b', name: 'B', role: '小狼', win: false },
  ];
  const [a, b] = R.scoreGame(players, ['A'], ['B']);
  assert.equal(a.total, 3 + 0.5 + 1);
  assert.equal(b.total, 0 + 1);
  assert.deepEqual(labelsOf(a.parts), ['获胜', '毒杀狼', 'MVP']);
  assert.deepEqual(Object.keys(a).sort(), ['_openid', 'name', 'parts', 'role', 'total', 'win']);
});

function validGame() {
  const players = R.buildEffectivePlayers(makePlayers(YUJIANG_12), {
    winnerCamp: 'good', hunziWin: true, roles: { '女巫': { poisonResult: 'hitWolf' }, '猎人': { hunterResult: 'none' } },
  });
  return players;
}
const GOOD_AD = { winnerCamp: 'good', hunziWin: true };

test('validateGame：完整合法的 12 人局通过', () => {
  assert.deepEqual(R.validateGame(validGame(), GOOD_AD, 12), []);
});

test('validateGame：人数、提交、座位校验', () => {
  assert.ok(R.validateGame(validGame().slice(0, 11), GOOD_AD, 12).includes('人数为 11，必须为 12 人'));
  const unsub = validGame(); unsub[3].submitted = false;
  assert.ok(R.validateGame(unsub, GOOD_AD, 12).includes('有人尚未提交'));
  const dup = validGame(); dup[1].seat = 1;
  assert.ok(R.validateGame(dup, GOOD_AD, 12).includes('座位号重复'));
  const noSeat = validGame(); noSeat[0].seat = 0;
  assert.ok(R.validateGame(noSeat, GOOD_AD, 12).includes('有人未填座位号'));
  assert.ok(R.validateGame(validGame(), {}, 12).includes('请先选择获胜阵营'));
});

test('validateGame：SVP 只能投失败方，投票座位须在本局', () => {
  const g = validGame();
  g[0].svpSeat = 2;   // 女巫（好人胜）获胜
  g[1].mvpSeat = 13;
  const errs = R.validateGame(g, GOOD_AD, 12);
  assert.ok(errs.includes('P1：SVP 只能投给失败方（2号 P2 获胜）'));
  assert.ok(errs.includes('P2：MVP 投票座位号无效'));
  g[0].svpSeat = 9;   // 小狼失败，合法
  g[1].mvpSeat = 0;
  assert.deepEqual(R.validateGame(g, GOOD_AD, 12), []);
});

test('validateGame：唯一身份不能重复（平民/小狼可重复）', () => {
  const g = validGame(); g[2].role = '女巫'; g[2].poisonResult = 'none';
  assert.ok(R.validateGame(g, GOOD_AD, 12).includes('女巫重复（P2、P3）'));
});

test('validateGame：输赢与身份阵营矛盾时报错（老数据）', () => {
  const g = validGame(); g[8].win = true;   // 小狼却赢了
  assert.ok(R.validateGame(g, GOOD_AD, 12).includes('P9：身份为狼，输赢与获胜阵营矛盾'));
});

test('validateGame：首刀女巫 / 误刀大哥 的一致性', () => {
  const noWitch = validGame().map(p => (p.role === '女巫' ? { ...p, role: '平民' } : p));
  assert.ok(R.validateGame(noWitch, { ...GOOD_AD, firstBloodWitch: true }, 12)
    .includes('已勾选"首刀女巫"，但本局没有女巫身份'));
  const witchHitGod = validGame(); witchHitGod[1].poisonResult = 'hitGod';
  assert.ok(R.validateGame(witchHitGod, { ...GOOD_AD, firstBloodWitch: true }, 12)
    .includes('狼队首刀女巫，女巫毒杀神应选"毒平民/盲毒"而非"毒杀神"'));
  assert.ok(R.validateGame(validGame(), { ...GOOD_AD, hitBigBrother: true }, 12)
    .includes('已勾选"误刀大哥"，但本局没有机械狼或石像鬼'));
});

test('端到端：预女猎白混一局从 admin 数据到每人得分', () => {
  const raw = makePlayers(YUJIANG_12, {
    // 好人投 1 号 MVP（7 票），狼投 9 号 SVP（5 票）
    1: { mvpSeat: 1 }, 2: { mvpSeat: 1 }, 3: { mvpSeat: 1 }, 4: { mvpSeat: 1 },
    5: { mvpSeat: 1 }, 6: { mvpSeat: 1 }, 7: { mvpSeat: 1 },
    8: { svpSeat: 9 }, 9: { svpSeat: 9 }, 10: { svpSeat: 9 }, 11: { svpSeat: 9 }, 12: { svpSeat: 9 },
  });
  const ad = {
    winnerCamp: 'good', hunziWin: false, firstBloodWitch: true,
    roles: { '女巫': { poisonResult: 'hitWolf' }, '猎人': { hunterResult: 'hitGod' } },
  };
  assert.deepEqual(R.validateAdminData(ad, R.BOARDS.yujiang.roles), []);
  const players = R.buildEffectivePlayers(raw, ad);
  assert.deepEqual(R.validateGame(players, ad, 12), []);
  const { mvp, svp } = R.calcMvpSvp(players);
  assert.deepEqual([mvp, svp], [['P1'], ['P9']]);
  const totals = Object.fromEntries(R.scoreGame(players, mvp, svp).map(r => [r.name, r.total]));
  assert.deepEqual(totals, {
    P1: 3 + 1,          // 预言家 胜 + MVP
    P2: 3 + 0.5,        // 女巫 胜 + 毒狼
    P3: 3 - 0.5,        // 猎人 胜 + 枪神
    P4: 3,              // 白痴
    P5: 0,              // 混子判负
    P6: 3, P7: 3, P8: 3,
    P9: 0.5 + 1,        // 小狼 负 + 首刀女巫 + SVP
    P10: 0.5, P11: 0.5, P12: 0.5,
  });
});

// ---------- 板子配置 ----------

const KNOWN_ROLES = new Set([...R.WOLF_ROLES, ...R.GOOD_ROLES, '混子']);

test('每个正式板子：boardId 与注册名一致，身份均为已知身份，好人狼人都有，规则文字非空', () => {
  for (const [key, b] of Object.entries(R.BOARDS)) {
    assert.equal(b.boardId, key);
    assert.ok(b.name, `${key} 缺 name`);
    for (const role of b.roles) assert.ok(KNOWN_ROLES.has(role), `${key}：未知身份 ${role}`);
    assert.ok(b.roles.some(R.isWolfRole), `${key} 没有狼`);
    assert.ok(b.roles.some(R.isGoodRole), `${key} 没有好人`);
    assert.equal(new Set(b.roles).size, b.roles.length, `${key} 身份重复`);
    assert.ok(typeof b.generalRules === 'string' && b.generalRules.length > 0);
    assert.ok(typeof b.specialRules === 'string' && b.specialRules.length > 0);
  }
});

test('每个正式板子：有专属计分字段的身份都在 ADMIN_ROLE_FIELDS 里能被校验到', () => {
  // 板子里出现的、bonusParts 会读专属字段的身份，必须在 ADMIN_ROLE_FIELDS 登记，否则 admin 无处填写
  const needsAdmin = ['女巫', '猎人', '守卫', '骑士', '摄梦人', '魔术师', '机械狼', '狼王', '狼美人'];
  for (const b of Object.values(R.BOARDS)) {
    for (const role of b.roles.filter(r => needsAdmin.includes(r))) {
      assert.ok(R.ADMIN_ROLE_FIELDS[role], `${b.boardId}：${role} 未登记 admin 字段`);
    }
  }
});

test('自定义板子：身份去重并按统一顺序排列，规则按所选身份生成', () => {
  const b = R.buildCustomBoard({ name: '测试', roles: ['小狼', '平民', '预言家', '女巫', '小狼', '狼王'] });
  assert.equal(b.boardId, 'custom');
  assert.deepEqual(b.roles, ['预言家', '女巫', '平民', '小狼', '狼王']);
  assert.match(b.specialRules, /女巫：毒杀狼/);
  assert.match(b.specialRules, /狼王：开枪带走/);
  assert.doesNotMatch(b.specialRules, /守卫/);
  assert.equal(R.buildCustomBoard(null).name, '自定义');
  assert.ok(R.CUSTOM_POOL.every(r => KNOWN_ROLES.has(r)));
});

test('resolveBoard：正式板子走注册表，custom 走 game.customBoard', () => {
  assert.equal(R.resolveBoard('langwang'), R.BOARDS.langwang);
  assert.equal(R.resolveBoard('custom', { customBoard: { roles: ['平民', '小狼'] } }).boardId, 'custom');
});

test('sortRoles：按 ROLE_ORDER，未知身份排最后', () => {
  assert.deepEqual(R.sortRoles(['小狼', '未知', '预言家', '平民']), ['预言家', '平民', '小狼', '未知']);
});

// ---------- 云函数里的 scoring 副本 ----------

test('各云函数内的 scoring/ 副本与 cloudfunctions/scoring 一致（改完记得跑 sync-scoring.sh）', () => {
  const root = path.join(__dirname, '..', 'cloudfunctions');
  const master = path.join(root, 'scoring');
  const listFiles = dir => fs.readdirSync(dir, { recursive: true })
    .filter(f => fs.statSync(path.join(dir, f)).isFile()).sort();
  const masterFiles = listFiles(master);
  const copies = fs.readdirSync(root)
    .map(fn => path.join(root, fn, 'scoring'))
    .filter(p => p !== master && fs.existsSync(p));
  assert.ok(copies.length > 0);
  for (const copy of copies) {
    assert.deepEqual(listFiles(copy), masterFiles, `${copy} 文件列表不一致`);
    for (const f of masterFiles) {
      assert.equal(
        fs.readFileSync(path.join(copy, f), 'utf8'),
        fs.readFileSync(path.join(master, f), 'utf8'),
        `${path.relative(root, copy)}/${f} 与主版本不一致`,
      );
    }
  }
});
