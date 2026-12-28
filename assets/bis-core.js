// Best-in-slot search. Pure maths (no DOM) so the same file runs in the browser and in test-gear.mjs.
// Items arrive as stat vectors (layout VK below) already worked out by the game's own item code at build time;
// this file adds them up, applies set bonuses, scores the result with formulas.js and searches for the best loadout.
(function (root) {
  const F = root.TBF || (typeof require === 'function' ? require('./formulas.js') : null);
  const VK = ['totalAttack', 'totalDefense', 'totalHp', 'totalMp', 'totalPhysAttack', 'totalMagAttack', 'bonusStr', 'bonusVit', 'bonusWis', 'bonusAgi', 'bonusAccuracy', 'bonusAvoidability', 'bonusCritChance', 'bonusMinCritDamage', 'bonusMaxCritDamage', 'bonusCritPen',
    'maxHpPercent', 'maxMpPercent', 'attackPercent', 'defensePercent', 'strPercent', 'vitPercent', 'wisPercent', 'agiPercent', 'attackSpeedBoost', 'gearAgi'];
  const I = Object.fromEntries(VK.map((k, i) => [k, i])), N = VK.length;
  const SLOTS = ['weapon', 'helmet', 'top', 'bottom', 'shoes', 'gloves', 'cape', 'belt', 'ring1', 'ring2', 'pendant', 'earring', 'trinket', 'face', 'eye'];
  const KIND = s => s === 'ring1' || s === 'ring2' ? 'ring' : s;
  const ceilPct = (v, p) => p ? v + Math.ceil(v * p / 100) : v;

  // Set bonuses: pieces are counted by item name, like the game does; a set with n pieces worn gets every tier up to n.
  function setVector(items, sets) {
    const out = new Array(N).fill(0), active = [], names = new Set(items.map(c => c.id));
    for (const [sid, s] of Object.entries(sets)) {
      const n = s.pieces.filter(p => names.has(p)).length, v = s.cum[Math.min(n, s.pieces.length)];
      if (n >= 2 && v) { for (let i = 0; i < N; i++) out[i] += v[i]; active.push({ id: sid, name: s.name, n, of: s.pieces.length }); }
    }
    return { v: out, active };
  }
  function totals(L, sets) {
    const items = SLOTS.map(s => L[s]).filter(Boolean), t = new Array(N).fill(0);
    for (const c of items) for (let i = 0; i < N; i++) t[i] += c.v[i];
    const st = setVector(items, sets); for (let i = 0; i < N; i++) t[i] += st.v[i];
    return { t, sets: st.active };
  }
  // ---- Sustain: damage a character takes per second from a mix of dojo bosses (no 35%-of-max-HP cap: dojo bosses pass noCap, see 083_monsters.js / 087_game.js) ----
  // threat: { bosses: [{ w, lvl, acc, touchRaw, touchCd, contact, specials: [{ raw, cd, roll: false, dr: true|false, n }] }], dr (buff damage reduction %), dodge (flat %), shell (% hits ignored), specialHit (0..1 share that connect) }
  // Touch hits go through the hit roll (level gap and accuracy/avoidability), the dodge keystone, buff damage reduction and Shell Shock.
  // Charge/slam use buff DR but no hit roll; area attacks use neither (bossSpecialHitPlayer vs dealMiniBossAoeDamage). All of them use mitigateMonsterHit with noCap.
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function hitChance(level, lvl, acc, avoid) {
    const r = Math.pow(acc / Math.max(1, avoid), 1.8);
    return Math.min(Math.max(5, 100 - 4 * (level - lvl)), clamp(100 * r / (r + 0.14), 5, 95)) / 100;
  }
  function mitigate(raw, def, lvl) { return Math.max(1, Math.floor(raw * (1 - Math.min(0.75, def / (def + 40 + 3 * Math.max(1, lvl)))))); }
  function threatDps(th, p) {
    let tot = 0, wsum = 0;
    const drBuff = 1 - (th.dr || 0) / 100, shell = 1 - (th.shell || 0) / 100, dodge = 1 - (th.dodge || 0) / 100;
    for (const b of th.bosses) {
      let d = 0;
      if (b.touchRaw) d += b.contact * hitChance(p.level, b.lvl, b.acc, p.avoid) * dodge * shell * Math.max(1, mitigate(b.touchRaw, p.def, b.lvl) * drBuff) / (b.touchCd / 1000);
      for (const sp of b.specials) {
        const m = mitigate(sp.raw, p.def, b.lvl) * (sp.dr ? drBuff : 1);
        d += (th.specialHit ?? 1) * shell * m * (sp.n || 1) / (sp.cd / 1000);
      }
      tot += b.w * d; wsum += b.w;
    }
    return tot / (wsum || 1);
  }

  // ctx: { level, base: {str, vit, wis, agi} (invested + starting points), dtype: 'phys' | 'mag' }
  function evaluate(t, ctx) {
    if (ctx.addVec) { const u = t.slice(); for (let i = 0; i < N; i++) u[i] += ctx.addVec[i]; t = u; }   // optional: tree, passive-skill, buff and food stats added on top of the gear + set vector (boss-DPM search)
    const str = ceilPct(ctx.base.str + t[I.bonusStr], t[I.strPercent]), vit = ceilPct(ctx.base.vit + t[I.bonusVit], t[I.vitPercent]),
      wis = ceilPct(ctx.base.wis + t[I.bonusWis], t[I.wisPercent]), agi = ceilPct(ctx.base.agi + t[I.bonusAgi], t[I.agiPercent]);
    // Optional boss-DPM inputs (all default to the old behaviour): ctx.flags = passive specials (vitToAttack30 / agiToAttack30 / intToAttack10, 082_player.js ~6827, 002_teaberry-modules.js composeDamageStats),
    // ctx.physPct / ctx.magPct = physAttackPercent / magAttackPercent (tree), ctx.treeAgiPct = the tree's agiPercent alone (the attack-speed term uses it, 082_player.js ~7189),
    // ctx.speedExtra = attack speed from buffs and tree specials (Overclock Aura, attackSpeed10 / attackSpeed15).
    const fl = ctx.flags || {};
    const flat = t[I.totalAttack] + (fl.vitToAttack30 ? Math.floor(vit * 0.3) : 0) + (fl.agiToAttack30 ? Math.floor(agi * 0.3) : 0) + (fl.intToAttack10 ? Math.floor(wis * 0.1) : 0);
    const d = F.damageRange({ str, wis, agi, attack: flat, physAttack: t[I.totalPhysAttack], magAttack: t[I.totalMagAttack], attackPct: t[I.attackPercent], physPct: ctx.physPct || 0, magPct: ctx.magPct || 0,
      baseCrit: 5, bonusCrit: t[I.bonusCritChance], baseMinCrit: 1.5, bonusMinCrit: t[I.bonusMinCritDamage], baseMaxCrit: 2.5, bonusMaxCrit: t[I.bonusMaxCritDamage] });
    const rng = d[ctx.dtype], avgHit = (rng.min + rng.max) / 2, avgCrit = (d.minCrit + d.maxCrit) / 2;
    const gameSpeed = ctx.treeAgiPct !== undefined;   // true: attack speed exactly as the game computes it (invested AGI x tree agi%, plus set bonuses, buffs and tree specials)
    const perHit = avgHit * (1 + d.critChance / 100 * (avgCrit - 1)),
      speed = t[I.attackSpeedBoost] + (gameSpeed ? (ctx.speedExtra || 0) + F.agiToAttackSpeedPercent(ctx.base.agi * (1 + ctx.treeAgiPct / 100)) : F.agiToAttackSpeedPercent(ctx.base.agi)) + F.gearAgiAttackSpeedPercent(t[I.gearAgi]), cd = F.attackCooldownMs(speed);
    // The game feeds the percent knee with INVESTED vit/agi x (1 + stat%), not the total with gear (082_player.js ~6840), so do the same.
    const vitK = ctx.base.vit * (1 + t[I.vitPercent] / 100), agiK = ctx.base.agi * (1 + t[I.agiPercent] / 100);
    const hp = F.finalMaxHp(50 + 30 * (ctx.level - 1) + t[I.totalHp], vit, t[I.maxHpPercent], vitK), def = F.finalDefense(t[I.totalDefense], vit, t[I.defensePercent], vitK);
    const ehp = hp / (1 - F.defenseReduction(def, ctx.level));
    const out = { str, vit, wis, agi, phys: d.phys, mag: d.mag, critChance: d.critChance, minCrit: d.minCrit, maxCrit: d.maxCrit, perHit, speed, cd, dps: perHit * 1000 / cd, hp, def, ehp,
      acc: 3 + t[I.bonusAccuracy] + F.strToAccuracy(str) + ctx.level, avoid: F.finalAvoid(3 + t[I.bonusAvoidability] + ctx.level, agi, agiK) };
    out.dpsReq = ctx.dpsReq || 0; out.xa = ctx.xa; out.xg = ctx.xg;
    out.mpMax = Math.floor((30 + 20 * (ctx.level - 1) + t[I.totalMp] + F.wisToMaxMp(wis)) * (1 + t[I.maxMpPercent] / 100));   // 082_player.js ~6845: (player.maxMp + totalMp + wisToMaxMp) x (1 + maxMpPercent / 100)
    out.wisEff = F.wisEfficiency(wis); out.critPen = t[I.bonusCritPen]; out.treeFlags = fl;
    if (ctx.rotation) out.rot = ctx.rotation(out, t);   // sustained single-target damage per minute for the chosen kit / target / fight (analysis/boss-dpm-sim.mjs)
    if (ctx.threat) { const th = threatDps(ctx.threat, { def, avoid: out.avoid, level: ctx.level }); out.thr = th; out.sustain = hp / th; } // seconds the HP bar lasts against the threat mix
    return out;
  }
  // The tiny second term only breaks ties, so an item that adds nothing to the chosen goal can still be worn for its other stats.
  const METRICS = { rotation: r => (r.rot ?? r.dps * 60) + 1e-9 * r.ehp, dps: r => r.dps + 1e-6 * r.ehp, tank: r => r.ehp + 1e-6 * r.dps, balanced: r => r.dps * r.ehp,
    sustRot: r => Math.pow(r.sustain ?? r.ehp, r.xa ?? 1) * Math.pow(Math.max(1, r.rot ?? r.dps * 60), r.xg ?? 1),   // survivability x rotation damage; exponents set by ctx.xa / ctx.xg (analysis/transmuter-reopt.mjs)
    sustain: r => (r.sustain ?? r.ehp) + 1e-9 * r.dps, sustainDps: r => (r.sustain ?? r.ehp) * Math.pow(Math.min(1, r.dps / (r.dpsReq || 1)), 1.5) + 1e-9 * r.dps };  // sustain with a minimum-DPS floor (ctx.dpsReq): below it the score falls off as (dps/req)^1.5

  // Which items can this character wear, and what are they worth under the chosen assumptions?
  // o: { cls, level, parent (class -> base class), capRarity (index into order), roll: 'lo' | 'mid' | 'hi' }
  function candidates(gear, order, o) {
    const out = {}; for (const s of SLOTS) out[KIND(s)] = out[KIND(s)] || [];
    for (const [id, g] of Object.entries(gear)) {
      if (g.lv > o.level) continue;
      if (g.beg && o.cls !== 'beginner') continue;
      if (g.cls) { let c = o.cls, ok = false; while (c) { if (g.cls.includes(c)) { ok = true; break; } c = o.parent[c]; } if (!ok) continue; }
      let k = 0; for (let i = 0; i < g.rar.length; i++) if (order.indexOf(g.rar[i]) <= o.capRarity) k = i;
      out[g.slot].push({ id, slot: g.slot, rar: g.rar[k], lv: g.lv, ov: g.ov, v: g[o.roll === 'lo' ? 'lo' : o.roll === 'hi' ? 'hi' : 'mid'][k], lo: g.lo[k], hi: g.hi[k] });
    }
    return out;
  }

  function search(cands, sets, ctx, metric = 'dps', restarts = 40) {
    const M = METRICS[metric];
    const fix = L => { if (L.top && L.top.ov) L.bottom = null; return L; };
    const score = L => M(evaluate(totals(L.top && L.top.ov && L.bottom ? { ...L, bottom: null } : L, sets).t, ctx));
    const ok = (L, s, c) => {
      if (c && KIND(s) === 'ring') { const o = L[s === 'ring1' ? 'ring2' : 'ring1']; if (o && o.id === c.id) return false; }
      if (s === 'bottom' && c && L.top && L.top.ov) return false;
      return true;
    };
    function place(L, list) {
      for (const c of list) { const k = c.slot === 'ring' ? (L.ring1 ? 'ring2' : 'ring1') : c.slot; if (!L[k]) L[k] = c; }
      return fix(L);
    }
    function* subsets(arr, n, start = 0, cur = []) {
      if (cur.length === n) { yield cur.slice(); return; }
      for (let i = start; i < arr.length; i++) { cur.push(arr[i]); yield* subsets(arr, n, i + 1, cur); cur.pop(); }
    }
    // Two-slot moves: pieces of the same set, and top + bottom, so a pair that only pays off together (a two-piece set instead of an overall) can be found.
    const pairMoves = [], byId0 = new Map(Object.values(cands).flat().map(c => [c.id, c])), slotsFor = c => c.slot === 'ring' ? ['ring1', 'ring2'] : [c.slot];
    for (const set of Object.values(sets)) {
      const w = set.pieces.map(p => byId0.get(p)).filter(Boolean);
      for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) pairMoves.push([w[i], w[j]]);
    }
    for (const t of cands.top) if (!t.ov) for (const b of cands.bottom) pairMoves.push([t, b]);
    function pairPass(L, best, locked) {
      let improved = false;
      for (const [c1, c2] of pairMoves) {
        for (const s1 of slotsFor(c1)) for (const s2 of slotsFor(c2)) {
          if (s1 === s2 || locked.has(s1) || locked.has(s2)) continue;
          const T = { ...L, [s1]: c1, [s2]: c2 }; fix(T);
          if (T.ring1 && T.ring2 && T.ring1.id === T.ring2.id) continue;
          const sc = score(T); if (sc > best * (1 + 1e-12)) { best = sc; for (const k of SLOTS) L[k] = T[k]; improved = true; }
        }
      }
      return [best, improved];
    }
    function ascent(L, locked = new Set()) {
      L = { ...L }; let best = score(L);
      for (let round = 0; round < 12; round++) {
        let improved = false;
        for (const s of SLOTS) {
          if (locked.has(s)) continue;
          const cur = L[s] || null; let pick = cur, ps = best;
          for (const c of [null, ...cands[KIND(s)]]) {
            if (c === cur || !ok(L, s, c)) continue;
            L[s] = c; const sc = score(L);
            if (sc > ps * (1 + 1e-12)) { ps = sc; pick = c; }
          }
          L[s] = pick; fix(L);
          if (ps > best * (1 + 1e-12)) { best = ps; improved = true; }
        }
        const [b2, i2] = pairPass(L, best, locked); best = b2; if (i2) improved = true;
        if (!improved) break;
      }
      return { L, s: best };
    }
    const results = [ascent({})];
    // Seeds built around each set so the search can find set bonuses that single swaps would never reach.
    const byId = new Map(Object.values(cands).flat().map(c => [c.id, c]));
    for (const set of Object.values(sets)) {
      const bySlot = {};
      for (const c of set.pieces.map(p => byId.get(p)).filter(Boolean)) (bySlot[c.slot] = bySlot[c.slot] || []).push(c);
      const pool = Object.values(bySlot).flatMap(arr => arr[0].slot === 'ring' || arr.length === 1 ? arr : [arr.map(c => [c, score(place({}, [c]))]).sort((a, b) => b[1] - a[1])[0][0]]);
      if (pool.length < 2) continue;
      const sizes = new Set([...Object.keys(set.cum).map(Number), pool.length].filter(n => n >= 2 && n <= pool.length));
      for (const n of sizes) {
        // Try every way of picking n set pieces (the best 60 by a quick score if there are more), each with the rest of the loadout filled in around it.
        const subs = [...subsets(pool, n)].map(sub => [sub, score(place({}, sub))]).sort((a, b) => b[1] - a[1]).slice(0, 60);
        let top = null;
        for (const [sub] of subs) { const L0 = place({}, sub), a = ascent(L0, new Set(SLOTS.filter(s => L0[s]))); results.push(a); if (!top || a.s > top.s) top = a; }
        if (top) results.push(ascent(top.L));
      }
    }
    // Random starting loadouts (fixed seed, so the answer never changes between runs) to escape local optima.
    let seed = 20240607; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (let k = 0; k < restarts; k++) {
      const L0 = {}, p = 0.3 + rnd() * 0.6;
      for (const s of SLOTS) { const list = cands[KIND(s)]; if (list.length && rnd() < p) { const c = list[Math.floor(rnd() * list.length)]; if (ok(L0, s, c)) L0[s] = c; } }
      results.push(ascent(fix(L0)));
    }
    results.sort((a, b) => b.s - a.s);
    const L = results[0].L, tot = totals(L, sets), res = evaluate(tot.t, ctx), base = M(res), alts = {};
    // Next-best alternatives per slot, swapped into the final loadout one at a time.
    for (const s of SLOTS) {
      const list = [];
      for (const c of cands[KIND(s)]) {
        if ((L[s] && c.id === L[s].id) || !ok(L, s, c)) continue;
        list.push([c, score({ ...L, [s]: c }) / base - 1]);
      }
      list.sort((a, b) => b[1] - a[1]); alts[s] = list.slice(0, 3);
    }
    return { L, totals: tot.t, sets: tot.sets, result: res, score: base, alts };
  }

  // Starting stats: 5 in everything plus 5 points per level above 1, spent as the preset says.
  function basePoints(level, dtype, preset, custom) {
    const pts = 5 * Math.max(0, level - 1), dmg = dtype === 'mag' ? 'wis' : 'str', b = { str: 5, vit: 5, wis: 5, agi: 5 };
    if (preset === 'custom') { for (const k of ['str', 'vit', 'wis', 'agi']) b[k] += Math.max(0, Math.floor(custom[k] || 0)); return b; }
    const split = { dmg: [1, 0], dmgvit: [.75, 0], mixed: [.6, .2] }[preset] || [1, 0];
    const d = Math.floor(pts * split[0]), a = Math.floor(pts * split[1]);
    b[dmg] += d; b.agi += a; b.vit += pts - d - a;
    return b;
  }
  const api = { VK, SLOTS, KIND, totals, evaluate, candidates, search, basePoints, METRICS, threatDps, hitChance, mitigate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BIS = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
