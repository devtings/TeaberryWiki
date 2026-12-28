// Best-in-slot finder UI. The search and scoring live in bis-core.js (tested against the game's own stat code).
(function () {
  const D = window.BISDATA, B = window.BIS, $ = id => document.getElementById(id);
  const nf = (v, d = 0) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SLOT_LABEL = { weapon: 'Weapon', helmet: 'Hat', top: 'Top', bottom: 'Bottom', shoes: 'Shoes', gloves: 'Gloves', cape: 'Cape', belt: 'Belt', ring1: 'Ring', ring2: 'Ring', pendant: 'Pendant', earring: 'Earring', trinket: 'Trinket', face: 'Face', eye: 'Eye' };
  const STAT = { physAttack: 'Phys ATK', magAttack: 'Mag ATK', attack: 'ATK', accuracy: 'Accuracy', avoidability: 'Avoid', str: 'STR', vit: 'VIT', wis: 'WIS', agi: 'AGI', critDamage: 'Crit dmg', critChance: 'Crit %', defense: 'DEF', hp: 'HP', mp: 'MP', speed: 'Speed', jump: 'Jump', maxHp: 'Max HP (ignored by the game)' };
  D.classes.forEach(c => $('cls').append(new Option(c.label, c.id)));
  D.order.forEach((r, i) => $('rarity').append(new Option(cap(r), i)));
  $('rarity').value = 3; $('cls').value = 'swordsman';
  const nameOf = id => D.names[id] || [id, null];
  const itemLink = id => { const [n, u] = nameOf(id); return u ? `<a href="${u}">${esc(n)}</a>` : esc(n); };
  function statText(c) {
    const g = D.gear[c.id], k = g.rar.indexOf(c.rar), list = g.st[k] || [];
    return list.map(([s, lo, hi]) => `${STAT[s] || s} ${lo === hi ? nf(lo) : nf(lo) + '-' + nf(hi)}`).join(', ');
  }
  function run() {
    const level = Math.max(1, Math.min(200, Math.floor(Number($('level').value) || 1))), cls = $('cls').value, def = D.classes.find(c => c.id === cls).dtype;
    const dtype = $('dtype').value === 'auto' ? def : $('dtype').value, metric = $('metric').value;
    $('customrow').hidden = $('alloc').value !== 'custom';
    const base = B.basePoints(level, dtype, $('alloc').value, { str: Number($('cstr').value), vit: Number($('cvit').value), wis: Number($('cwis').value), agi: Number($('cagi').value) });
    const cands = B.candidates(D.gear, D.order, { cls, level, parent: D.parent, capRarity: Number($('rarity').value), roll: $('roll').value });
    const t0 = performance.now(), r = B.search(cands, D.sets, { level, base, dtype }, metric), ms = performance.now() - t0, R = r.result, rng = R[dtype];
    const row = (k, v, note = '') => `<tr><th>${k}</th><td>${v}</td><td class="muted">${note}</td></tr>`;
    const pts = 5 * (level - 1);
    let out = `<h3>Result for a level ${level} ${esc(D.classes.find(c => c.id === cls).label)}</h3><table class="calc">` +
      row('Damage per hit (average)', nf((rng.min + rng.max) / 2), `${dtype === 'mag' ? 'magical' : 'physical'}, range ${nf(rng.min)} - ${nf(rng.max)}`) +
      row('Crit chance / multiplier', `${nf(R.critChance, 1)}% / x${nf(R.minCrit, 2)}-x${nf(R.maxCrit, 2)}`) +
      row('Damage per second', nf(R.dps), `a basic attack every ${R.cd} ms (${nf(R.speed, 1)}% attack speed), crits averaged`) +
      row('Max HP / Defense', `${nf(R.hp)} / ${nf(R.def)}`, `effective HP ${nf(R.ehp)} against a level ${level} monster`) +
      row('Accuracy / Avoidability', `${nf(R.acc)} / ${nf(R.avoid)}`) +
      row('STR / VIT / WIS / AGI', `${nf(R.str)} / ${nf(R.vit)} / ${nf(R.wis)} / ${nf(R.agi)}`, `includes ${nf(pts)} stat points as set above and gear bonuses`) + `</table>`;
    if (r.sets.length) out += `<p><b>Set bonuses active:</b> ${r.sets.map(s => `${esc(s.name)} (${s.n} of ${s.of} pieces)`).join(', ')}</p>`;
    out += `<h3>Loadout</h3><table class="calc bis"><thead><tr><th>Slot</th><th>Item</th><th>Rarity</th><th>Lv</th><th>Stats at this rarity (min-max)</th><th>Next best alternatives (score change)</th></tr></thead><tbody>`;
    for (const s of B.SLOTS) {
      const c = r.L[s], alts = (r.alts[s] || []).map(([a, d]) => `${itemLink(a.id)} <span class="muted">(${d >= 0 ? '+' : ''}${nf(d * 100, 1)}%)</span>`).join('<br>');
      if (c) out += `<tr><th>${SLOT_LABEL[s]}</th><td>${itemLink(c.id)}</td><td class="r-${c.rar}">${cap(c.rar)}</td><td>${c.lv}</td><td>${statText(c)}</td><td>${alts}</td></tr>`;
      else {
        const why = s === 'bottom' && r.L.top && r.L.top.ov ? 'Not needed: your top is an overall' : !cands[B.KIND(s)].length ? 'Nothing you can wear yet' : 'Nothing improves the score';
        out += `<tr><th>${SLOT_LABEL[s]}</th><td colspan="4" class="muted">${why}</td><td>${alts}</td></tr>`;
      }
    }
    out += `</tbody></table><p class="muted">Searched ${nf(Object.values(cands).flat().length)} wearable items in ${nf(ms)} ms. The alternatives column swaps each one into the finished loadout on its own, so set bonuses can make a "worse" item look better or worse than it would alone.</p>`;
    $('out').innerHTML = out;
  }
  let timer; for (const el of document.querySelectorAll('#bis input, #bis select')) el.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 150); });
  run();
})();
