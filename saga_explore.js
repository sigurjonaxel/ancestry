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
    { keys: ['kleif i breiddal, s-thing', 'breiddal, s-thing', 'husavik', 'laxamyri', 'skinnastad', 'hedinshofdi', 'tjornes', 'melrakkaslett', 'hoskuldsnes', 'reykjahverf', 'adaldal', 'reykjadal', 'myvatn', 'thingeyj', 's-thing', 'n-thing', 'ljosavatn', 'fnjoskadal', 'kopasker', 'raufarhofn', 'oxarfjord', 'thistilfjord', 'saudanessokn', 'laufassokn', 'presthol'], label: 'Þingeyjarsýsla / Húsavík', region: 'Norðurland eystra', lat: 66.044, lon: -17.338 },
    { keys: ['innri-kleif', 'kleif i breiddal', 'kleif, s-mul', 'breiddal', 'breidadal', 'eydal', 'hoskuldstad', 'melrakkanes', 'berufjord', 'berufjard', 'alftafird', 'alftafjard', 'djupivog', 'stodvarfjord', 'stodvarsokn', 'faskrudsfjord', 'reydarfjord', 'eskifjord', 'neskaupstad', 'sudur-mul', 'sudur mul', 'surdur-mula', 's-mul'], label: 'Breiðdalur / Suður-Múlasýsla', region: 'Austurland', lat: 64.790, lon: -14.080 },
    { keys: ['borgarfjardarhrepp', 'borgarfjordur eystri', 'vopnafjord', 'leidarhofn', 'strandhofn', 'hofn a nordurstrond', 'hofn a nordustrond', 'hjaltastad', 'kleppjarnsstad', 'skjoldolfsstad', 'jokuldal', 'modrudal', 'skriddal', 'stora-steinsvad', 'eiriksstath', 'eiriksstoth', 'seydisfjord', 'egilsstad', 'valthjofsstad', 'fljotsdal', 'nordur-mul', 'nordur mul', 'n-mul'], label: 'Norður-Múlasýsla / Egilsstaðir', region: 'Austurland', lat: 65.280, lon: -14.390 },
    // Eyjafjörður specific towns & parishes BEFORE generic farm names (e.g., Hella í Arnarneshreppi, Saurbæjarhreppur, Stóri-Dalur í Eyjafirði)
    { keys: ['grimsey'], label: 'Grímsey', region: 'Norðurland eystra', lat: 66.544, lon: -18.010 },
    { keys: ['utibae i flatey', '=latrum'], label: 'Látraströnd & Flatey á Skjálfanda', region: 'Norðurland eystra', lat: 66.155, lon: -18.015 },
    { keys: ['akureyri', 'glerarthorp', 'eyrarland', 'kristnes'], label: 'Akureyri', region: 'Eyjafjörður', lat: 65.6885, lon: -18.1262 },
    { keys: ['horgardal', 'arnarneshrepp', 'krossar, arnarnes', 'sydri-bakka', 'hjalteyri', 'moler', 'fagraskog', 'modruvoll'], label: 'Hörgárdalur & Arnarnes', region: 'Eyjafjörður', lat: 65.775, lon: -18.235 },
    { keys: ['arskog', 'staerri-arskog', 'ytra-kalfskinn', 'dalvik', '=upsir', 'svarfadardal', 'vallnahrepp', 'vellir i svarfadardal', '=sokku', '=argerdi'], label: 'Dalvík / Svarfaðardalur', region: 'Eyjafjörður', lat: 65.970, lon: -18.530 },
    { keys: ['olafsfjord', 'siglufjord', 'fjallabyggd'], label: 'Siglufjörður / Ólafsfjörður', region: 'Norðurland eystra', lat: 66.150, lon: -18.908 },
    { keys: ['saurbaejarhrepp', 'ongulstad', 'samkomugerd', 'hvassafell', 'kalfagerd', 'kalfsgerd', 'dvergsstad', 'sydra-dalsgerd', 'ytra-dalsgerd', 'hallandi', 'eyjafjard', 'eyjafjord', 'eyjafird', '=eyjaf', 'grenivik', 'kaupang', 'munkathver', 'saurbae'], label: 'Eyjafjarðarsýsla', region: 'Norðurland eystra', lat: 65.580, lon: -18.100 },
    // Specific V-Skaft. parishes BEFORE Suðursveit (e.g., Kálfafell á Síðu, Vestur-Skaftafellssýsla)
    { keys: ['kalfafell, vesturskaft', 'kalfafell, v-skaft', 'geirland', 'kirkjubaejarkl', 'kirkjubaerklaust', 'skaftartung', 'thykkvabaejarklaust', 'alftaver', 'medalland', 'steinsmyri', 'landbrot', 'horgsland', 'horgsdal', 'prestbakki', 'nupstad', 'kleifahrepp'], label: 'Kirkjubæjarklaustur / Skaftá', region: 'Vestur-Skaftafellssýsla', lat: 63.790, lon: -18.060 },
    { keys: ['hofdabrekka', 'dyrhol', 'myrdal', 'vik i myrdal', '=vik', 'reynir, vestur', 'reynir,vestur', 'solheimar sokn', 'petursey', 'hjorleifshofdi', 'bolstadur, hofdabrekka', 'vestur-skaft', 'vesturskaft', 'v-skaft'], label: 'Mýrdalur / Vík & Dyrhólar', region: 'Vestur-Skaftafellssýsla', lat: 63.440, lon: -19.010 },
    // Specific Öræfi places ONLY (NEVER generic A-Skaft., Bæjarhreppur, or Hofssókn í Hún/Vopnafirði!)
    { keys: ['oraef', 'sandfell i oraef', 'hof i oraef', 'hofssokn i oraef', 'hofshreppi, a-skaft', 'hofsnes', 'litlahof', 'svinafell i oraef', 'hnappavell', 'hnappavoll'], label: 'Öræfi', region: 'Austur-Skaftafellssýsla', lat: 63.950, lon: -16.700 },
    { keys: ['sudursveit', 'reynivellir', 'kalfafell', 'borgarhafn', 'borgarhofn', 'felli i sudursveit', 'gerdi i sudursveit', '=hali'], label: 'Suðursveit', region: 'Austur-Skaftafellssýsla', lat: 64.145, lon: -16.050 },
    // Austur-Skaftafellssýsla split into 3 distinct geographic regions:
    // 1) Mýrar (Árbær, Brunnhóll, Einholt, Rauðaberg, Viðborð, Holt, Eskey, Holtasel, Lambleiksstaðir)
    { keys: ['einholt', 'einhols', 'myrar', 'a myrum', 'i myrum', 'myrahr', 'brunnhol', 'brunhol', 'arbaer, a-skaft', 'arbae a myr', 'arbaer a myr', 'arbae, a-skaft', 'vidbord', 'vidarbord', 'vindbord', 'lambleik', 'raudaberg', 'eskey', 'holtasel'], label: 'Mýrar í Hornafirði / Árbær & Brunnhóll', region: 'Austur-Skaftafellssýsla', lat: 64.255, lon: -15.620 },
    // 2) Lón (Stafafell, Bæjarhreppur, Þórisdalur, Krossaland)
    { keys: ['stafafell', '=baejarhreppur', '=baejarhreppi', '=baejarhr', 'thorisdalur, baejarhrepp', 'krossaland, baejarhrepp', '=lon'], label: 'Lón / Stafafell & Bæjarhreppur', region: 'Austur-Skaftafellssýsla', lat: 64.425, lon: -14.840 },
    // 3) Hornafjörður / Bjarnanes & Nesjar (Höfn, Bjarnanes, Árnanes, Hólar, Dilksnes, Hoffell, generic A-Skaft.)
    { keys: ['=hofn', 'hornafjord', 'bjarnanes', 'arnanes', 'holar, bjarnanes', 'dilksnes', 'dilknes', 'hoffell', 'nesjum', 'nesjahrepp', 'austur-skaft', 'austurskaft', 'a-skaft'], label: 'Hornafjörður / Bjarnanes', region: 'Austur-Skaftafellssýsla', lat: 64.265, lon: -15.205 },
    { keys: ['vestmannaeyj', 'heimaey'], label: 'Vestmannaeyjar', region: 'Suðurland', lat: 63.438, lon: -20.269 },
    { keys: ['skard a landi', 'skard, rangar', 'hrolfstadahell', 'a landi', 'lunansholt', 'landsveit', 'svinhag', 'klofa', 'klofi', 'galtalaek'], label: 'Skarð á Landi / Landsveit', region: 'Rangárvallasýsla', lat: 63.955, lon: -20.115 },
    { keys: ['keldur', 'keldnasokn', 'keldnasel', 'vestri-kirkjubae', 'tunga, keldna', 'vestri-tunga', 'sigluvik', 'storuvellir', 'storuvall', 'hvolsvoll', 'hella', 'rangarvall', 'rangarvoll', 'rngrvl', 'eyjafjoll', 'fljotshlid', 'landeyj', 'oddi', 'stori-dalur', 'storidalur', 'breidabolstad'], label: 'Keldur & Rangárvallasýsla', region: 'Rangárvallasýsla', lat: 63.822, lon: -20.080 },

    // Reykjavík & Capital Region
    { keys: ['hafnarfjord', 'hafnarfir'], label: 'Hafnarfjörður', region: 'Höfuðborgarsvæðið', lat: 64.067, lon: -21.937 },
    { keys: ['kopavog'], label: 'Kópavogur', region: 'Höfuðborgarsvæðið', lat: 64.112, lon: -21.912 },
    { keys: ['gardabae', 'alftanes'], label: 'Garðabær', region: 'Höfuðborgarsvæðið', lat: 64.089, lon: -21.922 },
    { keys: ['mosfells'], label: 'Mosfellsbær', region: 'Höfuðborgarsvæðið', lat: 64.167, lon: -21.695 },
    { keys: ['reykjavik', 'seltjarnarnes', 'hofudborg'], label: 'Reykjavík', region: 'Höfuðborgarsvæðið', lat: 64.1466, lon: -21.9426 },
    { keys: ['garpsdal', 'bardastr', 'kroksfjord', 'reykhol', 'stadurreykjanesi', 'patreksfjord', 'bildudal', 'dalasysl', 'budardal'], label: 'Barðaströnd & Dalir', region: 'Vestfirðir', lat: 65.450, lon: -22.100 },
    { keys: ['keflavik', 'reykjanes', 'njardvik', 'grindavik', 'sandgerdi', 'utskal', 'gullbring', 'gardur', 'vogar'], label: 'Reykjanes / Keflavík', region: 'Suðurnes', lat: 64.004, lon: -22.562 },
    { keys: ['akranes'], label: 'Akranes', region: 'Vesturland', lat: 64.322, lon: -22.074 },

    // North-East (Langanes)
    { keys: ['langanes', 'skoruvik', 'hrollaugsstad', 'thorshofn', 'bakkafjord', 'gunnolfsvik', 'hofdi, langanes'], label: 'Langanes', region: 'Norðurland eystra', lat: 66.220, lon: -15.320 },

    // Skagafjörður & Húnavatnssýsla
    { keys: ['saudarkrok', 'skagafj', 'skagafird', 'blonduhlid', 'miklibae', 'vidivellir', 'hvammur, skagafj', 'hofsos', 'holar i hjaltadal', 'varmahlid', 'flugumyri', 'merkigil'], label: 'Skagafjörður', region: 'Norðurland vestra', lat: 65.650, lon: -19.500 },
    { keys: ['hvammstang', 'midfjord', 'vididal', 'vatnsdal', 'torfalaek', 'vatnsnes', 'stadarbakki', 'melstad', 'huna', 'blonduos', 'skagastrond', 'hrutafjord'], label: 'Húnavatnssýsla / Hvammstangi', region: 'Norðurland vestra', lat: 65.398, lon: -20.944 },

    // Vesturland & Vestfirðir
    { keys: ['borgarnes', 'borgarfj', 'reykholt', 'hvanneyri', 'myrasysl', 'snaefells', 'stykkisholm', 'olafsvik', 'grundarfjord'], label: 'Borgarfjörður & Snæfellsnes', region: 'Vesturland', lat: 64.650, lon: -22.150 },
    { keys: ['bitra', 'strand', 'holmavik', 'drangsnes'], label: 'Strandir / Bitra', region: 'Vestfirðir', lat: 65.580, lon: -21.550 },
    { keys: ['isafjord', 'bolungarvik', 'flateyri', 'thingeyri', 'sudureyri', 'vestfird'], label: 'Ísafjörður / Vestfirðir', region: 'Vestfirðir', lat: 66.075, lon: -23.126 },

    // Regional county & Íslendingabók abbreviation fallbacks (checked ONLY after specific towns/parishes above!)
    { keys: ['arness', '=arn'], label: 'Selfoss / Ölfus & Árnessýsla', region: 'Árnessýsla', lat: 63.933, lon: -21.000 },
    { keys: ['=rang'], label: 'Keldur & Rangárvallasýsla', region: 'Rangárvallasýsla', lat: 63.822, lon: -20.080 },
    { keys: ['=vestm'], label: 'Vestmannaeyjar', region: 'Suðurland', lat: 63.438, lon: -20.269 },
    { keys: ['=skaft'], label: 'Hornafjörður / Bjarnanes', region: 'Austur-Skaftafellssýsla', lat: 64.265, lon: -15.205 },
    { keys: ['=eyj'], label: 'Eyjafjarðarsýsla', region: 'Norðurland eystra', lat: 65.580, lon: -18.100 },
    { keys: ['=thing'], label: 'Þingeyjarsýsla / Húsavík', region: 'Norðurland eystra', lat: 66.044, lon: -17.338 },
    { keys: ['=mul'], label: 'Breiðdalur / Suður-Múlasýsla', region: 'Austurland', lat: 64.790, lon: -14.080 },
    { keys: ['=skag'], label: 'Skagafjörður', region: 'Norðurland vestra', lat: 65.650, lon: -19.500 },
    { keys: ['a-hun', 'v-hun', '=hun'], label: 'Húnavatnssýsla / Hvammstangi', region: 'Norðurland vestra', lat: 65.398, lon: -20.944 },
    { keys: ['=strand'], label: 'Strandir / Bitra', region: 'Vestfirðir', lat: 65.580, lon: -21.550 },
    { keys: ['n-is', 'v-is', '=isafj'], label: 'Ísafjörður / Vestfirðir', region: 'Vestfirðir', lat: 66.075, lon: -23.126 },
    { keys: ['a-bard', 'v-bard', '=bard', '=dal'], label: 'Barðaströnd & Dalir', region: 'Vestfirðir', lat: 65.450, lon: -22.100 },
    { keys: ['=snaef', '=hnapp', '=myr', '=borg'], label: 'Borgarfjörður & Snæfellsnes', region: 'Vesturland', lat: 64.650, lon: -22.150 },
    { keys: ['=kjos', '=rvik'], label: 'Reykjavík', region: 'Höfuðborgarsvæðið', lat: 64.1466, lon: -21.9426 },
    { keys: ['=gull', '=hfj'], label: 'Reykjanes / Keflavík', region: 'Suðurnes', lat: 64.004, lon: -22.562 },

    // Abroad (rendered in a neat inset tray on the map!)
    { keys: ['kolding', 'kaupmannahofn', 'copenhagen', 'aalborg', 'odense', 'danmork', 'denmark', 'danmark'], label: 'Danmörk', region: 'Erlendis', abroad: true, insetX: 720, insetY: 472 },
    { keys: ['noreg', 'norway', 'oslo', 'bergen'], label: 'Noregur', region: 'Erlendis', abroad: true, insetX: 652, insetY: 472 },
    { keys: ['svithjod', 'sweden', 'stockholm', 'goteborg', 'gautaborg', 'gothenburg'], label: 'Svíþjóð', region: 'Erlendis', abroad: true, insetX: 584, insetY: 472 },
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
    flow: 'all', // 'all' | 'paternal' | 'maternal' | 'off'
    selectedKey: null,
    selectedRouteKey: null,
    graphCache: {} // treeId -> { peopleMap, parentsMap }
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

  // Expose shared Iceland geocoder & map primitives for Saga Studio (Time Machine, Book, Quiz)
  window.__sagaGeo = {
    geocodePlace,
    projectIceland,
    buildPolyPath,
    ICELAND_OUTLINE_PTS,
    GLACIERS,
    showModalDialog,
    closeModalDialog
  };

  async function ensureMapGraph(treeId) {
    if (mapState.graphCache[treeId]) return mapState.graphCache[treeId];
    const res = await fetch(`/api/tree_graph?tree_id=${encodeURIComponent(treeId)}`);
    const data = await res.json();
    const peopleMap = new Map();
    const parentsMap = new Map();
    const statePlaces = new Map();
    (Array.isArray(state?.people) ? state.people : []).forEach(p => {
      statePlaces.set(p.id, { birth_place: p.birth_place || '', death_place: p.death_place || '' });
    });
    (data.people || []).forEach(p => {
      const sp = statePlaces.get(p.id);
      peopleMap.set(p.id, {
        ...p,
        birth_place: p.birth_place || (sp ? sp.birth_place : ''),
        death_place: p.death_place || (sp ? sp.death_place : '')
      });
    });
    (data.relations || []).forEach(r => {
      if (r.relation_type !== 'father' && r.relation_type !== 'mother') return;
      if (r.person_id === r.related_id) return;
      if (!parentsMap.has(r.person_id)) parentsMap.set(r.person_id, { father: null, mother: null });
      const entry = parentsMap.get(r.person_id);
      if (r.relation_type === 'father' && !entry.father) entry.father = r.related_id;
      if (r.relation_type === 'mother' && !entry.mother) entry.mother = r.related_id;
    });
    const obj = { peopleMap, parentsMap };
    mapState.graphCache[treeId] = obj;
    return obj;
  }

  function computeMigrationFlows(graph, treeId, eraFilter, flowMode) {
    if (!graph || flowMode === 'off') return { routes: [], journeys: [] };
    const { peopleMap, parentsMap } = graph;
    let rootId = treeId === 'loa' ? 'I272771958737' : 'I212097023483';
    if (!peopleMap.has(rootId)) return { routes: [], journeys: [] };

    const geoOf = (pid) => {
      const p = peopleMap.get(pid);
      if (!p) return null;
      return geocodePlace(p.birth_place) || geocodePlace(p.death_place);
    };
    const yearOf = (pid) => {
      const p = peopleMap.get(pid);
      return p ? Number(p.birth_year || parsePlainDate(p.birth_date)?.year || 0) : 0;
    };

    const routeMap = new Map(); // "side|fromLabel|toLabel" -> { key, side, fromGeo, toGeo, count, minYr, maxYr, pairs: [] }
    const seenEdge = new Set();

    function walkSide(startId, side) {
      if (!startId) return;
      const rootGeo = geoOf(rootId);
      const q = [{ id: startId, childId: rootId, childGeo: rootGeo, depth: 1 }];
      const visited = new Set([`${startId}|${rootId}`]);
      while (q.length) {
        const { id, childId, childGeo, depth } = q.shift();
        if (depth > 9) continue;
        const pGeo = geoOf(id);
        const pYr = yearOf(id);
        const cYr = yearOf(childId);

        // Record geographic move from ancestor -> descendant when they differ!
        if (pGeo && childGeo && pGeo.label !== childGeo.label && !pGeo.abroad && !childGeo.abroad) {
          const refYr = cYr || pYr;
          let eraOk = true;
          if (eraFilter === 'pre1850' && (!refYr || refYr >= 1850)) eraOk = false;
          if (eraFilter === '1850_1949' && (!refYr || refYr < 1850 || refYr >= 1950)) eraOk = false;
          if (eraFilter === 'post1950' && (!refYr || refYr < 1950)) eraOk = false;
          const ek = `${side}|${id}|${childId}`;
          if (eraOk && !seenEdge.has(ek)) {
            seenEdge.add(ek);
            const rKey = `${side}|${pGeo.label}|${childGeo.label}`;
            if (!routeMap.has(rKey)) {
              routeMap.set(rKey, {
                key: rKey,
                side,
                fromGeo: pGeo,
                toGeo: childGeo,
                count: 0,
                minYr: 9999,
                maxYr: 0,
                pairs: []
              });
            }
            const rt = routeMap.get(rKey);
            rt.count++;
            if (pYr && pYr < rt.minYr) rt.minYr = pYr;
            if (cYr && cYr > rt.maxYr) rt.maxYr = cYr;
            rt.pairs.push({
              parent: peopleMap.get(id),
              child: peopleMap.get(childId),
              pYr,
              cYr,
              gen: depth
            });
          }
        }

        // Next parents upward: bridge across 1 unplaced ancestor by passing down nearest known childGeo!
        const pars = parentsMap.get(id);
        if (!pars) continue;
        const nextChildId = pGeo ? id : childId;
        const nextChildGeo = pGeo ? pGeo : childGeo;
        for (const parId of [pars.father, pars.mother]) {
          if (!parId) continue;
          const vk = `${parId}|${nextChildId}`;
          if (visited.has(vk)) continue;
          visited.add(vk);
          q.push({ id: parId, childId: nextChildId, childGeo: nextChildGeo, depth: depth + 1 });
        }
      }
    }

    const rootPars = parentsMap.get(rootId) || {};
    if (flowMode === 'all' || flowMode === 'paternal') walkSide(rootPars.father, 'paternal');
    if (flowMode === 'all' || flowMode === 'maternal') walkSide(rootPars.mother, 'maternal');

    const routes = Array.from(routeMap.values())
      .sort((a, b) => (b.count - a.count) || (a.minYr - b.minYr))
      .slice(0, 26);

    // Build 4 iconic direct generational journeys (FF, FM, MF, MM lines from oldest -> root!)
    function traceLine(firstSteps, sideLabel, side) {
      const chain = [rootId];
      let cur = rootId;
      for (let i = 0; i < 8; i++) {
        const pars = parentsMap.get(cur);
        if (!pars) break;
        const pref = firstSteps[i] || (i % 2 === 0 ? 'father' : 'mother');
        const nxt = pars[pref] || pars.father || pars.mother;
        if (!nxt || chain.includes(nxt)) break;
        chain.push(nxt);
        cur = nxt;
      }
      // Reverse to oldest -> root, collapse consecutive identical locations
      const stops = [];
      for (const pid of chain.reverse()) {
        const g = geoOf(pid);
        if (!g || g.abroad) continue;
        const shortName = g.label.split('/')[0].trim();
        const yr = yearOf(pid);
        if (!stops.length || stops[stops.length - 1].place !== shortName) {
          stops.push({ place: shortName, year: yr, person: peopleMap.get(pid) });
        }
      }
      return stops.length >= 2 ? { title: sideLabel, side, stops } : null;
    }

    const journeys = [];
    if (flowMode === 'all' || flowMode === 'paternal') {
      const j1 = traceLine(['father', 'father', 'father', 'father', 'father', 'father'], '🔵 Föðurfaðir-lína', 'paternal');
      const j2 = traceLine(['father', 'mother', 'father', 'father', 'father', 'father'], '🔵 Föðurmóðir-lína', 'paternal');
      if (j1) journeys.push(j1);
      if (j2) journeys.push(j2);
    }
    if (flowMode === 'all' || flowMode === 'maternal') {
      const j3 = traceLine(['mother', 'father', 'father', 'father', 'father', 'father'], '🩷 Móðurfaðir-lína', 'maternal');
      const j4 = traceLine(['mother', 'mother', 'father', 'father', 'father', 'father'], '🩷 Móðurmóðir-lína', 'maternal');
      if (j3) journeys.push(j3);
      if (j4) journeys.push(j4);
    }

    return { routes, journeys };
  }

  window.openAncestryMapModal = function() {
    const dlg = document.getElementById('dialog-ancestry-map');
    if (!dlg) return;
    mapState.selectedKey = null;
    mapState.selectedRouteKey = null;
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
    mapState.selectedRouteKey = null;
    renderAncestryMap();
  };

  window.setAncestryMapFlow = function(flow) {
    mapState.flow = flow || 'all';
    mapState.selectedRouteKey = null;
    renderAncestryMap();
  };

  window.selectAncestryMapRoute = function(routeKey) {
    mapState.selectedRouteKey = (mapState.selectedRouteKey === routeKey) ? null : routeKey;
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
      mapState.selectedRouteKey = null;
      renderAncestryMap();
    } else if (mode === 'calendar') {
      renderFamilyCalendar();
    }
  };

  async function renderAncestryMap() {
    const svgHost = document.getElementById('ancestry-map-svg-wrap');
    const panelHost = document.getElementById('ancestry-map-drawer');
    const summaryEl = document.getElementById('ancestry-map-summary');
    if (!svgHost || !panelHost) return;

    const curTreeId = state.selectedTreeId || 'sigurjon';

    // Update tree, era & flow pills
    ['sigurjon', 'loa'].forEach(tid => {
      const el = document.getElementById(`map-tree-${tid}`);
      if (el) el.classList.toggle('active', curTreeId === tid);
    });
    ['all', 'pre1850', '1850_1949', 'post1950'].forEach(ek => {
      const el = document.getElementById(`map-era-${ek}`);
      if (el) el.classList.toggle('active', mapState.era === ek);
    });
    ['all', 'paternal', 'maternal', 'off'].forEach(fk => {
      const el = document.getElementById(`map-flow-${fk}`);
      if (el) el.classList.toggle('active', mapState.flow === fk);
    });

    // Load graph for migration arrows if enabled
    let flowData = { routes: [], journeys: [] };
    if (mapState.flow !== 'off') {
      try {
        const g = await ensureMapGraph(curTreeId);
        flowData = computeMigrationFlows(g, curTreeId, mapState.era, mapState.flow);
      } catch (e) {
        console.warn('Migration flow calc error:', e);
      }
    }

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
      const flowTxt = flowData.routes.length ? ` • ${flowData.routes.length} flutningsleiðir` : '';
      summaryEl.textContent = `${mappedCount} einstaklingar á ${sortedClusters.length} stöðum${flowTxt}`;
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

    // Build curved migration arrows SVG
    const routeSet = new Set(flowData.routes.map(r => `${r.fromGeo.label}|${r.toGeo.label}`));
    const flowArrowsSvg = flowData.routes.map(rt => {
      const p1 = projectIceland(rt.fromGeo.lat, rt.fromGeo.lon);
      const p2 = projectIceland(rt.toGeo.lat, rt.toGeo.lon);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 14) return '';

      // Shorten start & end so arrowhead lands right at the edge of the destination dot
      const ux = dx / dist, uy = dy / dist;
      const trimS = Math.min(14, dist * 0.2);
      const trimE = Math.min(18, dist * 0.25);
      const sx = p1.x + ux * trimS, sy = p1.y + uy * trimS;
      const ex = p2.x - ux * trimE, ey = p2.y - uy * trimE;

      // Smooth quadratic curve perpendicular to segment (opposite curve direction for maternal vs paternal / reverse routes!)
      const hasReverse = routeSet.has(`${rt.toGeo.label}|${rt.fromGeo.label}`);
      const sign = rt.side === 'paternal' ? -1 : 1;
      const bend = Math.min(62, Math.max(18, dist * (hasReverse ? 0.26 : 0.20))) * sign;
      const mx = (sx + ex) / 2 - uy * bend;
      const my = (sy + ey) / 2 + ux * bend;

      const dStr = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      const sw = Math.min(5.0, 1.7 + Math.log2(rt.count + 1) * 1.1).toFixed(1);
      const isSel = mapState.selectedRouteKey === rt.key;
      const markerId = rt.side === 'paternal' ? 'url(#mapArrowPaternal)' : 'url(#mapArrowMaternal)';
      const safeKey = esc(rt.key);
      const tip = `${rt.fromGeo.label.split('/')[0].trim()} → ${rt.toGeo.label.split('/')[0].trim()} (${rt.count} ættlið${rt.count === 1 ? 'ur' : 'ir'}, ${rt.side === 'paternal' ? 'föðurætt' : 'móðurætt'})`;

      return `
        <g class="map-flow-g ${rt.side} ${isSel ? 'selected' : ''}" onclick="selectAncestryMapRoute('${safeKey}')" style="cursor:pointer;">
          <title>${esc(tip)}</title>
          <path d="${dStr}" class="map-flow-hit"></path>
          <path d="${dStr}" class="map-flow-arc ${rt.side}" stroke-width="${sw}" marker-end="${markerId}"></path>
          <path d="${dStr}" class="map-flow-pulse ${rt.side}" stroke-width="${Math.max(1.4, Number(sw) * 0.62).toFixed(1)}"></path>
        </g>
      `;
    }).join('');

    const markersSvg = sortedClusters.map(c => {
      const pt = c.geo.abroad ? { x: c.geo.insetX, y: c.geo.insetY } : projectIceland(c.geo.lat, c.geo.lon);
      const count = c.people.length;
      const r = Math.min(22, Math.max(9.5, 7.5 + Math.log2(count + 1) * 3.1));
      const isSel = !mapState.selectedRouteKey && mapState.selectedKey === c.geo.label;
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
          <marker id="mapArrowPaternal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#38bdf8"/>
          </marker>
          <marker id="mapArrowMaternal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#f472b6"/>
          </marker>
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
        <g class="map-flow-layer">${flowArrowsSvg}</g>
        ${markersSvg}
      </svg>
    `;

    // Render iconic generational journeys strip when migration flows are active
    const journeysHtml = (mapState.flow !== 'off' && flowData.journeys.length)
      ? `
        <div class="map-journeys-box">
          <div class="map-journeys-title">🧭 Megin-flutningsleiðir frá forfeðrum til dagsins í dag</div>
          <div class="map-journeys-grid">
            ${flowData.journeys.map(j => `
              <div class="map-journey-row ${j.side}">
                <span class="map-journey-lbl">${esc(j.title)}:</span>
                <span class="map-journey-chain">${j.stops.map(s => `<button type="button" class="map-journey-stop" onclick="sagaExploreJump('${esc(s.person.id)}', 'dialog-ancestry-map')">${esc(s.place)}${s.year ? ` <small>(${s.year})</small>` : ''}</button>`).join('<span class="map-journey-arr">→</span>')}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `
      : '';

    // If a specific migration arrow is selected, show the exact ancestor moves along that arrow!
    const selectedRoute = mapState.selectedRouteKey ? flowData.routes.find(r => r.key === mapState.selectedRouteKey) : null;
    if (selectedRoute) {
      const fromShort = selectedRoute.fromGeo.label.split('/')[0].trim();
      const toShort = selectedRoute.toGeo.label.split('/')[0].trim();
      const sideLabel = selectedRoute.side === 'paternal' ? '🔵 Föðurætt' : '🩷 Móðurætt';
      const sortedPairs = selectedRoute.pairs.slice().sort((a, b) => (a.pYr || 9999) - (b.pYr || 9999));
      panelHost.innerHTML = `
        ${journeysHtml}
        <div class="map-drawer-head">
          <div>
            <div class="map-drawer-title">🧭 ${esc(fromShort)} → ${esc(toShort)}</div>
            <div class="map-drawer-sub">${sideLabel} • ${selectedRoute.count} flutning${selectedRoute.count === 1 ? 'ur' : 'ar'} milli kynslóða</div>
          </div>
          <button type="button" class="map-quick-chip" onclick="selectAncestryMapRoute('${esc(selectedRoute.key)}')">✕ Sýna stað</button>
        </div>
        <div class="map-route-pairs">
          ${sortedPairs.map(pr => `
            <div class="map-route-pair-row">
              <button type="button" class="pc-link" onclick="sagaExploreJump('${esc(pr.parent.id)}', 'dialog-ancestry-map')">${esc(pr.parent.name)}</button>
              <span class="pc-yr">(${pr.pYr || '?'})</span>
              <span class="map-journey-arr">→</span>
              <button type="button" class="pc-link" onclick="sagaExploreJump('${esc(pr.child.id)}', 'dialog-ancestry-map')">${esc(pr.child.name)}</button>
              <span class="pc-yr">(${pr.cYr || '?'}) • ${pr.gen}. liður</span>
            </div>
          `).join('')}
        </div>
      `;
      return;
    }

    // Render selected place people drawer
    const activeCluster = clusters.get(mapState.selectedKey) || sortedClusters[0];
    if (!activeCluster) {
      panelHost.innerHTML = journeysHtml + '<div class="explore-empty">Engir staðsettir einstaklingar á þessu tímabili.</div>';
      return;
    }

    const listSorted = [...activeCluster.people].sort((a, b) => (Number(b.birth_year) || 0) - (Number(a.birth_year) || 0));
    panelHost.innerHTML = `
      ${journeysHtml}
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
    mapState.selectedRouteKey = null;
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

  // ============================================================
  // 4. INTERACTIVE 2D PEDIGREE COLLAPSE / ÆTTFLÉTTUKORT (SVG)
  // ============================================================
  const p2dState = {
    mode: 'diamond', // 'diamond' | 'web'
    treeId: 'sigurjon',
    items: [],       // selectable connections [{ key, group, label, idA, idB, childId, dA, dB, partnerNote, story }]
    selectedKey: '',
    scale: 1,
    tx: 0,
    ty: 0,
    svgW: 720,
    svgH: 600,
    graph: null,
    nodeMeta: new Map(),
    wiredPan: false
  };

  function truncText(s, maxLen) {
    const str = String(s || '');
    return str.length > maxLen ? str.slice(0, maxLen - 1) + '…' : str;
  }

  function fmtYearsShort(p) {
    if (!p) return '';
    const by = String(p.birth_year || '').trim();
    const dy = String(p.death_year || '').trim();
    if (!by && !dy) return '';
    return `${by || '?'}${dy ? '–' + dy : ''}`;
  }

  function applyP2DTransform() {
    const canvas = document.getElementById('p2d-canvas');
    if (canvas) {
      canvas.style.transform = `translate(${p2dState.tx.toFixed(1)}px, ${p2dState.ty.toFixed(1)}px) scale(${p2dState.scale.toFixed(3)})`;
    }
    const lbl = document.getElementById('p2d-zoom-label');
    if (lbl) lbl.textContent = `${Math.round(p2dState.scale * 100)}%`;
  }

  window.fitPedigree2D = function() {
    const vp = document.getElementById('p2d-viewport');
    if (!vp) return;
    const vw = vp.clientWidth || 360;
    const vh = vp.clientHeight || 480;
    const pad = 20;
    const s = Math.min((vw - pad * 2) / Math.max(1, p2dState.svgW), (vh - pad * 2) / Math.max(1, p2dState.svgH), 1.15);
    p2dState.scale = Math.max(0.22, s);
    p2dState.tx = (vw - p2dState.svgW * p2dState.scale) / 2;
    p2dState.ty = Math.max(pad, (vh - p2dState.svgH * p2dState.scale) / 2);
    applyP2DTransform();
  };

  window.zoomPedigree2D = function(factor) {
    const vp = document.getElementById('p2d-viewport');
    const vw = vp ? vp.clientWidth : 360;
    const vh = vp ? vp.clientHeight : 480;
    const cx = vw / 2;
    const cy = vh / 2;
    const nextScale = Math.max(0.2, Math.min(2.6, p2dState.scale * factor));
    const ratio = nextScale / p2dState.scale;
    p2dState.tx = cx - (cx - p2dState.tx) * ratio;
    p2dState.ty = cy - (cy - p2dState.ty) * ratio;
    p2dState.scale = nextScale;
    applyP2DTransform();
  };

  function wireP2DPanZoom() {
    if (p2dState.wiredPan) return;
    const vp = document.getElementById('p2d-viewport');
    if (!vp) return;
    p2dState.wiredPan = true;

    const pointers = new Map();
    let dragging = false;
    let moved = false;
    let downNodeId = null;
    let lastX = 0;
    let lastY = 0;
    let pinchDist0 = 0;
    let pinchScale0 = 1;

    vp.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.p2d-node-card')) return;
      const hitNode = e.target.closest('[data-p2d-id]');
      downNodeId = hitNode ? hitNode.getAttribute('data-p2d-id') : null;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      vp.setPointerCapture(e.pointerId);
      if (pointers.size === 1) {
        dragging = true;
        moved = false;
        lastX = e.clientX;
        lastY = e.clientY;
      } else if (pointers.size === 2) {
        dragging = false;
        downNodeId = null;
        const pts = Array.from(pointers.values());
        pinchDist0 = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        pinchScale0 = p2dState.scale;
      }
    });

    vp.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const rect = vp.getBoundingClientRect();
        const mx = (pts[0].x + pts[1].x) / 2 - rect.left;
        const my = (pts[0].y + pts[1].y) / 2 - rect.top;
        const nextScale = Math.max(0.2, Math.min(2.6, pinchScale0 * (d / pinchDist0)));
        const ratio = nextScale / p2dState.scale;
        p2dState.tx = mx - (mx - p2dState.tx) * ratio;
        p2dState.ty = my - (my - p2dState.ty) * ratio;
        p2dState.scale = nextScale;
        applyP2DTransform();
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      p2dState.tx += dx;
      p2dState.ty += dy;
      lastX = e.clientX;
      lastY = e.clientY;
      applyP2DTransform();
    });

    const endPtr = (e) => {
      const wasTap = pointers.size === 1 && !moved;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist0 = 0;
      if (pointers.size === 0) dragging = false;
      if (wasTap) {
        if (downNodeId) {
          showP2DNodeCard(downNodeId);
        } else {
          hideP2DNodeCard();
        }
      }
      downNodeId = null;
    };
    vp.addEventListener('pointerup', endPtr);
    vp.addEventListener('pointercancel', endPtr);

    vp.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextScale = Math.max(0.2, Math.min(2.6, p2dState.scale * factor));
      const ratio = nextScale / p2dState.scale;
      p2dState.tx = mx - (mx - p2dState.tx) * ratio;
      p2dState.ty = my - (my - p2dState.ty) * ratio;
      p2dState.scale = nextScale;
      applyP2DTransform();
    }, { passive: false });
  }

  function hideP2DNodeCard() {
    const el = document.getElementById('p2d-node-card');
    if (el) el.style.display = 'none';
  }

  function showP2DNodeCard(pid) {
    const el = document.getElementById('p2d-node-card');
    const g = p2dState.graph;
    if (!el || !g) return;
    const p = g.peopleMap.get(pid);
    if (!p) return;
    const meta = p2dState.nodeMeta.get(pid) || {};
    const yrs = fmtYearsShort(p);
    const subParts = [];
    if (yrs) subParts.push(yrs);
    if (meta.count && meta.count > 1) subParts.push(`🔁 Birtist ${meta.count}× í ættartré`);
    if (meta.roleLabel) subParts.push(meta.roleLabel);
    const safeId = esc(pid);
    el.innerHTML = `
      <div class="p2d-nc-info">
        <div class="p2d-nc-name">${esc(p.name || '')}</div>
        <div class="p2d-nc-sub">${esc(subParts.join(' • '))}</div>
      </div>
      <div class="p2d-nc-actions">
        <button type="button" class="p2d-nc-btn primary" onclick="closePedigree2DModal(); jumpFromRelCalc('${safeId}')">👤 Opna spjald</button>
        <button type="button" class="p2d-nc-btn" onclick="closePedigree2DModal(); openRelationshipCalcModal('${safeId}')">🧬 Rekja</button>
        <button type="button" class="p2d-nc-close" onclick="document.getElementById('p2d-node-card').style.display='none'">✕</button>
      </div>
    `;
    el.style.display = 'flex';
  }

  function findShortestDescendantPath(startId, targetId, adjMap, maxSteps = 12) {
    if (!startId || !targetId) return [];
    if (startId === targetId) return [startId];
    const visited = new Set([startId]);
    const prev = new Map();
    const q = [{ id: startId, d: 0 }];
    while (q.length) {
      const { id, d } = q.shift();
      if (d >= maxSteps) continue;
      for (const e of (adjMap.get(id) || [])) {
        if (e.type !== 'child') continue;
        if (visited.has(e.to)) continue;
        visited.add(e.to);
        prev.set(e.to, id);
        if (e.to === targetId) {
          const path = [targetId];
          let cur = targetId;
          while (prev.has(cur)) {
            cur = prev.get(cur);
            path.unshift(cur);
          }
          return path;
        }
        q.push({ id: e.to, d: d + 1 });
      }
    }
    return [startId];
  }

  function findMinimalLcasInGraph(idA, idB, parentsMap) {
    const ancA = collectAncestorPaths(idA, parentsMap);
    const ancB = collectAncestorPaths(idB, parentsMap);
    const cands = [];
    for (const [aid, infoA] of ancA.entries()) {
      const infoB = ancB.get(aid);
      if (!infoB) continue;
      cands.push({ aid, dA: infoA.dist, dB: infoB.dist, total: infoA.dist + infoB.dist, pathA: infoA.path, pathB: infoB.path });
    }
    if (!cands.length) return [];
    const minimal = cands.filter(c => !cands.some(o => {
      if (o.aid === c.aid) return false;
      const oPars = parentsMap.get(o.aid);
      if (oPars && oPars.has(c.aid)) return true;
      return c.pathA.includes(o.aid) && c.pathB.includes(o.aid);
    }));
    minimal.sort((a, b) => (a.total - b.total) || (Math.max(a.dA, a.dB) - Math.max(b.dA, b.dB)));
    return minimal;
  }

  function svgNodeBox(x, y, w, h, p, styleType, badgeText, roleLabel) {
    const pid = p ? p.id : '';
    const nm = truncText(p?.name || 'Óþekkt', 24);
    const yr = fmtYearsShort(p);
    const sx = String(p?.sex || '').toUpperCase();
    const icon = styleType === 'lca' ? '🏛️ ' : (styleType === 'root' ? '⭐ ' : (sx === 'F' ? '👩 ' : (sx === 'M' ? '👨 ' : '')));
    const cls = `p2d-node p2d-node-${styleType}`;
    const bx = x - w / 2;
    const by = y - h / 2;
    if (pid) {
      const prevMeta = p2dState.nodeMeta.get(pid) || {};
      p2dState.nodeMeta.set(pid, { ...prevMeta, roleLabel: roleLabel || prevMeta.roleLabel });
    }
    const bw = badgeText ? Math.max(30, Math.round(badgeText.length * 6.8 + 14)) : 0;
    const badgeSvg = badgeText
      ? `<g transform="translate(${bx + w - bw / 2 - 4}, ${by - 3})">
           <rect x="${(-bw / 2).toFixed(1)}" y="-9" width="${bw}" height="18" rx="9" class="p2d-node-badge-bg p2d-nb-${styleType}"></rect>
           <text x="0" y="3.5" text-anchor="middle" class="p2d-node-badge-txt">${esc(badgeText)}</text>
         </g>`
      : '';
    return `
      <g class="${cls}" data-p2d-id="${esc(pid)}" style="cursor:pointer;">
        <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w}" height="${h}" rx="10" class="p2d-box"></rect>
        <text x="${x.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" class="p2d-name">${esc(icon + nm)}</text>
        <text x="${x.toFixed(1)}" y="${(y + 14).toFixed(1)}" text-anchor="middle" class="p2d-yrs">${esc(yr || roleLabel || '')}</text>
        ${badgeSvg}
      </g>
    `;
  }

  function bezierPath(x1, y1, x2, y2) {
    const my = (y1 + y2) / 2;
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${my.toFixed(1)}, ${x2.toFixed(1)} ${my.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  function renderDiamondSVG(item) {
    const g = p2dState.graph;
    const { peopleMap, parentsMap, adjMap } = g;
    p2dState.nodeMeta = new Map();

    const idA = resolveRelCalcId(item.idA);
    const idB = resolveRelCalcId(item.idB);
    const pA = peopleMap.get(idA);
    const pB = peopleMap.get(idB);
    if (!pA || !pB) return '<div class="explore-empty">Einstaklingar fundust ekki í grunni.</div>';

    const lcas = findMinimalLcasInGraph(idA, idB, parentsMap);
    if (!lcas.length) return '<div class="explore-empty">Enginn sameiginlegur blóðforfaðir fannst.</div>';

    const primary = lcas[0];
    // Take 1 or 2 LCAs if they share the exact same dA & dB (i.e. a married ancestor couple!)
    const topLcas = lcas.filter(l => l.dA === primary.dA && l.dB === primary.dB).slice(0, 2);
    const pathA = primary.pathA.slice().reverse(); // [LCA, ..., idA]
    const pathB = primary.pathB.slice().reverse(); // [LCA, ..., idB]
    const dA = primary.dA;
    const dB = primary.dB;
    const maxBranch = Math.max(dA, dB);

    // Optional descendant tail down to tree root (Sigurjón or Lóa)
    let tailIds = [];
    const rootId = resolveRelCalcId(item.treeRootId || (p2dState.treeId === 'loa' ? 'I272771958737' : 'I212097023483'));
    if (item.childId) {
      const cId = resolveRelCalcId(item.childId);
      tailIds = findShortestDescendantPath(cId, rootId, adjMap, 10);
    }

    const NW = 196;
    const NH = 52;
    const ROW_H = 88;
    const PAD_T = 46;
    const PAD_B = 46;
    const COL_GAP = 124;
    const W = 530;
    const cx = W / 2;
    const xL = cx - COL_GAP;
    const xR = cx + COL_GAP;

    const totalRows = maxBranch + (tailIds.length ? tailIds.length : 0) + (item.partnerNote ? 1 : 0);
    const H = PAD_T + totalRows * ROW_H + PAD_B;
    p2dState.svgW = W;
    p2dState.svgH = H;

    const rowY = (r) => PAD_T + r * ROW_H;

    const edges = [];
    const nodes = [];
    const annotations = [];

    // Subtle horizontal generation guide lines on left margin
    for (let r = 0; r <= maxBranch; r++) {
      const y = rowY(r);
      const lbl = r === 0 ? 'Forfaðir' : `+${r}. liður`;
      annotations.push(`<line x1="24" y1="${y}" x2="${W - 24}" y2="${y}" class="p2d-grid-line"></line>`);
      annotations.push(`<text x="26" y="${y - 6}" class="p2d-grid-lbl">${lbl}</text>`);
    }

    // 1) Top Shared Ancestor(s) at row 0
    const y0 = rowY(0);
    const topPos = [];
    if (topLcas.length === 2) {
      const x1 = cx - 108;
      const x2 = cx + 108;
      topPos.push({ x: x1, y: y0, id: topLcas[0].aid });
      topPos.push({ x: x2, y: y0, id: topLcas[1].aid });
      edges.push(`<line x1="${x1 + NW / 2}" y1="${y0}" x2="${x2 - NW / 2}" y2="${y0}" class="p2d-edge-marriage-gold"></line>`);
      annotations.push(`<text x="${cx}" y="${y0 + 5}" text-anchor="middle" style="font-size:14px;">💍</text>`);
      nodes.push(svgNodeBox(x1, y0, NW, NH, peopleMap.get(topLcas[0].aid), 'lca', 'Forfaðir', 'Sameiginlegur forfaðir'));
      nodes.push(svgNodeBox(x2, y0, NW, NH, peopleMap.get(topLcas[1].aid), 'lca', 'Forfaðir', 'Sameiginlegur forfaðir'));
    } else {
      topPos.push({ x: cx, y: y0, id: topLcas[0].aid });
      nodes.push(svgNodeBox(cx, y0, NW + 24, NH, peopleMap.get(topLcas[0].aid), 'lca', '2× leiðir', 'Sameiginlegur forfaðir'));
    }

    // Branch labels
    annotations.push(`<text x="${xL}" y="${rowY(0.56)}" text-anchor="middle" class="p2d-branch-lbl left">${esc(item.leftLabel || '← Vinstri leggur (' + dA + ' lið' + (dA === 1 ? 'ur' : 'ir') + ')')}</text>`);
    annotations.push(`<text x="${xR}" y="${rowY(0.56)}" text-anchor="middle" class="p2d-branch-lbl right">${esc(item.rightLabel || 'Hægri leggur (' + dB + ' lið' + (dB === 1 ? 'ur' : 'ir') + ') →')}</text>`);

    // 2) Left Branch (steps 1..dA)
    let posA = { x: xL, y: rowY(dA) };
    for (let i = 1; i < pathA.length; i++) {
      const curId = pathA[i];
      const yCur = rowY(i);
      const isLast = i === pathA.length - 1;
      if (i === 1) {
        const srcX = topPos.length === 2 ? cx : topPos[0].x;
        edges.push(`<path d="${bezierPath(srcX, y0 + NH / 2, xL, yCur - NH / 2)}" class="p2d-edge-left"></path>`);
      } else {
        edges.push(`<path d="${bezierPath(xL, rowY(i - 1) + NH / 2, xL, yCur - NH / 2)}" class="p2d-edge-left"></path>`);
      }
      const st = isLast ? (item.childId ? 'pair' : 'left') : 'left';
      nodes.push(svgNodeBox(xL, yCur, NW, NH, peopleMap.get(curId), st, isLast ? `${dA}. liður` : '', isLast ? 'Leið A' : `${i}. kynslóð frá forföður`));
    }

    // 3) Right Branch (steps 1..dB)
    let posB = { x: xR, y: rowY(dB) };
    for (let i = 1; i < pathB.length; i++) {
      const curId = pathB[i];
      const yCur = rowY(i);
      const isLast = i === pathB.length - 1;
      if (i === 1) {
        const srcX = topPos.length === 2 ? cx : topPos[0].x;
        edges.push(`<path d="${bezierPath(srcX, y0 + NH / 2, xR, yCur - NH / 2)}" class="p2d-edge-right"></path>`);
      } else {
        edges.push(`<path d="${bezierPath(xR, rowY(i - 1) + NH / 2, xR, yCur - NH / 2)}" class="p2d-edge-right"></path>`);
      }
      const st = isLast ? (item.childId ? 'pair' : 'right') : 'right';
      nodes.push(svgNodeBox(xR, yCur, NW, NH, peopleMap.get(curId), st, isLast ? `${dB}. liður` : '', isLast ? 'Leið B' : `${i}. kynslóð frá forföður`));
    }

    // 4) Convergence Connector between Person A and Person B
    const kinShort = `${dA} ↔ ${dB}`;
    const midX = cx;
    const midY = (posA.y + posB.y) / 2;
    const connCls = item.childId ? 'p2d-edge-loop-close' : 'p2d-edge-cross';
    edges.push(`<path d="M ${(posA.x + NW / 2).toFixed(1)} ${posA.y.toFixed(1)} C ${midX.toFixed(1)} ${posA.y.toFixed(1)}, ${midX.toFixed(1)} ${posB.y.toFixed(1)}, ${(posB.x - NW / 2).toFixed(1)} ${posB.y.toFixed(1)}" class="${connCls}"></path>`);

    const pillTxt = item.childId ? `💍 ${kinShort}` : (item.isCouple ? `💑 ${kinShort}` : `🧬 ${kinShort}`);
    annotations.push(`
      <g transform="translate(${midX.toFixed(1)}, ${midY.toFixed(1)})">
        <rect x="-44" y="-14" width="88" height="28" rx="14" class="p2d-mid-pill ${item.childId ? 'hot' : 'cool'}"></rect>
        <text x="0" y="5" text-anchor="middle" class="p2d-mid-pill-txt">${esc(pillTxt)}</text>
      </g>
    `);

    // 5) Descendant Tail down to Sigurjón / Lóa (closes the diamond into the user!)
    if (tailIds.length) {
      for (let t = 0; t < tailIds.length; t++) {
        const tid = tailIds[t];
        const yT = rowY(maxBranch + 1 + t);
        const isRoot = tid === rootId || t === tailIds.length - 1;
        if (t === 0) {
          edges.push(`<path d="${bezierPath(posA.x, posA.y + NH / 2, cx, yT - NH / 2)}" class="p2d-edge-tail"></path>`);
          edges.push(`<path d="${bezierPath(posB.x, posB.y + NH / 2, cx, yT - NH / 2)}" class="p2d-edge-tail"></path>`);
        } else {
          edges.push(`<path d="${bezierPath(cx, rowY(maxBranch + t) + NH / 2, cx, yT - NH / 2)}" class="p2d-edge-tail"></path>`);
        }
        const badge = t === 0 ? 'Barn þeirra' : (isRoot ? 'Rót' : '');
        nodes.push(svgNodeBox(cx, yT, NW + 16, NH, peopleMap.get(tid), isRoot ? 'root' : 'tail', badge, t === 0 ? 'Barn skylda parsins' : (isRoot ? 'Rót ættartrés' : 'Bein ættlína')));
      }
    } else if (item.partnerNote) {
      const yN = posB.y + NH / 2 + 44;
      edges.push(`<line x1="${posB.x}" y1="${posB.y + NH / 2}" x2="${posB.x}" y2="${yN - 16}" class="p2d-edge-cross" stroke-dasharray="4 4"></line>`);
      annotations.push(`
        <g transform="translate(${posB.x.toFixed(1)}, ${yN.toFixed(1)})">
          <rect x="-120" y="-16" width="240" height="32" rx="16" class="p2d-partner-pill"></rect>
          <text x="0" y="5" text-anchor="middle" class="p2d-partner-txt">${esc(truncText(item.partnerNote, 36))}</text>
        </g>
      `);
    }

    // Update story banner
    const storyBar = document.getElementById('p2d-story-bar');
    if (storyBar) {
      storyBar.innerHTML = item.story || `<strong>${esc(pA.name)}</strong> &amp; <strong>${esc(pB.name)}</strong> — ${esc(item.label)} (${dA} ↔ ${dB} liðir). Smelltu á hvaða nafn sem er til að skoða spjald.`;
    }

    return `
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="p2d-svg" xmlns="http://www.w3.org/2000/svg">
        <g class="p2d-layer-grid">${annotations.slice(0, (maxBranch + 1) * 2).join('')}</g>
        <g class="p2d-layer-edges">${edges.join('')}</g>
        <g class="p2d-layer-nodes">${nodes.join('')}</g>
        <g class="p2d-layer-overlay">${annotations.slice((maxBranch + 1) * 2).join('')}</g>
      </svg>
    `;
  }

  function renderFullWebSVG(treeId) {
    const g = p2dState.graph;
    const { peopleMap, parentsMap } = g;
    p2dState.nodeMeta = new Map();

    const rootId = resolveRelCalcId(treeId === 'loa' ? 'I272771958737' : 'I212097023483');
    if (!peopleMap.has(rootId)) return '<div class="explore-empty">Rót fannst ekki.</div>';

    // Enumerate ancestor paths within active tree up to gen 9
    const MAX_GEN = 9;
    const pathCounts = new Map();
    const minDepth = new Map([[rootId, 0]]);
    const childToParents = new Map();
    const allPaths = [];

    const inPath = new Set([rootId]);
    function dfs(cur, path) {
      const d = path.length - 1;
      pathCounts.set(cur, (pathCounts.get(cur) || 0) + 1);
      if (!minDepth.has(cur) || d < minDepth.get(cur)) minDepth.set(cur, d);
      if (d >= MAX_GEN) {
        allPaths.push(path.slice());
        return;
      }
      const pars = parentsMap.get(cur);
      let branched = false;
      if (pars) {
        for (const par of pars) {
          const pp = peopleMap.get(par);
          if (!pp || !pp.trees || !pp.trees.has(treeId)) continue;
          if (inPath.has(par)) continue;
          branched = true;
          if (!childToParents.has(cur)) childToParents.set(cur, new Set());
          childToParents.get(cur).add(par);
          inPath.add(par);
          path.push(par);
          dfs(par, path);
          path.pop();
          inPath.delete(par);
        }
      }
      if (!branched) allPaths.push(path.slice());
    }
    dfs(rootId, [rootId]);

    // Select the most significant repeated ancestors: prioritize shallowest loop peaks (like Guðmundur fótalausi at gen 5!) AND highest-multiplicity (3x/4x) peaks
    const repeatedShallow = Array.from(pathCounts.entries())
      .filter(([id, cnt]) => id !== rootId && cnt >= 2)
      .sort((a, b) => ((minDepth.get(a[0]) || 99) - (minDepth.get(b[0]) || 99)) || (b[1] - a[1]));
    const repeatedTop = Array.from(pathCounts.entries())
      .filter(([id, cnt]) => id !== rootId && cnt >= 3)
      .sort((a, b) => (b[1] - a[1]) || ((minDepth.get(a[0]) || 99) - (minDepth.get(b[0]) || 99)));

    const peaks = new Set();
    for (const [aid] of repeatedShallow.slice(0, 10)) peaks.add(aid);
    for (const [aid] of repeatedTop.slice(0, 8)) peaks.add(aid);

    // Keep every node that lies on a path from rootId up to any peak
    const keepNodes = new Set([rootId]);
    const keepEdges = new Set(); // "parent|child"
    for (const p of allPaths) {
      let highestPeakIdx = -1;
      for (let i = 1; i < p.length; i++) {
        if (peaks.has(p[i])) highestPeakIdx = i;
      }
      if (highestPeakIdx > 0) {
        for (let i = 0; i <= highestPeakIdx; i++) {
          keepNodes.add(p[i]);
          if (i > 0) keepEdges.add(`${p[i]}|${p[i - 1]}`);
        }
      }
    }

    if (keepNodes.size <= 1) {
      return '<div class="explore-empty">Engar innri ættfléttulykkjur fundust í þessu tré.</div>';
    }

    // Group kept nodes by layer (oldest at top = layer 0, root at bottom!)
    let maxD = 0;
    keepNodes.forEach(id => { maxD = Math.max(maxD, minDepth.get(id) || 0); });
    const layers = Array.from({ length: maxD + 1 }, () => []);
    keepNodes.forEach(id => {
      const row = maxD - (minDepth.get(id) || 0);
      layers[row].push(id);
    });

    // Barycenter sweeps to minimize edge crossings
    const parentsInSub = new Map();
    const childrenInSub = new Map();
    keepEdges.forEach(ek => {
      const [par, ch] = ek.split('|');
      if (!parentsInSub.has(ch)) parentsInSub.set(ch, []);
      parentsInSub.get(ch).push(par);
      if (!childrenInSub.has(par)) childrenInSub.set(par, []);
      childrenInSub.get(par).push(ch);
    });

    const posIdx = new Map();
    const rebuildIdx = () => layers.forEach(arr => arr.forEach((id, i) => posIdx.set(id, i)));
    rebuildIdx();
    for (let sweep = 0; sweep < 4; sweep++) {
      // Top-down
      for (let r = 1; r < layers.length; r++) {
        layers[r].sort((a, b) => {
          const pa = parentsInSub.get(a) || [];
          const pb = parentsInSub.get(b) || [];
          const ba = pa.length ? pa.reduce((s, x) => s + (posIdx.get(x) || 0), 0) / pa.length : 0;
          const bb = pb.length ? pb.reduce((s, x) => s + (posIdx.get(x) || 0), 0) / pb.length : 0;
          return ba - bb;
        });
        rebuildIdx();
      }
      // Bottom-up
      for (let r = layers.length - 2; r >= 0; r--) {
        layers[r].sort((a, b) => {
          const ca = childrenInSub.get(a) || [];
          const cb = childrenInSub.get(b) || [];
          const ba = ca.length ? ca.reduce((s, x) => s + (posIdx.get(x) || 0), 0) / ca.length : 0;
          const bb = cb.length ? cb.reduce((s, x) => s + (posIdx.get(x) || 0), 0) / cb.length : 0;
          return ba - bb;
        });
        rebuildIdx();
      }
    }

    const NW = 178;
    const NH = 50;
    const X_STEP = 204;
    const Y_STEP = 96;
    const maxCols = Math.max(...layers.map(l => l.length), 1);
    const W = Math.max(760, maxCols * X_STEP + 110);
    const H = layers.length * Y_STEP + 90;
    p2dState.svgW = W;
    p2dState.svgH = H;

    const coords = new Map();
    const gridLines = [];
    for (let r = 0; r < layers.length; r++) {
      const y = 55 + r * Y_STEP;
      const genNum = maxD - r;
      gridLines.push(`<line x1="20" y1="${y}" x2="${W - 20}" y2="${y}" class="p2d-grid-line"></line>`);
      gridLines.push(`<text x="24" y="${y - 6}" class="p2d-grid-lbl">${genNum === 0 ? 'Rót' : genNum + '. liður'}</text>`);
      const arr = layers[r];
      const rowW = (arr.length - 1) * X_STEP;
      const startX = (W - rowW) / 2;
      arr.forEach((id, i) => {
        coords.set(id, { x: startX + i * X_STEP, y });
      });
    }

    const edgeSvgs = [];
    keepEdges.forEach(ek => {
      const [par, ch] = ek.split('|');
      const p1 = coords.get(par);
      const p2 = coords.get(ch);
      if (!p1 || !p2) return;
      const isGold = (pathCounts.get(par) || 0) >= 2;
      edgeSvgs.push(`<path d="${bezierPath(p1.x, p1.y + NH / 2, p2.x, p2.y - NH / 2)}" class="${isGold ? 'p2d-edge-web-gold' : 'p2d-edge-web'}"></path>`);
    });

    const nodeSvgs = [];
    keepNodes.forEach(id => {
      const pos = coords.get(id);
      const cnt = pathCounts.get(id) || 1;
      const isRoot = id === rootId;
      const st = isRoot ? 'root' : (cnt >= 3 ? 'lca' : (cnt === 2 ? 'pair' : 'tail'));
      const badge = isRoot ? 'Rót' : (cnt >= 2 ? `${cnt}×` : '');
      p2dState.nodeMeta.set(id, { count: cnt, roleLabel: isRoot ? 'Rót ættartrés' : (cnt >= 2 ? `Endurtekinn forfaðir (${cnt}×)` : `${minDepth.get(id)}. kynslóð`) });
      nodeSvgs.push(svgNodeBox(pos.x, pos.y, NW, NH, peopleMap.get(id), st, badge, ''));
    });

    const storyBar = document.getElementById('p2d-story-bar');
    if (storyBar) {
      const tLabel = treeId === 'loa' ? 'Lóutrésins' : 'Sigurjónstrésins';
      storyBar.innerHTML = `<strong>🕸️ Heildar-ættflétta ${tLabel}:</strong> Sýnir <strong>${keepNodes.size} lykil-ættingja</strong> í öllum helstu lykkjum (${peaks.size} margfaldir forfeður merktir <span style="color:var(--accent-gold);font-weight:700;">2×–4×</span>). Dragðu fingri til að hliðra eða notaðu +/−.`;
    }

    return `
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="p2d-svg" xmlns="http://www.w3.org/2000/svg">
        <g class="p2d-layer-grid">${gridLines.join('')}</g>
        <g class="p2d-layer-edges">${edgeSvgs.join('')}</g>
        <g class="p2d-layer-nodes">${nodeSvgs.join('')}</g>
      </svg>
    `;
  }

  function renderP2DActive() {
    const canvas = document.getElementById('p2d-canvas');
    const sel = document.getElementById('p2d-couple-select');
    const tabD = document.getElementById('p2d-tab-diamond');
    const tabW = document.getElementById('p2d-tab-web');
    if (!canvas) return;
    hideP2DNodeCard();

    if (tabD) tabD.classList.toggle('active', p2dState.mode === 'diamond');
    if (tabW) tabW.classList.toggle('active', p2dState.mode === 'web');
    if (sel) sel.style.display = p2dState.mode === 'diamond' ? '' : 'none';

    if (p2dState.mode === 'web') {
      canvas.innerHTML = renderFullWebSVG(p2dState.treeId);
    } else {
      const item = p2dState.items.find(x => x.key === p2dState.selectedKey) || p2dState.items[0];
      if (item) {
        p2dState.selectedKey = item.key;
        if (sel) sel.value = item.key;
        canvas.innerHTML = renderDiamondSVG(item);
      } else {
        canvas.innerHTML = '<div class="explore-empty">Engar ættfléttur fundust til að teikna.</div>';
      }
    }
    requestAnimationFrame(() => window.fitPedigree2D());
  }

  window.setPedigree2DMode = function(mode) {
    p2dState.mode = mode === 'web' ? 'web' : 'diamond';
    renderP2DActive();
  };

  window.onPedigree2DSelectChange = function(key) {
    p2dState.selectedKey = key;
    p2dState.mode = 'diamond';
    renderP2DActive();
  };

  window.openPedigree2DModal = async function(opts = {}) {
    const dlg = document.getElementById('dialog-pedigree-2d');
    if (!dlg) return;
    wireP2DPanZoom();

    const treeId = opts.treeId || (typeof getActiveTreeId === 'function' ? getActiveTreeId() : 'sigurjon');
    p2dState.treeId = treeId;
    p2dState.mode = opts.mode || 'diamond';

    const canvas = document.getElementById('p2d-canvas');
    if (canvas) canvas.innerHTML = '<div class="explore-empty">Teikna 2D ættfléttukort…</div>';
    showModalDialog(dlg);

    try {
      const [g, curTreeGraph, cross] = await Promise.all([
        loadRelCalcGraph('all'),
        fetch(`/api/tree_graph?tree_id=${encodeURIComponent(treeId)}`).then(r => r.json()),
        typeof computeCrossTreeHighlights === 'function' ? computeCrossTreeHighlights().catch(() => null) : Promise.resolve(null)
      ]);
      p2dState.graph = g;

      const items = [];
      // 1) Consanguineous couples in active tree
      if (typeof computePedigreeCollapse === 'function' && curTreeGraph && Array.isArray(curTreeGraph.people)) {
        const pc = computePedigreeCollapse(curTreeGraph.people, curTreeGraph.relations, treeId);
        const rootId = treeId === 'loa' ? 'I272771958737' : 'I212097023483';
        for (const c of (pc.couples || [])) {
          const key = `pc:${c.father.id}:${c.mother.id}`;
          const icon = c.total <= 3 ? '🔴' : (c.total <= 5 ? '🟠' : '🔵');
          const lcaStr = c.lcas.map(l => l.anc.name).join(' & ');
          items.push({
            key,
            group: treeId === 'loa' ? '🧬 Skyld pör í Lóutré' : '🧬 Skyld pör í Sigurjónstré',
            optText: `${icon} ${c.dA}↔${c.dB} • ${c.father.name} & ${c.mother.name}`,
            label: c.label,
            idA: c.father.id,
            idB: c.mother.id,
            childId: c.child ? c.child.id : null,
            treeRootId: rootId,
            leftLabel: `← Föðurleggur (${c.dA} lið${c.dA === 1 ? 'ur' : 'ir'})`,
            rightLabel: `Móðurleggur (${c.dB} lið${c.dB === 1 ? 'ur' : 'ir'}) →`,
            story: `<strong>${esc(c.father.name)}</strong> &amp; <strong>${esc(c.mother.name)}</strong> voru <strong>${esc(c.label)}</strong> út frá <strong>${esc(lcaStr)}</strong> (foreldrar ${esc(c.child?.name || '')}).`
          });
        }
      }

      // 2) Cross-tree highlights (Sigurjón <-> Lóa & closest cross-spouses)
      if (cross) {
        if (cross.sigLoaKin) {
          items.push({
            key: `ct:${cross.sigP.id}:${cross.loaP.id}`,
            group: '🤝 Krosstengingar (Sigurjón ↔ Lóa)',
            optText: `💑 ${cross.sigLoaKin.dR}↔${cross.sigLoaKin.dC} • Sigurjón & Lóa`,
            label: cross.sigLoaKin.label,
            idA: cross.sigP.id,
            idB: cross.loaP.id,
            isCouple: true,
            leftLabel: `← Sigurjónsleggur (${cross.sigLoaKin.dR} liðir)`,
            rightLabel: `Lóuleggur (${cross.sigLoaKin.dC} liðir) →`,
            story: `<strong>Sigurjón</strong> &amp; <strong>Lóa</strong> eru <strong>${esc(cross.sigLoaKin.label)}</strong> (5 sameiginlegir forfeður innan 8 kynslóða — m.a. Hallur „ríki“ &amp; Vilborg).`
          });
        }
        for (const sp of (cross.loaSpousesVsSig || [])) {
          const pNames = sp.partners.map(x => x.name).join(', ');
          items.push({
            key: `ct:${cross.sigP.id}:${sp.person.id}`,
            group: '🤝 Krosstengingar (Sigurjón ↔ Lóa)',
            optText: `💍 ${sp.dR}↔${sp.dC} • Sigurjón ↔ ${sp.person.name}`,
            label: sp.label,
            idA: cross.sigP.id,
            idB: sp.person.id,
            partnerNote: `💍 Maki í Lóutré: ${pNames}`,
            leftLabel: `← Sigurjón (${sp.dR} liðir)`,
            rightLabel: `${sp.person.name.split(' ')[0]} (${sp.dC} liðir) →`,
            story: `<strong>${esc(sp.person.name)}</strong> (maki ${esc(pNames)} í Lóutré) er <strong>${esc(sp.label)}</strong> við Sigurjón!`
          });
        }
        for (const sp of (cross.sigSpousesVsLoa || [])) {
          const pNames = sp.partners.map(x => x.name).join(', ');
          items.push({
            key: `ct:${cross.loaP.id}:${sp.person.id}`,
            group: '🤝 Krosstengingar (Sigurjón ↔ Lóa)',
            optText: `💍 ${sp.dR}↔${sp.dC} • Lóa ↔ ${sp.person.name}`,
            label: sp.label,
            idA: cross.loaP.id,
            idB: sp.person.id,
            partnerNote: `💍 Maki í Sigurjónstré: ${pNames}`,
            leftLabel: `← Lóa (${sp.dR} liðir)`,
            rightLabel: `${sp.person.name.split(' ')[0]} (${sp.dC} liðir) →`,
            story: `<strong>${esc(sp.person.name)}</strong> (maki ${esc(pNames)} í Sigurjónstré) er <strong>${esc(sp.label)}</strong> við Lóu!`
          });
        }
      }

      // If caller passed a specific pair (idA, idB) not already in items, add it on top
      if (opts.idA && opts.idB) {
        const ra = resolveRelCalcId(opts.idA);
        const rb = resolveRelCalcId(opts.idB);
        const match = items.find(x => (resolveRelCalcId(x.idA) === ra && resolveRelCalcId(x.idB) === rb) || (resolveRelCalcId(x.idA) === rb && resolveRelCalcId(x.idB) === ra));
        if (match) {
          p2dState.selectedKey = match.key;
        } else {
          const pA = g.peopleMap.get(ra);
          const pB = g.peopleMap.get(rb);
          const customKey = `custom:${ra}:${rb}`;
          items.unshift({
            key: customKey,
            group: 'Valin tenging',
            optText: `🧬 ${pA?.name || ra} ↔ ${pB?.name || rb}`,
            label: 'Skyldleiki',
            idA: ra,
            idB: rb,
            childId: opts.childId || null,
            treeRootId: treeId === 'loa' ? 'I272771958737' : 'I212097023483'
          });
          p2dState.selectedKey = customKey;
        }
      } else {
        p2dState.selectedKey = items.length ? items[0].key : '';
      }

      p2dState.items = items;

      // Populate grouped <select>
      const sel = document.getElementById('p2d-couple-select');
      if (sel) {
        const groups = new Map();
        for (const it of items) {
          if (!groups.has(it.group)) groups.set(it.group, []);
          groups.get(it.group).push(it);
        }
        sel.innerHTML = Array.from(groups.entries()).map(([grp, arr]) =>
          `<optgroup label="${esc(grp)}">${arr.map(it => `<option value="${esc(it.key)}"${it.key === p2dState.selectedKey ? ' selected' : ''}>${esc(it.optText)}</option>`).join('')}</optgroup>`
        ).join('');
      }

      renderP2DActive();
    } catch (err) {
      console.error('Pedigree 2D error:', err);
      if (canvas) canvas.innerHTML = `<div class="explore-empty">Villa við að teikna 2D kort: ${esc(err.message)}</div>`;
    }
  };

  window.closePedigree2DModal = function() {
    closeModalDialog(document.getElementById('dialog-pedigree-2d'));
  };
})();
