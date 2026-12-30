const svg = document.querySelector('#ptree svg'), q = document.getElementById('pq'), type = document.getElementById('ptype'), stat = document.getElementById('pstat'), count = document.getElementById('pcount'), tree = document.getElementById('ptree');
const rows = [...document.querySelectorAll('#ptable tbody tr')], dots = new Map([...tree.querySelectorAll('circle')].map(c => [c.dataset.id, c]));
// Words players might use that the data spells differently.
const SYN = { bleed: ['blood damage'], bleeding: ['blood damage'], crit: ['critical'], hp: ['max hp'], health: ['max hp'], life: ['max hp'], mp: ['max mp'], mana: ['max mp'], dmg: ['damage'], regen: ['regenerate'], gold: ['gold find'], drops: ['drop rate'], loot: ['drop rate'], ice: ['frost'], cold: ['frost'], freeze: ['frost'], burn: ['fire'], shock: ['lightning'], dodge: ['avoid', 'dodge'], evasion: ['avoid'], armor: ['defense'], armour: ['defense'], pen: ['penetration'], boss: ['boss'], speed: ['attack speed'], str: ['strength', 'str'], agi: ['agility', 'agi'], wis: ['wisdom', 'wis'], vit: ['vitality', 'vit'] };
function hit(row, words) {
  if (type.value && row.dataset.type !== type.value) return false;
  if (stat.value && !(' ' + row.dataset.stats + ' ').includes(' ' + stat.value + ' ')) return false;
  return words.every(w => row.dataset.hay.includes(w) || (SYN[w] ?? []).some(s => row.dataset.hay.includes(s)));
}
function run() {
  const words = q.value.toLowerCase().split(/\s+/).filter(Boolean), on = words.length || type.value || stat.value;
  let n = 0;
  for (const r of rows) { const ok = hit(r, words); r.hidden = !ok; if (ok) n++; dots.get(r.dataset.id)?.classList.toggle('hit', !!ok); }
  tree.classList.toggle('filtering', !!on);
  const lit = [...dots.values()].filter(c => c.classList.contains('hit'));
  if (on && lit.length && lit.length < rows.length) { // bring the matches into view
    const ys = lit.map(c => Number(c.getAttribute('cy'))), xs = lit.map(c => Number(c.getAttribute('cx'))), k = svg.clientWidth / 1840;
    tree.scrollTo({ top: ((Math.min(...ys) + Math.max(...ys)) / 2 + 1160) * k - tree.clientHeight / 2, left: ((Math.min(...xs) + Math.max(...xs)) / 2 + 920) * k - tree.clientWidth / 2 });
  }
  count.textContent = on ? `${n} of ${rows.length} nodes match` : `${rows.length} nodes`;
}
for (const el of [q, type, stat]) el.addEventListener('input', run);
// Build highlight: passives.html?build=<class>-<level> lights the nodes a best DPS build allocates.
const pick = document.getElementById('pbuild'), builds = window.BUILD_TREES ?? {};
function showBuild(key) {
  const b = builds[key], on = new Set(b ? ['start', ...b.ids] : []), info = document.getElementById('pbuildinfo');
  for (const [id, c] of dots) { c.classList.toggle('alloc', on.has(id)); c.nextElementSibling?.classList.toggle('alloc', on.has(id) && !c.classList.contains('small')); }
  for (const l of tree.querySelectorAll('line')) l.classList.toggle('alloc', on.has(l.dataset.a) && on.has(l.dataset.b));
  tree.classList.toggle('build', !!b);
  info.textContent = '';
  if (!b) return;
  const a = document.createElement('a'); a.href = b.page; a.textContent = 'Back to the ' + b.label + ' build';
  info.append(b.ids.length + ' nodes allocated. ', a);
}
if (pick) {
  for (const [key, b] of Object.entries(builds)) pick.append(new Option(b.label, key));
  pick.addEventListener('change', () => { history.replaceState(null, '', pick.value ? '?build=' + pick.value : location.pathname); showBuild(pick.value); });
  const asked = new URLSearchParams(location.search).get('build');
  if (builds[asked]) { pick.value = asked; showBuild(asked); }
}
document.getElementById('preset').addEventListener('click', () => { q.value = ''; type.value = ''; stat.value = ''; run(); });
let zoom = 1;
for (const b of document.querySelectorAll('[data-zoom]')) b.addEventListener('click', () => { zoom = Math.min(4, Math.max(1, zoom * Number(b.dataset.zoom))); svg.style.width = `${zoom * 100}%`; });
tree.addEventListener('click', e => {
  const id = e.target.dataset?.id; if (!id) return;
  const row = document.getElementById('node-' + id); if (!row) return;
  row.hidden = false; row.scrollIntoView({ block: 'center' }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1500);
});
run();
