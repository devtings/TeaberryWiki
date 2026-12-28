// Teaberry combat maths, ported from the game's own code. Used by the Formulas page, the Calculator and the test.
// Sources (reference/jsdumps-decoded): 002_teaberry-modules.js (stat model, damage range, crit), 082_player.js (hit chance, attack speed,
// cooldowns), 087_game.js (hit pipeline, monster contact damage), 029_data_element-data..js (elements).
(function (root) {
  const c0 = v => Math.max(0, Number(v) || 0);
  const knee = (x, per, at) => Math.min(c0(x), at) * per + Math.max(0, c0(x) - at) * per * 0.5; // full rate up to `at`, half rate after
  const F = {
    // ---- stats ----
    vitToMaxHp: v => Math.floor(c0(v) <= 300 ? c0(v) * 10 : 3000 + (c0(v) - 300) * 5),
    vitToDefense: v => Math.floor(c0(v) / 25),
    vitToPercent: v => knee(v, 0.14, 275),
    wisToMaxMp: w => Math.floor(c0(w) * 0.75),
    wisEfficiency: w => Math.min(0.25, c0(w) * 0.0004),
    strToAccuracy: s => Math.floor(c0(s) / 50),
    agiToAvoidability: a => Math.floor(c0(a) / 50),
    agiToAvoidPercent: a => knee(a, 0.17, 250),
    agiToAttackSpeedPercent: a => knee(a, 0.06, 250),
    gearAgiAttackSpeedPercent: g => knee(g, 0.015, 250), // AGI printed on worn gear (item stats only, not set bonuses): 0.015% each, half after 250. New in the Dec 2026 update.
    agiToCritChance: a => c0(a) / 60,
    finalMaxHp: (base, vit, pct = 0, vitForPct = vit) => Math.floor((base + F.vitToMaxHp(vit)) * (1 + (pct + F.vitToPercent(vitForPct)) / 100)),
    finalDefense: (base, vit, pct = 0, vitForPct = vit) => Math.max(0, Math.floor((base + F.vitToDefense(vit)) * (1 + (pct + F.vitToPercent(vitForPct)) / 100))),
    finalAvoid: (base, agi, agiForPct = agi) => Math.floor((base + F.agiToAvoidability(agi)) * (1 + F.agiToAvoidPercent(agiForPct) / 100)),
    // ---- damage range of one hit, before skill multiplier ----
    // i: str, wis, agi (totals), attack/physAttack/magAttack (flat), attackPct/physPct/magPct, baseCrit, bonusCrit, baseMinCrit, bonusMinCrit, baseMaxCrit, bonusMaxCrit
    damageRange(i) {
      const str = c0(i.str), wis = c0(i.wis), pool = { phys: str + wis * 0.25, mag: wis + str * 0.25 };
      const all = 1 + c0(i.attackPct) / 100;
      const range = (base, flat, statBonus, typePct) => {
        const f = (lo) => Math.floor((base * lo + flat * 1.3) * all * (1 + typePct / 100) * (1 + statBonus));
        return { min: f(0.9), max: f(1.1) };
      };
      const phys = range(pool.phys * 0.65, c0(i.attack) + c0(i.physAttack), str * 0.18 / 100, c0(i.physPct));
      const mag = range(pool.mag * 0.65, c0(i.attack) + c0(i.magAttack), wis * 0.18 / 100, c0(i.magPct));
      const raw = c0(i.baseCrit) + F.agiToCritChance(i.agi) + c0(i.bonusCrit), over = Math.max(0, raw - 30);
      return { phys, mag,
        critChance: Math.min(60, Math.min(raw, 30) + over * 0.3),
        minCrit: (Number(i.baseMinCrit) || 0) + (Number(i.bonusMinCrit) || 0) / 100 + Math.min(0.3, over * 0.002),
        maxCrit: (Number(i.baseMaxCrit) || 0) + (Number(i.bonusMaxCrit) || 0) / 100 };
    },
    // ---- modifiers ----
    levelPenalty: (playerLevel, monsterLevel, worldbreaker = false) => {
      const d = monsterLevel - playerLevel; if (d <= 5) return 1;
      let p = Math.min(0.85, (d - 5) * 0.04); if (worldbreaker) p *= 0.7; return 1 - p;
    },
    elementMultiplier: (element, monster, weaknessBonus = 0, resistIgnore = 0) => {
      const e = monster && monster.elements; if (!element || !e) return 1;
      if ((e.weak || []).includes(element)) return 1.25 + c0(weaknessBonus) / 100;
      if ((e.resist || []).includes(element)) return 0.75 + 0.25 * Math.min(100, c0(resistIgnore)) / 100;
      return 1;
    },
    critChanceVs: (critChance, monsterCritResist, critPen) => Math.max(5, critChance - Math.max(0, c0(monsterCritResist) - c0(critPen))),
    // ---- your hit chance against a monster (%) ----
    playerHitChance(playerLevel, monsterLevel, reqAccuracy, finalAccuracy, isBoss = false) {
      const diff = playerLevel - monsterLevel; let chance = 100;
      if (diff < 0) {
        const n = -diff; let p = n <= 10 ? n * 4 : n <= 20 ? 40 + (n - 10) * 2.5 : 65 + (n - 20) * 1.5;
        if (isBoss) p += n; chance = Math.max(0, 100 - p);
      }
      if (c0(reqAccuracy) > 0) { const r = c0(finalAccuracy) / reqAccuracy; const k = r > 0 ? Math.pow(r, 1.5) : 0; chance = Math.min(chance, r > 0 ? 100 * k / (k + 0.1) : 0); }
      if (diff > -10) chance = Math.max(5, chance);
      return chance;
    },
    // ---- a monster touching you ----
    monsterHitChance(playerLevel, monsterLevel, monsterAccuracy, avoidability) {
      const byLevel = Math.max(5, 100 - 4 * Math.max(0, playerLevel - monsterLevel));
      const r = Math.pow(monsterAccuracy / Math.max(1, avoidability), 1.8), cap = Math.max(5, Math.min(95, 100 * r / (r + 0.14)));
      return Math.min(byLevel, cap);
    },
    defenseReduction: (def, monsterLevel) => { const d = c0(def); return Math.min(0.75, d / (d + 40 + 3 * Math.max(1, monsterLevel || 1))); },
    monsterDamageTaken: (raw, def, monsterLevel, maxHp, noCap = false) => {
      let v = c0(raw) * (1 - F.defenseReduction(def, monsterLevel));
      if (!noCap && maxHp > 0) v = Math.min(v, maxHp * 0.35);
      return Math.max(1, Math.floor(v));
    },
    // ---- attack speed ----
    attackCooldownMs: boost => boost > 0 ? Math.max(100, Math.floor(500 * (1 - boost / 100))) : 500,
    skillCooldownMs: (cooldown, wis) => Math.max(0, Math.round(cooldown * (1 - F.wisEfficiency(wis)))),
    // ---- experience ----
    expToLevel: level => { let e = 100; for (let l = 2; l <= level; l++) e = Math.floor(e * (l <= 30 ? 1.3 : l <= 60 ? 1.22 : l <= 80 ? 1.15 : l <= 120 ? 1.12 : 1.1)); return e; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = F; else root.TBF = F;
})(typeof globalThis !== 'undefined' ? globalThis : this);
