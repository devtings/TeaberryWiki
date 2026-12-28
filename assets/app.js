const root = document.body.dataset.root;
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---- search boxes (header and home page): arrow keys, Enter, "/" to focus, Esc to close ---- */
const boxes = $$('.search').map(wrap => ({ box: $('input', wrap), out: $('.results', wrap), active: -1 }));
function bindSearch(S) {
  const { box, out } = S;
  const setActive = i => { const items = $$('a', out); items.forEach(a => a.classList.remove('on')); S.active = items.length ? (i + items.length) % items.length : -1; if (S.active >= 0) { items[S.active].classList.add('on'); items[S.active].scrollIntoView({ block: 'nearest' }); } };
  box.addEventListener('input', () => {
    const q = box.value.trim().toLowerCase(); out.textContent = ''; S.active = -1;
    if (q.length < 2) return;
    const words = q.split(/\s+/);
    const hits = SEARCH.filter(e => { const n = e[0].toLowerCase(); return words.every(w => n.includes(w)); });
    hits.sort((a, b) => { const x = a[0].toLowerCase(), y = b[0].toLowerCase(); return (y === q) - (x === q) || y.startsWith(q) - x.startsWith(q) || (a[1] === 'Page') - (b[1] === 'Page') || x.length - y.length; });
    for (const [name, kind, url] of hits.slice(0, 40)) {
      const a = document.createElement('a'); a.href = root + url; a.setAttribute('role', 'option');
      const s = document.createElement('small'); s.textContent = kind;
      a.append(name, s); out.append(a);
    }
    if (!out.firstChild) { const d = document.createElement('div'); d.className = 'none'; d.textContent = 'Nothing found'; out.append(d); }
  });
  box.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(S.active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(S.active - 1); }
    else if (e.key === 'Enter') { const a = $$('a', out)[Math.max(S.active, 0)]; if (a) location.href = a.href; }
    else if (e.key === 'Escape') { box.value = ''; out.textContent = ''; box.blur(); }
  });
}
boxes.forEach(bindSearch);
document.addEventListener('click', e => { if (!e.target.closest('.search')) for (const S of boxes) S.out.textContent = ''; });
document.addEventListener('keydown', e => { if (e.key === '/' && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) { e.preventDefault(); const t = (boxes.find(S => S.box.classList.contains('bigsearch')) ?? boxes[0]).box; t.focus(); t.select(); } });

/* ---- menu: one group open at a time, hamburger on small screens ---- */
const nav = $('#nav'), btn = $('.menu-btn');
btn.addEventListener('click', () => { const open = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', open); });
const groups = $$('details.grp', nav);
for (const g of groups) g.addEventListener('toggle', () => { if (g.open) for (const o of groups) if (o !== g) o.open = false; });
document.addEventListener('click', e => { if (!e.target.closest('nav')) for (const g of groups) g.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') for (const g of groups) g.open = false; });

/* ---- tables: text filter, drop-down filters, sort, row count, "show more" ---- */
const cellText = c => c.textContent.trim().replace(/\s+/g, ' ');
for (const box of $$('.tbl')) {
  const table = $('table', box), body = table.tBodies[0], rows = [...body.rows], input = $('input.filter', box), count = $('.count', box);
  const limit = +box.dataset.limit || 0, facetCols = (box.dataset.facets || '').split(',').filter(Boolean).map(Number), facetSel = [];
  const tools = $('.tools', box) || box.insertBefore(Object.assign(document.createElement('div'), { className: 'tools' }), box.firstChild);
  for (const col of facetCols) {
    const vals = new Set(); for (const r of rows) { const v = cellText(r.cells[col]); if (v) vals.add(v); }
    if (vals.size < 2 || vals.size > 60) continue;
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Filter by ' + cellText(table.tHead.rows[0].cells[col]));
    sel.append(new Option('All ' + cellText(table.tHead.rows[0].cells[col]).toLowerCase() || 'all', ''));
    for (const v of [...vals].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) sel.append(new Option(v, v));
    sel.dataset.col = col; tools.insertBefore(sel, count || null); facetSel.push(sel);
    sel.addEventListener('change', apply);
  }
  let shown = limit;
  const more = document.createElement('button'); more.type = 'button'; more.className = 'more'; more.hidden = true; box.append(more);
  more.addEventListener('click', () => { shown += limit; apply(); });
  function apply() {
    const q = input ? input.value.toLowerCase().trim() : '', words = q.split(/\s+/).filter(Boolean);
    let n = 0, total = 0;
    for (const r of rows) {
      const t = r.textContent.toLowerCase();
      let ok = words.every(w => t.includes(w));
      for (const s of facetSel) if (ok && s.value && cellText(r.cells[+s.dataset.col]) !== s.value) ok = false;
      if (ok) total++;
      r.hidden = !ok || (limit && n >= shown); if (ok && !r.hidden) n++;
    }
    if (count) count.textContent = total === rows.length ? `${total.toLocaleString()} rows` : `${total.toLocaleString()} of ${rows.length.toLocaleString()}`;
    more.hidden = !(limit && total > shown); more.textContent = `Show ${Math.min(limit, total - shown).toLocaleString()} more (${(total - shown).toLocaleString()} left)`;
  }
  if (input) input.addEventListener('input', () => { shown = limit; apply(); });
  apply();
  for (const th of $$('th', table)) if (table.classList.contains('sortable')) {
    const sort = () => {
      const i = th.cellIndex, dir = th.dataset.dir === '1' ? -1 : 1;
      for (const h of $$('th', table)) { delete h.dataset.dir; h.removeAttribute('aria-sort'); }
      th.dataset.dir = dir; th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
      const val = r => cellText(r.cells[i]).replace(/(\d),(?=\d{3})/g, '$1');
      rows.sort((a, b) => dir * val(a).localeCompare(val(b), undefined, { numeric: true })).forEach(r => body.append(r));
      shown = limit; apply();
    };
    th.addEventListener('click', sort); th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sort(); } });
  }
}

/* ---- long pages: "On this page" list ---- */
const heads = $$('main h2[id]');
if (heads.length >= 4 && !$('main .toc')) {
  const d = document.createElement('details'); d.className = 'toc'; d.open = innerWidth > 900;
  d.innerHTML = '<summary>On this page</summary>' + heads.map(h => `<a href="#${h.id}">${h.textContent}</a>`).join('');
  const first = heads[0]; first.parentNode.insertBefore(d, first);
}
if (location.hash) { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t) t.scrollIntoView(); }

/* ---- page view counter ---- */
(() => {
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = 'https://teaberrywiki.goatcounter.com/count';
  document.body.append(s);
})();
