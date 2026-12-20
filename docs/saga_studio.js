// Saga Studio Suite:
// 1. 🕰️ Tímavél ættarinnar (Interactive Year Slider 1700–2026 + Live Map Snapshot)
// 2. 🧬 Erfðafræði, Skyldleikastuðull (Malécot φ / Wright F) & Vænt DNA-deiling (cM)
// 3. 📖 Prentanleg ættarsögubók (1-Click Printable Heritage Book / PDF)
// 4. 🎯 Ættfræðispurningakeppni (Interactive 5-Mode Family Quiz)

(function () {
  'use strict';

  const SIG_ROOT_ID = 'I212097023483';
  const LOA_ROOT_ID = 'I272771958737';
  const AUTOSOMAL_CM_DIPLOID = 6800; // E[IBD cM] = 2 * phi * 6800 (parent-child phi=0.25 -> 3400 cM; 1st cousin -> 850 cM)

  const ICELAND_EVENTS = [
    { year: 1703, title: 'Fyrsta manntal í heimi', desc: 'Árni Magnússon og Páll Vídalín tóku manntal yfir alla Íslendinga (50.358 manns).' },
    { year: 1707, title: 'Stórabóla (1707–1709)', desc: 'Skæðasta bólusótt Íslandssögunnar; um þriðjungur þjóðarinnar lést.' },
    { year: 1783, title: 'Skaftáreldar & Móðuharðindin', desc: 'Eldgos í Lakagígum (1783–1784) ollu gríðarlegu mannfalli og búsifjum, sérstaklega í Skaftafellssýslum.' },
    { year: 1801, title: 'Manntalið 1801', desc: 'Íbúar landsins rúmlega 47 þúsund; mikilvægasta grunnheimild um 18. aldar forfeður.' },
    { year: 1845, title: 'Alþingi endurreist í Reykjavík', desc: 'Alþingi kom saman að nýju sem ráðgjafarþing í Reykjavík; 58.558 íbúar á Íslandi.' },
    { year: 1874, title: 'Þjóðhátíð & fyrsta stjórnarskráin', desc: 'Þúsund ára byggð fagnað og Íslendingar fengu sína fyrstu stjórnarskrá.' },
    { year: 1875, title: 'Öskjugosið mikla', desc: 'Mikið öskufall á Austur- og Norðurlandi hratt af stað miklum Vesturferðum.' },
    { year: 1904, title: 'Heimastjórn á Íslandi', desc: 'Hannes Hafstein varð fyrsti ráðherra Íslands búsettur í Reykjavík.' },
    { year: 1918, title: 'Fullveldi & Spænska veikin', desc: 'Ísland varð fullvalda ríki 1. desember; skæð influensa gekk yfir landið um haustið.' },
    { year: 1940, title: 'Hernám Breta & síðari heimsstyrjöldin', desc: 'Stórstígar breytingar í atvinnulífi, samgöngum og þéttbýlismyndun á Íslandi.' },
    { year: 1944, title: 'Lýðveldisstofnun á Þingvöllum', desc: '17. júní 1944 var Lýðveldið Ísland stofnað á Þingvöllum — sama ár fæddist Erla Þórhildur.' },
    { year: 1973, title: 'Heimaeyjargosið', desc: 'Eldgos hófst í Vestmannaeyjum 23. janúar 1973.' },
    { year: 1974, title: '1100 ára byggð — fæðingarár ykkar Lóu!', desc: 'Hringvegurinn opnaður yfir Skeiðarársand; bæði Sigurjón og Lóa fæddust þetta ár.' },
    { year: 2000, title: 'Aldamótin 2000', desc: 'Ný öld gekk í garð; internet- og erfðarannsóknaöldin í fullum blóma á Íslandi.' },
    { year: 2026, title: 'Nútíminn — 2026', desc: 'Fjölskyldurnar sameinaðar í Sögu með yfir 2.430 skráðum ættingjum.' }
  ];

  function esc(str) {
    if (typeof window.escapeHtmlSafe === 'function') return window.escapeHtmlSafe(str);
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function openDlg(id) {
    const dlg = document.getElementById(id);
    if (!dlg) return null;
    if (window.__sagaGeo && typeof window.__sagaGeo.showModalDialog === 'function') {
      window.__sagaGeo.showModalDialog(dlg);
    } else if (!dlg.open) {
      dlg.showModal();
    }
    return dlg;
  }

  function closeDlg(id) {
    const dlg = document.getElementById(id);
    if (!dlg) return;
    if (window.__sagaGeo && typeof window.__sagaGeo.closeModalDialog === 'function') {
      window.__sagaGeo.closeModalDialog(dlg);
    } else if (dlg.open) {
      dlg.close();
    }
  }

  function getActiveTree() {
    return (typeof window.getActiveTreeId === 'function' ? window.getActiveTreeId() : (window.state?.selectedTreeId || 'sigurjon'));
  }

  function parseYear(val, dateStr) {
    const m1 = String(val || '').match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
    if (m1) return Number(m1[1]);
    const m2 = String(dateStr || '').match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
    return m2 ? Number(m2[1]) : 0;
  }

  async function jumpTo(personId, dialogId) {
    closeDlg(dialogId);
    if (typeof window.jumpFromRelCalc === 'function') {
      await window.jumpFromRelCalc(personId);
    } else if (typeof window.selectPerson === 'function') {
      window.selectPerson(personId);
    }
  }
  window.sagaStudioJump = jumpTo;

  // =========================================================================
  // 1. 🕰️ TÍMAVÉL ÆTTARINNAR (TIME MACHINE SLIDER 1700–2026)
  // =========================================================================
  const tmState = {
    year: 1944,
    scope: 'both', // 'sigurjon' | 'loa' | 'both'
    onlyAncestors: false,
    playing: false,
    timer: null,
    graph: null,
    ancSets: { sigurjon: new Set(), loa: new Set() }
  };

  function getNearestEvent(yr) {
    let best = ICELAND_EVENTS[0];
    let bestDiff = Math.abs(yr - best.year);
    for (const ev of ICELAND_EVENTS) {
      const d = Math.abs(yr - ev.year);
      if (d < bestDiff) { best = ev; bestDiff = d; }
    }
    return { ev: best, diff: bestDiff };
  }

  function buildAncestorDepthMap(rootId, parentsMap, maxGen = 14) {
    const depth = new Map([[rootId, 0]]);
    const q = [rootId];
    while (q.length) {
      const cur = q.shift();
      const d = depth.get(cur);
      if (d >= maxGen) continue;
      for (const par of (parentsMap.get(cur) || [])) {
        if (!depth.has(par)) {
          depth.set(par, d + 1);
          q.push(par);
        }
      }
    }
    return depth;
  }

  function renderMiniTimeMapSVG(aliveList) {
    const geoApi = window.__sagaGeo;
    if (!geoApi) return '';
    const clusters = new Map();
    for (const item of aliveList) {
      const g = geoApi.geocodePlace(item.p.birth_place) || geoApi.geocodePlace(item.p.death_place);
      if (!g || g.abroad) continue;
      if (!clusters.has(g.label)) clusters.set(g.label, { geo: g, sig: 0, loa: 0, total: 0 });
      const c = clusters.get(g.label);
      c.total++;
      if (item.trees.has('sigurjon')) c.sig++;
      if (item.trees.has('loa')) c.loa++;
    }
    const icelandPath = geoApi.buildPolyPath(geoApi.ICELAND_OUTLINE_PTS);
    const glaciers = geoApi.GLACIERS.map(g => `<path d="${geoApi.buildPolyPath(g.pts)}" class="map-glacier"></path>`).join('');
    const dots = Array.from(clusters.values()).map(c => {
      const pt = geoApi.projectIceland(c.geo.lat, c.geo.lon);
      const r = Math.min(20, Math.max(7.5, 6 + Math.log2(c.total + 1) * 3.1));
      const fill = (c.sig > 0 && c.loa > 0) ? '#eab308' : (c.loa > 0 ? '#f472b6' : '#38bdf8');
      const shortNm = c.geo.label.split('/')[0].trim();
      return `
        <g>
          <title>${esc(shortNm)}: ${c.total} á lífi árið ${tmState.year}</title>
          <circle cx="${pt.x}" cy="${pt.y}" r="${(r + 4).toFixed(1)}" fill="${fill}" opacity="0.22"/>
          <circle cx="${pt.x}" cy="${pt.y}" r="${r.toFixed(1)}" fill="${fill}" opacity="0.88" stroke="#0b1018" stroke-width="1.3"/>
          <text x="${pt.x}" y="${(pt.y + 3.5).toFixed(1)}" text-anchor="middle" fill="#0b1018" font-size="10.5" font-weight="800">${c.total}</text>
        </g>
      `;
    }).join('');
    return `
      <svg viewBox="0 0 800 525" class="tm-mini-map" role="img" aria-label="Staðsetning ættingja á lífi árið ${tmState.year}">
        <rect x="0" y="0" width="800" height="525" rx="10" fill="#0b1018"/>
        <path d="${icelandPath}" fill="#172030" stroke="rgba(212,160,23,0.4)" stroke-width="1.5"/>
        ${glaciers}
        ${dots}
      </svg>
    `;
  }

  function renderTimeMachine() {
    const body = document.getElementById('tm-body');
    if (!body || !tmState.graph) return;
    const yr = tmState.year;
    const { peopleMap } = tmState.graph;

    const alive = [];
    let bornThisYear = 0;
    let diedThisYear = 0;

    for (const [pid, p] of peopleMap.entries()) {
      const trees = p.trees || new Set([p.tree_id || 'sigurjon']);
      if (tmState.scope === 'sigurjon' && !trees.has('sigurjon')) continue;
      if (tmState.scope === 'loa' && !trees.has('loa')) continue;

      const isSigAnc = tmState.ancSets.sigurjon.has(pid);
      const isLoaAnc = tmState.ancSets.loa.has(pid);
      const isAnc = (tmState.scope === 'sigurjon' && isSigAnc)
        || (tmState.scope === 'loa' && isLoaAnc)
        || (tmState.scope === 'both' && (isSigAnc || isLoaAnc));
      if (tmState.onlyAncestors && !isAnc) continue;

      const by = parseYear(p.birth_year, p.birth_date);
      const dy = parseYear(p.death_year, p.death_date);
      if (!by || by > yr) continue;

      // Guard against missing death_year on historic people
      let estDeath = dy;
      let isEstimated = false;
      if (!estDeath) {
        if (by <= 1922) {
          estDeath = by + 68;
          isEstimated = true;
        } else {
          estDeath = 2026;
        }
      }
      if (yr > estDeath) continue;

      const age = yr - by;
      if (age < 0 || age > 112) continue;
      if (by === yr) bornThisYear++;
      if (dy === yr) diedThisYear++;

      const ancGen = Math.min(
        tmState.ancSets.sigurjon.get(pid) ?? 99,
        tmState.ancSets.loa.get(pid) ?? 99
      );
      alive.push({ p, pid, trees, by, dy, age, isEstimated, isAnc, ancGen, bornNow: by === yr, diedNow: dy === yr });
    }

    // Sort: born/died this year first, then direct ancestors closest-first, then age desc
    alive.sort((a, b) => {
      const evA = (a.bornNow || a.diedNow) ? 0 : 1;
      const evB = (b.bornNow || b.diedNow) ? 0 : 1;
      if (evA !== evB) return evA - evB;
      if (a.isAnc !== b.isAnc) return a.isAnc ? -1 : 1;
      if (a.ancGen !== b.ancGen) return a.ancGen - b.ancGen;
      return b.age - a.age;
    });

    const avgAge = alive.length ? (alive.reduce((s, x) => s + x.age, 0) / alive.length).toFixed(1) : '–';
    const { ev, diff } = getNearestEvent(yr);
    const evBanner = diff <= 12
      ? `<div class="tm-event-banner"><strong>📜 ${ev.year} — ${esc(ev.title)}:</strong> ${esc(ev.desc)}</div>`
      : '';

    const presets = [1783, 1801, 1875, 1918, 1944, 1974, 2000, 2026];
    const mapSvg = renderMiniTimeMapSVG(alive);

    const cardsHtml = alive.slice(0, 80).map(item => {
      const tBadge = (item.trees.has('sigurjon') && item.trees.has('loa'))
        ? '<span class="rel-tree-badge both">S+L</span>'
        : (item.trees.has('loa') ? '<span class="rel-tree-badge loa">L</span>' : '<span class="rel-tree-badge sig">S</span>');
      const statusPill = item.bornNow
        ? '<span class="tm-pill tm-pill-born">🍼 Fædd(ur) þetta ár!</span>'
        : (item.diedNow
          ? `<span class="tm-pill tm-pill-died">🕊️ Lést ${item.age} ára</span>`
          : `<span class="tm-pill">${item.isEstimated ? '~' : ''}${item.age} ára</span>`);
      const ancTag = item.isAnc && item.ancGen > 0 && item.ancGen < 99 ? `<span class="tm-anc-tag">${item.ancGen}. liður</span>` : '';
      const pl = item.p.birth_place ? ` • ${item.p.birth_place.split(',')[0].trim()}` : '';
      return `
        <button type="button" class="tm-person-card" onclick="sagaStudioJump('${esc(item.pid)}', 'dialog-time-machine')">
          <div class="tm-pc-top">
            <span class="tm-pc-name">${tBadge} ${esc(item.p.name || '')}</span>
            ${statusPill}
          </div>
          <div class="tm-pc-sub">${ancTag} f. ${item.by}${item.dy ? ' – d. ' + item.dy : ''}${esc(pl)}</div>
        </button>
      `;
    }).join('');

    body.innerHTML = `
      <div class="studio-toolbar">
        <div class="qs-tree-pills">
          <button type="button" class="qs-tree-pill ${tmState.scope === 'sigurjon' ? 'active' : ''}" onclick="setTimeMachineScope('sigurjon')">🌳 Sigurjón</button>
          <button type="button" class="qs-tree-pill ${tmState.scope === 'loa' ? 'active' : ''}" onclick="setTimeMachineScope('loa')">🌳 Lóa</button>
          <button type="button" class="qs-tree-pill ${tmState.scope === 'both' ? 'active' : ''}" onclick="setTimeMachineScope('both')">💑 Báðir (S+L)</button>
        </div>
        <button type="button" class="qs-tree-pill ${tmState.onlyAncestors ? 'active' : ''}" onclick="toggleTimeMachineAncestors()">🏛️ Aðeins beinir forfeður</button>
        <button type="button" class="pc-trace-btn" onclick="toggleTimeMachinePlay()" style="margin-left:auto;">${tmState.playing ? '⏸ Stöðva' : '▶ Spila söguna'}</button>
      </div>

      <div class="tm-slider-panel">
        <div class="tm-year-row">
          <span class="tm-year-big" id="tm-year-display">${yr}</span>
          <div class="tm-preset-row">
            ${presets.map(py => `<button type="button" class="tm-preset-btn ${py === yr ? 'active' : ''}" onclick="setTimeMachineYear(${py})">${py}</button>`).join('')}
          </div>
        </div>
        <input type="range" id="tm-year-slider" class="tm-range" min="1700" max="2026" step="1" value="${yr}" oninput="setTimeMachineYear(this.value)">
        ${evBanner}
      </div>

      <div class="tm-kpi-row">
        <div class="tm-kpi"><div class="tm-kpi-val" style="color:var(--accent-gold);">${alive.length}</div><div class="tm-kpi-lbl">Á lífi árið ${yr}</div></div>
        <div class="tm-kpi"><div class="tm-kpi-val" style="color:#34d399;">${bornThisYear}</div><div class="tm-kpi-lbl">🍼 Fædd þetta ár</div></div>
        <div class="tm-kpi"><div class="tm-kpi-val" style="color:#f472b6;">${diedThisYear}</div><div class="tm-kpi-lbl">🕊️ Látin þetta ár</div></div>
        <div class="tm-kpi"><div class="tm-kpi-val" style="color:#7dd3fc;">${avgAge}</div><div class="tm-kpi-lbl">Meðalaldur (ár)</div></div>
      </div>

      <div class="tm-split-grid">
        <div class="tm-map-col">
          <div class="tm-col-hdr">🗺️ Dreifing á Íslandi árið ${yr} <small style="color:var(--text-muted);font-weight:400;">(🔵 S • 🩷 L • 🟡 S+L)</small></div>
          ${mapSvg}
        </div>
        <div class="tm-list-col">
          <div class="tm-col-hdr">👥 Ættingjar á lífi (${alive.length}${alive.length > 80 ? ', sýni efstu 80' : ''})</div>
          <div class="tm-people-list">${cardsHtml || '<div class="explore-empty">Enginn skráður á lífi á þessu ári.</div>'}</div>
        </div>
      </div>
    `;
  }

  window.setTimeMachineYear = function (yr) {
    tmState.year = Math.max(1700, Math.min(2026, Number(yr) || 1944));
    renderTimeMachine();
  };
  window.setTimeMachineScope = function (sc) {
    tmState.scope = sc || 'both';
    renderTimeMachine();
  };
  window.toggleTimeMachineAncestors = function () {
    tmState.onlyAncestors = !tmState.onlyAncestors;
    renderTimeMachine();
  };
  window.toggleTimeMachinePlay = function () {
    if (tmState.playing) {
      tmState.playing = false;
      if (tmState.timer) { clearInterval(tmState.timer); tmState.timer = null; }
      renderTimeMachine();
      return;
    }
    tmState.playing = true;
    if (tmState.year >= 2024) tmState.year = 1780;
    renderTimeMachine();
    tmState.timer = setInterval(() => {
      if (!document.getElementById('dialog-time-machine')?.open) {
        tmState.playing = false;
        clearInterval(tmState.timer);
        tmState.timer = null;
        return;
      }
      tmState.year = Math.min(2026, tmState.year + 4);
      if (tmState.year >= 2026) {
        tmState.playing = false;
        clearInterval(tmState.timer);
        tmState.timer = null;
      }
      renderTimeMachine();
    }, 650);
  };

  window.openTimeMachineModal = async function (startYear) {
    openDlg('dialog-time-machine');
    const body = document.getElementById('tm-body');
    if (body) body.innerHTML = '<div class="explore-empty">Hleð tímavél ættarinnar…</div>';
    if (startYear) tmState.year = Number(startYear);
    try {
      const g = await loadRelCalcGraph('all');
      tmState.graph = g;
      tmState.ancSets = {
        sigurjon: buildAncestorDepthMap(resolveRelCalcId(SIG_ROOT_ID), g.parentsMap, 14),
        loa: buildAncestorDepthMap(resolveRelCalcId(LOA_ROOT_ID), g.parentsMap, 14)
      };
      renderTimeMachine();
    } catch (e) {
      if (body) body.innerHTML = `<div class="explore-empty">Villa: ${esc(e.message)}</div>`;
    }
  };

  window.closeTimeMachineModal = function () {
    if (tmState.timer) { clearInterval(tmState.timer); tmState.timer = null; }
    tmState.playing = false;
    closeDlg('dialog-time-machine');
  };

  // =========================================================================
  // 2. 🧬 ERFÐAFRÆÐI, MALÉCOT φ / WRIGHT F & VÆNT DNA-DEILING (cM)
  // =========================================================================
  const dnaState = {
    graph: null,
    parentPairMap: new Map(), // id -> [father|null, mother|null]
    rankMap: new Map(),       // topological rank (older = smaller rank)
    phiMemo: new Map(),       // "a|b" -> exact Malécot kinship coefficient φ(a, b)
    focusRoot: 'sigurjon',    // 'sigurjon' | 'loa'
    pairA: SIG_ROOT_ID,
    pairB: LOA_ROOT_ID
  };

  function prepareKinshipEngine(g) {
    const parentPairMap = new Map();
    const { peopleMap, parentsMap } = g;

    // Build deterministic 2-parent slots (father, mother) per person
    for (const [pid, pars] of parentsMap.entries()) {
      const arr = Array.from(pars).filter(x => x && x !== pid && peopleMap.has(x));
      let f = null, m = null;
      for (const x of arr) {
        const sx = String(peopleMap.get(x)?.sex || '').toUpperCase();
        if (sx === 'F' && !m) m = x;
        else if (sx === 'M' && !f) f = x;
        else if (!f) f = x;
        else if (!m) m = x;
      }
      parentPairMap.set(pid, [f, m]);
    }

    // Compute exact DAG topological depth (height above founders) to prevent cycles in Malécot recursion
    const rankMap = new Map();
    const visiting = new Set();
    function getRank(id) {
      if (rankMap.has(id)) return rankMap.get(id);
      if (visiting.has(id)) return 0; // cycle guard
      visiting.add(id);
      const [f, m] = parentPairMap.get(id) || [null, null];
      const rf = f ? getRank(f) + 1 : 0;
      const rm = m ? getRank(m) + 1 : 0;
      const r = Math.max(rf, rm);
      visiting.delete(id);
      rankMap.set(id, r);
      return r;
    }
    for (const pid of peopleMap.keys()) getRank(pid);

    dnaState.graph = g;
    dnaState.parentPairMap = parentPairMap;
    dnaState.rankMap = rankMap;
    dnaState.phiMemo = new Map();
  }

  // Exact Malécot kinship coefficient φ(i, j):
  //   φ(i, i) = (1 + φ(f_i, m_i)) / 2
  //   φ(i, j) = (φ(f_i, j) + φ(m_i, j)) / 2  where rank(i) >= rank(j)
  function malecotPhi(a, b, depthGuard = 0) {
    if (!a || !b || depthGuard > 32) return 0;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (dnaState.phiMemo.has(key)) return dnaState.phiMemo.get(key);

    if (a === b) {
      const [fa, ma] = dnaState.parentPairMap.get(a) || [null, null];
      const fVal = (fa && ma) ? malecotPhi(fa, ma, depthGuard + 1) : 0;
      const res = 0.5 * (1 + fVal);
      dnaState.phiMemo.set(key, res);
      return res;
    }

    // Always expand the node with HIGHER topological rank (younger / more descendants of founders)
    const ra = dnaState.rankMap.get(a) || 0;
    const rb = dnaState.rankMap.get(b) || 0;
    let hi = a, lo = b;
    if (rb > ra) { hi = b; lo = a; }
    const [fHi, mHi] = dnaState.parentPairMap.get(hi) || [null, null];
    if (!fHi && !mHi) {
      dnaState.phiMemo.set(key, 0);
      return 0;
    }
    const res = 0.5 * ((fHi ? malecotPhi(fHi, lo, depthGuard + 1) : 0) + (mHi ? malecotPhi(mHi, lo, depthGuard + 1) : 0));
    dnaState.phiMemo.set(key, res);
    return res;
  }

  function wrightInbreedingF(id) {
    const [f, m] = dnaState.parentPairMap.get(id) || [null, null];
    if (!f || !m) return 0;
    return malecotPhi(f, m);
  }

  // Compute exact multi-path genetic contribution c(anc -> root) = sum_{paths} 2^(-len)
  function computeAncestorContributions(rootId, maxGen = 10) {
    const contribs = new Map(); // ancId -> { totalShare, pathCount, gens: [], minGen }
    const inPath = new Set([rootId]);
    function dfs(cur, depth) {
      if (depth > 0) {
        const w = Math.pow(0.5, depth);
        if (!contribs.has(cur)) contribs.set(cur, { totalShare: 0, pathCount: 0, gens: [], minGen: depth });
        const entry = contribs.get(cur);
        entry.totalShare += w;
        entry.pathCount++;
        entry.gens.push(depth);
        if (depth < entry.minGen) entry.minGen = depth;
      }
      if (depth >= maxGen) return;
      const [f, m] = dnaState.parentPairMap.get(cur) || [null, null];
      for (const par of [f, m]) {
        if (par && !inPath.has(par)) {
          inPath.add(par);
          dfs(par, depth + 1);
          inPath.delete(par);
        }
      }
    }
    dfs(rootId, 0);
    return contribs;
  }

  function renderDnaGenetics() {
    const body = document.getElementById('dna-body');
    if (!body || !dnaState.graph) return;
    const { peopleMap } = dnaState.graph;

    const sigId = resolveRelCalcId(SIG_ROOT_ID);
    const loaId = resolveRelCalcId(LOA_ROOT_ID);
    const focusId = dnaState.focusRoot === 'loa' ? loaId : sigId;
    const focusName = dnaState.focusRoot === 'loa' ? 'Lóa (Ólafía)' : 'Sigurjón Axel';

    const fSig = wrightInbreedingF(sigId);
    const fLoa = wrightInbreedingF(loaId);
    const fFocus = dnaState.focusRoot === 'loa' ? fLoa : fSig;

    // Pair calculation
    const idA = resolveRelCalcId(dnaState.pairA);
    const idB = resolveRelCalcId(dnaState.pairB);
    const pA = peopleMap.get(idA);
    const pB = peopleMap.get(idB);
    const phi = (pA && pB) ? (idA === idB ? 0.5 : malecotPhi(idA, idB)) : 0;
    const relPct = 2 * phi * 100;
    const expCm = 2 * phi * AUTOSOMAL_CM_DIPLOID;

    // Find ALL common ancestors between pairA and pairB (up to 10 gen)
    const ancA = collectAncestorPaths(idA, dnaState.graph.parentsMap);
    const ancB = collectAncestorPaths(idB, dnaState.graph.parentsMap);
    const minimalCands = [];
    for (const [aid, ia] of ancA.entries()) {
      const ib = ancB.get(aid);
      if (!ib) continue;
      minimalCands.push({ aid, dA: ia.dist, dB: ib.dist, pA: ia.path, pB: ib.path });
    }
    const minimalLcas = minimalCands.filter(c => !minimalCands.some(o => {
      if (o.aid === c.aid) return false;
      const [fo, mo] = dnaState.parentPairMap.get(o.aid) || [null, null];
      if (fo === c.aid || mo === c.aid) return true;
      return c.pA.includes(o.aid) && c.pB.includes(o.aid);
    })).sort((x, y) => (x.dA + x.dB) - (y.dA + y.dB));

    // Top boosted & multi-path genetic contributors to focusRoot (gen >= 3 so it's interesting!)
    const contribs = computeAncestorContributions(focusId, 10);
    const boosted = Array.from(contribs.entries())
      .filter(([, info]) => info.pathCount >= 2 && info.minGen >= 3)
      .map(([aid, info]) => {
        const nominal = Math.pow(0.5, info.minGen);
        const boostPct = ((info.totalShare / nominal) - 1) * 100;
        return { p: peopleMap.get(aid), aid, ...info, nominal, boostPct };
      })
      .filter(x => x.p)
      .sort((a, b) => (b.totalShare - a.totalShare) || (b.pathCount - a.pathCount));

    // Find ancestors in focusRoot's pedigree with highest Wright F > 0!
    const topInbred = Array.from(contribs.keys())
      .map(aid => ({ aid, p: peopleMap.get(aid), f: wrightInbreedingF(aid), minGen: contribs.get(aid).minGen }))
      .filter(x => x.p && x.f > 0.0001)
      .sort((a, b) => (b.f - a.f) || (a.minGen - b.minGen))
      .slice(0, 8);

    const topInbredHtml = topInbred.length ? `
      <div class="pc-col-label" style="margin-top:0.65rem;">📈 Hæsti Wright-stuðull (F) hjá einstaklingum í framætt ${esc(focusName)}:</div>
      <div class="dna-inbred-grid">
        ${topInbred.map(x => `
          <button type="button" class="dna-inbred-chip" onclick="sagaStudioJump('${esc(x.aid)}', 'dialog-dna-genetics')">
            <span class="dna-inbred-name">${esc(x.p.name)} <small>(${x.minGen}. liður)</small></span>
            <span class="dna-inbred-val">F = ${(x.f * 100).toFixed(2)}%</span>
          </button>
        `).join('')}
      </div>
    ` : '';

    // Quick cross-tree preset pairs
    const findByName = (q) => {
      const low = q.toLowerCase();
      for (const [pid, p] of peopleMap.entries()) {
        if ((p.name || '').toLowerCase().includes(low)) return pid;
      }
      return null;
    };
    const presetPairs = [
      ['💑 Sigurjón ↔ Lóa', sigId, loaId],
      ['Sigurjón ↔ Guðný Karen (3↔4)', sigId, findByName('guðný karen ólafsdóttir')],
      ['Sigurjón ↔ Orri (4↔4)', sigId, findByName('orri kristinn jóhannsson')],
      ['Sigurjón ↔ Gísli (4↔4)', sigId, findByName('gísli ásgeirsson')],
      ['Lóa ↔ Sigríður (3↔5)', loaId, findByName('sigríður sigurðardóttir')],
      ['Lóa ↔ Þórunn (4↔4)', loaId, findByName('þórunn ragnarsdóttir')],
      ['Sigurjón ↔ Jón Óskar (6↔7)', sigId, findByName('jón óskar pjetursson')]
    ].filter(x => x[1] && x[2]);

    const maxBoostShare = boosted.length ? boosted[0].totalShare : 0.05;

    const boostedHtml = boosted.slice(0, 14).map(b => {
      const pctStr = (b.totalShare * 100).toFixed(2) + '%';
      const nomStr = (b.nominal * 100).toFixed(2) + '%';
      const cmStr = (b.totalShare * AUTOSOMAL_CM_DIPLOID).toFixed(1) + ' cM';
      const barW = Math.max(8, Math.min(100, (b.totalShare / maxBoostShare) * 100)).toFixed(1);
      const genList = b.gens.slice().sort((x, y) => x - y).map(g => `${g}.`).join(' + ') + ' liður';
      return `
        <div class="dna-contrib-row">
          <div class="dna-contrib-head">
            <div>
              <button type="button" class="pc-link" onclick="sagaStudioJump('${esc(b.aid)}', 'dialog-dna-genetics')">${esc(b.p.name)}</button>
              <span class="pc-yr">(${esc(b.p.birth_year || '?')}${b.p.death_year ? '–' + b.p.death_year : ''})</span>
              <span class="pc-cnt ${b.pathCount >= 4 ? 'pc-cnt-4' : (b.pathCount === 3 ? 'pc-cnt-3' : 'pc-cnt-2')}" style="margin-left:4px;">${b.pathCount}×</span>
            </div>
            <div class="dna-contrib-val">${pctStr} <small>(~${cmStr})</small></div>
          </div>
          <div class="dna-bar-track"><div class="dna-bar-fill" style="width:${barW}%;"></div></div>
          <div class="dna-contrib-sub">Ættliðir: ${genList} • <strong>+${Math.round(b.boostPct)}%</strong> hærra vænt DNA en stakur ${b.minGen}. liðar forfaðir (${nomStr})</div>
        </div>
      `;
    }).join('');

    // Build pair picker options (top 180 closest/notable people for snappy select)
    const peopleArr = Array.from(peopleMap.values()).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'is'));
    const mkOpts = (selId) => peopleArr.map(p => `<option value="${esc(p.id)}"${p.id === selId ? ' selected' : ''}>${esc(p.name)}${p.birth_year ? ' (' + p.birth_year + ')' : ''}</option>`).join('');

    body.innerHTML = `
      <div class="dna-section-card">
        <div class="dna-sec-head">
          <h4>🔬 Margleiða DNA-skyldleikareiknir (Malécot φ &amp; vænt cM)</h4>
          <div class="dna-preset-chips">
            ${presetPairs.map(([lbl, a, b]) => `<button type="button" class="map-quick-chip ${a === idA && b === idB ? 'active' : ''}" onclick="setDnaPair('${esc(a)}', '${esc(b)}')">${esc(lbl)}</button>`).join('')}
          </div>
        </div>
        <div class="dna-pair-pickers">
          <select class="greinar-select" style="flex:1;max-width:none;" onchange="setDnaPair(this.value, '${esc(idB)}')">${mkOpts(idA)}</select>
          <span style="color:var(--accent-gold);font-weight:700;">↔</span>
          <select class="greinar-select" style="flex:1;max-width:none;" onchange="setDnaPair('${esc(idA)}', this.value)">${mkOpts(idB)}</select>
        </div>
        <div class="dna-result-grid">
          <div class="dna-kpi">
            <div class="dna-kpi-val" style="color:var(--accent-gold);">${relPct >= 0.01 ? relPct.toFixed(3) : relPct.toFixed(4)}%</div>
            <div class="dna-kpi-lbl">Vænt deilt DNA (2φ)</div>
          </div>
          <div class="dna-kpi">
            <div class="dna-kpi-val" style="color:#34d399;">~${expCm >= 10 ? expCm.toFixed(1) : expCm.toFixed(2)} cM</div>
            <div class="dna-kpi-lbl">Vænt cM (6.800 cM kort)</div>
          </div>
          <div class="dna-kpi">
            <div class="dna-kpi-val" style="color:#7dd3fc;">${phi.toFixed(5)}</div>
            <div class="dna-kpi-lbl">Skyldleikastuðull (φ)</div>
          </div>
          <div class="dna-kpi">
            <div class="dna-kpi-val" style="color:#f9a8d4;">${minimalLcas.length}</div>
            <div class="dna-kpi-lbl">Sameiginlegir forfeður</div>
          </div>
        </div>
        <div class="dna-lca-note">
          ${minimalLcas.length
            ? '<strong>Lykilforfeður sem mynda þennan stuðul:</strong> ' + minimalLcas.slice(0, 6).map(l => {
                const lp = peopleMap.get(l.aid);
                return `<button type="button" class="pc-link" onclick="sagaStudioJump('${esc(l.aid)}', 'dialog-dna-genetics')">${esc(lp?.name || '')}</button> <span class="pc-yr">(${l.dA}↔${l.dB})</span>`;
              }).join(' • ')
            : 'Enginn sameiginlegur forfaðir innan núverandi grunns (φ = 0).'
          }
          ${minimalLcas.length ? `<button type="button" class="pc-trace-btn" style="margin-left:0.5rem;" onclick="closeDnaGeneticsModal(); openPedigree2DModal({ mode: 'diamond', idA: '${esc(idA)}', idB: '${esc(idB)}' })">🕸️ Sjá 2D mynd</button>` : ''}
        </div>
      </div>

      <div class="dna-section-card" style="margin-top:0.9rem;">
        <div class="dna-sec-head">
          <h4>🏛️ Skyldleikaræktunarstuðull (Wright F) &amp; Margfaldir erfðagjafar</h4>
          <div class="qs-tree-pills">
            <button type="button" class="qs-tree-pill ${dnaState.focusRoot === 'sigurjon' ? 'active' : ''}" onclick="setDnaFocusRoot('sigurjon')">🌳 Sigurjón (F = ${(fSig * 100).toFixed(3)}%)</button>
            <button type="button" class="qs-tree-pill ${dnaState.focusRoot === 'loa' ? 'active' : ''}" onclick="setDnaFocusRoot('loa')">🌳 Lóa (F = ${(fLoa * 100).toFixed(3)}%)</button>
          </div>
        </div>
        <div class="dna-f-banner">
          <div>
            <strong>${esc(focusName)}:</strong> Reiknaður Wright-stuðull <code>F = ${fFocus.toFixed(5)}</code> (<strong>${(fFocus * 100).toFixed(3)}%</strong> vænt einsleitni / ROH ≈ <strong>${(fFocus * 3400).toFixed(1)} cM</strong>).
            <span style="color:var(--text-muted);">${fFocus < 0.00001
              ? 'Faðir og móðir eiga engan þekktan sameiginlegan forföður innan 8 kynslóða — ættflétturnar liggja innan föður- eða móðurættar sér í lagi (sjá neðar).'
              : '(Til samanburðar er dæmigert íslenskt meðaltal innan 8 kynslóða ~0,1–0,5%; systkinabörn gefa F = 6,25%.)'
            }</span>
          </div>
        </div>
        ${topInbredHtml}
        <div class="pc-col-label" style="margin-top:0.7rem;">🔥 Forfeður með aukið vænt erfðaframlag vegna margra leiða (≥ 2× í ættartré ${esc(focusName)}):</div>
        <div class="dna-contrib-list">${boostedHtml || '<div class="explore-empty">Engir margfaldir forfeður fundust.</div>'}</div>
      </div>
    `;
  }

  window.setDnaPair = function (a, b) {
    dnaState.pairA = a;
    dnaState.pairB = b;
    renderDnaGenetics();
  };
  window.setDnaFocusRoot = function (r) {
    dnaState.focusRoot = r === 'loa' ? 'loa' : 'sigurjon';
    renderDnaGenetics();
  };

  window.openDnaGeneticsModal = async function (pairA, pairB) {
    openDlg('dialog-dna-genetics');
    const body = document.getElementById('dna-body');
    if (body) body.innerHTML = '<div class="explore-empty">Reikna nákvæman Malécot φ og Wright F stuðul…</div>';
    dnaState.focusRoot = getActiveTree() === 'loa' ? 'loa' : 'sigurjon';
    if (pairA && pairB) {
      dnaState.pairA = pairA;
      dnaState.pairB = pairB;
    } else {
      dnaState.pairA = SIG_ROOT_ID;
      dnaState.pairB = LOA_ROOT_ID;
    }
    try {
      const g = await loadRelCalcGraph('all');
      prepareKinshipEngine(g);
      renderDnaGenetics();
    } catch (e) {
      if (body) body.innerHTML = `<div class="explore-empty">Villa: ${esc(e.message)}</div>`;
    }
  };

  window.closeDnaGeneticsModal = function () {
    closeDlg('dialog-dna-genetics');
  };

  // =========================================================================
  // 3. 📖 PRENTANLEG ÆTTARSÖGUBÓK (PRINT-READY FAMILY HERITAGE BOOK / PDF)
  // =========================================================================
  const bookState = {
    subject: 'sigurjon', // 'sigurjon' | 'loa' | 'both'
    secPedigree: true,
    secBios: true,
    secGenetics: true,
    secStories: true,
    secPlaces: true
  };

  async function buildHeritageBookDocumentHtml() {
    const gAll = await loadRelCalcGraph('all');
    prepareKinshipEngine(gAll);

    const treesToInclude = bookState.subject === 'both' ? ['sigurjon', 'loa'] : [bookState.subject];
    const titleStr = bookState.subject === 'both'
      ? 'Ættarsaga Sigurjóns Axels & Ólafíu Rósbjargar (Lóu)'
      : (bookState.subject === 'loa' ? 'Ættarsaga Ólafíu Rósbjargar Ingólfsdóttur (Lóu)' : 'Ættarsaga Sigurjóns Axels Guðjónssonar');

    const sectionsHtml = [];
    const todayStr = new Date().toLocaleDateString('is-IS', { year: 'numeric', month: 'long', day: 'numeric' });

    // Cover section
    sectionsHtml.push(`
      <section class="bk-cover">
        <div class="bk-crest">🏛️ SAGA ÆTTARINNAR</div>
        <h1>${esc(titleStr)}</h1>
        <p class="bk-cover-sub">Fjölskyldubók unnin úr dulkóðuðum gagnagrunni Sögu, Íslendingabók, skjölum Tóta og Tímarit.is</p>
        <div class="bk-cover-meta">Útgáfudagur: ${esc(todayStr)} • Alls ${gAll.peopleMap.size} einstaklingar í sameiginlegum grunni</div>
      </section>
    `);

    for (const tid of treesToInclude) {
      const rootId = tid === 'loa' ? LOA_ROOT_ID : SIG_ROOT_ID;
      const tLabel = tid === 'loa' ? 'Lóutré (Ólafía Rósbjörg Ingólfsdóttir)' : 'Sigurjónstré (Sigurjón Axel Guðjónsson)';
      const [statsRes, graphRes, artRes] = await Promise.all([
        fetch(`/api/tree_stats?tree_id=${tid}`).then(r => r.json()),
        fetch(`/api/tree_graph?tree_id=${tid}`).then(r => r.json()),
        fetch(`/api/notable_articles?tree_id=${tid}`).then(r => r.json())
      ]);
      const pMap = new Map((graphRes.people || []).map(p => [p.id, p]));
      const parMap = new Map();
      (graphRes.relations || []).forEach(r => {
        if (r.relation_type === 'father' || r.relation_type === 'mother') {
          if (!parMap.has(r.person_id)) parMap.set(r.person_id, {});
          parMap.get(r.person_id)[r.relation_type] = r.related_id;
        }
      });

      // Tree overview header
      sectionsHtml.push(`
        <section class="bk-chapter">
          <h2>🌳 ${esc(tLabel)}</h2>
          <div class="bk-stats-strip">
            <div><strong>${statsRes.total_people}</strong><span>Einstaklingar</span></div>
            <div><strong>${statsRes.earliest_birth}–${statsRes.latest_birth}</strong><span>Tímaspann (${statsRes.span_years} ár)</span></div>
            <div><strong>${statsRes.avg_lifespan_adult || statsRes.avg_lifespan} ár</strong><span>Meðalaldur (15+)</span></div>
            <div><strong>F = ${(wrightInbreedingF(resolveRelCalcId(rootId)) * 100).toFixed(3)}%</strong><span>Wright-stuðull</span></div>
          </div>
        </section>
      `);

      // 1) 4-Generation Ahnentafel Pedigree Table
      if (bookState.secPedigree) {
        const ahn = [[1, rootId]];
        const rows = [];
        for (let i = 0; i < ahn.length; i++) {
          const [num, pid] = ahn[i];
          const p = pMap.get(pid);
          if (!p) continue;
          const gen = Math.floor(Math.log2(num));
          const genName = ['Rót', 'Foreldrar', 'Afar & ömmur', 'Langafar & langömmur', '4. kynslóð'][gen] || `${gen}. kynslóð`;
          rows.push(`<tr><td>${num}</td><td>${esc(genName)}</td><td><strong>${esc(p.name)}</strong></td><td>${esc(p.birth_year || '?')}${p.death_year ? '–' + esc(p.death_year) : ''}</td><td>${esc((p.birth_place || '').split(',').slice(0, 2).join(', '))}</td></tr>`);
          if (num < 16) {
            const pars = parMap.get(pid) || {};
            if (pars.father) ahn.push([num * 2, pars.father]);
            if (pars.mother) ahn.push([num * 2 + 1, pars.mother]);
          }
        }
        sectionsHtml.push(`
          <section class="bk-section">
            <h3>🏛️ Framætt í 4 kynslóðir (Ahnentafel)</h3>
            <div class="bk-table-wrap"><table class="bk-table">
              <thead><tr><th>#</th><th>Kynslóð</th><th>Nafn</th><th>Ár</th><th>Fæðingarstaður</th></tr></thead>
              <tbody>${rows.join('')}</tbody>
            </table></div>
          </section>
        `);
      }

      // 2) Closest Biographies (Parents, Grandparents, Great-Grandparents = up to 14 people)
      if (bookState.secBios) {
        const bioIds = [];
        const q = [[rootId, 0]];
        const seen = new Set([rootId]);
        while (q.length) {
          const [u, d] = q.shift();
          if (d >= 1 && d <= 3) bioIds.push(u);
          if (d < 3) {
            const pars = parMap.get(u) || {};
            for (const x of [pars.father, pars.mother]) {
              if (x && !seen.has(x)) { seen.add(x); q.push([x, d + 1]); }
            }
          }
        }
        const bioDetails = await Promise.all(bioIds.slice(0, 14).map(pid =>
          fetch(`/api/person?id=${encodeURIComponent(pid)}&tree_id=${tid}`).then(r => r.json()).catch(() => null)
        ));
        const bioCards = bioDetails.filter(d => d && d.person).map(d => {
          const p = d.person;
          const cleanNote = String(p.notes || '')
            .replace(/^#.*$/gm, '')
            .replace(/##\s*\d+\.\s*/g, '')
            .replace(/\*\*/g, '')
            .trim()
            .slice(0, 420);
          return `
            <div class="bk-bio-card">
              <div class="bk-bio-head">
                <strong>${esc(p.name)}</strong>
                <span>${esc(p.birth_date || p.birth_year || '?')}${p.death_date || p.death_year ? ' – ' + esc(p.death_date || p.death_year) : ''}</span>
              </div>
              ${p.birth_place ? `<div class="bk-bio-place">📍 ${esc(p.birth_place)}</div>` : ''}
              <p class="bk-bio-text">${esc(cleanNote)}${(p.notes || '').length > 420 ? '…' : ''}</p>
            </div>
          `;
        }).join('');
        sectionsHtml.push(`<section class="bk-section"><h3>📜 Æviágrip foreldra, afa, amma og langafa/langamma</h3><div class="bk-bio-grid">${bioCards}</div></section>`);
      }

      // 3) Pedigree Collapse & Genetics
      if (bookState.secGenetics && typeof computePedigreeCollapse === 'function') {
        const pc = computePedigreeCollapse(graphRes.people, graphRes.relations, tid);
        const cRows = (pc.couples || []).slice(0, 8).map(c =>
          `<tr><td><strong>${esc(c.father.name)} &amp; ${esc(c.mother.name)}</strong></td><td>${esc(c.label)}</td><td>${esc(c.lcas.map(l => l.anc.name).join(' & '))}</td></tr>`
        ).join('');
        sectionsHtml.push(`
          <section class="bk-section">
            <h3>🧬 Ættfléttur &amp; Margfaldir forfeður</h3>
            <p class="bk-note">${pc.couples.length} skyld pör í framætt • ${pc.repeatedCount} margfaldir forfeður • Wright-stuðull F = ${(wrightInbreedingF(resolveRelCalcId(rootId)) * 100).toFixed(3)}%.</p>
            <div class="bk-table-wrap"><table class="bk-table">
              <thead><tr><th>Skylda parið</th><th>Tengsl</th><th>Sameiginleg(ur) forfaðir</th></tr></thead>
              <tbody>${cRows}</tbody>
            </table></div>
          </section>
        `);
      }

      // 4) Highlights from Tóti PDFs & Notable Press Articles
      if (bookState.secStories) {
        const arts = (artRes.articles || []).slice(0, 12);
        const aHtml = arts.map(a => `
          <div class="bk-article-item">
            <div><strong>${esc(a.name)}</strong> (${esc(a.birth_year || '?')}) — <em>${esc(a.title)}</em></div>
            <p>„${esc((a.snippet || '').slice(0, 280))}“</p>
          </div>
        `).join('');
        sectionsHtml.push(`<section class="bk-section"><h3>📰 Valdar sögur úr skjölum Tóta &amp; blaðagreinum</h3>${aHtml}</section>`);
      }

      // 5) Geographic Roots Breakdown
      if (bookState.secPlaces && window.__sagaGeo) {
        const regCounts = new Map();
        (graphRes.people || []).forEach(p => {
          const g = window.__sagaGeo.geocodePlace(p.birth_place);
          if (!g) return;
          regCounts.set(g.label, (regCounts.get(g.label) || 0) + 1);
        });
        const topLocs = Array.from(regCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
        sectionsHtml.push(`
          <section class="bk-section">
            <h3>🗺️ Helstu upprunastaðir ættarinnar</h3>
            <div class="bk-loc-chips">
              ${topLocs.map(([loc, cnt]) => `<span class="bk-loc-chip"><strong>${esc(loc.split('/')[0].trim())}</strong> (${cnt})</span>`).join('')}
            </div>
          </section>
        `);
      }
    }

    // Cross-tree chapter if both selected!
    if (bookState.subject === 'both') {
      const phiSL = malecotPhi(resolveRelCalcId(SIG_ROOT_ID), resolveRelCalcId(LOA_ROOT_ID));
      sectionsHtml.push(`
        <section class="bk-section">
          <h3>💑 Sameiginlegar rætur Sigurjóns og Lóu</h3>
          <p class="bk-note">Sigurjón Axel og Ólafía Rósbjörg (Lóa) eiga <strong>5 sameiginlega forfeður innan 8 kynslóða</strong> (Hall „ríka“ Þorleifsson &amp; Vilborgu Benediktsdóttur í 6↔7 lið, Runólf Ísleifsson í 7↔7 lið, og Lauritz &amp; Önnu Scheving í 8↔8 lið). Reiknaður margleiða skyldleikastuðull þeirra er <strong>φ = ${phiSL.toFixed(5)}</strong> (vænt deilt DNA ≈ <strong>${(2 * phiSL * 100).toFixed(3)}%</strong> / ~<strong>${(2 * phiSL * AUTOSOMAL_CM_DIPLOID).toFixed(1)} cM</strong>).</p>
        </section>
      `);
    }

    return sectionsHtml.join('');
  }

  async function renderHeritageBookModal() {
    const body = document.getElementById('book-body');
    if (!body) return;
    body.innerHTML = `
      <div class="studio-toolbar">
        <div class="qs-tree-pills">
          <button type="button" class="qs-tree-pill ${bookState.subject === 'sigurjon' ? 'active' : ''}" onclick="setBookSubject('sigurjon')">🌳 Sigurjón</button>
          <button type="button" class="qs-tree-pill ${bookState.subject === 'loa' ? 'active' : ''}" onclick="setBookSubject('loa')">🌳 Lóa</button>
          <button type="button" class="qs-tree-pill ${bookState.subject === 'both' ? 'active' : ''}" onclick="setBookSubject('both')">💑 Báðir saman</button>
        </div>
        <button type="button" class="btn btn-primary" style="margin-left:auto; padding:0.36rem 0.85rem; font-size:0.82rem;" onclick="printHeritageBookPDF()">🖨️ Prenta / Vista sem PDF</button>
      </div>
      <div class="bk-toggles">
        ${[
          ['secPedigree', '🏛️ 4 kynslóða framætt'],
          ['secBios', '📜 Æviágrip'],
          ['secGenetics', '🧬 Ættfléttur & F'],
          ['secStories', '📰 Sögur & PDF'],
          ['secPlaces', '🗺️ Upprunastaðir']
        ].map(([k, lbl]) => `
          <label class="bk-chk"><input type="checkbox" ${bookState[k] ? 'checked' : ''} onchange="toggleBookSection('${k}', this.checked)"> ${lbl}</label>
        `).join('')}
      </div>
      <div id="book-preview-sheet" class="bk-preview-sheet"><div class="explore-empty">Set saman ættarsögubók…</div></div>
    `;
    try {
      const html = await buildHeritageBookDocumentHtml();
      const sheet = document.getElementById('book-preview-sheet');
      if (sheet) sheet.innerHTML = html;
    } catch (e) {
      const sheet = document.getElementById('book-preview-sheet');
      if (sheet) sheet.innerHTML = `<div class="explore-empty">Villa við bókagerð: ${esc(e.message)}</div>`;
    }
  }

  window.setBookSubject = function (s) {
    bookState.subject = s || 'sigurjon';
    renderHeritageBookModal();
  };
  window.toggleBookSection = function (k, checked) {
    bookState[k] = Boolean(checked);
    renderHeritageBookModal();
  };

  window.printHeritageBookPDF = function () {
    const sheet = document.getElementById('book-preview-sheet');
    if (!sheet) return;
    const win = window.open('', '_blank', 'width=900,height=1050');
    if (!win) {
      if (typeof showToast === 'function') showToast('Leyfðu sprettiglugga til að prenta/vista sem PDF.');
      return;
    }
    win.document.write(`<!DOCTYPE html><html lang="is"><head><meta charset="utf-8"><title>Ættarsögubók — Saga</title>
      <style>
        body { font-family: Georgia, 'Times New Roman', serif; color: #1e293b; background: #fff; margin: 0; padding: 28px 36px; line-height: 1.5; }
        h1 { font-size: 26pt; color: #0f172a; margin: 10px 0; }
        h2 { font-size: 17pt; color: #854d0e; border-bottom: 2px solid #d4af37; padding-bottom: 4px; margin-top: 26px; page-break-after: avoid; }
        h3 { font-size: 13pt; color: #1e3a5f; margin-top: 18px; page-break-after: avoid; }
        .bk-cover { text-align: center; padding: 48px 20px; border: 2px double #d4af37; border-radius: 8px; margin-bottom: 24px; page-break-after: always; }
        .bk-crest { font-size: 11pt; letter-spacing: 3px; color: #854d0e; font-weight: bold; }
        .bk-cover-sub { font-size: 12pt; color: #475569; max-width: 520px; margin: 12px auto; }
        .bk-cover-meta { font-size: 9.5pt; color: #64748b; margin-top: 24px; }
        .bk-stats-strip { display: flex; gap: 16px; justify-content: space-between; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; margin: 10px 0 16px; font-family: sans-serif; }
        .bk-stats-strip div { text-align: center; flex: 1; }
        .bk-stats-strip strong { display: block; font-size: 13pt; color: #0f172a; }
        .bk-stats-strip span { font-size: 8.5pt; color: #64748b; }
        .bk-table { width: 100%; border-collapse: collapse; font-size: 9.5pt; font-family: sans-serif; margin-top: 8px; }
        .bk-table th, .bk-table td { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: left; }
        .bk-table th { background: #f1f5f9; color: #0f172a; }
        .bk-bio-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .bk-bio-card { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; break-inside: avoid; }
        .bk-bio-head { display: flex; justify-content: space-between; font-size: 10pt; border-bottom: 1px solid #f1f5f9; padding-bottom: 3px; }
        .bk-bio-place { font-size: 8.5pt; color: #475569; margin-top: 3px; font-family: sans-serif; }
        .bk-bio-text { font-size: 9pt; color: #334155; margin: 5px 0 0; }
        .bk-article-item { border-left: 3px solid #d4af37; padding: 4px 10px; margin-bottom: 8px; break-inside: avoid; font-size: 9.5pt; }
        .bk-article-item p { margin: 3px 0 0; color: #475569; }
        .bk-loc-chips { display: flex; flex-wrap: wrap; gap: 6px; font-family: sans-serif; font-size: 9pt; }
        .bk-loc-chip { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 99px; padding: 3px 10px; }
        @media print { body { padding: 0; } .no-print { display: none; } }
      </style></head><body>
      <div class="no-print" style="margin-bottom:16px;text-align:right;font-family:sans-serif;">
        <button onclick="window.print()" style="background:#854d0e;color:#fff;border:none;padding:8px 16px;border-radius:6px;font-weight:700;cursor:pointer;">🖨️ Prenta / Vista sem PDF</button>
      </div>
      ${sheet.innerHTML}
      </body></html>`);
    win.document.close();
    setTimeout(() => { try { win.focus(); win.print(); } catch (e) {} }, 250);
  };

  window.openHeritageBookModal = function () {
    bookState.subject = getActiveTree() === 'loa' ? 'loa' : 'sigurjon';
    openDlg('dialog-heritage-book');
    renderHeritageBookModal();
  };

  window.closeHeritageBookModal = function () {
    closeDlg('dialog-heritage-book');
  };

  // =========================================================================
  // 4. 🎯 ÆTTFRÆÐISPURNINGAKEPPNI (INTERACTIVE 5-MODE FAMILY QUIZ)
  // =========================================================================
  const QUIZ_HIGH_KEY = 'saga_quiz_highscore_v1';
  const quizState = {
    scope: 'both', // 'sigurjon' | 'loa' | 'both'
    questions: [],
    idx: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    answered: null, // chosen option index
    graph: null
  };

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const TOTI_STORY_QUIZ = [
    {
      clue: 'Missti báða fætur af kali í Grímsey, en er samt tvöfaldur forfaðir Sigurjóns í 5. og 6. kynslóð!',
      answer: 'Guðmundur Bjarnason („fótalausi“)',
      distractors: ['Ólafur „Skorvíkingur“ Finnbogason', 'Helgi „sterki“ Halldórsson', 'Hallur „ríki“ Þorleifsson'],
      personId: 'I_TOTI_GUDM_BJARNA_1804',
      fact: 'Guðmundur Bjarnason (1804–1865) átti bæði Björn (1837) og Jón „kokk“ (1828) — sonur og sonardóttir eignuðust Þórð Guðmund langafa Sigurjóns.'
    },
    {
      clue: 'Var kallaður „sá kynsælasti maður 18. aldar í Norður-Þingeyjarsýslu“, átti 16 börn og birtist 4 sinnum í ættartré Sigurjóns!',
      answer: 'Ólafur „Skorvíkingur“ Finnbogason',
      distractors: ['Sigfús „Kleppjárnsstaða-Fúsi“', 'Séra Einar Nikulásson', 'Guðmundur „fótalausi“ Bjarnason'],
      personId: 'I_TOTI_OLAFUR_SKORVIKINGUR',
      fact: 'Tvær kynslóðir systkinabarna í röð á Hrollaugsstöðum urðu til þess að Ólafur Skorvíkingur kemur 4× fyrir.'
    },
    {
      clue: 'Hlaut breska björgunarorðu árið 1907 og þótti einn allra besti sigmaður á Langanesi!',
      answer: 'Líforíus Sigurgeirsson',
      distractors: ['Þórður Guðmundur Björnsson', 'Sigurgeir Guðmundsson', 'Runólfur Sigtryggsson'],
      personId: 'I_TOTI_LIFORIUS_SIG_1876',
      fact: 'Líforíus (f. 1876) var elsti bróðir Guðbjargar Sigurgeirsdóttur langömmu Sigurjóns.'
    },
    {
      clue: 'Barðist fyrir æru sinni gegn hörðum galdraáburði og vann frelsiseið skráðan í Alþingisbókum Íslands árið 1687!',
      answer: 'Ingibjörg Jónsdóttir („Galdra-Imba“)',
      distractors: ['Herdís Þorláksdóttir', 'Vilborg Benediktsdóttir', 'Jónína Stefanía Ingvarsdóttir'],
      personId: 'I_TOTI_GALDRA_IMBA',
      fact: 'Hún var prestsdóttir úr Svarfaðardal og ættmóðir Galdra-Imbuættar á Austfjörðum.'
    },
    {
      clue: 'Prestur á Skinnastað á 17. öld sem var í senn íþróttamaður, listfengur smiður, kunnur fyrir útsaum og kallaður galdrameistari!',
      answer: 'Séra Einar Nikulásson',
      distractors: ['Séra Þorlákur Þórarinsson', 'Lauritz Hannesson Scheving', 'Arnbjörn Sigmundsson'],
      personId: 'I_TOTI_EINAR_GALDRAMEISTARI',
      fact: 'Séra Einar (um 1630–1699) er sagður hafa saumað altarisklæði í Reykjahlíðarkirkju.'
    },
    {
      clue: 'Bæn hennar í Grímsey er varðveitt í Grímseyjarannál og á Ísmús — hún flutti úr Fnjóskadal út í eyjuna!',
      answer: 'Herdís Þorláksdóttir',
      distractors: ['Guðbjörg Sigurgeirsdóttir', 'Þorbjörg Benediktsdóttir', 'Ingibjörg Jónsdóttir'],
      personId: 'I_TOTI_HERDIS_THORL_1751',
      fact: 'Herdís Þorláksdóttir (1751–1834) bjó á Efri-Sandvík og er formóðir Grímseyjarættarinnar.'
    },
    {
      clue: 'Sameiginlegur forfaðir Sigurjóns og Lóu í 6. og 7. lið — stórbóndi og hreppstjóri á Hólum í Bjarnanessókn!',
      answer: 'Hallur „ríki“ Þorleifsson (1762)',
      distractors: ['Erlendur Bjarnason (1710)', 'Runólfur Ísleifsson (1725)', 'Sigurður Arason (1778)'],
      personId: 'I212565598633',
      fact: 'Hallur „ríki“ og Vilborg Benediktsdóttir eru nánustu sameiginlegu forfeður Sigurjóns og Lóu (6 ↔ 7 liðir).'
    }
  ];

  function generateQuizQuestions(g, scope) {
    const pool = Array.from(g.peopleMap.values()).filter(p => {
      if (scope === 'sigurjon') return p.trees?.has('sigurjon');
      if (scope === 'loa') return p.trees?.has('loa');
      return true;
    });
    const questions = [];

    // 1) Portrait questions (for people with real local avatar images!)
    const withPhoto = shuffle(pool.filter(p => p.avatar_url && !String(p.avatar_url).includes('placeholder') && p.name && p.name.split(' ').length >= 2));
    for (const target of withPhoto.slice(0, 3)) {
      const sameSex = shuffle(pool.filter(x => x.id !== target.id && x.sex === target.sex && x.name && x.name !== target.name && x.birth_year));
      if (sameSex.length < 3) continue;
      const opts = shuffle([target.name, ...sameSex.slice(0, 3).map(x => x.name)]);
      const avatarSrc = typeof getDisplayAvatarSrc === 'function' ? getDisplayAvatarSrc(target.avatar_url) : target.avatar_url;
      questions.push({
        type: '📸 Myndaspurning',
        prompt: 'Hver er þessi ættingi á myndinni?',
        image: avatarSrc,
        options: opts,
        correctIdx: opts.indexOf(target.name),
        personId: target.id,
        fact: `${target.name} (${target.birth_year || '?'}${target.death_year ? '–' + target.death_year : ''})${target.birth_place ? ' — ' + target.birth_place.split(',')[0] : ''}.`
      });
    }

    // 2) Birthplace questions (distinct regions!)
    const geoApi = window.__sagaGeo;
    if (geoApi) {
      const geoPeople = shuffle(pool.filter(p => p.birth_place && p.birth_year && Number(p.birth_year) >= 1750 && Number(p.birth_year) <= 1985))
        .map(p => ({ p, geo: geoApi.geocodePlace(p.birth_place) }))
        .filter(x => x.geo && !x.geo.abroad);
      const allLocs = Array.from(new Set(geoPeople.map(x => x.geo.label.split('/')[0].trim())));
      for (const item of geoPeople.slice(0, 3)) {
        const rightLoc = item.geo.label.split('/')[0].trim();
        const wrongs = shuffle(allLocs.filter(l => l !== rightLoc)).slice(0, 3);
        if (wrongs.length < 3) continue;
        const opts = shuffle([rightLoc, ...wrongs]);
        questions.push({
          type: '📍 Upprunastaður',
          prompt: `Hvaðan er ${item.p.name} (f. ${item.p.birth_year})?`,
          options: opts,
          correctIdx: opts.indexOf(rightLoc),
          personId: item.p.id,
          fact: `${item.p.name} fæddist í/á ${item.p.birth_place} (${item.geo.region}).`
        });
      }
    }

    // 3) Who is oldest? (4 people spaced at least 18 years apart!)
    const dated = shuffle(pool.filter(p => p.birth_year && /^\d{4}$/.test(String(p.birth_year)) && Number(p.birth_year) >= 1720 && Number(p.birth_year) <= 2000));
    for (let k = 0; k < 2; k++) {
      const picked = [];
      for (const cand of dated) {
        if (picked.length >= 4) break;
        const y = Number(cand.birth_year);
        if (picked.every(x => Math.abs(Number(x.birth_year) - y) >= 18 && x.name !== cand.name)) {
          picked.push(cand);
        }
      }
      if (picked.length === 4) {
        const oldest = picked.reduce((a, b) => Number(a.birth_year) < Number(b.birth_year) ? a : b);
        const opts = shuffle(picked.map(x => x.name));
        questions.push({
          type: '⏳ Tímaröð',
          prompt: 'Hver þessara ættingja fæddist fyrst (er elst/ur)?',
          options: opts,
          correctIdx: opts.indexOf(oldest.name),
          personId: oldest.id,
          fact: `${oldest.name} fæddist árið ${oldest.birth_year} (${picked.sort((a, b) => Number(a.birth_year) - Number(b.birth_year)).map(x => `${x.name.split(' ')[0]} ${x.birth_year}`).join(' • ')}).`
        });
      }
    }

    // 4) Tóti & Historical Stories questions (when Sigurjón or Both!)
    if (scope !== 'loa') {
      for (const tq of shuffle(TOTI_STORY_QUIZ).slice(0, 3)) {
        const opts = shuffle([tq.answer, ...tq.distractors]);
        questions.push({
          type: '📜 Söguleg þraut',
          prompt: tq.clue,
          options: opts,
          correctIdx: opts.indexOf(tq.answer),
          personId: tq.personId,
          fact: tq.fact
        });
      }
    }

    // 5) Real Kinship trivia questions
    const KIN_TRIVIA = [
      { scope: 'both', prompt: 'Hvernig eru Sigurjón Axel og Ólafía Rósbjörg (Lóa) skyld í gegnum Hall „ríka“ Þorleifsson?', ans: '6. og 7. liður (6 ↔ 7)', wrong: ['Systkinabörn (2 ↔ 2)', 'Fjórmenningar (4 ↔ 4)', '10. liður (10 ↔ 10)'], pid: SIG_ROOT_ID, fact: 'Þið eigið alls 5 sameiginlega forfeður innan 8 kynslóða!' },
      { scope: 'sigurjon', prompt: 'Hvernig voru afi og amma Sigurjóns í móðurætt (Sigurjón Einarsson & Þorbjörg Benediktsdóttir) skyld?', ans: 'Fjórmenningar (4 ↔ 4)', wrong: ['Systkinabörn (2 ↔ 2)', 'Óskyld innan 10 liða', 'Þremenningar (3 ↔ 3)'], pid: 'I212565201202', fact: 'Bæði voru afkomendur Sigurðar Arasonar (1778) og Guðnýjar Þorsteinsdóttur (1786).' },
      { scope: 'loa', prompt: 'Hvernig voru langafi og langamma Lóu (Runólfur Sigtryggsson 1894 & Þórunn Sigurlaug 1898) skyld?', ans: 'Þremenningar (3 ↔ 3)', wrong: ['Systkinabörn (2 ↔ 2)', 'Sjömenningar (7 ↔ 7)', 'Óskyld'], pid: LOA_ROOT_ID, fact: 'Bæði komu frá Arnbirni Sigmundssyni (1810) og Guðnýju Erlendsdóttur (1819)!' },
      { scope: 'both', prompt: 'Hvernig er Þórunn Ragnarsdóttir (maki Óskars Arnar, frænda Sigurjóns) skyld Lóu?', ans: 'Fjórmenningar (4 ↔ 4)', wrong: ['Óskyld', 'Systkinabörn (2 ↔ 2)', 'Nímenningar (9 ↔ 9)'], pid: LOA_ROOT_ID, fact: 'Langamma Lóu (Þórunn Sigurlaug) og langafi Þórunnar (Þórlindur) voru alsystkini!' }
    ];
    for (const kt of shuffle(KIN_TRIVIA.filter(x => scope === 'both' || x.scope === scope)).slice(0, 2)) {
      const opts = shuffle([kt.ans, ...kt.wrong]);
      questions.push({
        type: '🧬 Skyldleikaþraut',
        prompt: kt.prompt,
        options: opts,
        correctIdx: opts.indexOf(kt.ans),
        personId: kt.pid,
        fact: kt.fact
      });
    }

    return shuffle(questions).slice(0, 10);
  }

  function renderQuiz() {
    const body = document.getElementById('quiz-body');
    if (!body) return;
    const high = Number(localStorage.getItem(QUIZ_HIGH_KEY) || 0);
    const total = quizState.questions.length;

    const topBar = `
      <div class="studio-toolbar">
        <div class="qs-tree-pills">
          <button type="button" class="qs-tree-pill ${quizState.scope === 'sigurjon' ? 'active' : ''}" onclick="startFamilyQuiz('sigurjon')">🌳 Sigurjón</button>
          <button type="button" class="qs-tree-pill ${quizState.scope === 'loa' ? 'active' : ''}" onclick="startFamilyQuiz('loa')">🌳 Lóa</button>
          <button type="button" class="qs-tree-pill ${quizState.scope === 'both' ? 'active' : ''}" onclick="startFamilyQuiz('both')">💑 Báðir (S+L)</button>
        </div>
        <div class="quiz-score-pills">
          <span class="pc-pill">🏆 ${quizState.score}/${total}</span>
          ${quizState.streak >= 2 ? `<span class="pc-pill" style="color:#fcd34d;">🔥 ${quizState.streak} í röð</span>` : ''}
          <span class="pc-pill">⭐ Met: ${high}</span>
        </div>
      </div>
    `;

    if (!total) {
      body.innerHTML = topBar + '<div class="explore-empty">Tókst ekki að búa til spurningar.</div>';
      return;
    }

    if (quizState.idx >= total) {
      if (quizState.score > high) localStorage.setItem(QUIZ_HIGH_KEY, String(quizState.score));
      const pct = Math.round((quizState.score / total) * 100);
      const medal = pct >= 90 ? '🥇 Ættfræðimeistari!' : (pct >= 70 ? '🥈 Frábær árangur!' : (pct >= 50 ? '🥉 Góð þekking!' : '📚 Gaman að rifja upp!'));
      body.innerHTML = `
        ${topBar}
        <div class="quiz-finish-card">
          <div class="quiz-finish-medal">${medal}</div>
          <div class="quiz-finish-score">${quizState.score} / ${total} rétt (${pct}%)</div>
          <div class="quiz-finish-sub">Lengsta röð: 🔥 ${quizState.bestStreak} • Hæsta met: ⭐ ${Math.max(high, quizState.score)}</div>
          <button type="button" class="btn btn-primary" style="margin-top:1rem; padding:0.55rem 1.2rem;" onclick="startFamilyQuiz('${quizState.scope}')">🔄 Spila nýja 10 spurninga lotu</button>
        </div>
      `;
      return;
    }

    const q = quizState.questions[quizState.idx];
    const isAnswered = quizState.answered !== null;
    const optsHtml = q.options.map((opt, oi) => {
      let cls = 'quiz-opt-btn';
      if (isAnswered) {
        if (oi === q.correctIdx) cls += ' correct';
        else if (oi === quizState.answered) cls += ' wrong';
        else cls += ' muted';
      }
      return `<button type="button" class="${cls}" ${isAnswered ? 'disabled' : ''} onclick="answerFamilyQuiz(${oi})"><span class="quiz-opt-letter">${String.fromCharCode(65 + oi)}</span><span>${esc(opt)}</span></button>`;
    }).join('');

    const feedbackHtml = isAnswered ? `
      <div class="quiz-feedback ${quizState.answered === q.correctIdx ? 'ok' : 'bad'}">
        <div class="quiz-fb-title">${quizState.answered === q.correctIdx ? '✅ Rétt!' : `❌ Ekki alveg — rétt svar: ${esc(q.options[q.correctIdx])}`}</div>
        <div class="quiz-fb-fact">${esc(q.fact)}</div>
        <div class="quiz-fb-actions">
          ${q.personId ? `<button type="button" class="pc-trace-btn" onclick="sagaStudioJump('${esc(q.personId)}', 'dialog-family-quiz')">👤 Skoða spjald</button>` : ''}
          <button type="button" class="btn btn-primary" style="margin-left:auto; padding:0.35rem 0.9rem; font-size:0.82rem;" onclick="nextFamilyQuizQuestion()">${quizState.idx + 1 < total ? 'Næsta spurning →' : 'Sjá lokastöðu 🏆'}</button>
        </div>
      </div>
    ` : '';

    body.innerHTML = `
      ${topBar}
      <div class="quiz-card">
        <div class="quiz-progress-row">
          <span class="pc-badge pc-badge-warm">${esc(q.type)}</span>
          <span style="font-size:0.78rem; color:var(--text-muted);">Spurning ${quizState.idx + 1} af ${total}</span>
        </div>
        ${q.image ? `<div class="quiz-img-wrap"><img src="${esc(q.image)}" alt="Ættingi" class="quiz-portrait"></div>` : ''}
        <div class="quiz-prompt">${esc(q.prompt)}</div>
        <div class="quiz-opts-grid">${optsHtml}</div>
        ${feedbackHtml}
      </div>
    `;
  }

  window.startFamilyQuiz = function (scope) {
    quizState.scope = scope || quizState.scope || 'both';
    quizState.questions = generateQuizQuestions(quizState.graph, quizState.scope);
    quizState.idx = 0;
    quizState.score = 0;
    quizState.streak = 0;
    quizState.bestStreak = 0;
    quizState.answered = null;
    renderQuiz();
  };

  window.answerFamilyQuiz = function (choiceIdx) {
    if (quizState.answered !== null) return;
    quizState.answered = choiceIdx;
    const q = quizState.questions[quizState.idx];
    if (choiceIdx === q.correctIdx) {
      quizState.score++;
      quizState.streak++;
      if (quizState.streak > quizState.bestStreak) quizState.bestStreak = quizState.streak;
    } else {
      quizState.streak = 0;
    }
    renderQuiz();
  };

  window.nextFamilyQuizQuestion = function () {
    quizState.idx++;
    quizState.answered = null;
    renderQuiz();
  };

  window.openFamilyQuizModal = async function () {
    openDlg('dialog-family-quiz');
    const body = document.getElementById('quiz-body');
    if (body) body.innerHTML = '<div class="explore-empty">Útbý spurningar úr ættartrjánum…</div>';
    try {
      const g = await loadRelCalcGraph('all');
      // Enrich graph people with avatar_url from state.people if available
      const avatars = new Map();
      (Array.isArray(window.state?.people) ? window.state.people : []).forEach(p => {
        if (p.avatar_url) avatars.set(p.id, p.avatar_url);
      });
      g.peopleMap.forEach((p, id) => {
        if (!p.avatar_url && avatars.has(id)) p.avatar_url = avatars.get(id);
      });
      quizState.graph = g;
      window.startFamilyQuiz('both');
    } catch (e) {
      if (body) body.innerHTML = `<div class="explore-empty">Villa: ${esc(e.message)}</div>`;
    }
  };

  window.closeFamilyQuizModal = function () {
    closeDlg('dialog-family-quiz');
  };
})();
