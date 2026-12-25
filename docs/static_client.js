// Standalone GitHub Pages Client Adapter with AES-256-GCM End-to-End Encryption
// Intercepts /api/ calls and serves securely from decrypted in-memory database!

window.SAGA_IS_STATIC = true;
const LOCAL_EDITS_KEY = 'saga_local_edits_v1';

function loadLocalEdits() {
  const empty = {
    updated_people: {},
    created_people: {},
    deleted_people: [],
    added_relations: [],
    removed_relations: [],
    added_sources: [],
    updated_sources: {},
    deleted_sources: []
  };
  try {
    const raw = localStorage.getItem(LOCAL_EDITS_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    return Object.assign(empty, parsed || {});
  } catch (e) {
    console.warn('Could not read local edits:', e);
    return empty;
  }
}

function saveLocalEdits(edits) {
  try {
    localStorage.setItem(LOCAL_EDITS_KEY, JSON.stringify(edits));
    if (typeof window.updateLocalEditsBadge === 'function') {
      window.updateLocalEditsBadge();
    }
  } catch (e) {
    console.warn('Could not persist local edits:', e);
  }
}

window.getLocalEditsCount = function() {
  const e = loadLocalEdits();
  let avatarCount = 0;
  try {
    const rawAv = localStorage.getItem('saga_person_avatar_overrides');
    if (rawAv) avatarCount = Object.keys(JSON.parse(rawAv) || {}).length;
  } catch (err) {}
  return (
    Object.keys(e.updated_people).length +
    Object.keys(e.created_people).length +
    e.deleted_people.length +
    e.added_relations.length +
    e.removed_relations.length +
    e.added_sources.length +
    Object.keys(e.updated_sources).length +
    e.deleted_sources.length +
    avatarCount
  );
};

window.exportLocalEdits = function() {
  const edits = loadLocalEdits();
  const avatarRaw = localStorage.getItem('saga_person_avatar_overrides');
  const payload = {
    exported_at: new Date().toISOString(),
    edits,
    avatar_overrides: avatarRaw ? JSON.parse(avatarRaw) : {}
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `saga_edits_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
};

window.clearLocalEdits = function() {
  localStorage.removeItem(LOCAL_EDITS_KEY);
  if (typeof window.updateLocalEditsBadge === 'function') {
    window.updateLocalEditsBadge();
  }
};

function extractYearFromDate(dateStr, explicitYear) {
  const y = String(explicitYear || '').trim();
  if (y) return y;
  const m = String(dateStr || '').match(/\b(\d{4})\b/);
  return m ? m[1] : '';
}

function splitFullName(fullName, givenNames, surname) {
  let full = String(fullName || '').trim();
  let g = String(givenNames || '').trim();
  let s = String(surname || '').trim();
  if (full && !g && !s) {
    const parts = full.split(/\s+/);
    if (parts.length > 1) {
      g = parts.slice(0, -1).join(' ');
      s = parts[parts.length - 1];
    } else {
      g = full;
    }
  } else if (!full) {
    full = [g, s].filter(Boolean).join(' ').trim();
  }
  return { full, g, s };
}

let STATIC_DATA = null;
let cloudSyncModulePromise = null;

async function getCloudSync() {
  if (window.SAGA_CLOUD_SYNC) return window.SAGA_CLOUD_SYNC;
  if (!cloudSyncModulePromise) {
    cloudSyncModulePromise = import('./cloud_sync.js?v=20261219d')
      .then(() => window.SAGA_CLOUD_SYNC || null)
      .catch(err => {
        console.warn('Could not load cloud_sync.js:', err);
        return null;
      });
  }
  return cloudSyncModulePromise;
}

function applyCloudState(data, cloudState) {
  if (!data || !cloudState) return;
  data.people = data.people || [];
  data.relations = data.relations || [];
  data.sources = data.sources || [];

  for (const op of (cloudState.ops || [])) {
    if (!op || !op.op) continue;
    if (op.op === 'create_person' && op.person && op.person.id) {
      const idx = data.people.findIndex(p => p.id === op.person.id);
      if (idx >= 0) Object.assign(data.people[idx], op.person);
      else data.people.push(Object.assign({}, op.person));
    } else if (op.op === 'update_person' && op.id && op.patch) {
      const person = data.people.find(p => p.id === op.id || p.id === `@${op.id}@`);
      if (person) Object.assign(person, op.patch);
    } else if (op.op === 'delete_person' && op.id) {
      data.people = data.people.filter(p => p.id !== op.id);
      data.relations = data.relations.filter(r => r.person_id !== op.id && r.related_id !== op.id);
      data.sources = data.sources.filter(s => s.person_id !== op.id);
    } else if (op.op === 'add_relation') {
      if (op.new_person && op.new_person.id && !data.people.some(p => p.id === op.new_person.id)) {
        data.people.push(Object.assign({}, op.new_person));
      }
      for (const rr of (op.removed_pairs || [])) {
        data.relations = data.relations.filter(r =>
          !(r.person_id === rr.person_id && r.related_id === rr.related_id && r.relation_type === rr.relation_type)
        );
      }
      for (const pr of (op.pairs || [])) {
        const exists = data.relations.some(r =>
          r.tree_id === pr.tree_id && r.person_id === pr.person_id && r.related_id === pr.related_id && r.relation_type === pr.relation_type
        );
        if (!exists) data.relations.push(Object.assign({}, pr));
      }
    } else if (op.op === 'remove_relation') {
      for (const rr of (op.pairs || [])) {
        data.relations = data.relations.filter(r =>
          !(r.person_id === rr.person_id && r.related_id === rr.related_id && r.relation_type === rr.relation_type)
        );
      }
    } else if (op.op === 'add_source' && op.source) {
      if (!data.sources.some(s => String(s.id) === String(op.source.id))) {
        data.sources.unshift(Object.assign({}, op.source));
      }
    } else if (op.op === 'update_source' && op.source_id) {
      const src = data.sources.find(s => String(s.id) === String(op.source_id));
      if (src) {
        src.title = op.title || src.title;
        src.snippet = op.snippet !== undefined ? op.snippet : src.snippet;
        src.link = op.link !== undefined ? op.link : src.link;
      }
    } else if (op.op === 'delete_source' && op.source_id) {
      data.sources = data.sources.filter(s => String(s.id) !== String(op.source_id));
    } else if (op.op === 'request_ai_research' && op.person_id) {
      data.ai_research_queue = data.ai_research_queue || {};
      data.ai_research_queue[op.person_id] = {
        person_id: op.person_id,
        tree_id: op.tree_id || 'sigurjon',
        name: op.name || '',
        birth_year: op.birth_year || '',
        requested_at: op.requested_at || new Date().toISOString(),
        status: 'pending'
      };
    } else if (op.op === 'complete_ai_research' && op.person_id) {
      if (data.ai_research_queue) {
        delete data.ai_research_queue[op.person_id];
      }
    } else if (op.op === 'request_ib_trace' && op.trace_key) {
      data.ib_trace_queue = data.ib_trace_queue || {};
      data.ib_trace_queue[op.trace_key] = op;
    } else if (op.op === 'complete_ib_trace' && op.trace_key) {
      if (data.ib_trace_queue) {
        delete data.ib_trace_queue[op.trace_key];
      }
    } else if (op.op === 'family_suggestion' && op.suggestion_id) {
      data.family_suggestions = data.family_suggestions || {};
      data.family_suggestions[op.suggestion_id] = op;
    } else if (op.op === 'resolve_family_suggestion' && op.suggestion_id) {
      data.family_suggestions_resolved = data.family_suggestions_resolved || {};
      data.family_suggestions_resolved[op.suggestion_id] = op;
      if (data.family_suggestions && data.family_suggestions[op.suggestion_id]) {
        delete data.family_suggestions[op.suggestion_id];
      }
    }
  }

  for (const [pid, avatarUrl] of Object.entries(cloudState.avatars || {})) {
    const cleanId = (pid || '').replace(/@/g, '');
    const person = data.people.find(p => p.id === cleanId || p.id === `@${cleanId}@`);
    if (person && avatarUrl) {
      person.avatar_url = avatarUrl;
      person.avatar_verified = 1;
    }
  }
}

async function syncOpToCloud(opPayload) {
  try {
    const cloud = await getCloudSync();
    if (cloud && typeof cloud.pushCloudOp === 'function') {
      return await cloud.pushCloudOp(opPayload);
    }
  } catch (e) {
    console.warn('syncOpToCloud error:', e);
  }
  return false;
}

async function syncAvatarToCloud(personId, dataUrl) {
  try {
    const cloud = await getCloudSync();
    if (cloud && typeof cloud.pushCloudAvatar === 'function') {
      return await cloud.pushCloudAvatar(personId, dataUrl);
    }
  } catch (e) {
    console.warn('syncAvatarToCloud error:', e);
  }
  return false;
}

window.SAGA_IS_IB_TRACE_QUEUED = function(idA, idB) {
  const pair = [String(idA || '').replace(/@/g, '').trim(), String(idB || '').replace(/@/g, '').trim()].sort();
  if (!pair[0] || !pair[1]) return false;
  const key = `${pair[0]}__${pair[1]}`;
  if (STATIC_DATA && STATIC_DATA.ib_trace_queue && STATIC_DATA.ib_trace_queue[key]) return true;
  try {
    const localQ = JSON.parse(localStorage.getItem('saga_ib_trace_queue') || '{}');
    return Boolean(localQ[key]);
  } catch (e) {
    return false;
  }
};

window.SAGA_IS_AI_QUEUED = function(personId) {
  const cleanId = String(personId || '').replace(/@/g, '').trim();
  if (!cleanId) return false;
  if (STATIC_DATA && STATIC_DATA.ai_research_queue && STATIC_DATA.ai_research_queue[cleanId]) {
    return true;
  }
  try {
    const localQ = JSON.parse(localStorage.getItem('saga_ai_research_queue') || '{}');
    return Boolean(localQ[cleanId]);
  } catch (e) {
    return false;
  }
};

window.syncSagaFromCloudNow = async function() {
  const saved = localStorage.getItem('saga_auth_pass') || sessionStorage.getItem('saga_auth_pass');
  if (!saved || !STATIC_DATA) {
    return { ok: false, error: 'Opnaðu ættartréð fyrst.' };
  }
  try {
    const cloud = await getCloudSync();
    if (!cloud || typeof cloud.initCloudSync !== 'function') {
      return { ok: false, error: 'Skýjatenging ekki tiltæk.' };
    }
    const cloudState = await cloud.initCloudSync(saved);
    if (cloudState && cloudState.error) {
      return { ok: false, error: String(cloudState.error.message || cloudState.error) };
    }
    applyCloudState(STATIC_DATA, cloudState);
    applyLocalOverrides(STATIC_DATA);
    return {
      ok: true,
      opsCount: (cloudState.ops || []).length,
      avatarsCount: Object.keys(cloudState.avatars || {}).length
    };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
};
let encryptedBufferPromise = null;
let resolveStaticData = null;
let staticDataPromise = new Promise((resolve) => {
  resolveStaticData = resolve;
});

function getEncryptedBuffer() {
  if (!encryptedBufferPromise) {
    encryptedBufferPromise = fetch('static_data.enc?v=' + Date.now(), { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error('Could not load encrypted bundle');
        return res.arrayBuffer();
      })
      .catch(err => {
        console.error('Failed to load static_data.enc:', err);
        return null;
      });
  }
  return encryptedBufferPromise;
}

// Decrypt buffer using Web Crypto API
async function decryptBuffer(arrayBuf, password) {
  const buf = new Uint8Array(arrayBuf);
  const salt = buf.subarray(0, 16);
  const iv = buf.subarray(16, 28);
  const data = buf.subarray(28);

  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveKey']
  );
  const key = await window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const decrypted = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  );
  const bytes = new Uint8Array(decrypted);
  // Transparently decompress gzip-compressed payload (magic bytes 0x1f 0x8b)
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('gzip');
    const text = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).text();
    return JSON.parse(text);
  }
  const dec = new TextDecoder('utf-8');
  return JSON.parse(dec.decode(bytes));
}

// Apply persistent local overrides from localStorage
function applyLocalOverrides(data) {
  if (!data || !data.people) return;
  try {
    const raw = localStorage.getItem('saga_person_avatar_overrides');
    if (raw) {
      const overrides = JSON.parse(raw);
      for (const [pid, avatarUrl] of Object.entries(overrides)) {
        const cleanId = (pid || '').replace(/@/g, '');
        const person = data.people.find(p => p.id === cleanId || p.id === `@${cleanId}@`);
        if (person) {
          person.avatar_url = avatarUrl;
          person.avatar_verified = 1;
        }
      }
    }
  } catch (e) {
    console.warn('Error applying local avatar overrides:', e);
  }

  try {
    const edits = loadLocalEdits();
    const normStr = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
    const phonFirst = (s) => (normStr(s).split(' ')[0] || '').replace(/^au/, 'a').replace(/aa/g, 'a');
    const isSamePersonName = (aName, bName, aYear, bYear) => {
      const a = normStr(aName);
      const b = normStr(bName);
      if (!a || !b) return false;
      const yearOk = !aYear || !bYear || String(aYear).trim() === String(bYear).trim();
      if (!yearOk) return false;
      if (a === b) return true;
      const af = phonFirst(a);
      const bf = phonFirst(b);
      if (!af || !bf) return false;
      const firstMatch = af === bf || (af.length >= 4 && bf.length >= 4 && af.slice(0, 4) === bf.slice(0, 4));
      if (!firstMatch) return false;
      if (a.split(' ').length === 1 || b.split(' ').length === 1) return true;
      if (a.startsWith(b) || b.startsWith(a)) return true;
      if (aYear && bYear && String(aYear).trim() === String(bYear).trim()) return true;
      const al = a.split(' ').slice(-1)[0] || '';
      const bl = b.split(' ').slice(-1)[0] || '';
      return al.length >= 4 && bl.length >= 4 && al.slice(0, 4) === bl.slice(0, 4);
    };
    const idRemap = {};
    let localCleaned = false;

    // 1. Created people (auto-deduplicate legacy localStorage entries against canonical DB/cloud records)
    for (const [pid, pObj] of Object.entries(edits.created_people || {})) {
      if (data.people.some(p => p.id === pid)) continue;
      const pName = normStr(pObj && pObj.name);
      const pTree = (pObj && pObj.tree_id) || '';
      const pYear = String((pObj && pObj.birth_year) || '').trim();

      // Find any partner/relative IDs this local person was linked to
      const linkedPartners = new Set(
        (edits.added_relations || [])
          .filter(ar => ar.relation_type === 'spouse' && (ar.person_id === pid || ar.related_id === pid))
          .map(ar => ar.person_id === pid ? ar.related_id : ar.person_id)
      );

      // Infer tree from linked partner if pObj.tree_id was missing or wrong
      let inferredTree = pTree;
      for (const lpId of linkedPartners) {
        const lp = data.people.find(x => x.id === lpId);
        if (lp && lp.tree_id) { inferredTree = lp.tree_id; break; }
      }

      const canonical = pName ? data.people.find(p => {
        const sharesSpouse = linkedPartners.size > 0 && (data.relations || []).some(r =>
          r.relation_type === 'spouse' &&
          ((r.person_id === p.id && linkedPartners.has(r.related_id)) ||
           (r.related_id === p.id && linkedPartners.has(r.person_id)))
        );
        if (sharesSpouse && isSamePersonName(pObj.name, p.name, pYear, p.birth_year)) {
          return true;
        }
        if (inferredTree && p.tree_id !== inferredTree) return false;
        const cName = normStr(p.name);
        const cYear = String(p.birth_year || '').trim();
        if (cName === pName && (!pYear || !cYear || cYear === pYear)) return true;
        if (pYear && cYear === pYear && isSamePersonName(pObj.name, p.name, pYear, cYear)) return true;
        return false;
      }) : null;
      if (canonical) {
        idRemap[pid] = canonical.id;
        delete edits.created_people[pid];
        edits.added_relations = (edits.added_relations || []).filter(ar => ar.person_id !== pid && ar.related_id !== pid);
        localCleaned = true;
      } else {
        data.people.push(Object.assign({}, pObj));
      }
    }
    if (localCleaned) {
      saveLocalEdits(edits);
    }
    const resolveId = (id) => idRemap[id] || id;

    // 2. Updated people
    for (const [pid, patch] of Object.entries(edits.updated_people || {})) {
      const targetId = resolveId(pid);
      const person = data.people.find(p => p.id === targetId || p.id === `@${targetId}@`);
      if (person) Object.assign(person, patch);
    }
    // 3. Deleted people
    const delSet = new Set((edits.deleted_people || []).map(resolveId));
    if (delSet.size > 0) {
      data.people = data.people.filter(p => !delSet.has(p.id));
      data.relations = (data.relations || []).filter(r => !delSet.has(r.person_id) && !delSet.has(r.related_id));
      data.sources = (data.sources || []).filter(s => !delSet.has(s.person_id));
    }
    // 4. Removed relations
    for (const rr of (edits.removed_relations || [])) {
      const p1 = resolveId(rr.person_id);
      const p2 = resolveId(rr.related_id);
      data.relations = (data.relations || []).filter(r =>
        !(r.person_id === p1 && r.related_id === p2 && (!rr.relation_type || r.relation_type === rr.relation_type))
      );
    }
    // 5. Added relations
    data.relations = data.relations || [];
    for (const ar of (edits.added_relations || [])) {
      const p1 = resolveId(ar.person_id);
      const p2 = resolveId(ar.related_id);
      if (p1 === p2) continue;
      const exists = data.relations.some(r =>
        r.person_id === p1 && r.related_id === p2 && r.relation_type === ar.relation_type
      );
      if (!exists) data.relations.push(Object.assign({}, ar, { person_id: p1, related_id: p2 }));
    }
    // 6. Sources
    const delSrc = new Set(edits.deleted_sources || []);
    if (delSrc.size > 0) {
      data.sources = (data.sources || []).filter(s => !delSrc.has(s.id));
    }
    for (const [sid, patch] of Object.entries(edits.updated_sources || {})) {
      const src = (data.sources || []).find(s => String(s.id) === String(sid));
      if (src) Object.assign(src, patch);
    }
    data.sources = data.sources || [];
    for (const asrc of (edits.added_sources || [])) {
      if (!data.sources.some(s => String(s.id) === String(asrc.id))) {
        data.sources.unshift(Object.assign({}, asrc));
      }
    }
  } catch (e) {
    console.warn('Error applying local edits:', e);
  }
}

// Attempt Authentication
window.attemptSagaAuth = async function(password, rememberMe = true) {
  const btn = document.getElementById('saga-auth-btn');
  const btnText = document.getElementById('saga-auth-btn-text');
  const errEl = document.getElementById('saga-auth-error');
  
  if (btnText) btnText.textContent = 'Afkóða ættartré... ⏳';
  if (btn) btn.disabled = true;
  if (errEl) errEl.style.display = 'none';

  try {
    const encBuf = await getEncryptedBuffer();
    if (!encBuf) throw new Error('Ekki tókst að sækja dulkóðuð gögn.');

    const data = await decryptBuffer(encBuf, password);
    try {
      const cloud = await getCloudSync();
      if (cloud && typeof cloud.initCloudSync === 'function') {
        if (btnText) btnText.textContent = 'Samstilli við ský... ☁️';
        const cloudState = await cloud.initCloudSync(password);
        applyCloudState(data, cloudState);
      }
    } catch (cloudErr) {
      console.warn('Cloud sync init skipped:', cloudErr);
    }
    applyLocalOverrides(data);
    STATIC_DATA = data;
    console.log('🔓 Dulkóðun tókst! Ættartré opnað:', data.people.length, 'einstaklingar.');

    if (rememberMe) {
      localStorage.setItem('saga_auth_pass', password);
    } else {
      sessionStorage.setItem('saga_auth_pass', password);
      localStorage.removeItem('saga_auth_pass');
    }

    // Hide Auth Overlay
    const overlay = document.getElementById('saga-auth-overlay');
    if (overlay) overlay.style.display = 'none';

    // Resolve deferred promise so waiting API calls succeed
    if (resolveStaticData) {
      resolveStaticData(data);
    }

    // If app.js is already running or ready, trigger reload
    if (window.loadTreesList && window.loadTree && window.state) {
      try {
        await window.loadTreesList();
        await window.loadTree(window.state.selectedTreeId || 'sigurjon');
      } catch (e) {
        console.warn('UI update after auth:', e);
      }
    }

    return true;
  } catch (err) {
    console.warn('Authentication failed:', err);
    if (errEl) {
      errEl.textContent = 'Rangt aðgangsorð. Vinsamlegast reyndu aftur.';
      errEl.style.display = 'block';
    }
    localStorage.removeItem('saga_auth_pass');
    sessionStorage.removeItem('saga_auth_pass');
    return false;
  } finally {
    if (btnText) btnText.textContent = 'Opna ættartré 🔓';
    if (btn) btn.disabled = false;
  }
};

window.handleSagaAuthSubmit = function(e) {
  if (e) e.preventDefault();
  const input = document.getElementById('saga-auth-input');
  const remember = document.getElementById('saga-auth-remember');
  if (!input || !input.value.trim()) return;
  window.attemptSagaAuth(input.value.trim(), remember ? remember.checked : true);
};

window.toggleAuthPasswordVisibility = function() {
  const input = document.getElementById('saga-auth-input');
  const icon = document.getElementById('auth-eye-icon');
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    if (icon) icon.setAttribute('data-lucide', 'eye-off');
  } else {
    input.type = 'password';
    if (icon) icon.setAttribute('data-lucide', 'eye');
  }
  try { if (window.lucide) lucide.createIcons(); } catch(e) {}
};

window.lockSaga = function() {
  localStorage.removeItem('saga_auth_pass');
  sessionStorage.removeItem('saga_auth_pass');
  STATIC_DATA = null;
  staticDataPromise = new Promise((resolve) => {
    resolveStaticData = resolve;
  });
  const overlay = document.getElementById('saga-auth-overlay');
  const input = document.getElementById('saga-auth-input');
  const errEl = document.getElementById('saga-auth-error');
  if (errEl) errEl.style.display = 'none';
  if (input) {
    input.value = '';
    input.type = 'password';
  }
  if (overlay) overlay.style.display = 'flex';
};

// Check for saved password immediately
async function checkSavedAuth() {
  const saved = localStorage.getItem('saga_auth_pass') || sessionStorage.getItem('saga_auth_pass');
  if (saved) {
    const success = await window.attemptSagaAuth(saved, true);
    if (!success) {
      const overlay = document.getElementById('saga-auth-overlay');
      if (overlay) overlay.style.display = 'flex';
    }
  } else {
    const overlay = document.getElementById('saga-auth-overlay');
    if (overlay) overlay.style.display = 'flex';
  }
}

// Start preloading encrypted bundle and checking auth
getEncryptedBuffer();
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', checkSavedAuth);
} else {
  checkSavedAuth();
}

function getStaticData() {
  if (STATIC_DATA) return Promise.resolve(STATIC_DATA);
  return staticDataPromise;
}

// Monkey-patch window.fetch to provide offline/GitHub Pages backend simulation
const origFetch = window.fetch;
window.fetch = async function(resource, init) {
  const url = typeof resource === 'string' ? resource : (resource && resource.url ? resource.url : '');
  
  if (url && (url.startsWith('/api/') || url.includes('/api/'))) {
    const data = STATIC_DATA || await getStaticData();
    if (data) {
      const u = new URL(url, window.location.href);
      const path = u.pathname;
      
      if (path.endsWith('/api/trees')) {
        return new Response(JSON.stringify(data.trees), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      
      if (path.endsWith('/api/tree')) {
        const treeId = u.searchParams.get('id') || 'sigurjon';
        const people = data.people.filter(p => p.tree_id === treeId).map(withDescCount);
        return new Response(JSON.stringify({ tree_id: treeId, people }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      
      if (path.endsWith('/api/person')) {
        const personId = (u.searchParams.get('id') || '').replace(/@/g, '');
        const details = getDetailsForPerson(personId);
        if (!details) {
          return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
        }
        return new Response(JSON.stringify(details), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      function dedupeRelatedPeople(list) {
        const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
        const phon = (s) => (norm(s).split(' ')[0] || '').replace(/^au/, 'a').replace(/aa/g, 'a');
        const score = (p) => (p.birth_date ? 3 : 0) + (p.birth_place ? 2 : 0) + (p.avatar_url ? 2 : 0) + (norm(p.name).split(' ').length > 1 ? 2 : 0) + (p.notes ? 1 : 0);
        const out = [];
        for (const item of (list || [])) {
          if (!item || !item.id) continue;
          if (out.some(x => x.id === item.id)) continue;
          const dupIdx = out.findIndex(x => {
            const a = norm(x.name), b = norm(item.name);
            if (!a || !b) return false;
            const yOk = !x.birth_year || !item.birth_year || String(x.birth_year).trim() === String(item.birth_year).trim();
            if (!yOk) return false;
            if (a === b) return true;
            const af = phon(a), bf = phon(b);
            const fMatch = af && bf && (af === bf || (af.length >= 4 && bf.length >= 4 && af.slice(0, 4) === bf.slice(0, 4)));
            if (!fMatch) return false;
            if (a.split(' ').length === 1 || b.split(' ').length === 1) return true;
            const al = a.split(' ').slice(-1)[0] || '', bl = b.split(' ').slice(-1)[0] || '';
            return (al.length >= 4 && bl.length >= 4 && al.slice(0, 4) === bl.slice(0, 4)) || a.startsWith(b) || b.startsWith(a);
          });
          if (dupIdx >= 0) {
            if (score(item) > score(out[dupIdx])) out[dupIdx] = item;
          } else {
            out.push(item);
          }
        }
        return out;
      }

      function computeLiveDescendantStats(personObj) {
        if (!personObj || !personObj.id) return { total: 0, inSaga: 0 };
        const tid = personObj.tree_id || '';
        const startId = personObj.id;
        const stored = parseInt(personObj.descendant_count, 10) || 0;
        const rels = data.relations || [];
        const childMap = new Map();
        for (let i = 0; i < rels.length; i++) {
          const r = rels[i];
          if (tid && r.tree_id && r.tree_id !== tid) continue;
          if (r.relation_type === 'child') {
            if (!childMap.has(r.person_id)) childMap.set(r.person_id, []);
            childMap.get(r.person_id).push(r.related_id);
          } else if (r.relation_type === 'father' || r.relation_type === 'mother') {
            if (!childMap.has(r.related_id)) childMap.set(r.related_id, []);
            childMap.get(r.related_id).push(r.person_id);
          }
        }
        const visited = new Set();
        const queue = (childMap.get(startId) || []).slice();
        while (queue.length) {
          const cur = queue.shift();
          if (!cur || cur === startId || visited.has(cur)) continue;
          visited.add(cur);
          const next = childMap.get(cur);
          if (next) {
            for (let j = 0; j < next.length; j++) {
              if (!visited.has(next[j]) && next[j] !== startId) queue.push(next[j]);
            }
          }
        }
        const inSaga = visited.size;
        return { total: Math.max(stored, inSaga), inSaga };
      }

      function withDescCount(personObj) {
        if (!personObj) return null;
        const { total, inSaga } = computeLiveDescendantStats(personObj);
        if (total <= 0) return personObj;
        return Object.assign({}, personObj, { descendant_count: String(total), saga_descendant_count: inSaga });
      }

      function getDetailsForPerson(pid) {
        const cleanId = (pid || '').replace(/@/g, '');
        const person = data.people.find(p => p.id === cleanId || p.id === `@${cleanId}@`);
        if (!person) return null;
        const personRels = (data.relations || []).filter(r => r.person_id === cleanId || r.person_id === `@${cleanId}@`);
        const fatherRel = personRels.find(r => r.relation_type === 'father');
        const motherRel = personRels.find(r => r.relation_type === 'mother');
        const spouseRels = personRels.filter(r => r.relation_type === 'spouse');
        const childRels = personRels.filter(r => r.relation_type === 'child');
        const siblingRels = personRels.filter(r => r.relation_type === 'sibling');
        const father = withDescCount(fatherRel ? data.people.find(p => p.id === fatherRel.related_id) : null);
        const mother = withDescCount(motherRel ? data.people.find(p => p.id === motherRel.related_id) : null);
        const spouse = dedupeRelatedPeople(spouseRels.map(r => data.people.find(p => p.id === r.related_id)).filter(Boolean)).map(withDescCount);
        const children = dedupeRelatedPeople(childRels.map(r => data.people.find(p => p.id === r.related_id)).filter(Boolean)).map(withDescCount);
        const siblings = dedupeRelatedPeople(siblingRels.map(r => data.people.find(p => p.id === r.related_id)).filter(Boolean)).map(withDescCount);
        const sources = (data.sources || []).filter(s => s.person_id === cleanId || s.person_id === `@${cleanId}@`);
        const suggestions = (data.suggestions || []).filter(s => s.person_id === cleanId || s.person_id === `@${cleanId}@`);
        return { person: withDescCount(person), family: { father, mother, spouse, children, siblings }, sources, suggestions };
      }

      function parseJsonBody() {
        try {
          if (init && typeof init.body === 'string' && init.body.trim()) {
            return JSON.parse(init.body);
          }
        } catch (e) {}
        return {};
      }

      if (path.endsWith('/api/family_suggestions')) {
        data.family_suggestions = data.family_suggestions || {};
        data.family_suggestions_resolved = data.family_suggestions_resolved || {};
        // Merge any local fallback pending suggestions
        try {
          const localS = JSON.parse(localStorage.getItem('saga_family_suggestions_local') || '{}');
          for (const [k, v] of Object.entries(localS)) {
            if (!data.family_suggestions_resolved[k] && !data.family_suggestions[k]) {
              data.family_suggestions[k] = v;
            }
          }
        } catch (e) {}
        const pending = Object.values(data.family_suggestions)
          .filter(x => x && x.suggestion_id && !data.family_suggestions_resolved[x.suggestion_id])
          .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        return new Response(JSON.stringify({ status: 'ok', pending, count: pending.length }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/family_suggestion')) {
        // Intentionally ALLOWED in Read-Only mode so family can submit pending suggestions!
        const body = parseJsonBody();
        const personId = String(body.person_id || '').replace(/@/g, '').trim();
        const person = data.people.find(p => p.id === personId || p.id === `@${personId}@`);
        if (!person) {
          return new Response(JSON.stringify({ error: 'Einstaklingur fannst ekki.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
        }
        const suggestionId = `fsug_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const opPayload = {
          op: 'family_suggestion',
          suggestion_id: suggestionId,
          person_id: person.id,
          tree_id: person.tree_id || 'sigurjon',
          person_name: person.name || '',
          kind: String(body.kind || 'correction'), // 'main_photo' | 'extra_photo' | 'delete_photo' | 'source_url' | 'correction'
          photo_data: String(body.photo_data || '').slice(0, 140000),
          url: String(body.url || '').trim(),
          title: String(body.title || '').trim(),
          text: String(body.text || '').trim(),
          submitted_by: String(body.submitted_by || 'Fjölskyldumeðlimur').trim(),
          created_at: new Date().toISOString(),
          status: 'pending'
        };
        data.family_suggestions = data.family_suggestions || {};
        data.family_suggestions[suggestionId] = opPayload;
        try {
          const localS = JSON.parse(localStorage.getItem('saga_family_suggestions_local') || '{}');
          localS[suggestionId] = opPayload;
          localStorage.setItem('saga_family_suggestions_local', JSON.stringify(localS));
        } catch (e) {}
        const pushed = await syncOpToCloud(opPayload);
        return new Response(JSON.stringify({
          status: 'ok',
          suggestion_id: suggestionId,
          cloud_synced: pushed,
          message: pushed
            ? '☁️ Tillaga send! Hún birtist í Admin-biðröðinni til yfirferðar.'
            : 'Tillaga vistuð í vafra (bíður skýjatengingar).'
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/resolve_family_suggestion')) {
        if (!window.SAGA_IS_ADMIN) {
          return new Response(JSON.stringify({ error: 'Aðeins Admin getur samþykkt eða hafnað tillögum.' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
        }
        const body = parseJsonBody();
        const sugId = String(body.suggestion_id || '').trim();
        const decision = body.action === 'approve' ? 'approved' : 'rejected';
        data.family_suggestions = data.family_suggestions || {};
        data.family_suggestions_resolved = data.family_suggestions_resolved || {};
        let sug = data.family_suggestions[sugId];
        if (!sug) {
          try {
            const localS = JSON.parse(localStorage.getItem('saga_family_suggestions_local') || '{}');
            sug = localS[sugId];
          } catch (e) {}
        }
        if (!sug) {
          return new Response(JSON.stringify({ error: 'Tillaga fannst ekki.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
        }

        const person = data.people.find(p => p.id === sug.person_id || p.id === `@${sug.person_id}@`);
        if (decision === 'approved' && person) {
          if (sug.kind === 'main_photo') {
            const newUrl = sug.photo_data || sug.url;
            if (newUrl) {
              // Preserve old avatar in extra_photos (never lose a photo!)
              if (person.avatar_url) {
                let extras = [];
                try { extras = Array.isArray(person.extra_photos) ? person.extra_photos.slice() : JSON.parse(person.extra_photos || '[]'); } catch (e) { extras = []; }
                if (!extras.some(x => (typeof x === 'string' ? x : x.url) === person.avatar_url)) {
                  extras.push({ url: person.avatar_url, caption: `${person.name || ''} (fyrri aðalmynd)`, source: 'Aukamynd', confidence: 99 });
                }
                person.extra_photos = JSON.stringify(extras);
              }
              person.avatar_url = newUrl;
              person.avatar_verified = 1;
              await syncOpToCloud({ op: 'update_person', id: person.id, patch: { avatar_url: newUrl, avatar_verified: 1, extra_photos: person.extra_photos } });
            }
          } else if (sug.kind === 'extra_photo') {
            const newUrl = sug.photo_data || sug.url;
            if (newUrl) {
              let extras = [];
              try { extras = Array.isArray(person.extra_photos) ? person.extra_photos.slice() : JSON.parse(person.extra_photos || '[]'); } catch (e) { extras = []; }
              extras.push({ url: newUrl, caption: sug.text || `Aukamynd frá ${sug.submitted_by}`, source: sug.submitted_by || 'Fjölskylda', confidence: 95 });
              person.extra_photos = JSON.stringify(extras);
              await syncOpToCloud({ op: 'update_person', id: person.id, patch: { extra_photos: person.extra_photos } });
            }
          } else if (sug.kind === 'delete_photo') {
            person.avatar_url = '';
            person.avatar_verified = 0;
            await syncOpToCloud({ op: 'update_person', id: person.id, patch: { avatar_url: '', avatar_verified: 0 } });
          } else if (sug.kind === 'source_url') {
            const srcObj = {
              id: `cloud_src_${Date.now()}`,
              person_id: person.id,
              title: sug.title || `Heimild frá ${sug.submitted_by}`,
              snippet: sug.text || '',
              link: sug.url || '',
              created_at: new Date().toISOString()
            };
            data.sources = data.sources || [];
            data.sources.unshift(srcObj);
            await syncOpToCloud({ op: 'add_source', source: srcObj });
          } else if (sug.kind === 'correction' && sug.text) {
            const stamp = new Date().toISOString().slice(0, 10);
            const noteLine = `\n- **[Fjölskylduábending ${stamp} — ${sug.submitted_by}]:** ${sug.text}`;
            person.notes = (person.notes || '') + noteLine;
            await syncOpToCloud({ op: 'update_person', id: person.id, patch: { notes: person.notes } });
          }
        }

        const resolveOp = {
          op: 'resolve_family_suggestion',
          suggestion_id: sugId,
          person_id: sug.person_id,
          decision,
          resolved_at: new Date().toISOString()
        };
        data.family_suggestions_resolved[sugId] = resolveOp;
        delete data.family_suggestions[sugId];
        try {
          const localS = JSON.parse(localStorage.getItem('saga_family_suggestions_local') || '{}');
          delete localS[sugId];
          localStorage.setItem('saga_family_suggestions_local', JSON.stringify(localS));
        } catch (e) {}
        await syncOpToCloud(resolveOp);

        const details = getDetailsForPerson(sug.person_id);
        return new Response(JSON.stringify({ status: 'ok', decision, details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/update_person') || path.endsWith('/api/create_person') || path.endsWith('/api/delete_person') || path.endsWith('/api/add_relation') || path.endsWith('/api/remove_relation') || path.endsWith('/api/upload_avatar') || path.endsWith('/api/remove_avatar')) {
        if (!window.SAGA_IS_ADMIN) {
          return new Response(JSON.stringify({ error: 'Leshamur er virkur. Opnaðu Admin-aðgang í ⋯ valmyndinni til að breyta gögnum.' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
        }
      }

      if (path.endsWith('/api/update_person')) {
        const body = parseJsonBody();
        const personId = String(body.id || u.searchParams.get('id') || '').replace(/@/g, '').trim();
        const person = data.people.find(p => p.id === personId || p.id === `@${personId}@`);
        if (!person) {
          return new Response(JSON.stringify({ error: 'Einstaklingur fannst ekki.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
        }
        const { full, g, s } = splitFullName(
          body.name !== undefined ? body.name : person.name,
          body.given_names !== undefined ? body.given_names : (person.given_names || ''),
          body.surname !== undefined ? body.surname : (person.surname || '')
        );
        if (!full) {
          return new Response(JSON.stringify({ error: 'Nafn má ekki vera autt.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        const birth_date = String(body.birth_date !== undefined ? body.birth_date : (person.birth_date || '')).trim();
        let birth_year;
        if (body.birth_year !== undefined) {
          birth_year = extractYearFromDate(birth_date, body.birth_year);
        } else if (birth_date !== String(person.birth_date || '').trim()) {
          birth_year = extractYearFromDate(birth_date, '') || (person.birth_year || '');
        } else {
          birth_year = person.birth_year || '';
        }
        const death_date = String(body.death_date !== undefined ? body.death_date : (person.death_date || '')).trim();
        let death_year;
        if (body.death_year !== undefined) {
          death_year = extractYearFromDate(death_date, body.death_year);
        } else if (death_date !== String(person.death_date || '').trim()) {
          death_year = extractYearFromDate(death_date, '') || (person.death_year || '');
        } else {
          death_year = person.death_year || '';
        }

        const patch = {
          name: full,
          given_names: g,
          surname: s,
          sex: String(body.sex !== undefined ? body.sex : (person.sex || '')).trim().toUpperCase(),
          birth_date,
          birth_year,
          birth_place: String(body.birth_place !== undefined ? body.birth_place : (person.birth_place || '')).trim(),
          death_date,
          death_year,
          death_place: String(body.death_place !== undefined ? body.death_place : (person.death_place || '')).trim(),
          descendant_count: String(body.descendant_count !== undefined ? body.descendant_count : (person.descendant_count || '')).trim() || null,
          notes: body.notes !== undefined ? String(body.notes || '') : (person.notes || ''),
          updated_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
        };
        Object.assign(person, patch);

        const cloudOk = await syncOpToCloud({ op: 'update_person', id: person.id, patch });
        if (!cloudOk) {
          const edits = loadLocalEdits();
          if (edits.created_people[person.id]) {
            Object.assign(edits.created_people[person.id], patch);
          } else {
            edits.updated_people[person.id] = Object.assign(edits.updated_people[person.id] || {}, patch);
          }
          saveLocalEdits(edits);
        }

        const details = getDetailsForPerson(person.id);
        return new Response(JSON.stringify({ status: 'success', message: cloudOk ? `☁️ ${full} vistað í skýið!` : `Upplýsingar um ${full} vistaðar (í vafra)!`, details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/create_person')) {
        const body = parseJsonBody();
        const treeId = String(body.tree_id || u.searchParams.get('tree') || 'sigurjon').trim() || 'sigurjon';
        const { full, g, s } = splitFullName(body.name || '', body.given_names || '', body.surname || '');
        if (!full) {
          return new Response(JSON.stringify({ error: 'Nafn er nauðsynlegt.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        const birth_date = String(body.birth_date || '').trim();
        const birth_year = extractYearFromDate(birth_date, body.birth_year || '');
        const death_date = String(body.death_date || '').trim();
        const death_year = extractYearFromDate(death_date, body.death_year || '');
        const newId = `I_ADD_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        const newPerson = {
          id: newId,
          tree_id: treeId,
          name: full,
          given_names: g,
          surname: s,
          sex: String(body.sex || '').trim().toUpperCase(),
          birth_date,
          birth_year,
          birth_place: String(body.birth_place || '').trim(),
          death_date,
          death_year,
          death_place: String(body.death_place || '').trim(),
          avatar_url: null,
          avatar_verified: 0,
          descendant_count: String(body.descendant_count || '').trim() || null,
          notes: String(body.notes || ''),
          updated_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
        };
        data.people.push(newPerson);

        const cloudOk = await syncOpToCloud({ op: 'create_person', person: newPerson });
        if (!cloudOk) {
          const edits = loadLocalEdits();
          edits.created_people[newId] = newPerson;
          saveLocalEdits(edits);
        }

        const details = getDetailsForPerson(newId);
        return new Response(JSON.stringify({ status: 'success', message: cloudOk ? `☁️ ${full} bætt við í skýið!` : `${full} bætt við (í vafra)!`, person_id: newId, details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/delete_person')) {
        const body = parseJsonBody();
        const personId = String(body.id || u.searchParams.get('id') || '').replace(/@/g, '').trim();
        const person = data.people.find(p => p.id === personId || p.id === `@${personId}@`);
        if (!person) {
          return new Response(JSON.stringify({ error: 'Einstaklingur fannst ekki.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
        }
        const realId = person.id;
        data.people = data.people.filter(p => p.id !== realId);
        data.relations = (data.relations || []).filter(r => r.person_id !== realId && r.related_id !== realId);
        data.sources = (data.sources || []).filter(s => s.person_id !== realId);

        const cloudOk = await syncOpToCloud({ op: 'delete_person', id: realId });
        if (!cloudOk) {
          const edits = loadLocalEdits();
          if (edits.created_people[realId]) {
            delete edits.created_people[realId];
          } else {
            delete edits.updated_people[realId];
            if (!edits.deleted_people.includes(realId)) edits.deleted_people.push(realId);
          }
          edits.added_relations = edits.added_relations.filter(r => r.person_id !== realId && r.related_id !== realId);
          saveLocalEdits(edits);
        }

        return new Response(JSON.stringify({ status: 'success', message: cloudOk ? `☁️ ${person.name} fjarlægð(ur) úr skýinu.` : `${person.name} fjarlægð(ur).`, deleted_id: realId, tree_id: person.tree_id }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/add_relation')) {
        const body = parseJsonBody();
        const personId = String(body.person_id || body.id || u.searchParams.get('id') || '').replace(/@/g, '').trim();
        const relType = String(body.relation_type || body.type || u.searchParams.get('type') || 'spouse').trim().toLowerCase();
        const person = data.people.find(p => p.id === personId || p.id === `@${personId}@`);
        if (!person) {
          return new Response(JSON.stringify({ error: 'Einstaklingur fannst ekki.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
        }
        const treeId = String(body.tree_id || u.searchParams.get('tree') || person.tree_id || 'sigurjon').trim();
        let relId = String(body.related_id || u.searchParams.get('related_id') || '').replace(/@/g, '').trim();
        let relName = String(body.name || u.searchParams.get('name') || '').trim();
        let createdNew = false;
        let createdPersonObj = null;
        const removedPairs = [];

        if (relId) {
          if (relId === person.id) {
            return new Response(JSON.stringify({ error: 'Ekki er hægt að tengja einstakling við sjálfan sig.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
          }
          const existingRel = data.people.find(p => p.id === relId || p.id === `@${relId}@`);
          if (!existingRel) {
            return new Response(JSON.stringify({ error: 'Ættingi fannst ekki.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
          }
          relId = existingRel.id;
          relName = existingRel.name;
        } else {
          if (!relName) {
            return new Response(JSON.stringify({ error: 'Vantar nafn ættingja.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
          }
          const { full, g, s } = splitFullName(relName, body.given_names || '', body.surname || '');
          const defaultSex = relType === 'father' ? 'M' : (relType === 'mother' ? 'F' : '');
          const birth_date = String(body.birth_date || '').trim();
          const birth_year = extractYearFromDate(birth_date, body.birth_year || '');
          const death_date = String(body.death_date || '').trim();
          const death_year = extractYearFromDate(death_date, body.death_year || '');
          relId = `I_ADD_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
          createdPersonObj = {
            id: relId,
            tree_id: treeId,
            name: full,
            given_names: g,
            surname: s,
            sex: String(body.sex || defaultSex).trim().toUpperCase(),
            birth_date,
            birth_year,
            birth_place: String(body.birth_place || '').trim(),
            death_date,
            death_year,
            death_place: String(body.death_place || '').trim(),
            avatar_url: null,
            avatar_verified: 0,
            notes: String(body.notes || ''),
            updated_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
          };
          data.people.push(createdPersonObj);
          relName = full;
          createdNew = true;
        }

        // Replace existing single-slot father/mother link if present
        data.relations = data.relations || [];
        if (relType === 'father' || relType === 'mother') {
          const oldRels = data.relations.filter(r => r.tree_id === treeId && r.person_id === person.id && r.relation_type === relType && r.related_id !== relId);
          for (const or of oldRels) {
            data.relations = data.relations.filter(r =>
              !(r.person_id === person.id && r.related_id === or.related_id && r.relation_type === relType) &&
              !(r.person_id === or.related_id && r.related_id === person.id && r.relation_type === 'child')
            );
            removedPairs.push({ person_id: person.id, related_id: or.related_id, relation_type: relType });
            removedPairs.push({ person_id: or.related_id, related_id: person.id, relation_type: 'child' });
          }
        }

        let invType = 'sibling';
        if (relType === 'father' || relType === 'mother') invType = 'child';
        else if (relType === 'child') invType = (person.sex || '').toUpperCase() === 'F' ? 'mother' : 'father';
        else if (relType === 'spouse') invType = 'spouse';

        const pairs = [
          { tree_id: treeId, person_id: person.id, related_id: relId, relation_type: relType },
          { tree_id: treeId, person_id: relId, related_id: person.id, relation_type: invType }
        ];
        for (const pr of pairs) {
          if (!data.relations.some(r => r.tree_id === pr.tree_id && r.person_id === pr.person_id && r.related_id === pr.related_id && r.relation_type === pr.relation_type)) {
            data.relations.push(pr);
          }
        }

        const cloudOk = await syncOpToCloud({
          op: 'add_relation',
          new_person: createdPersonObj,
          removed_pairs: removedPairs,
          pairs
        });
        if (!cloudOk) {
          const edits = loadLocalEdits();
          if (createdPersonObj) edits.created_people[relId] = createdPersonObj;
          for (const rr of removedPairs) edits.removed_relations.push(rr);
          for (const pr of pairs) {
            edits.removed_relations = edits.removed_relations.filter(r => !(r.person_id === pr.person_id && r.related_id === pr.related_id && r.relation_type === pr.relation_type));
            if (!edits.added_relations.some(r => r.tree_id === pr.tree_id && r.person_id === pr.person_id && r.related_id === pr.related_id && r.relation_type === pr.relation_type)) {
              edits.added_relations.push(pr);
            }
          }
          saveLocalEdits(edits);
        }

        const details = getDetailsForPerson(person.id);
        return new Response(JSON.stringify({ status: 'success', message: cloudOk ? `☁️ Tengsl við ${relName} vistuð í skýið!` : `Tengsl við ${relName} vistuð (í vafra)!`, related_id: relId, created_new: createdNew, details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/remove_relation')) {
        const body = parseJsonBody();
        const personId = String(body.person_id || u.searchParams.get('person_id') || '').replace(/@/g, '').trim();
        const relatedId = String(body.related_id || u.searchParams.get('related_id') || '').replace(/@/g, '').trim();
        const relType = String(body.relation_type || u.searchParams.get('relation_type') || '').trim().toLowerCase();

        const toRemove = [];
        if (relType === 'father' || relType === 'mother') {
          toRemove.push({ person_id: personId, related_id: relatedId, relation_type: relType });
          toRemove.push({ person_id: relatedId, related_id: personId, relation_type: 'child' });
        } else if (relType === 'child') {
          toRemove.push({ person_id: personId, related_id: relatedId, relation_type: 'child' });
          toRemove.push({ person_id: relatedId, related_id: personId, relation_type: 'father' });
          toRemove.push({ person_id: relatedId, related_id: personId, relation_type: 'mother' });
        } else if (relType === 'spouse' || relType === 'sibling') {
          toRemove.push({ person_id: personId, related_id: relatedId, relation_type: relType });
          toRemove.push({ person_id: relatedId, related_id: personId, relation_type: relType });
        }

        for (const rem of toRemove) {
          data.relations = (data.relations || []).filter(r =>
            !(r.person_id === rem.person_id && r.related_id === rem.related_id && r.relation_type === rem.relation_type)
          );
        }
        const cloudOk = await syncOpToCloud({ op: 'remove_relation', pairs: toRemove });
        if (!cloudOk) {
          const edits = loadLocalEdits();
          for (const rem of toRemove) {
            edits.added_relations = edits.added_relations.filter(r =>
              !(r.person_id === rem.person_id && r.related_id === rem.related_id && r.relation_type === rem.relation_type)
            );
            edits.removed_relations.push(rem);
          }
          saveLocalEdits(edits);
        }

        const details = getDetailsForPerson(personId);
        return new Response(JSON.stringify({ status: 'success', message: cloudOk ? '☁️ Tengsl fjarlægð í skýinu.' : 'Tengsl fjarlægð.', details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/add_source')) {
        const body = parseJsonBody();
        const personId = String(body.person_id || '').replace(/@/g, '').trim();
        const title = String(body.title || '').trim();
        const snippet = String(body.snippet || '').trim();
        const link = String(body.link || '').trim() || null;
        if (!personId || !title) {
          return new Response(JSON.stringify({ error: 'Vantar person_id og titil heimildar.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        const newSrc = {
          id: Date.now(),
          person_id: personId,
          title,
          snippet,
          link,
          created_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
        };
        data.sources = data.sources || [];
        data.sources.unshift(newSrc);

        const cloudOk = await syncOpToCloud({ op: 'add_source', source: newSrc });
        if (!cloudOk) {
          const edits = loadLocalEdits();
          edits.added_sources.push(newSrc);
          saveLocalEdits(edits);
        }

        const details = getDetailsForPerson(personId);
        return new Response(JSON.stringify({ status: 'success', message: cloudOk ? '☁️ Heimild vistuð í skýið!' : 'Heimild bætt við!', details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/update_source')) {
        const body = parseJsonBody();
        const sourceId = body.source_id;
        const personId = String(body.person_id || '').replace(/@/g, '').trim();
        const title = String(body.title || '').trim();
        const snippet = String(body.snippet || '').trim();
        const link = String(body.link || '').trim() || null;
        const src = (data.sources || []).find(s => String(s.id) === String(sourceId));
        if (src && title) {
          src.title = title;
          src.snippet = snippet;
          src.link = link;
          const cloudOk = await syncOpToCloud({ op: 'update_source', source_id: sourceId, person_id: personId, title, snippet, link });
          if (!cloudOk) {
            const edits = loadLocalEdits();
            const addedMatch = edits.added_sources.find(s => String(s.id) === String(sourceId));
            if (addedMatch) {
              Object.assign(addedMatch, { title, snippet, link });
            } else {
              edits.updated_sources[String(sourceId)] = { title, snippet, link };
            }
            saveLocalEdits(edits);
          }
        }
        const details = getDetailsForPerson(personId);
        return new Response(JSON.stringify({ status: 'success', message: 'Heimild uppfærð!', details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/confirm_suggestion')) {
        const sugId = parseInt(u.searchParams.get('sug_id'));
        const personId = (u.searchParams.get('id') || '').replace(/@/g, '');
        const sug = (data.suggestions || []).find(s => s.id === sugId);
        if (sug) {
          sug.status = 'confirmed';
          if (!data.sources.some(src => (src.title === sug.title || (sug.url && src.link === sug.url)) && (src.person_id === personId || src.person_id === `@${personId}@`))) {
            data.sources.push({
              id: Date.now(),
              person_id: personId,
              title: sug.title,
              snippet: sug.description,
              link: sug.url,
              image_url: sug.local_path || sug.image_url
            });
          }
        }
        const details = getDetailsForPerson(personId);
        return new Response(JSON.stringify({ status: 'ok', details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/reject_suggestion')) {
        const sugId = parseInt(u.searchParams.get('sug_id'));
        const personId = (u.searchParams.get('id') || '').replace(/@/g, '');
        const sug = (data.suggestions || []).find(s => s.id === sugId);
        if (sug) {
          sug.status = 'rejected';
        }
        const details = getDetailsForPerson(personId);
        return new Response(JSON.stringify({ status: 'ok', details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/delete_source')) {
        const sourceId = parseInt(u.searchParams.get('source_id'));
        const personId = (u.searchParams.get('person_id') || '').replace(/@/g, '');
        data.sources = (data.sources || []).filter(s => s.id !== sourceId);
        const cloudOk = await syncOpToCloud({ op: 'delete_source', source_id: sourceId, person_id: personId });
        if (!cloudOk) {
          const edits = loadLocalEdits();
          edits.added_sources = edits.added_sources.filter(s => s.id !== sourceId);
          if (!edits.deleted_sources.includes(sourceId)) edits.deleted_sources.push(sourceId);
          saveLocalEdits(edits);
        }
        const details = getDetailsForPerson(personId);
        return new Response(JSON.stringify({ status: 'ok', details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/set_profile_image')) {
        const personId = (u.searchParams.get('person_id') || '').replace(/@/g, '');
        const imagePath = u.searchParams.get('image_path') || null;
        const person = data.people.find(p => p.id === personId || p.id === `@${personId}@`);
        if (person) {
          person.avatar_url = imagePath;
          person.avatar_verified = imagePath ? 1 : 0;
        }
        const cloudOk = await syncAvatarToCloud(personId, imagePath);
        if (!cloudOk) {
          try {
            const raw = localStorage.getItem('saga_person_avatar_overrides');
            const overrides = raw ? JSON.parse(raw) : {};
            if (imagePath) {
              overrides[personId] = imagePath;
            } else {
              delete overrides[personId];
            }
            localStorage.setItem('saga_person_avatar_overrides', JSON.stringify(overrides));
          } catch (e) {
            console.warn('Could not save avatar override to localStorage:', e);
          }
        }
        const details = getDetailsForPerson(personId);
        return new Response(JSON.stringify({ status: 'ok', details }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/upload_avatar')) {
        const personId = (u.searchParams.get('id') || u.searchParams.get('person_id') || '').replace(/@/g, '');
        let file = null;
        if (init && init.body && typeof init.body.get === 'function') {
          file = init.body.get('avatar');
        }
        if (!file) {
          const fileInput = document.getElementById('avatar-file-input');
          if (fileInput && fileInput.files && fileInput.files[0]) {
            file = fileInput.files[0];
          }
        }

        let dataUrl = '';
        if (file) {
          dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });

          // Optimize image via Canvas to max 700x700 JPEG
          try {
            dataUrl = await new Promise((resolve) => {
              const img = new Image();
              img.onload = () => {
                const maxDim = 700;
                let w = img.width, h = img.height;
                if (w > maxDim || h > maxDim) {
                  if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
                  else { w = Math.round(w * maxDim / h); h = maxDim; }
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/jpeg', 0.88));
              };
              img.onerror = () => resolve(dataUrl);
              img.src = dataUrl;
            });
          } catch (e) {
            console.warn('Canvas optimization fallback:', e);
          }
        }

        const person = data.people.find(p => p.id === personId || p.id === `@${personId}@`);
        if (person && dataUrl) {
          person.avatar_url = dataUrl;
          person.avatar_verified = 1;
        }

        const cloudOk = dataUrl ? await syncAvatarToCloud(personId, dataUrl) : false;
        if (!cloudOk) {
          try {
            const raw = localStorage.getItem('saga_person_avatar_overrides');
            const overrides = raw ? JSON.parse(raw) : {};
            if (dataUrl) {
              overrides[personId] = dataUrl;
            }
            localStorage.setItem('saga_person_avatar_overrides', JSON.stringify(overrides));
          } catch (e) {
            console.warn('Could not save uploaded avatar to localStorage:', e);
          }
        }

        const details = getDetailsForPerson(personId);
        return new Response(JSON.stringify({ status: 'success', message: cloudOk ? '☁️ Prófílmynd vistuð í skýið!' : 'Prófílmynd uppfærð!', details }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (path.endsWith('/api/person_history')) {
        const personId = (u.searchParams.get('person_id') || '').replace(/@/g, '');
        const history = (data.person_history || []).filter(h => h.person_id === personId || h.person_id === `@${personId}@`);
        history.sort((a, b) => (b.version_num || 0) - (a.version_num || 0));
        return new Response(JSON.stringify({ status: 'ok', history }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/tree_snapshots')) {
        const treeId = u.searchParams.get('tree_id') || 'loa';
        const snapshots = (data.tree_snapshots || []).filter(sn => sn.tree_id === treeId);
        return new Response(JSON.stringify({ status: 'ok', snapshots }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/notable_articles')) {
        const treeId = u.searchParams.get('tree_id') || 'loa';
        const treePeople = (data.people || []).filter(p => p.tree_id === treeId);
        const personMap = new Map(treePeople.map(p => [p.id, p]));
        
        const DRY_SOURCE_RE = /^(?:samantekt tóta|íslendingabók|þjóðskrá|manntal|kirkjub|familysearch|ancestors familysearch|geni\.com|myheritage|ancestry|myndasetur|ættarmót 2024|find a grave|vefheimild \((?:geneanet|geni|familysearch|myheritage|ancestry|islendingabok))/i;
        const articles = [];
        (data.sources || []).forEach(s => {
          const p = personMap.get(s.person_id);
          if (p) {
            const title = String(s.title || '').trim();
            const snippet = String(s.snippet || '').trim();
            const isTotiPdf = title.startsWith('📄 Skjöl Tóta');
            if (!isTotiPdf) {
              if (DRY_SOURCE_RE.test(title)) return;
              if (/þjóðskrá|geneanet\.org|familysearch\.org|geni\.com|myheritage/i.test(title)) return;
              if (snippet.length < 24) return;
            }
            if (isTotiPdf || title.includes('Tímarit') || title.includes('Mbl') || title.includes('Morgunblaðið') || title.includes('DV') || title.includes('Dagblaðið') || title.includes('Tíminn') || title.includes('Alþýðublaðið') || title.includes('Samvinnan') || title.includes('Réttur') || title.includes('Sjómannadagsblaðið') || title.includes('Fréttablaðið') || title.includes('Skemman') || title.includes('Heimaslóð') || title.includes('Ísmús') || title.includes('Goðasteinn') || s.link) {
              articles.push({
                id: s.id,
                person_id: s.person_id,
                name: p.name,
                birth_year: p.birth_year,
                death_year: p.death_year,
                title: s.title,
                snippet: s.snippet,
                link: s.link,
                image_url: s.image_url,
                is_pdf: isTotiPdf || String(s.link || '').includes('drive.google.com')
              });
            }
          }
        });
        articles.sort((a, b) => ((b.is_pdf ? 1 : 0) - (a.is_pdf ? 1 : 0)) || ((parseInt(a.birth_year) || 9999) - (parseInt(b.birth_year) || 9999)) || (a.id - b.id));
        return new Response(JSON.stringify({ status: 'ok', articles }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/request_ib_trace')) {
        const body = parseJsonBody();
        const idA = String(body.person_a_id || '').replace(/@/g, '').trim();
        const idB = String(body.person_b_id || '').replace(/@/g, '').trim();
        if (!idA || !idB || idA === idB) {
          return new Response(JSON.stringify({ error: 'Veldu tvo ólíka einstaklinga.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        const pair = [idA, idB].sort();
        const traceKey = `${pair[0]}__${pair[1]}`;
        const opPayload = {
          op: 'request_ib_trace',
          trace_key: traceKey,
          person_a_id: idA,
          person_a_name: String(body.person_a_name || '').trim(),
          person_a_year: String(body.person_a_year || '').trim(),
          person_a_tree: String(body.person_a_tree || '').trim(),
          person_b_id: idB,
          person_b_name: String(body.person_b_name || '').trim(),
          person_b_year: String(body.person_b_year || '').trim(),
          person_b_tree: String(body.person_b_tree || '').trim(),
          requested_at: new Date().toISOString()
        };
        data.ib_trace_queue = data.ib_trace_queue || {};
        data.ib_trace_queue[traceKey] = opPayload;
        try {
          const localQ = JSON.parse(localStorage.getItem('saga_ib_trace_queue') || '{}');
          localQ[traceKey] = opPayload;
          localStorage.setItem('saga_ib_trace_queue', JSON.stringify(localQ));
        } catch (e) {}
        const cloudOk = await syncOpToCloud(opPayload);
        return new Response(JSON.stringify({
          status: 'queued',
          trace_key: traceKey,
          cloud_synced: Boolean(cloudOk),
          message: cloudOk
            ? `☁️ Íslendingabókar-rakning fyrir ${opPayload.person_a_name} ↔ ${opPayload.person_b_name} sett í biðröð á p50!`
            : `Rakning skráð í vafra (${opPayload.person_a_name} ↔ ${opPayload.person_b_name}).`
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/tree_graph')) {
        const treeId = u.searchParams.get('tree_id') || u.searchParams.get('tree') || 'sigurjon';
        if (treeId === 'all') {
          const people = (data.people || []).map(p => ({
            id: p.id, tree_id: p.tree_id, name: p.name, sex: p.sex,
            birth_year: p.birth_year, death_year: p.death_year,
            birth_date: p.birth_date, death_date: p.death_date,
            birth_place: p.birth_place, death_place: p.death_place,
            avatar_url: p.avatar_url || ''
          }));
          const relations = (data.relations || []).map(r => ({
            tree_id: r.tree_id, person_id: r.person_id, related_id: r.related_id, relation_type: r.relation_type
          }));
          return new Response(JSON.stringify({ status: 'ok', tree_id: 'all', people, relations }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        const people = (data.people || [])
          .filter(p => p.tree_id === treeId)
          .map(p => ({ id: p.id, tree_id: p.tree_id, name: p.name, sex: p.sex, birth_year: p.birth_year, death_year: p.death_year, birth_date: p.birth_date, death_date: p.death_date, birth_place: p.birth_place, death_place: p.death_place, avatar_url: p.avatar_url || '', descendant_count: p.descendant_count || '' }));
        const relations = (data.relations || [])
          .filter(r => r.tree_id === treeId)
          .map(r => ({ tree_id: r.tree_id, person_id: r.person_id, related_id: r.related_id, relation_type: r.relation_type }));
        return new Response(JSON.stringify({ status: 'ok', tree_id: treeId, people, relations }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/tree_stats')) {
        const treeId = u.searchParams.get('tree_id') || 'loa';
        const people = (data.people || []).filter(p => p.tree_id === treeId);
        const total_people = people.length;
        const males = people.filter(p => p.sex === 'M').length;
        const females = people.filter(p => p.sex === 'F').length;
        
        const birth_years = people.map(p => parseInt(p.birth_year)).filter(y => !isNaN(y) && y > 1000 && y < 2030);
        const earliest_birth = birth_years.length ? Math.min(...birth_years) : 0;
        const latest_birth = birth_years.length ? Math.max(...birth_years) : 0;
        
        const lifespans = [];
        people.forEach(p => {
          const by = parseInt(p.birth_year);
          const dy = parseInt(p.death_year);
          if (!isNaN(by) && !isNaN(dy) && dy >= by && (dy - by) <= 115) {
            lifespans.push({ id: p.id, name: p.name, birth: by, death: dy, age: dy - by });
          }
        });
        lifespans.sort((a, b) => b.age - a.age);
        const avg_lifespan = lifespans.length ? +(lifespans.reduce((s, x) => s + x.age, 0) / lifespans.length).toFixed(1) : 0;
        const adultLifespans = lifespans.filter(x => x.age >= 15);
        const avg_lifespan_adult = adultLifespans.length ? +(adultLifespans.reduce((s, x) => s + x.age, 0) / adultLifespans.length).toFixed(1) : avg_lifespan;
        const adultAgesSorted = adultLifespans.map(x => x.age).sort((a, b) => a - b);
        const median_lifespan_adult = adultAgesSorted.length ? adultAgesSorted[Math.floor(adultAgesSorted.length / 2)] : 0;
        const infant_deaths_under5 = lifespans.filter(x => x.age < 5).length;
        
        // Large families
        const childCountMap = new Map();
        (data.relations || []).forEach(r => {
          if (r.tree_id === treeId && r.relation_type === 'child') {
            childCountMap.set(r.person_id, (childCountMap.get(r.person_id) || 0) + 1);
          }
        });
        const personMap = new Map(people.map(p => [p.id, p]));
        const biggest_families = Array.from(childCountMap.entries())
          .map(([pid, cnt]) => {
            const p = personMap.get(pid);
            return p ? { parent_name: p.name, child_count: cnt } : null;
          })
          .filter(Boolean)
          .sort((a, b) => b.child_count - a.child_count)
          .slice(0, 5);

        // Name counts
        const mNames = {};
        const fNames = {};
        people.forEach(p => {
          const fn = (p.name || '').trim().split(' ')[0];
          if (fn) {
            if (p.sex === 'M') mNames[fn] = (mNames[fn] || 0) + 1;
            else if (p.sex === 'F') fNames[fn] = (fNames[fn] || 0) + 1;
          }
        });
        const top_male_names = Object.entries(mNames).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const top_female_names = Object.entries(fNames).sort((a, b) => b[1] - a[1]).slice(0, 5);

        // Dates
        const MONTHS = {
          'jan': 'Janúar', 'feb': 'Febrúar', 'mar': 'Mars', 'apr': 'Apríl', 'maí': 'Maí', 'jún': 'Júní',
          'júl': 'Júlí', 'ágú': 'Ágúst', 'sep': 'September', 'okt': 'Október', 'nóv': 'Nóvember', 'des': 'Desember'
        };
        const birth_days = {};
        const death_days = {};
        const birth_months = {};
        const death_months = {};

        people.forEach(p => {
          const bd = (p.birth_date || '').toLowerCase();
          const dd = (p.death_date || '').toLowerCase();
          
          for (const [prefix, mName] of Object.entries(MONTHS)) {
            if (bd.includes(prefix)) {
              birth_months[mName] = (birth_months[mName] || 0) + 1;
              const match = bd.match(/(\d{1,2})\.?\s+/);
              if (match) {
                const dayKey = `${parseInt(match[1])}. ${mName}`;
                birth_days[dayKey] = (birth_days[dayKey] || 0) + 1;
              }
              break;
            }
          }
          for (const [prefix, mName] of Object.entries(MONTHS)) {
            if (dd.includes(prefix)) {
              death_months[mName] = (death_months[mName] || 0) + 1;
              const match = dd.match(/(\d{1,2})\.?\s+/);
              if (match) {
                const dayKey = `${parseInt(match[1])}. ${mName}`;
                death_days[dayKey] = (death_days[dayKey] || 0) + 1;
              }
              break;
            }
          }
        });

        const top_birth_days = Object.entries(birth_days).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([date, count]) => ({ date, count }));
        const top_death_days = Object.entries(death_days).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([date, count]) => ({ date, count }));
        const top_birth_months = Object.entries(birth_months).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([month, count]) => ({ month, count }));
        const top_death_months = Object.entries(death_months).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([month, count]) => ({ month, count }));

        return new Response(JSON.stringify({
          status: 'ok',
          total_people,
          males,
          females,
          earliest_birth,
          latest_birth,
          span_years: latest_birth - earliest_birth,
          avg_lifespan,
          avg_lifespan_adult,
          median_lifespan_adult,
          infant_deaths_under5,
          lifespan_count: lifespans.length,
          adult_lifespan_count: adultLifespans.length,
          oldest_people: lifespans.slice(0, 5),
          top_male_names,
          top_female_names,
          biggest_families,
          top_birth_months,
          top_death_months,
          top_birth_days,
          top_death_days
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/run_scraper')) {
        const personId = String(u.searchParams.get('id') || u.searchParams.get('person_id') || '').replace(/@/g, '').trim();
        const details = getDetailsForPerson(personId);
        const p = (details && details.person) || {};
        const reqName = u.searchParams.get('name') || p.name || personId;
        const reqBirth = u.searchParams.get('birth') || p.birth_year || '';
        const reqTree = p.tree_id || 'sigurjon';
        const requestedAt = new Date().toISOString();

        const opPayload = {
          op: 'request_ai_research',
          person_id: personId,
          tree_id: reqTree,
          name: reqName,
          birth_year: reqBirth,
          requested_at: requestedAt
        };

        const cloudOk = await syncOpToCloud(opPayload);
        data.ai_research_queue = data.ai_research_queue || {};
        data.ai_research_queue[personId] = Object.assign({}, opPayload, { status: 'pending' });
        try {
          const localQ = JSON.parse(localStorage.getItem('saga_ai_research_queue') || '{}');
          localQ[personId] = opPayload;
          localStorage.setItem('saga_ai_research_queue', JSON.stringify(localQ));
        } catch (e) {}

        const msg = cloudOk
          ? `☁️ „${reqName}“ komin(n) í AI rannsóknarbiðröð í skýinu fyrir p50!`
          : `📋 „${reqName}“ vistuð staðbundið í AI biðröð (skorti skýjatengingu).`;

        return new Response(JSON.stringify({
          status: 'queued',
          queued: true,
          cloud_synced: cloudOk,
          message: msg,
          details: details || getDetailsForPerson(personId)
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/generate_bio')) {
        const personId = String(u.searchParams.get('person_id') || u.searchParams.get('id') || '').replace(/@/g, '').trim();
        const details = getDetailsForPerson(personId);
        if (!details || !details.person) {
          return new Response(JSON.stringify({ error: 'Einstaklingur fannst ekki.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
        }
        const p = details.person;
        const fam = details.family || {};
        const sources = details.sources || [];

        // Preserve any existing Section 2 rich biography text
        let existingSec2 = '';
        const oldNotes = String(p.notes || '');
        const mSec2 = oldNotes.match(/## 2\.[^\n]*\n([\s\S]*?)(?=\n## 3|\s*$)/);
        if (mSec2 && mSec2[1] && mSec2[1].trim()) {
          existingSec2 = mSec2[1].trim();
        } else if (oldNotes.trim() && !oldNotes.includes('## 1.')) {
          existingSec2 = oldNotes.trim();
        }

        const bStr = [p.birth_date || p.birth_year, p.birth_place].filter(Boolean).join(', ');
        const dStr = [p.death_date || p.death_year, p.death_place].filter(Boolean).join(', ');
        const lines = [`# ${p.name || 'Óþekkt nafn'}`, '', '## 1. Yfirlit & Fjölskylda'];
        const lifeBits = [];
        if (bStr) lifeBits.push(`f. ${bStr}`);
        if (dStr) lifeBits.push(`d. ${dStr}`);
        lines.push(`- **Grunnupplýsingar:** ${p.name || ''}${lifeBits.length ? ' (' + lifeBits.join(' — ') + ')' : ''}`);
        if (fam.father || fam.mother) {
          const pars = [fam.father ? fam.father.name : null, fam.mother ? fam.mother.name : null].filter(Boolean);
          lines.push(`- **Foreldrar:** ${pars.join(' og ')}`);
        }
        if (fam.spouse && fam.spouse.length > 0) {
          const uniqSp = [...new Map(fam.spouse.map(s => [s.id, s])).values()];
          lines.push(`- **Maki:** ${uniqSp.map(s => s.name).join(', ')}`);
        }
        if (fam.children && fam.children.length > 0) {
          const uniqCh = [...new Map(fam.children.map(c => [c.id, c])).values()];
          lines.push(`- **Börn (${uniqCh.length}):** ${uniqCh.map(c => c.birth_year ? `${c.name} (${c.birth_year})` : c.name).join(', ')}`);
        }
        if (fam.siblings && fam.siblings.length > 0) {
          const uniqSib = [...new Map(fam.siblings.map(s => [s.id, s])).values()];
          lines.push(`- **Systkini (${uniqSib.length}):** ${uniqSib.map(s => s.name).join(', ')}`);
        }

        lines.push('', '## 2. Lífshlaup, Menntun & Búseta');
        if (existingSec2) {
          lines.push(existingSec2);
        } else if (sources.length > 0) {
          sources.forEach(s => {
            lines.push(`- **${s.title}**: ${s.snippet || ''}`.trim());
          });
        } else {
          lines.push('- Engar frekari staðfestar heimildir skráðar ennþá.');
        }

        const timeline = [];
        if (p.birth_date || p.birth_year) timeline.push(`- **${p.birth_date || p.birth_year}:** Fæðing${p.birth_place ? ` (${p.birth_place})` : ''}`);
        if (p.death_date || p.death_year) timeline.push(`- **${p.death_date || p.death_year}:** Andlát${p.death_place ? ` (${p.death_place})` : ''}`);
        if (timeline.length > 0) {
          lines.push('', '## 3. Tímalína', ...timeline);
        }

        const newNotes = lines.join('\n');
        p.notes = newNotes;
        p.updated_at = new Date().toISOString().slice(0, 19).replace('T', ' ');

        const cloudOk = await syncOpToCloud({ op: 'update_person', id: p.id, patch: { notes: newNotes, updated_at: p.updated_at } });
        if (!cloudOk) {
          const edits = loadLocalEdits();
          if (edits.created_people[p.id]) {
            edits.created_people[p.id].notes = newNotes;
          } else {
            edits.updated_people[p.id] = Object.assign(edits.updated_people[p.id] || {}, { notes: newNotes, updated_at: p.updated_at });
          }
          saveLocalEdits(edits);
        }

        const updatedDetails = getDetailsForPerson(p.id);
        return new Response(JSON.stringify({ status: 'ok', details: updatedDetails }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/create_snapshot')) {
        const treeId = u.searchParams.get('tree_id') || 'loa';
        const tag = u.searchParams.get('tag') || 'snapshot';
        const desc = u.searchParams.get('description') || '';
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const newSnap = {
          id: Date.now(),
          tree_id: treeId,
          snapshot_tag: tag,
          description: desc,
          created_at: now
        };
        data.tree_snapshots = data.tree_snapshots || [];
        data.tree_snapshots.unshift(newSnap);
        return new Response(JSON.stringify({ status: 'ok', snapshot: newSnap }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/upload_screenshot')) {
        return new Response(JSON.stringify({ status: 'ok', message: 'Ábending skráð' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (path.endsWith('/api/proxy_image')) {
        const imgUrl = u.searchParams.get('url') || '';
        return new Response(null, { status: 302, headers: { 'Location': imgUrl } });
      }
    }
  }
  
  return origFetch.apply(this, arguments);
};
