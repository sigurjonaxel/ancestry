// Saga Explore Suite:
// 1. Interactive Iceland Ancestry Map (vector SVG + rich Icelandic gazetteer)
// 2. "Í dag í sögu ættarinnar" Birthday & Memorial Calendar (Temporal-first)
// 3. Multi-generation Lifespan Overlap Timeline with Icelandic historical milestones

(function() {
  'use strict';

  // ===== Shared Icelandic Date Parser (Timezone-safe, Temporal-ready) =====
  const IS_MONTHS = [
    'janúar', 'febrúar', 'mars', 'apríl', 'maí', 'júní',
    'júlí', 'ágúst', 'september', 'október', 'nóvember', 'desember'
  ];
  const IS_MONTHS_SHORT = [
    'jan.', 'feb.', 'mar.', 'apr.', 'maí', 'jún.',
    'júl.', 'ágú.', 'sep.', 'okt.', 'nóv.', 'des.'
  ];

  const MONTH_MAP = {
    jan: 1, januar: 1, january: 1,
    feb: 2, februar: 2, february: 2,
    mar: 3, mars: 3, march: 3,
    apr: 4, april: 4,
    may: 5, mai: 5,
    jun: 6, juni: 6, june: 6,
    jul: 7, juli: 7, july: 7,
    aug: 8, agust: 8, agu: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, okt: 10, oktober: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, des: 12, desember: 12, december: 12
  };

  function foldIs(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ð/gi, 'd')
      .replace(/þ/gi, 'th')
      .replace(/æ/gi, 'ae')
      .replace(/[øö]/gi, 'o')
      .toLowerCase()
      .trim();
  }

  function esc(str) {
    if (typeof window.escapeHtmlSafe === 'function') return window.escapeHtmlSafe(str);
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function parsePlainDate(dateStr, fallbackYear) {
    const raw = String(dateStr || '').trim();
    const yrFallback = Number(String(fallbackYear || '').match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/)?.[1] || 0) || null;
    if (!raw) return yrFallback ? { year: yrFallback, month: null, day: null } : null;

    // 1. DD.MM.YYYY or DD/MM/YYYY
    let m = raw.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/);
    if (m) {
      const day = Number(m[1]), month = Number(m[2]), year = Number(m[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return { year, month, day };
    }
    // 2. YYYY-MM-DD
    m = raw.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (m) {
      const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return { year, month, day };
    }
    const f = foldIs(raw);
    const yrMatch = f.match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
    const year = yrMatch ? Number(yrMatch[1]) : yrFallback;

    // 3. "26. juni 2004" or "20 jun 1916"
    m = f.match(/\b(\d{1,2})\.?\s+([a-z]+)\.?(?:\s+\d{4})?\b/);
    if (m) {
      const day = Number(m[1]);
      const mKey = m[2].replace(/\.$/, '');
      const month = MONTH_MAP[mKey] || MONTH_MAP[mKey.slice(0, 3)];
      if (month && day >= 1 && day <= 31) return { year, month, day };
    }
    // 4. "Jun 20, 1916"
    m = f.match(/\b([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/);
    if (m) {
      const mKey = m[1].replace(/\.$/, '');
      const month = MONTH_MAP[mKey] || MONTH_MAP[mKey.slice(0, 3)];
      const day = Number(m[2]);
      if (month && day >= 1 && day <= 31) return { year, month, day };
    }
    return year ? { year, month: null, day: null } : null;
  }

  function getTodayPlain() {
    if (typeof Temporal !== 'undefined' && Temporal.Now && typeof Temporal.Now.plainDateISO === 'function') {
      const t = Temporal.Now.plainDateISO();
      return { year: t.year, month: t.month, day: t.day };
    }
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  }

  function daysUntilNextOccurrence(month, day, today) {
    if (!month || !day) return 999;
    // Temporal path (location-agnostic calendar arithmetic)
    if (typeof Temporal !== 'undefined' && Temporal.PlainDate && Temporal.PlainMonthDay) {
      try {
        const tDate = Temporal.PlainDate.from({ year: today.year, month: today.month, day: today.day });
        const md = Temporal.PlainMonthDay.from({ month, day, calendar: 'iso8601' });
        let target = md.toPlainDate({ year: today.year });
        if (Temporal.PlainDate.compare(target, tDate) < 0) {
          target = md.toPlainDate({ year: today.year + 1 });
        }
        return tDate.until(target, { largestUnit: 'days' }).days;
      } catch (e) {}
    }
    // Pure UTC-noon integer calendar fallback (zero DST/timezone drift)
    const todayMs = Date.UTC(today.year, today.month - 1, today.day, 12);
    let targetMs = Date.UTC(today.year, month - 1, Math.min(day, month === 2 ? 28 : day), 12);
    if (targetMs < todayMs) {
      targetMs = Date.UTC(today.year + 1, month - 1, Math.min(day, month === 2 ? 28 : day), 12);
    }
    return Math.round((targetMs - todayMs) / 86400000);
  }

  function formatDayMonth(month, day) {
    if (!month || !day) return '';
    return `${day}. ${IS_MONTHS_SHORT[month - 1] || ''}`;
  }

  function isLikelyLiving(p, todayYear) {
    if (p.death_date || p.death_year) return false;
    const by = Number(p.birth_year || parsePlainDate(p.birth_date)?.year || 0);
    if (!by) return false;
    return (todayYear - by) <= 105;
  }

  function showModalDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  }

  function closeModalDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
  }

  function jumpToPerson(personId, dlgId) {
    if (dlgId) closeModalDialog(document.getElementById(dlgId));
    if (personId && typeof window.selectPerson === 'function') {
      window.selectPerson(personId);
    }
  }
  window.sagaExploreJump = jumpToPerson;

  // =========================================================================
  // 1. 🗺️ INTERACTIVE ICELAND ANCESTRY MAP
  // =========================================================================
  // WGS84 coordinates -> SVG viewBox(0 0 800 540)
  // Iceland bounding box: lon [-24.8, -13.1], lat [63.2, 66.7]
  const MAP_LON_MIN = -24.85, MAP_LON_MAX = -13.05;
  const MAP_LAT_MIN = 63.15, MAP_LAT_MAX = 66.75;

  function projectIceland(lat, lon) {
    const x = 36 + ((lon - MAP_LON_MIN) / (MAP_LON_MAX - MAP_LON_MIN)) * 728;
    const y = 26 + ((MAP_LAT_MAX - lat) / (MAP_LAT_MAX - MAP_LAT_MIN)) * 472;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  }

  // Ordered specific -> regional Icelandic & Nordic gazetteer
  // Prefix '=' means whole-word token match (prevents 'vik' matching 'Sandvik', 'vellir' matching 'Reynivellir', etc.)
  const GAZETTEER = [
    // Specific multi-word / unambiguous parishes & towns FIRST
    { keys: ['stora sandvik', 'storu sandvik', 'stora-sandvik', 'storu-sandvik', 'litla sandvik', 'litlu sandvik', 'kaldadarnes', 'midhus', 'floagafl', 'valdastad', 'selfoss', 'hveragerd', 'olfus', 'arnarbael', 'arnarbol', 'kotstrond', 'audsholt', 'gljufur', 'thorlakshofn', 'hraungerdi', 'iragerdi', 'osgerdi', 'olafsvellir', 'thingvellir', 'hruni'], label: 'Selfoss / Ölfus & Árnessýsla', region: 'Árnessýsla', lat: 63.933, lon: -21.000 },
    { keys: ['eyrarbakk', 'stokkseyr', 'gaulverjabae', 'solkutoft', 'sandprydi', 'villingaholt', '=floi'], label: 'Eyrarbakki & Flói', region: 'Árnessýsla', lat: 63.864, lon: -21.148 },
    { keys: ['innri-kleif', 'kleif i breiddal', 'kleif, s-mul', 'breiddal', 'eydalir', 'hoskuldstad', 'melrakkanes', 'berufjord', 'djupivog', 'stodvarfjord', 'faskrudsfjord', 'reydarfjord', 'eskifjord', 'neskaupstad', 'sudur-mul', 'sudur mul', 's-mul'], label: 'Breiðdalur / Suður-Múlasýsla', region: 'Austurland', lat: 64.790, lon: -14.080 },
    { keys: ['borgarfjardarhrepp', 'borgarfjordur eystri', 'vopnafjord', 'seydisfjord', 'egilsstad', 'valthjofsstad', 'fljotsdal', 'nordur-mul', 'n-mul'], label: 'Norður-Múlasýsla / Egilsstaðir', region: 'Austurland', lat: 65.280, lon: -14.390 },
    { keys: ['sudursveit', 'reynivellir', 'kalfafell', 'borgarhafn', 'borgarhofn', 'felli i sudursveit', 'gerdi i sudursveit', '=hali'], label: 'Suðursveit', region: 'Austur-Skaftafellssýsla', lat: 64.145, lon: -16.050 },
    { keys: ['hofn', 'hornafjord', 'bjarnanes', 'arnanes, bjarnanes', 'holar, bjarnanes', 'dilksnes', 'dilknes', 'einholt', 'myrar', 'myrahr', 'brunnhol', 'arbae a myr', 'nesjum', 'nesjahrepp', 'stafafell', '=lon'], label: 'Hornafjörður / Bjarnanes & Mýrar', region: 'Austur-Skaftafellssýsla', lat: 64.265, lon: -15.220 },
    { keys: ['oraef', 'sandfell', 'hof i oraef', 'svinafell', 'baejarhrepp', 'austur-skaft', 'austurskaft', 'a-skaft'], label: 'Öræfi / A-Skaftafellssýsla', region: 'Austur-Skaftafellssýsla', lat: 63.950, lon: -16.700 },
    { keys: ['kirkjubaejarklaust', 'skaftartung', 'thykkvabaejarklaust', 'alftaver', 'medalland', 'steinsmyri', 'landbrot', 'horgsland', 'prestbakki'], label: 'Kirkjubæjarklaustur / Skaftá', region: 'Vestur-Skaftafellssýsla', lat: 63.790, lon: -18.060 },
    { keys: ['hofdabrekka', 'dyrhol', 'myrdal', 'vik i myrdal', '=vik', 'reynir, vestur', 'reynir,vestur', 'solheimar sokn', 'petursey', 'hjorleifshofdi', 'bolstadur, hofdabrekka', 'vestur-skaft', 'vesturskaft', 'v-skaft'], label: 'Mýrdalur / Vík & Dyrhólar', region: 'Vestur-Skaftafellssýsla', lat: 63.440, lon: -19.010 },
    { keys: ['vestmannaeyj', 'heimaey'], label: 'Vestmannaeyjar', region: 'Suðurland', lat: 63.438, lon: -20.269 },
    { keys: ['skard a landi', 'skard, rangar', 'landsveit', 'svinhag', 'klofa', 'klofi', 'galtalaek'], label: 'Skarð á Landi / Landsveit', region: 'Rangárvallasýsla', lat: 63.955, lon: -20.115 },
    { keys: ['keldur', 'tunga, keldna', 'vestri-tunga', 'sigluvik', 'storuvellir', 'hvolsvoll', 'hella', 'rangarvall', 'rngrvl', 'eyjafjoll', 'fljotshlid', 'landeyj', 'oddi', 'stori-dalur', 'storidalur', 'breidabolstad'], label: 'Keldur & Rangárvallasýsla', region: 'Rangárvallasýsla', lat: 63.822, lon: -20.080 },

    // Reykjavík & Capital Region
    { keys: ['hafnarfjord', 'hafnarfir'], label: 'Hafnarfjörður', region: 'Höfuðborgarsvæðið', lat: 64.067, lon: -21.937 },
    { keys: ['kopavog'], label: 'Kópavogur', region: 'Höfuðborgarsvæðið', lat: 64.112, lon: -21.912 },
    { keys: ['gardabae', 'alftanes'], label: 'Garðabær', region: 'Höfuðborgarsvæðið', lat: 64.089, lon: -21.922 },
    { keys: ['mosfells'], label: 'Mosfellsbær', region: 'Höfuðborgarsvæðið', lat: 64.167, lon: -21.695 },
    { keys: ['reykjavik', 'seltjarnarnes', 'hofudborg'], label: 'Reykjavík', region: 'Höfuðborgarsvæðið', lat: 64.1466, lon: -21.9426 },
    { keys: ['garpsdal', 'bardastr', 'kroksfjord', 'reykhol', 'stadurreykjanesi', 'patreksfjord', 'bildudal', 'dalasysl', 'budardal'], label: 'Barðaströnd & Dalir', region: 'Vestfirðir', lat: 65.450, lon: -22.100 },
    { keys: ['keflavik', 'reykjanes', 'njardvik', 'grindavik', 'sandgerdi', 'gardur', 'vogar'], label: 'Reykjanes / Keflavík', region: 'Suðurnes', lat: 64.004, lon: -22.562 },
    { keys: ['akranes'], label: 'Akranes', region: 'Vesturland', lat: 64.322, lon: -22.074 },

    // Eyjafjörður & North-East
    { keys: ['grimsey'], label: 'Grímsey', region: 'Norðurland eystra', lat: 66.544, lon: -18.010 },
    { keys: ['akureyri', 'glerarthorp', 'eyrarland'], label: 'Akureyri', region: 'Eyjafjörður', lat: 65.6885, lon: -18.1262 },
    { keys: ['horgardal', 'arnarneshrepp', 'krossar, arnarnes', 'hjalteyri', 'moler'], label: 'Hörgárdalur & Arnarnes', region: 'Eyjafjörður', lat: 65.775, lon: -18.235 },
    { keys: ['arskog', 'staerri-arskog', 'dalvik', 'svarfadardal', 'vallnahrepp', 'vellir i svarfadardal'], label: 'Dalvík / Svarfaðardalur', region: 'Eyjafjörður', lat: 65.970, lon: -18.530 },
    { keys: ['olafsfjord', 'siglufjord', 'fjallabyggd'], label: 'Siglufjörður / Ólafsfjörður', region: 'Norðurland eystra', lat: 66.150, lon: -18.908 },
    { keys: ['eyjafjard', 'eyjafjord', 'grenivik', 'kaupang', 'munkathver', 'saurbae'], label: 'Eyjafjarðarsýsla', region: 'Norðurland eystra', lat: 65.580, lon: -18.100 },
    { keys: ['husavik', 'adaldal', 'reykjadal', 'myvatn', 'thingeyj', 's-thing', 'n-thing', 'ljosavatn', 'fnjoskadal', 'kopasker', 'raufarhofn'], label: 'Þingeyjarsýsla / Húsavík', region: 'Norðurland eystra', lat: 66.044, lon: -17.338 },
    { keys: ['langanes', 'skoruvik', 'hrollaugsstad', 'thorshofn', 'bakkafjord', 'hofdi, langanes'], label: 'Langanes', region: 'Norðurland eystra', lat: 66.220, lon: -15.320 },

    // Skagafjörður & Húnavatnssýsla
    { keys: ['saudarkrok', 'skagafj', 'blonduhlid', 'miklibae', 'vidivellir', 'hvammur, skagafj', 'hofsos', 'holar i hjaltadal', 'varmahlid', 'flugumyri'], label: 'Skagafjörður', region: 'Norðurland vestra', lat: 65.650, lon: -19.500 },
    { keys: ['hvammstang', 'midfjord', 'vididal', 'vatnsnes', 'stadarbakki', 'melstad', 'huna', 'blonduos', 'skagastrond', 'hrutafjord'], label: 'Húnavatnssýsla / Hvammstangi', region: 'Norðurland vestra', lat: 65.398, lon: -20.944 },

    // Vesturland & Vestfirðir
    { keys: ['borgarnes', 'borgarfj', 'reykholt', 'hvanneyri', 'myrasysl', 'snaefells', 'stykkisholm', 'olafsvik', 'grundarfjord'], label: 'Borgarfjörður & Snæfellsnes', region: 'Vesturland', lat: 64.650, lon: -22.150 },
    { keys: ['bitra', 'strand', 'holmavik', 'drangsnes'], label: 'Strandir / Bitra', region: 'Vestfirðir', lat: 65.580, lon: -21.550 },
    { keys: ['isafjord', 'bolungarvik', 'flateyri', 'thingeyri', 'sudureyri', 'vestfird'], label: 'Ísafjörður / Vestfirðir', region: 'Vestfirðir', lat: 66.075, lon: -23.126 },

    // Regional county fallbacks
    { keys: ['arness'], label: 'Selfoss / Ölfus & Árnessýsla', region: 'Árnessýsla', lat: 63.933, lon: -21.000 },

    // Abroad (rendered in a neat inset tray on the map!)
    { keys: ['kolding', 'kaupmannahofn', 'copenhagen', 'aalborg', 'odense', 'danmork', 'denmark', 'danmark'], label: 'Danmörk', region: 'Erlendis', abroad: true, insetX: 720, insetY: 472 },
    { keys: ['noreg', 'norway', 'oslo', 'bergen'], label: 'Noregur', region: 'Erlendis', abroad: true, insetX: 652, insetY: 472 },
    { keys: ['svithjod', 'sweden', 'stockholm', 'goteborg', 'gothenburg'], label: 'Svíþjóð', region: 'Erlendis', abroad: true, insetX: 584, insetY: 472 },
    { keys: ['usa', 'united states', 'canada', 'kanada', 'bandarik', 'england', 'britain', 'scotland', '=uk', 'germany', 'thyskaland', 'spain', 'span'], label: 'Erlendis (Vesturheimur/Evrópa)', region: 'Erlendis', abroad: true, insetX: 516, insetY: 472 }
  ];

  // Clean stylized Iceland landmass + major glaciers SVG paths (projected to 800x540)
  const ICELAND_OUTLINE_PTS = [
    [64.08,-22.74],[64.00,-22.58],[63.82,-22.68],[63.85,-22.25],[63.86,-21.30],
    [63.78,-20.80],[63.52,-20.05],[63.40,-19.12],[63.43,-18.60],[63.70,-17.65],
    [63.80,-16.70],[64.02,-16.10],[64.24,-15.20],[64.42,-14.52],[64.75,-13.95],
    [65.05,-13.52],[65.28,-13.68],[65.58,-13.78],[65.72,-14.40],[65.80,-14.80],
    [66.15,-14.70],[66.36,-14.55],[66.22,-15.32],[66.48,-15.95],[66.52,-16.45],
    [66.12,-16.95],[66.08,-17.35],[66.15,-18.02],[65.72,-18.12],[66.15,-18.88],
    [66.05,-19.35],[65.75,-19.55],[66.10,-20.15],[65.65,-20.30],[65.45,-20.95],
    [65.72,-21.45],[66.20,-21.95],[66.46,-22.42],[66.35,-23.15],[66.05,-23.68],
    [65.65,-24.08],[65.50,-24.52],[65.45,-23.45],[65.52,-22.25],[65.20,-22.40],
    [65.00,-22.75],[64.96,-23.58],[64.86,-24.02],[64.74,-23.45],[64.80,-22.45],
    [64.55,-22.05],[64.32,-22.08],[64.38,-21.55],[64.15,-21.95],[64.08,-22.74]
  ];

  function buildPolyPath(pts) {
    return pts.map((pt, i) => {
      const p = projectIceland(pt[0], pt[1]);
      return `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`;
    }).join(' ') + ' Z';
  }

  const GLACIERS = [
    { name: 'Vatnajökull', pts: [[64.10,-17.35],[64.55,-17.45],[64.72,-16.45],[64.55,-15.55],[64.12,-16.05],[63.98,-16.75]] },
    { name: 'Langjökull', pts: [[64.55,-20.55],[64.86,-20.20],[64.82,-19.65],[64.48,-20.10]] },
    { name: 'Hofsjökull', pts: [[64.76,-19.15],[64.96,-18.90],[64.90,-18.45],[64.68,-18.70]] },
    { name: 'Mýrdalsjökull', pts: [[63.55,-19.38],[63.70,-19.15],[63.65,-18.82],[63.52,-19.05]] }
  ];

  const mapState = {
    era: 'all',
    selectedKey: null
  };

  function geocodePlace(placeStr) {
    const f = foldIs(placeStr);
    if (!f || f === 'iceland' || f === 'island') return null;
    const words = new Set(f.split(/[^a-z0-9]+/).filter(Boolean));
    for (const entry of GAZETTEER) {
      for (const k of entry.keys) {
        if (k.startsWith('=')) {
          if (words.has(k.slice(1))) return entry;
        } else if (f.includes(k)) {
          return entry;
        }
      }
    }
    return null;
  }

  window.openAncestryMapModal = function() {
    const dlg = document.getElementById('dialog-ancestry-map');
    if (!dlg) return;
    mapState.selectedKey = null;
    renderAncestryMap();
    showModalDialog(dlg);
    try { if (window.lucide) lucide.createIcons(); } catch (e) {}
  };

  window.closeAncestryMapModal = function() {
    closeModalDialog(document.getElementById('dialog-ancestry-map'));
  };

  window.setAncestryMapEra = function(era) {
    mapState.era = era || 'all';
    mapState.selectedKey = null;
    renderAncestryMap();
  };

  window.switchExploreTree = async function(treeId, mode) {
    if (treeId && treeId !== state.selectedTreeId) {
      state.selectedTreeId = treeId;
      const sel = document.getElementById('tree-select');
      if (sel) sel.value = treeId;
      await loadTree(treeId);
    }
    if (mode === 'map') {
      mapState.selectedKey = null;
      renderAncestryMap();
    } else if (mode === 'calendar') {
      renderFamilyCalendar();
    }
  };

  function renderAncestryMap() {
    const svgHost = document.getElementById('ancestry-map-svg-wrap');
    const panelHost = document.getElementById('ancestry-map-drawer');
    const summaryEl = document.getElementById('ancestry-map-summary');
    if (!svgHost || !panelHost) return;

    // Update tree & era pills
    ['sigurjon', 'loa'].forEach(tid => {
      const el = document.getElementById(`map-tree-${tid}`);
      if (el) el.classList.toggle('active', state.selectedTreeId === tid);
    });
    ['all', 'pre1850', '1850_1949', 'post1950'].forEach(ek => {
      const el = document.getElementById(`map-era-${ek}`);
      if (el) el.classList.toggle('active', mapState.era === ek);
    });

    const people = Array.isArray(state.people) ? state.people : [];
    const clusters = new Map();
    let mappedCount = 0;

    for (const p of people) {
      if (!p.birth_place) continue;
      const by = Number(p.birth_year || parsePlainDate(p.birth_date)?.year || 0);
      if (mapState.era === 'pre1850' && (!by || by >= 1850)) continue;
      if (mapState.era === '1850_1949' && (!by || by < 1850 || by >= 1950)) continue;
      if (mapState.era === 'post1950' && (!by || by < 1950)) continue;

      const geo = geocodePlace(p.birth_place);
      if (!geo) continue;
      mappedCount++;
      if (!clusters.has(geo.label)) {
        clusters.set(geo.label, { geo, people: [] });
      }
      clusters.get(geo.label).people.push(p);
    }

    const sortedClusters = [...clusters.values()].sort((a, b) => b.people.length - a.people.length);
    if (!mapState.selectedKey && sortedClusters.length > 0) {
      mapState.selectedKey = sortedClusters[0].geo.label;
    }

    if (summaryEl) {
      summaryEl.textContent = `${mappedCount} einstaklingar á ${sortedClusters.length} stöðum`;
    }

    const icelandPath = buildPolyPath(ICELAND_OUTLINE_PTS);
    const grimseyPt = projectIceland(66.544, -18.010);
    const vestmPt = projectIceland(63.438, -20.269);

    const glaciersSvg = GLACIERS.map(g =>
      `<path d="${buildPolyPath(g.pts)}" class="map-glacier"><title>${g.name}</title></path>`
    ).join('');

    const abroadItems = sortedClusters.filter(c => c.geo.abroad);
    const abroadBoxSvg = abroadItems.length > 0 ? `
      <g class="map-abroad-tray">
        <rect x="480" y="438" width="292" height="72" rx="10" fill="rgba(16,20,28,0.88)" stroke="rgba(184,134,11,0.35)" stroke-dasharray="4 3"/>
        <text x="492" y="454" fill="#94a3b8" font-size="10.5" font-weight="600" letter-spacing="0.4">ERLENDIS</text>
      </g>
    ` : '';

    const markersSvg = sortedClusters.map(c => {
      const pt = c.geo.abroad ? { x: c.geo.insetX, y: c.geo.insetY } : projectIceland(c.geo.lat, c.geo.lon);
      const count = c.people.length;
      const r = Math.min(22, Math.max(9.5, 7.5 + Math.log2(count + 1) * 3.1));
      const isSel = mapState.selectedKey === c.geo.label;
      const avgYear = c.people.reduce((acc, p) => acc + (Number(p.birth_year) || 1900), 0) / Math.max(1, count);
      const tone = avgYear >= 1950 ? 'modern' : (avgYear >= 1850 ? 'mid' : 'historic');
      const safeLabel = esc(c.geo.label);
      return `
        <g class="map-pin ${tone} ${isSel ? 'selected' : ''}" tabindex="0" role="button" aria-label="${safeLabel} (${count})" onclick="selectAncestryMapPlace('${safeLabel}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();selectAncestryMapPlace('${safeLabel}');}">
          <circle cx="${pt.x}" cy="${pt.y}" r="${(r + 5).toFixed(1)}" class="map-pin-halo"/>
          <circle cx="${pt.x}" cy="${pt.y}" r="${r.toFixed(1)}" class="map-pin-dot"/>
          <text x="${pt.x}" y="${(pt.y + 3.8).toFixed(1)}" text-anchor="middle" class="map-pin-count">${count}</text>
          ${(count >= 10 || isSel || c.geo.abroad) ? `<text x="${pt.x}" y="${(pt.y + r + 12).toFixed(1)}" text-anchor="middle" class="map-pin-label">${safeLabel.split('/')[0].trim()}</text>` : ''}
        </g>
      `;
    }).join('');

    svgHost.innerHTML = `
      <svg viewBox="0 0 800 525" class="iceland-map-svg" role="img" aria-label="Íslandskort yfir ættirnar">
        <defs>
          <radialGradient id="mapOceanGlow" cx="50%" cy="48%" r="60%">
            <stop offset="0%" stop-color="#152236"/>
            <stop offset="100%" stop-color="#0b1018"/>
          </radialGradient>
          <linearGradient id="mapLandFill" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#141b26"/>
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="800" height="525" rx="12" fill="url(#mapOceanGlow)"/>
        <!-- Subtle lat/lon graticule -->
        <g stroke="rgba(148,163,184,0.08)" stroke-width="1">
          <line x1="0" y1="130" x2="800" y2="130"/>
          <line x1="0" y1="260" x2="800" y2="260"/>
          <line x1="0" y1="390" x2="800" y2="390"/>
          <line x1="200" y1="0" x2="200" y2="525"/>
          <line x1="400" y1="0" x2="400" y2="525"/>
          <line x1="600" y1="0" x2="600" y2="525"/>
        </g>
        <path d="${icelandPath}" fill="url(#mapLandFill)" stroke="rgba(212,160,23,0.45)" stroke-width="1.6" stroke-linejoin="round"/>
        <circle cx="${grimseyPt.x}" cy="${grimseyPt.y}" r="3.5" fill="#1e293b" stroke="rgba(212,160,23,0.45)" stroke-width="1.2"/>
        <circle cx="${vestmPt.x}" cy="${vestmPt.y}" r="4.2" fill="#1e293b" stroke="rgba(212,160,23,0.45)" stroke-width="1.2"/>
        ${glaciersSvg}
        ${abroadBoxSvg}
        ${markersSvg}
      </svg>
    `;

    // Render selected place people drawer
    const activeCluster = clusters.get(mapState.selectedKey) || sortedClusters[0];
    if (!activeCluster) {
      panelHost.innerHTML = '<div class="explore-empty">Engir staðsettir einstaklingar á þessu tímabili.</div>';
      return;
    }

    const listSorted = [...activeCluster.people].sort((a, b) => (Number(b.birth_year) || 0) - (Number(a.birth_year) || 0));
    panelHost.innerHTML = `
      <div class="map-drawer-head">
        <div>
          <div class="map-drawer-title">📍 ${esc(activeCluster.geo.label)}</div>
          <div class="map-drawer-sub">${esc(activeCluster.geo.region)} • ${listSorted.length} einstaklingar</div>
        </div>
        <div class="map-quick-chips">
          ${sortedClusters.slice(0, 6).map(c => `
            <button type="button" class="map-quick-chip ${c.geo.label === activeCluster.geo.label ? 'active' : ''}" onclick="selectAncestryMapPlace('${esc(c.geo.label)}')">
              ${esc(c.geo.label.split('/')[0].trim())} (${c.people.length})
            </button>
          `).join('')}
        </div>
      </div>
      <div class="map-people-grid">
        ${listSorted.map(p => {
          const avatarSrc = typeof getDisplayAvatarSrc === 'function' ? getDisplayAvatarSrc(p.avatar_url || '') : '';
          const initials = typeof getInitials === 'function' ? esc(getInitials(p.name)) : '?';
          const years = [p.birth_year ? `f. ${p.birth_year}` : '', p.death_year ? `d. ${p.death_year}` : ''].filter(Boolean).join(' – ');
          return `
            <button type="button" class="explore-person-card" onclick="sagaExploreJump('${esc(p.id)}', 'dialog-ancestry-map')">
              <div class="qs-avatar">${avatarSrc ? `<img src="${avatarSrc}" alt="" loading="lazy">` : initials}</div>
              <div class="qs-item-body">
                <div class="qs-item-name">${esc(p.name)}</div>
                <div class="qs-item-meta">${esc(years || p.birth_date || '')} • ${esc(String(p.birth_place || '').split(',')[0].trim())}</div>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  window.selectAncestryMapPlace = function(label) {
    mapState.selectedKey = label;
    renderAncestryMap();
  };

  // =========================================================================
  // 2. 🎂 "Í DAG Í SÖGU ÆTTARINNAR" — BIRTHDAY & MEMORIAL CALENDAR
  // =========================================================================
  const calState = {
    tab: 'upcoming',
    month: getTodayPlain().month
  };

  window.openFamilyCalendarModal = function() {
    const dlg = document.getElementById('dialog-calendar');
    if (!dlg) return;
    calState.month = getTodayPlain().month;
    renderFamilyCalendar();
    showModalDialog(dlg);
    try { if (window.lucide) lucide.createIcons(); } catch (e) {}
  };

  window.closeFamilyCalendarModal = function() {
    closeModalDialog(document.getElementById('dialog-calendar'));
  };

  window.setFamilyCalendarTab = function(tab) {
    calState.tab = tab;
    renderFamilyCalendar();
  };

  window.setFamilyCalendarMonth = function(m) {
    calState.month = Number(m) || 1;
    renderFamilyCalendar();
  };

  function renderCalendarRow(item, today) {
    const p = item.person;
    const avatarSrc = typeof getDisplayAvatarSrc === 'function' ? getDisplayAvatarSrc(p.avatar_url || '') : '';
    const initials = typeof getInitials === 'function' ? esc(getInitials(p.name)) : '?';
    let badgeText = '';
    let badgeCls = '';
    if (item.daysAway === 0) { badgeText = 'Í DAG!'; badgeCls = 'today'; }
    else if (item.daysAway === 1) { badgeText = 'Á morgun'; badgeCls = 'soon'; }
    else if (item.daysAway !== undefined && item.daysAway <= 31) { badgeText = `Eftir ${item.daysAway} d.`; badgeCls = 'soon'; }
    else { badgeText = formatDayMonth(item.month, item.day); }

    return `
      <button type="button" class="cal-event-card ${item.daysAway === 0 ? 'is-today' : ''}" onclick="sagaExploreJump('${esc(p.id)}', 'dialog-calendar')">
        <div class="qs-avatar">${avatarSrc ? `<img src="${avatarSrc}" alt="" loading="lazy">` : initials}</div>
        <div class="qs-item-body">
          <div class="qs-item-name">${item.icon} ${esc(p.name)}</div>
          <div class="qs-item-meta">${esc(formatDayMonth(item.month, item.day))}${item.year ? ` ${item.year}` : ''} • ${esc(item.subtitle)}</div>
        </div>
        <span class="cal-badge ${badgeCls}">${esc(badgeText)}</span>
      </button>
    `;
  }

  function renderFamilyCalendar() {
    const body = document.getElementById('calendar-modal-body');
    const sub = document.getElementById('calendar-today-label');
    if (!body) return;

    const today = getTodayPlain();
    if (sub) {
      sub.textContent = `Í dag er ${today.day}. ${IS_MONTHS[today.month - 1]} ${today.year}`;
    }

    ['sigurjon', 'loa'].forEach(tid => {
      const el = document.getElementById(`cal-tree-${tid}`);
      if (el) el.classList.toggle('active', state.selectedTreeId === tid);
    });
    ['upcoming', 'milestones', 'month'].forEach(tb => {
      const el = document.getElementById(`cal-tab-${tb}`);
      if (el) el.classList.toggle('active', calState.tab === tb);
    });

    const people = Array.isArray(state.people) ? state.people : [];
    const livingBdays = [];
    const historicBdays = [];
    const memorials = [];
    const milestones = [];

    for (const p of people) {
      const living = isLikelyLiving(p, today.year);
      const bd = parsePlainDate(p.birth_date, p.birth_year);
      if (bd && bd.month && bd.day) {
        const dAway = daysUntilNextOccurrence(bd.month, bd.day, today);
        const turningYear = (dAway === 0 || (bd.month > today.month) || (bd.month === today.month && bd.day >= today.day))
          ? today.year : today.year + 1;
        const age = bd.year ? (turningYear - bd.year) : null;
        if (living) {
          livingBdays.push({
            person: p, month: bd.month, day: bd.day, year: bd.year, daysAway: dAway,
            icon: '🎂',
            subtitle: age !== null ? (dAway === 0 ? `Á ${age} ára afmæli í dag` : `Verður ${age} ára`) : 'Afmæli'
          });
        } else {
          historicBdays.push({
            person: p, month: bd.month, day: bd.day, year: bd.year, daysAway: dAway,
            icon: '🕯️',
            subtitle: age !== null ? `Hefði orðið ${age} ára` : 'Fæðingardagur'
          });
        }
        // Milestones this calendar year
        if (bd.year) {
          const ageThisYear = today.year - bd.year;
          const isLivingMilestone = living && ageThisYear >= 10 && (ageThisYear % 10 === 0 || (ageThisYear >= 75 && ageThisYear % 5 === 0));
          const isCentennial = !living && ageThisYear > 0 && (ageThisYear === 100 || ageThisYear === 150 || ageThisYear === 200);
          if (isLivingMilestone || isCentennial) {
            milestones.push({
              person: p, month: bd.month, day: bd.day, year: bd.year,
              living, ageThisYear,
              icon: living ? '🌟' : '🏛️',
              subtitle: living ? `${ageThisYear} ára stórafmæli ${today.year}` : `${ageThisYear} ára ártíð fæðingar`
            });
          }
        }
      }

      const dd = parsePlainDate(p.death_date, p.death_year);
      if (dd && dd.month && dd.day) {
        const dAway = daysUntilNextOccurrence(dd.month, dd.day, today);
        const targetYear = (dAway === 0 || (dd.month > today.month) || (dd.month === today.month && dd.day >= today.day))
          ? today.year : today.year + 1;
        const yrsSince = dd.year ? (targetYear - dd.year) : null;
        memorials.push({
          person: p, month: dd.month, day: dd.day, year: dd.year, daysAway: dAway,
          icon: '🕊️',
          subtitle: yrsSince !== null ? `${yrsSince} ár frá andláti` : 'Minningardagur'
        });
      }
    }

    if (calState.tab === 'upcoming') {
      const upLiving = livingBdays.filter(x => x.daysAway <= 21).sort((a, b) => a.daysAway - b.daysAway);
      const upHist = historicBdays.filter(x => x.daysAway <= 7).sort((a, b) => a.daysAway - b.daysAway || (b.year || 0) - (a.year || 0)).slice(0, 12);
      const upMem = memorials.filter(x => x.daysAway <= 7).sort((a, b) => a.daysAway - b.daysAway || (b.year || 0) - (a.year || 0)).slice(0, 12);

      body.innerHTML = `
        <div class="cal-section">
          <div class="cal-section-title">🎂 Afmæli á næstunni (næstu 21 dagur) <span class="st-count-pill">${upLiving.length}</span></div>
          ${upLiving.length ? `<div class="cal-grid">${upLiving.map(x => renderCalendarRow(x, today)).join('')}</div>`
            : '<div class="explore-empty">Engin afmæli skráð næstu 21 dag í þessu tré.</div>'}
        </div>
        <div class="cal-section">
          <div class="cal-section-title">🕯️ Fæðingardagar látinna (næstu 7 dagar) <span class="st-count-pill">${upHist.length}</span></div>
          ${upHist.length ? `<div class="cal-grid">${upHist.map(x => renderCalendarRow(x, today)).join('')}</div>`
            : '<div class="explore-empty">Engir fæðingardagar látinna næstu 7 daga.</div>'}
        </div>
        <div class="cal-section">
          <div class="cal-section-title">🕊️ Minningardagar / Ártíðir (næstu 7 dagar) <span class="st-count-pill">${upMem.length}</span></div>
          ${upMem.length ? `<div class="cal-grid">${upMem.map(x => renderCalendarRow(x, today)).join('')}</div>`
            : '<div class="explore-empty">Engar ártíðir næstu 7 daga.</div>'}
        </div>
      `;
    } else if (calState.tab === 'milestones') {
      const livM = milestones.filter(x => x.living).sort((a, b) => a.month - b.month || a.day - b.day);
      const histM = milestones.filter(x => !x.living).sort((a, b) => a.month - b.month || a.day - b.day);
      body.innerHTML = `
        <div class="cal-section">
          <div class="cal-section-title">🌟 Stórafmæli ${today.year} (lifandi) <span class="st-count-pill">${livM.length}</span></div>
          ${livM.length ? `<div class="cal-grid">${livM.map(x => renderCalendarRow(x, today)).join('')}</div>`
            : '<div class="explore-empty">Engin stórafmæli skráð á þessu ári.</div>'}
        </div>
        <div class="cal-section">
          <div class="cal-section-title">🏛️ 100 / 150 / 200 ára fæðingarminningar ${today.year} <span class="st-count-pill">${histM.length}</span></div>
          ${histM.length ? `<div class="cal-grid">${histM.map(x => renderCalendarRow(x, today)).join('')}</div>`
            : '<div class="explore-empty">Engar aldarminningar á þessu ári.</div>'}
        </div>
      `;
    } else {
      const mSel = calState.month;
      const monthPills = IS_MONTHS_SHORT.map((lbl, idx) => `
        <button type="button" class="cal-month-pill ${idx + 1 === mSel ? 'active' : ''}" onclick="setFamilyCalendarMonth(${idx + 1})">${lbl}</button>
      `).join('');
      const inMonthLiving = livingBdays.filter(x => x.month === mSel).sort((a, b) => a.day - b.day);
      const inMonthHist = historicBdays.filter(x => x.month === mSel).sort((a, b) => a.day - b.day || (b.year || 0) - (a.year || 0)).slice(0, 30);
      body.innerHTML = `
        <div class="cal-months-bar">${monthPills}</div>
        <div class="cal-section">
          <div class="cal-section-title">🎂 Afmæli í ${IS_MONTHS[mSel - 1]} (lifandi) <span class="st-count-pill">${inMonthLiving.length}</span></div>
          ${inMonthLiving.length ? `<div class="cal-grid">${inMonthLiving.map(x => renderCalendarRow(x, today)).join('')}</div>`
            : '<div class="explore-empty">Engin lifandi afmæli skráð í þessum mánuði.</div>'}
        </div>
        <div class="cal-section">
          <div class="cal-section-title">🕯️ Fæðingardagar látinna í ${IS_MONTHS[mSel - 1]} <span class="st-count-pill">${inMonthHist.length}</span></div>
          ${inMonthHist.length ? `<div class="cal-grid">${inMonthHist.map(x => renderCalendarRow(x, today)).join('')}</div>`
            : '<div class="explore-empty">Engir skráðir fæðingardagar í þessum mánuði.</div>'}
        </div>
      `;
    }
  }

  // =========================================================================
  // 3. ⏳ LIFESPAN OVERLAP TIMELINE (1700–2026)
  // =========================================================================
  const ICELAND_EVENTS = [
    { year: 1703, label: 'Manntal' },
    { year: 1783, label: 'Skaftáreldar' },
    { year: 1845, label: 'Alþingi' },
    { year: 1874, label: 'Stjórnarskrá' },
    { year: 1918, label: 'Fullveldi' },
    { year: 1944, label: 'Lýðveldi' },
    { year: 1973, label: 'Heimaey' },
    { year: 2008, label: 'Hrun' }
  ];

  window.openLifespanTimelineModal = async function() {
    const dlg = document.getElementById('dialog-timeline');
    const body = document.getElementById('timeline-modal-body');
    const titleEl = document.getElementById('timeline-modal-subtitle');
    if (!dlg || !body) return;

    showModalDialog(dlg);
    body.innerHTML = '<div class="explore-empty">⏳ Teikna tímalínu ættliða...</div>';

    const focusId = state.selectedPersonId || (state.people && state.people[0]?.id);
    if (!focusId) {
      body.innerHTML = '<div class="explore-empty">Veldu einstakling fyrst til að sjá tímalínu.</div>';
      return;
    }

    try {
      const res = await fetch(`/api/tree_graph?tree=${encodeURIComponent(state.selectedTreeId || 'sigurjon')}`);
      const graph = await res.json();
      const byId = new Map((graph.people || []).map(p => [p.id, p]));
      const rels = graph.relations || [];
      const focus = byId.get(focusId);
      if (!focus) {
        body.innerHTML = '<div class="explore-empty">Einstaklingur fannst ekki í tré.</div>';
        return;
      }

      if (titleEl) {
        titleEl.textContent = `Samtímis-líflína út frá ${focus.name}`;
      }

      const relMap = (pid, type) => rels.filter(r => r.person_id === pid && r.relation_type === type).map(r => byId.get(r.related_id)).filter(Boolean);
      const parents = [...relMap(focusId, 'father'), ...relMap(focusId, 'mother')];
      const grandparents = [];
      parents.forEach(par => {
        grandparents.push(...relMap(par.id, 'father'), ...relMap(par.id, 'mother'));
      });
      const greatGrandparents = [];
      grandparents.forEach(gp => {
        greatGrandparents.push(...relMap(gp.id, 'father'), ...relMap(gp.id, 'mother'));
      });
      const spouses = relMap(focusId, 'spouse');
      const siblings = relMap(focusId, 'sibling').slice(0, 8);
      const children = relMap(focusId, 'child');

      const seen = new Set();
      const rows = [];
      const pushGroup = (groupLabel, cls, list) => {
        for (const p of list) {
          if (!p || seen.has(p.id)) continue;
          const by = Number(p.birth_year || parsePlainDate(p.birth_date)?.year || 0);
          if (!by) continue;
          seen.add(p.id);
          const todayYr = getTodayPlain().year;
          const dyRaw = Number(p.death_year || parsePlainDate(p.death_date)?.year || 0);
          const living = !dyRaw && (todayYr - by) <= 105;
          const endYr = dyRaw || (living ? todayYr : Math.min(todayYr, by + 72));
          rows.push({
            person: p,
            groupLabel,
            cls,
            start: by,
            end: Math.max(by + 1, endYr),
            estimatedEnd: !dyRaw && !living,
            living
          });
        }
      };

      pushGroup('Langafar & langömmur', 'gen-ggp', greatGrandparents);
      pushGroup('Afar & ömmur', 'gen-gp', grandparents);
      pushGroup('Foreldrar', 'gen-par', parents);
      pushGroup('Valin persóna', 'gen-focus', [focus]);
      pushGroup('Maki', 'gen-spouse', spouses);
      pushGroup('Systkini', 'gen-sib', siblings);
      pushGroup('Börn', 'gen-child', children);

      if (rows.length === 0) {
        body.innerHTML = '<div class="explore-empty">Vantar fæðingarár fyrir þessa grein til að teikna tímalínu.</div>';
        return;
      }

      const todayYr = getTodayPlain().year;
      const minYr = Math.floor((Math.min(...rows.map(r => r.start)) - 6) / 10) * 10;
      const maxYr = Math.max(todayYr + 2, Math.ceil((Math.max(...rows.map(r => r.end)) + 4) / 10) * 10);
      const span = Math.max(20, maxYr - minYr);
      const pct = (yr) => ((yr - minYr) / span) * 100;

      const focusRow = rows.find(r => r.person.id === focusId);
      const focusLeft = focusRow ? pct(focusRow.start) : 0;
      const focusWidth = focusRow ? Math.max(0.8, pct(focusRow.end) - focusLeft) : 0;

      // Decade ticks
      const step = span > 180 ? 25 : (span > 90 ? 20 : 10);
      const ticks = [];
      for (let y = Math.ceil(minYr / step) * step; y <= maxYr; y += step) {
        ticks.push(`<div class="tl-tick" style="left:${pct(y).toFixed(2)}%;"><span>${y}</span></div>`);
      }

      // Icelandic historical events within range
      const evMarkers = ICELAND_EVENTS
        .filter(ev => ev.year >= minYr && ev.year <= maxYr)
        .map(ev => `
          <div class="tl-event-line" style="left:${pct(ev.year).toFixed(2)}%;" title="${ev.year}: ${ev.label}">
            <span class="tl-event-tag">${ev.year} ${ev.label}</span>
          </div>
        `).join('');

      let lastGroup = '';
      const rowsHtml = rows.map(r => {
        const hdr = r.groupLabel !== lastGroup ? `<div class="tl-group-divider">${esc(r.groupLabel)}</div>` : '';
        lastGroup = r.groupLabel;
        const left = pct(r.start);
        const width = Math.max(1.2, pct(r.end) - left);
        let overlapBadge = '';
        if (focusRow && r.person.id !== focusId) {
          const ovStart = Math.max(focusRow.start, r.start);
          const ovEnd = Math.min(focusRow.end, r.end);
          const ovYears = ovEnd - ovStart;
          if (ovYears > 0) {
            overlapBadge = `<span class="tl-overlap-pill" title="Á lífi samtímis ${esc(focus.name)}">🤝 ${ovYears} ár</span>`;
          }
        }
        const yearsTxt = `${r.start}–${r.living ? 'í dag' : (r.estimatedEnd ? `~${r.end}` : r.end)}`;
        return `
          ${hdr}
          <div class="tl-row ${r.cls}" onclick="sagaExploreJump('${esc(r.person.id)}', 'dialog-timeline')" title="Smelltu til að skoða ${esc(r.person.name)}">
            <div class="tl-row-label">
              <span class="tl-name">${esc(r.person.name)}</span>
              <span class="tl-years">${yearsTxt} ${overlapBadge}</span>
            </div>
            <div class="tl-track">
              ${focusRow ? `<div class="tl-focus-band" style="left:${focusLeft.toFixed(2)}%;width:${focusWidth.toFixed(2)}%;"></div>` : ''}
              <div class="tl-bar ${r.cls} ${r.estimatedEnd ? 'estimated' : ''}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;">
                <span>${r.start}</span>
              </div>
            </div>
          </div>
        `;
      }).join('');

      body.innerHTML = `
        <div class="tl-legend">
          <span><i class="tl-swatch gen-ggp"></i> Langafar/ömmur</span>
          <span><i class="tl-swatch gen-gp"></i> Afar/ömmur</span>
          <span><i class="tl-swatch gen-par"></i> Foreldrar</span>
          <span><i class="tl-swatch gen-focus"></i> Valin persóna</span>
          <span><i class="tl-swatch gen-child"></i> Börn</span>
          <span class="tl-hint">🤝 = ár á lífi samtímis ${esc(focus.name.split(' ')[0])}</span>
        </div>
        <div class="tl-scroll-area">
          <div class="tl-stage">
            <div class="tl-axis-row">
              <div class="tl-row-label tl-axis-corner">Tímabil (${minYr}–${maxYr})</div>
              <div class="tl-axis-track">
                ${ticks.join('')}
                ${evMarkers}
              </div>
            </div>
            <div class="tl-rows-wrap">
              ${rowsHtml}
            </div>
          </div>
        </div>
      `;
    } catch (e) {
      console.error('Timeline render error:', e);
      body.innerHTML = '<div class="explore-empty">Ekki tókst að hlaða tímalínu.</div>';
    }
  };

  window.closeLifespanTimelineModal = function() {
    closeModalDialog(document.getElementById('dialog-timeline'));
  };

  // Update optional "today birthday" dot on calendar button once tree loads
  function refreshTodayCalendarBadge() {
    const badge = document.getElementById('cal-today-dot');
    const peopleList = (typeof state !== 'undefined' && Array.isArray(state.people)) ? state.people : (window.state?.people || []);
    if (!badge || !peopleList.length) return;
    const today = getTodayPlain();
    let count = 0;
    for (const p of peopleList) {
      const bd = parsePlainDate(p.birth_date, p.birth_year);
      if (bd && bd.month === today.month && bd.day === today.day) count++;
    }
    if (count > 0) {
      badge.textContent = String(count);
      badge.style.display = 'inline-flex';
    } else {
      badge.style.display = 'none';
    }
  }
  window.refreshTodayCalendarBadge = refreshTodayCalendarBadge;
})();
