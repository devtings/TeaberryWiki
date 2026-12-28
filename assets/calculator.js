// Damage calculator. Maths lives in formulas.js (tested against the game's own code); this file only reads inputs and prints results.
(function () {
  const F = window.TBF, D = window.CALC, $ = id => document.getElementById(id);
  const num = id => Number($(id).value) || 0;
  const nf = (v, d = 0) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const mSel = $('monster'), sSel = $('skill'), lSel = $('skilllevel');
  mSel.append(new Option('(none: show my stats only)', ''));
  D.monsters.forEach((m, i) => mSel.append(new Option(`Lv ${m.level}  ${m.name}${m.boss ? ' [boss]' : ''}`, i)));
  sSel.append(new Option('Basic attack / manual multiplier', ''));
  D.skills.forEach((s, i) => sSel.append(new Option(`${s.cls}: ${s.name}`, i)));
  function fillLevels() {
    lSel.textContent = ''; const s = D.skills[sSel.value];
    if (!s) { lSel.disabled = true; return; }
    lSel.disabled = false; s.levels.forEach((l, i) => lSel.append(new Option(`Level ${i + 1}`, i))); lSel.value = s.levels.length - 1; applySkill();
  }
  function applySkill() {
    const s = D.skills[sSel.value]; if (!s) return; const l = s.levels[lSel.value];
    $('mult').value = Math.round(l.m * 100); $('element').value = s.element || ''; $('hits').value = l.hits || s.hits || 1;
    $('skillcd').value = l.cd || s.cd || 0; if (s.best) $('dtype').value = 'best'; else if (s.damageType === 'magical' || s.damageType === 'physical') $('dtype').value = s.damageType === 'magical' ? 'mag' : 'phys';
  }
  sSel.addEventListener('change', fillLevels); lSel.addEventListener('change', applySkill);
  const row = (k, v, note = '') => `<tr><th>${k}</th><td>${v}</td><td class="muted">${note}</td></tr>`;
  function run() {
    const lvl = num('level'), strI = num('strI'), wisI = num('wisI'), agiI = num('agiI');
    const str = strI + num('strG'), wis = wisI + num('wisG'), agi = agiI + num('agiG');
    const r = F.damageRange({ str, wis, agi, attack: num('attack'), physAttack: num('physAttack'), magAttack: num('magAttack'), attackPct: num('attackPct'), physPct: num('physPct'), magPct: num('magPct'),
      baseCrit: 5, bonusCrit: num('critBonus'), baseMinCrit: 1.5, bonusMinCrit: num('minCritBonus'), baseMaxCrit: 2.5, bonusMaxCrit: num('maxCritBonus') });
    const kind = $('dtype').value === 'best' ? (r.mag.max > r.phys.max ? 'mag' : 'phys') : $('dtype').value, rng = r[kind]; // "best" skills (Divine Reckoning, Vanguard's Piercing Advance ...) use whichever range is higher, like rollAttackDamage in the game
    const acc = 3 + num('accBonus') + F.strToAccuracy(str) + lvl, avoid = F.finalAvoid(3 + num('avoidBonus') + lvl, agi, agiI);
    const speed = num('speedBonus') + F.agiToAttackSpeedPercent(agiI) + F.gearAgiAttackSpeedPercent(num('agiG')), cd = F.attackCooldownMs(speed);
    const mult = num('mult') / 100, hits = Math.max(1, num('hits')), skillCd = F.skillCooldownMs(num('skillcd'), wis), cast = Math.max(cd, skillCd);
    const m = D.monsters[mSel.value], el = $('element').value;
    const elemPct = el ? num('elemDmg') : 0, avgCrit = (r.minCrit + r.maxCrit) / 2;
    let out = `<h3>Your character</h3><table class="calc">` +
      row('Damage per hit (before modifiers)', `${nf(rng.min * mult)} - ${nf(rng.max * mult)}`, `${kind === 'mag' ? 'magical' : 'physical'}${$('dtype').value === 'best' ? ' (the higher of the two)' : ''} range ${nf(rng.min)} - ${nf(rng.max)} x skill multiplier`) +
      row('Crit chance', nf(r.critChance, 1) + '%', 'soft cap above 30%, hard cap 60%') +
      row('Crit multiplier', `x${nf(r.minCrit, 2)} - x${nf(r.maxCrit, 2)}`) +
      row('Accuracy / Avoidability', `${nf(acc)} / ${nf(avoid)}`) +
      row('Attack speed', nf(speed, 1) + '%', `basic attack every ${cd} ms`) +
      row('Time per cast', `${cast} ms`, skillCd > cd ? `limited by skill cooldown (${skillCd} ms)` : 'limited by the global attack gap') + `</table>`;
    if (m) {
      const boss = !!m.boss, pen = F.levelPenalty(lvl, m.level, $('worldbreaker').checked), em = F.elementMultiplier(el, m);
      const bossM = boss ? 1 + num('bossDmg') / 100 : 1, k = mult * (1 + elemPct / 100) * pen * bossM * em;
      const cc = F.critChanceVs(r.critChance, m.crit || 0, num('critPen')) / 100, hit = F.playerHitChance(lvl, m.level, m.req || 0, acc, boss) / 100;
      const avg = (rng.min + rng.max) / 2 * k, perHit = avg * (1 + cc * (avgCrit - 1)), perCast = perHit * hits * hit;
      const casts = perCast > 0 ? m.hp / perCast : Infinity;
      const mHit = F.monsterHitChance(lvl, m.level, m.acc, avoid) / 100, taken = F.monsterDamageTaken(m.dmg, num('defense'), m.level, num('maxHp'), !!m.noCap);
      const takenR = Math.max(1, Math.floor(taken * (1 - num('reduction') / 100))), red = F.defenseReduction(num('defense'), m.level);
      out += `<h3>Against ${m.name} (level ${m.level}, ${nf(m.hp)} HP)</h3><table class="calc">` +
        row('Your hit chance', nf(hit * 100, 1) + '%', m.req ? `monster requires ${m.req} accuracy; you have ${nf(acc)}` : 'no accuracy requirement') +
        row('Modifiers on your damage', `x${nf(k / mult, 3)}`, `${pen < 1 ? 'level penalty ' + nf((1 - pen) * 100) + '%; ' : ''}${em !== 1 ? 'element x' + em + '; ' : ''}${boss && bossM !== 1 ? 'boss damage; ' : ''}`.replace(/; $/, '') || 'none') +
        row('Crit chance on this target', nf(cc * 100, 1) + '%', m.crit ? `monster crit resistance ${m.crit}` : '') +
        row('Average damage per hit', nf(avg), `crit hit about ${nf(avg * avgCrit)}`) +
        row('Expected damage per cast', nf(perCast), `${hits} hit${hits > 1 ? 's' : ''} x hit chance x crits`) +
        row('Casts to kill (expected)', Number.isFinite(casts) ? nf(Math.ceil(casts)) : 'never', Number.isFinite(casts) ? `about ${nf(Math.ceil(casts) * cast / 1000, 1)} s at one target` : '') +
        `</table><h3>${m.name} hitting you</h3><table class="calc">` +
        row('Its hit chance on you', nf(mHit * 100, 1) + '%', `accuracy ${m.acc} vs your avoidability ${nf(avoid)}`) +
        row('Damage per touch', nf(takenR), `${nf(m.dmg)} raw, defense removes ${nf(red * 100, 1)}%${m.noCap || !num('maxHp') ? '' : ', capped at ' + nf(num('maxHp') * 0.35) + ' (35% of max HP)'}`) +
        row('Touches to kill you', num('maxHp') > 0 ? nf(Math.ceil(num('maxHp') / takenR)) : '?') + `</table>`;
    }
    $('out').innerHTML = out;
  }
  for (const el of document.querySelectorAll('#calc input, #calc select')) el.addEventListener('input', run);
  fillLevels(); run();
})();
