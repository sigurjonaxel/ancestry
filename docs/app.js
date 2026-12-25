// Saga Ancestry Web App - Modernized & Simplified UI Engine
// Driven by SQLite Backend API (/api/person, /api/tree, /api/run_scraper)

const state = {
  selectedTreeId: 'sigurjon',
  selectedPersonId: 'I212097023483',
  people: [],
  personDetails: null,
  showRejected: false
};

function updateDebugBar(msg) {
  let bar = document.getElementById('debug-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'debug-bar';
    bar.style.cssText = 'position:fixed;bottom:0;left:0;right:0;background:#1a1a2e;color:#0f0;font-family:monospace;font-size:12px;padding:6px 12px;z-index:99999;border-top:1px solid #0f0;';
    document.body.appendChild(bar);
  }
  bar.textContent = msg;
}

async function fetchWithTimeout(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (e) {
    clearTimeout(id);
    throw e;
  }
}

function dedupeFamilyPeople(arr) {
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
  const phon = (s) => (norm(s).split(' ')[0] || '').replace(/^au/, 'a').replace(/aa/g, 'a');
  const score = (p) => (p.birth_date ? 3 : 0) + (p.birth_place ? 2 : 0) + (p.avatar_url ? 2 : 0) + (norm(p.name).split(' ').length > 1 ? 2 : 0) + (p.notes ? 1 : 0);
  const out = [];
  for (const item of (arr || [])) {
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

async function initApp() {
  updateDebugBar('⏳ Hleð inn gögnum...');
  initEventListeners();
  if (typeof initTreeCollapsePreference === 'function') initTreeCollapsePreference();
  if (typeof updateMasterUI === 'function') updateMasterUI();
  try {
    await loadTreesList();
  } catch(e) {
    console.error('loadTreesList failed:', e);
  }
  try {
    await loadTree(state.selectedTreeId);
  } catch(e) {
    console.error('loadTree failed:', e);
    updateDebugBar('⚠️ Gat ekki hlaðið tré sjálfkrafa, reyndu að velja tré úr listanum');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

function toggleMobileSidebar(forceState) {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (!sidebar) return;
  const isOpen = forceState !== undefined ? forceState : !sidebar.classList.contains('mobile-open');
  if (isOpen) {
    sidebar.classList.add('mobile-open');
    if (backdrop) backdrop.classList.add('active');
  } else {
    sidebar.classList.remove('mobile-open');
    if (backdrop) backdrop.classList.remove('active');
  }
}
window.toggleMobileSidebar = toggleMobileSidebar;

function initEventListeners() {
  const menuToggle = document.getElementById('mobile-menu-toggle');
  if (menuToggle) {
    menuToggle.addEventListener('click', () => toggleMobileSidebar());
  }

  const treeSelect = document.getElementById('tree-select');
  if (treeSelect) {
    const treeChangeListener = (e) => {
      state.selectedTreeId = e.target.value;
      loadTree(state.selectedTreeId);
    };
    treeSelect._treeChangeListener = treeChangeListener;
    treeSelect.addEventListener('change', treeChangeListener);
  }

  const fileInput = document.getElementById('gedcom-file-input');
  if (fileInput) {
    fileInput.addEventListener('change', handleGedcomFileUpload);
  }

  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      filterPeopleList(e.target.value);
    });
  }

  const btnLoadLocal = document.getElementById('btn-load-local');
  if (btnLoadLocal) btnLoadLocal.addEventListener('click', () => loadTree('loa'));
  
  const btnLoadLocal2 = document.getElementById('btn-load-local-2');
  if (btnLoadLocal2) btnLoadLocal2.addEventListener('click', () => loadTree('loa'));

  const btnSettings = document.getElementById('btn-show-settings');
  if (btnSettings) btnSettings.addEventListener('click', openSettingsModal);
  
  const btnCloseSettings = document.getElementById('btn-close-settings');
  if (btnCloseSettings) btnCloseSettings.addEventListener('click', closeSettingsModal);
  
  const btnSaveSettings = document.getElementById('btn-save-settings');
  if (btnSaveSettings) btnSaveSettings.addEventListener('click', saveSettings);

  // Tab switching in workspace
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const targetTab = tab.getAttribute('data-tab');
      document.querySelectorAll('.tab-content').forEach(c => {
        c.style.display = c.id === targetTab ? 'block' : 'none';
      });
    });
  });

  // Copy Bio Text button
  const btnCopyBio = document.getElementById('btn-copy-bio');
  if (btnCopyBio) {
    btnCopyBio.addEventListener('click', () => {
      const txt = document.getElementById('formatted-bio-text');
      if (txt && txt.value) {
        navigator.clipboard.writeText(txt.value);
        showToast('Ævisaga afrituð á klippiborð!');
      }
    });
  }
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  const toastMsg = document.getElementById('toast-message');
  if (!toast || !toastMsg) return;
  toastMsg.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3500);
}

async function loadTreesList() {
  try {
    const res = await fetchWithTimeout('/api/trees');
    if (res.ok) {
      const trees = await res.json();
      const select = document.getElementById('tree-select');
      if (select && trees.length > 0) {
        // Temporarily remove the change listener so innerHTML update doesn't trigger loadTree again
        const oldListener = select._treeChangeListener;
        if (oldListener) select.removeEventListener('change', oldListener);

        select.innerHTML = trees.map(t => `<option value="${t.id}" ${t.id === state.selectedTreeId ? 'selected' : ''}>🌳 ${t.name}</option>`).join('');
        select.style.display = 'block';
        select.value = state.selectedTreeId;

        // Re-add the listener
        if (oldListener) select.addEventListener('change', oldListener);
      }
    }
  } catch (err) {
    console.error("Could not load trees list:", err);
  }
}

async function loadTree(treeId, targetPersonId = null, opts = {}) {
  try {
    // Show Workspace, Hide Empty State immediately
    const emptyView = document.getElementById('empty-state-view');
    const workspaceView = document.getElementById('person-workspace-view');
    if (emptyView) emptyView.style.display = 'none';
    if (workspaceView) workspaceView.style.display = 'grid';

    state.selectedTreeId = treeId;
    const select = document.getElementById('tree-select');
    if (select) select.value = treeId;

    const res = await fetchWithTimeout(`/api/tree?id=${treeId}`);
    if (!res.ok) throw new Error("Gat ekki sótt ættartré.");
    const data = await res.json();
    state.people = data.people || [];
    
    const stats = document.getElementById('tree-stats');
    if (stats) stats.textContent = `${state.people.length} færslur`;
    if (typeof window.refreshTodayCalendarBadge === 'function') window.refreshTodayCalendarBadge();
    
    updateDebugBar(`✅ Tré hlaðið: ${state.people.length} einstaklingar í "${treeId}" — sláðu inn í leitarboxið`);
    
    // Check if user already typed in search input
    const searchInput = document.getElementById('search-input');
    if (searchInput && searchInput.value.trim()) {
      filterPeopleList(searchInput.value);
    } else {
      renderPeopleList(state.people);
    }
    
    // If targetPersonId is given, select that specific person
    if (targetPersonId) {
      selectPerson(targetPersonId, opts);
    } else if (state.people.length > 0) {
      // Default: In loa tree default to Lóa, in sigurjon tree default to Sigurjón
      let defaultP;
      if (treeId === 'loa') {
        defaultP = state.people.find(p => p.id === 'I272771958737' || (p.name && p.name.includes('Ólafía'))) || state.people[0];
      } else {
        defaultP = state.people.find(p => p.id === 'I212097023483' || (p.name && p.name.includes('Sigurjón Axel'))) || state.people[0];
      }
      selectPerson(defaultP.id, opts);
    }
  } catch (err) {
    console.error("Error loading tree:", err);
    showToast("Villa við að hlaða inn ættartré.");
  }
}

async function handleGedcomFileUpload() {
  const fileInput = document.getElementById('gedcom-file-input');
  if (!fileInput || !fileInput.files || fileInput.files.length === 0) return;

  const file = fileInput.files[0];
  showToast(`Hlað inn ${file.name}...`);

  const formData = new FormData();
  formData.append('gedcom', file);

  try {
    const res = await fetch('/api/upload_gedcom', {
      method: 'POST',
      body: formData
    });
    if (!res.ok) throw new Error("Gat ekki hlaðið inn GEDCOM skrá.");
    const data = await res.json();
    showToast(data.message || "Ættartré flutt inn!");
    await loadTreesList();
    await loadTree(data.tree_id);
  } catch (err) {
    console.error("Error uploading GEDCOM:", err);
    showToast("Villa við innlestur GEDCOM skráar: " + err.message);
  }
}

function normalizeText(str) {
  if (str === null || str === undefined) return '';
  return String(str).toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/ð/g, 'd')
    .replace(/þ/g, 'th')
    .replace(/æ/g, 'ae')
    .replace(/ö/g, 'o');
}

// =========================================================
// Admin vs Read-Only Family Mode (default: Read-Only!)
// Only SHA-256 hash is stored in client code — never plaintext.
// =========================================================
const SAGA_ADMIN_HASH = '2c6810b392a5bc5c0d1d09bfcfd1cf0a38a64d0186ed1da0cf7cc38fc3c912b4';
const SAGA_ADMIN_STORAGE_KEY = 'saga_admin_unlocked_hash';

async function sagaSha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text || '')));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

function applySagaAdminState(isAdmin) {
  window.SAGA_IS_ADMIN = Boolean(isAdmin);
  if (document.body) {
    document.body.classList.toggle('saga-readonly', !window.SAGA_IS_ADMIN);
    document.body.classList.toggle('saga-admin', window.SAGA_IS_ADMIN);
  }
  const lbl = document.getElementById('admin-toggle-label');
  if (lbl) lbl.textContent = window.SAGA_IS_ADMIN ? '🔓 Admin virkur (læsa)' : '🔒 Admin (leshamur)';
  if (window.SAGA_IS_ADMIN) {
    setTimeout(() => { if (typeof window.refreshPendingSuggestionsBadge === 'function') window.refreshPendingSuggestionsBadge(); }, 100);
  }
}

// =========================================================
// Family Suggestions (Read-Only safe -> Encrypted Cloud Queue -> Admin Review)
// =========================================================
let activeSugTab = 'main_photo';
let activeSugPhotoData = '';

window.refreshPendingSuggestionsBadge = async function() {
  try {
    const res = await fetch('/api/family_suggestions');
    if (!res.ok) return;
    const d = await res.json();
    const lbl = document.getElementById('review-suggestions-label');
    if (lbl) lbl.textContent = d.count > 0 ? `🔔 Tillögur (${d.count})` : '🔔 Tillögur';
  } catch (e) {}
};

window.closeSendSuggestionModal = function() {
  const dlg = document.getElementById('dialog-send-suggestion');
  if (dlg && dlg.open) dlg.close();
};

window.openSendSuggestionModal = function(tab) {
  const p = state.selectedPerson || (state.personDetails && state.personDetails.person);
  if (!p) {
    if (typeof showToast === 'function') showToast('Veldu fyrst einstakling.');
    return;
  }
  activeSugTab = tab || 'main_photo';
  activeSugPhotoData = '';
  const nm = document.getElementById('sug-target-name');
  if (nm) nm.textContent = p.name || '';
  const dlg = document.getElementById('dialog-send-suggestion');
  if (dlg && !dlg.open) dlg.showModal();
  renderSendSuggestionForm();
};

window.setSugTab = function(t) {
  activeSugTab = t;
  renderSendSuggestionForm();
};

window.handleSugFilePick = function(inp) {
  const file = inp && inp.files && inp.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 420;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.width * scale));
      cv.height = Math.max(1, Math.round(img.height * scale));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      activeSugPhotoData = cv.toDataURL('image/jpeg', 0.78);
      const prev = document.getElementById('sug-photo-preview');
      if (prev) { prev.src = activeSugPhotoData; prev.style.display = 'block'; }
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
};

function renderSendSuggestionForm() {
  const body = document.getElementById('send-suggestion-body');
  if (!body) return;
  const tabs = [
    ['main_photo', '📸 Mynd'],
    ['source_url', '📰 Grein / slóð'],
    ['correction', '✏️ Leiðrétting']
  ];
  const tabsHtml = tabs.map(([k, lbl]) => {
    const active = (k === 'main_photo' && ['main_photo', 'extra_photo', 'delete_photo'].includes(activeSugTab)) || activeSugTab === k;
    return `<button type="button" class="qs-tree-pill ${active ? 'active' : ''}" onclick="setSugTab('${k}')">${lbl}</button>`;
  }).join('');

  let fieldsHtml = '';
  if (['main_photo', 'extra_photo', 'delete_photo'].includes(activeSugTab)) {
    fieldsHtml = `
      <div style="display:flex; flex-direction:column; gap:0.45rem; font-size:0.8rem;">
        <label><input type="radio" name="sug-photo-mode" value="main_photo" ${activeSugTab === 'main_photo' ? 'checked' : ''} onchange="activeSugTab=this.value"> Setja sem <strong>aðalmynd</strong> (færa gömlu í aukamyndir)</label>
        <label><input type="radio" name="sug-photo-mode" value="extra_photo" ${activeSugTab === 'extra_photo' ? 'checked' : ''} onchange="activeSugTab=this.value"> Bæta við sem <strong>aukamynd</strong></label>
        <label><input type="radio" name="sug-photo-mode" value="delete_photo" ${activeSugTab === 'delete_photo' ? 'checked' : ''} onchange="activeSugTab=this.value"> Biðja um að <strong>eyða núverandi mynd</strong></label>
      </div>
      <div style="display:flex; flex-direction:column; gap:0.35rem; margin-top:0.35rem;">
        <label style="font-size:0.78rem; color:var(--text-secondary);">Hlaða upp mynd úr síma / tölvu:</label>
        <input type="file" accept="image/*" onchange="handleSugFilePick(this)" style="font-size:0.8rem;">
        <img id="sug-photo-preview" src="${activeSugPhotoData || ''}" style="display:${activeSugPhotoData ? 'block' : 'none'}; max-height:140px; border-radius:8px; align-self:flex-start; border:1px solid rgba(212,160,23,0.4);">
      </div>
      <input type="url" id="sug-url" placeholder="Eða límdu myndaslóð (https://...)" class="greinar-select" style="width:100%; max-width:none;">
      <textarea id="sug-text" rows="2" placeholder="Stutt lýsing / ártal myndar (valfrjálst)" class="greinar-select" style="width:100%; max-width:none;"></textarea>
    `;
  } else if (activeSugTab === 'source_url') {
    fieldsHtml = `
      <input type="url" id="sug-url" placeholder="Slóð á grein / PDF / Drive (https://...)" class="greinar-select" style="width:100%; max-width:none;">
      <input type="text" id="sug-title" placeholder="Titill heimildar (t.d. Minningargrein í Mbl.)" class="greinar-select" style="width:100%; max-width:none;">
      <textarea id="sug-text" rows="3" placeholder="Stutt lýsing á því sem skiptir máli..." class="greinar-select" style="width:100%; max-width:none;"></textarea>
    `;
  } else {
    fieldsHtml = `
      <textarea id="sug-text" rows="4" placeholder="T.d. réttur fæðingarstaður, menntun, starf eða villa í texta..." class="greinar-select" style="width:100%; max-width:none;"></textarea>
    `;
  }

  body.innerHTML = `
    <div class="qs-tree-pills" style="flex-wrap:wrap;">${tabsHtml}</div>
    ${fieldsHtml}
    <input type="text" id="sug-submitter" placeholder="Nafnið þitt (valfrjálst)" class="greinar-select" style="width:100%; max-width:none;" value="${escapeHtmlSafe(localStorage.getItem('saga_submitter_name') || '')}">
    <button type="button" class="btn btn-primary" style="width:100%; padding:0.55rem;" onclick="submitFamilySuggestion()">📤 Senda tillögu til Admin</button>
  `;
}

window.submitFamilySuggestion = async function() {
  const p = state.selectedPerson || (state.personDetails && state.personDetails.person);
  if (!p) return;
  const kind = (document.querySelector('input[name="sug-photo-mode"]:checked')?.value) || activeSugTab;
  const url = (document.getElementById('sug-url')?.value || '').trim();
  const title = (document.getElementById('sug-title')?.value || '').trim();
  const text = (document.getElementById('sug-text')?.value || '').trim();
  const submitted_by = (document.getElementById('sug-submitter')?.value || '').trim() || 'Fjölskyldumeðlimur';
  if (submitted_by !== 'Fjölskyldumeðlimur') localStorage.setItem('saga_submitter_name', submitted_by);

  if (kind === 'main_photo' || kind === 'extra_photo') {
    if (!activeSugPhotoData && !url) { showToast('Veldu mynd eða límdu slóð.'); return; }
  } else if (kind === 'source_url') {
    if (!url && !text) { showToast('Sláðu inn slóð eða lýsingu.'); return; }
  } else if (kind === 'correction' && !text) {
    showToast('Skrifaðu leiðréttinguna fyrst.'); return;
  }

  try {
    const res = await fetch('/api/family_suggestion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ person_id: p.id, kind, photo_data: activeSugPhotoData, url, title, text, submitted_by })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Villa');
    closeSendSuggestionModal();
    refreshPendingSuggestionsBadge();
    showToast(d.message || 'Tillaga send!');
  } catch (e) {
    showToast('Villa við sendingu: ' + e.message);
  }
};

window.closeReviewSuggestionsModal = function() {
  const dlg = document.getElementById('dialog-review-suggestions');
  if (dlg && dlg.open) dlg.close();
};

window.openReviewSuggestionsModal = async function() {
  if (!window.SAGA_IS_ADMIN) { showToast('Aðeins Admin getur skoðað tillögur.'); return; }
  const dlg = document.getElementById('dialog-review-suggestions');
  if (dlg && !dlg.open) dlg.showModal();
  const body = document.getElementById('review-suggestions-body');
  if (!body) return;
  body.innerHTML = '<div class="explore-empty">Sæki óafgreiddar tillögur…</div>';
  try {
    const res = await fetch('/api/family_suggestions');
    const d = await res.json();
    const list = d.pending || [];
    refreshPendingSuggestionsBadge();
    if (!list.length) {
      body.innerHTML = '<div class="explore-empty">Engar óafgreiddar tillögur í biðröð! 🎉</div>';
      return;
    }
    const kindLabels = {
      main_photo: '📸 Ný aðalmynd (gamla → aukamynd)',
      extra_photo: '🖼️ Ný aukamynd',
      delete_photo: '🗑️ Beiðni um að eyða mynd',
      source_url: '📰 Grein / slóð / skjal',
      correction: '✏️ Leiðrétting / saga'
    };
    body.innerHTML = list.map(s => {
      const preview = (s.photo_data || (['main_photo', 'extra_photo'].includes(s.kind) && s.url))
        ? `<img src="${escapeHtmlSafe(s.photo_data || s.url)}" style="width:72px;height:72px;object-fit:cover;border-radius:10px;border:1px solid rgba(212,160,23,0.45);flex-shrink:0;">`
        : '';
      return `
        <div class="dna-section-card" style="gap:0.45rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; flex-wrap:wrap;">
            <span class="pc-badge pc-badge-warm">${kindLabels[s.kind] || escapeHtmlSafe(s.kind)}</span>
            <span style="font-size:0.72rem; color:var(--text-muted);">${escapeHtmlSafe(s.submitted_by || '')} • ${escapeHtmlSafe((s.created_at || '').slice(0, 10))}</span>
          </div>
          <div style="display:flex; gap:0.7rem; align-items:flex-start;">
            ${preview}
            <div style="min-width:0; flex:1; font-size:0.82rem; display:flex; flex-direction:column; gap:3px;">
              <strong>${escapeHtmlSafe(s.person_name || s.person_id)}</strong>
              ${s.title ? `<div style="color:#fde68a;">${escapeHtmlSafe(s.title)}</div>` : ''}
              ${s.text ? `<div style="color:#e2e8f0;">${escapeHtmlSafe(s.text)}</div>` : ''}
              ${s.url ? `<a href="${escapeHtmlSafe(s.url)}" target="_blank" style="color:#7dd3fc; word-break:break-all; font-size:0.76rem;">${escapeHtmlSafe(s.url)}</a>` : ''}
            </div>
          </div>
          <div style="display:flex; gap:0.45rem; justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" style="font-size:0.78rem; padding:0.3rem 0.7rem; color:#fda4af;" onclick="resolveFamilySuggestion('${escapeHtmlSafe(s.suggestion_id)}', 'reject')">❌ Hafna</button>
            <button type="button" class="btn btn-primary" style="font-size:0.78rem; padding:0.3rem 0.85rem;" onclick="resolveFamilySuggestion('${escapeHtmlSafe(s.suggestion_id)}', 'approve')">✅ Samþykkja</button>
          </div>
        </div>
      `;
    }).join('');
  } catch (e) {
    body.innerHTML = `<div class="explore-empty">Villa: ${escapeHtmlSafe(e.message)}</div>`;
  }
};

window.resolveFamilySuggestion = async function(sugId, action) {
  try {
    const res = await fetch('/api/resolve_family_suggestion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ suggestion_id: sugId, action })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Villa');
    if (d.details && state.selectedPersonId === d.details.person?.id) {
      state.personDetails = d.details;
      renderPersonProfile(d.details);
    }
    showToast(action === 'approve' ? '✅ Tillaga samþykkt!' : '❌ Tillögu hafnað.');
    openReviewSuggestionsModal();
  } catch (e) {
    showToast('Villa: ' + e.message);
  }
};

window.toggleSagaAdminMode = async function() {
  if (window.SAGA_IS_ADMIN) {
    localStorage.removeItem(SAGA_ADMIN_STORAGE_KEY);
    applySagaAdminState(false);
    if (typeof showToast === 'function') showToast('🔒 Skipt yfir í lesham.');
    return;
  }
  const pwd = window.prompt('Sláðu inn Admin-lykilorð til að opna breytingar:');
  if (!pwd) return;
  try {
    const h = await sagaSha256Hex(pwd.trim());
    if (h === SAGA_ADMIN_HASH) {
      localStorage.setItem(SAGA_ADMIN_STORAGE_KEY, h);
      applySagaAdminState(true);
      if (typeof showToast === 'function') showToast('🔓 Admin-aðgangur opnaður — breytingar virkar!');
    } else {
      if (typeof showToast === 'function') showToast('❌ Rangt Admin-lykilorð.');
    }
  } catch (e) {
    if (typeof showToast === 'function') showToast('❌ Gat ekki staðfest lykilorð.');
  }
};

// Initialize read-only / admin state immediately on load
(function initSagaAdminState() {
  const run = () => {
    try {
      const savedHash = localStorage.getItem(SAGA_ADMIN_STORAGE_KEY) || '';
      applySagaAdminState(savedHash === SAGA_ADMIN_HASH);
    } catch (e) {
      applySagaAdminState(false);
    }
  };
  if (document.body) run();
  else document.addEventListener('DOMContentLoaded', run);
})();

function formatDescBadgeHtml(personObj, extraCls = '', extraStyle = '') {
  if (!personObj) return '';
  const total = parseInt(personObj.descendant_count, 10) || 0;
  const inSaga = parseInt(personObj.saga_descendant_count, 10) || 0;
  if (total <= 0) return '';
  const showSplit = inSaga > 0 && total > inSaga;
  const label = showSplit ? `${total} (${inSaga})` : `${total}`;
  const title = showSplit
    ? `Íslendingabók: ${total} afkomendur • Komnir í Sögu: ${inSaga}`
    : `${total} afkomendur`;
  const cls = ['st-desc-badge', extraCls].filter(Boolean).join(' ');
  const st = extraStyle ? ` style="${extraStyle}"` : '';
  return `<span class="${cls}"${st} title="${title}">🌿 ${label}</span>`;
}

let peopleListRenderLimit = 200;
let lastRenderedPeopleList = [];

window.showMorePeopleList = function() {
  peopleListRenderLimit += 250;
  renderPeopleList(lastRenderedPeopleList, true);
};

function renderPeopleList(people, preserveLimit = false) {
  const container = document.getElementById('people-list-container');
  if (!container) return;
  
  if (!people || people.length === 0) {
    lastRenderedPeopleList = [];
    container.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 2rem;">Engir einstaklingar fundust.</div>`;
    return;
  }

  lastRenderedPeopleList = people;
  if (!preserveLimit) peopleListRenderLimit = 200;
  const visible = people.slice(0, peopleListRenderLimit);
  
  const rowsHtml = visible.map(p => {
    if (!p) return '';
    const displayName = p.name || 'Óþekkt nafn';
    const dates = [p.birth_year, p.death_year].filter(Boolean).join(' – ');
    const descBadge = formatDescBadgeHtml(p, 'rel-desc-badge');
    const isSelected = state.selectedPersonId === p.id;
    return `
      <div class="person-item ${isSelected ? 'active' : ''}" onclick="selectPerson('${p.id}')">
        <div class="person-avatar-small">
          ${p.avatar_url ? `<img src="${p.avatar_url.startsWith('images/') ? './' + p.avatar_url : p.avatar_url}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">` : '<i data-lucide="user"></i>'}
        </div>
        <div class="person-info">
          <div class="person-name">${displayName}</div>
          <div class="person-meta">${dates ? dates : 'Óþekkt ártöl'}${descBadge}</div>
        </div>
      </div>
    `;
  }).join('');

  const moreHtml = people.length > visible.length
    ? `<div style="padding:0.6rem;text-align:center;">
         <button type="button" class="btn btn-secondary" style="width:100%;font-size:0.78rem;padding:0.45rem;" onclick="showMorePeopleList()">
           Sýna fleiri (${visible.length} af ${people.length} — notaðu leit til að sía)
         </button>
       </div>`
    : '';

  container.innerHTML = rowsHtml + moreHtml;
  try { if (window.lucide) lucide.createIcons(); } catch(e) {}
}

function filterPeopleList(query) {
  try {
    if (!query || !query.trim()) {
      renderPeopleList(state.people);
      return;
    }
    const queryTokens = normalizeText(query).split(/\s+/).filter(Boolean);
    
    const filtered = (state.people || []).filter(p => {
      if (!p) return false;
      const searchableFields = [
        p.name,
        p.given_names,
        p.surname,
        p.birth_date,
        p.birth_year,
        p.death_date,
        p.death_year,
        p.id
      ].filter(Boolean).map(normalizeText).join(' ');
      
      return queryTokens.every(token => searchableFields.includes(token));
    });
    renderPeopleList(filtered);
    updateDebugBar(`🔍 Leit: "${query}" → ${filtered.length} niðurstöður úr ${(state.people||[]).length} einstaklingum`);
  } catch (err) {
    console.error("Filter error:", err);
  }
}

// ===== Person Navigation History (Back button + Android / Browser Back gesture) =====
const sagaNavHistory = [];
let sagaNavIndex = -1;

function updateNavBackButtons() {
  const canBack = sagaNavIndex > 0;
  const prev = canBack ? sagaNavHistory[sagaNavIndex - 1] : null;
  const label = prev ? `Til baka: ${prev.name || prev.personId}` : 'Til baka';

  const hdrBtn = document.getElementById('btn-nav-back');
  if (hdrBtn) {
    hdrBtn.disabled = !canBack;
    hdrBtn.title = label;
    hdrBtn.setAttribute('aria-label', label);
    hdrBtn.classList.toggle('has-history', canBack);
  }
  const profBtn = document.getElementById('btn-profile-back');
  if (profBtn) {
    profBtn.style.display = canBack ? 'inline-flex' : 'none';
    const sp = document.getElementById('profile-back-label');
    if (sp && prev) {
      const shortName = String(prev.name || '').split(' ').slice(0, 2).join(' ');
      sp.textContent = shortName ? `Til baka: ${shortName}` : 'Til baka';
    }
  }
}

function recordNavHistory(treeId, personId, name) {
  const cur = sagaNavHistory[sagaNavIndex];
  if (cur && cur.treeId === treeId && cur.personId === personId) {
    if (name && !cur.name) cur.name = name;
    updateNavBackButtons();
    return;
  }
  if (sagaNavIndex < sagaNavHistory.length - 1) {
    sagaNavHistory.splice(sagaNavIndex + 1);
  }
  sagaNavHistory.push({ treeId, personId, name: name || '' });
  if (sagaNavHistory.length > 60) {
    sagaNavHistory.shift();
  }
  sagaNavIndex = sagaNavHistory.length - 1;
  try {
    const stateObj = { sagaNavIdx: sagaNavIndex, treeId, personId };
    if (sagaNavIndex === 0) window.history.replaceState(stateObj, '');
    else window.history.pushState(stateObj, '');
  } catch (e) {}
  updateNavBackButtons();
}

window.navigateSagaBack = async function() {
  if (sagaNavIndex <= 0) return;
  sagaNavIndex -= 1;
  const target = sagaNavHistory[sagaNavIndex];
  updateNavBackButtons();
  if (!target) return;
  if (target.treeId && target.treeId !== state.selectedTreeId) {
    state.selectedTreeId = target.treeId;
    const sel = document.getElementById('tree-select');
    if (sel) sel.value = target.treeId;
    await loadTree(target.treeId, target.personId, { fromHistory: true });
    return;
  }
  await selectPerson(target.personId, { fromHistory: true });
};

window.addEventListener('popstate', async (e) => {
  const st = e.state;
  if (!st || !st.personId) return;
  if (typeof st.sagaNavIdx === 'number' && st.sagaNavIdx >= 0 && st.sagaNavIdx < sagaNavHistory.length) {
    sagaNavIndex = st.sagaNavIdx;
  }
  updateNavBackButtons();
  if (st.treeId && st.treeId !== state.selectedTreeId) {
    state.selectedTreeId = st.treeId;
    const sel = document.getElementById('tree-select');
    if (sel) sel.value = st.treeId;
    await loadTree(st.treeId, st.personId, { fromHistory: true });
    return;
  }
  await selectPerson(st.personId, { fromHistory: true });
});

async function selectPerson(personId, opts = {}) {
  const fromHistory = Boolean(opts && opts.fromHistory);
  // Snjallt trjáhopp (Cross-Tree Navigation):
  // Ef smellt er á Lóu í Sigurjóns tré -> Hoppum sjálfkrafa yfir í Lóu tré (þar sem öll hennar börn og foreldrar eru)!
  if (personId === 'I_ADD_LOA_I212097023483' && state.selectedTreeId !== 'loa') {
    state.selectedTreeId = 'loa';
    const treeSelect = document.getElementById('tree-select');
    if (treeSelect) treeSelect.value = 'loa';
    showToast("🌳 Skipti yfir í Lóu ættartré...");
    await loadTree('loa', 'I272771958737');
    return;
  }

  // Ef smellt er á Sigurjón í Lóu tré -> Hoppum sjálfkrafa yfir í Sigurjóns tré (þar sem öll hans börn og foreldrar eru)!
  if (personId === 'I_ADD_100' && state.selectedTreeId !== 'sigurjon') {
    state.selectedTreeId = 'sigurjon';
    const treeSelect = document.getElementById('tree-select');
    if (treeSelect) treeSelect.value = 'sigurjon';
    showToast("🌳 Skipti yfir í Sigurjóns ættartré...");
    await loadTree('sigurjon', 'I212097023483');
    return;
  }

  state.selectedPersonId = personId;
  
  // Close mobile sidebar drawer if open
  if (window.innerWidth <= 900) {
    toggleMobileSidebar(false);
  }

  // Highlight active item in sidebar list without blowing away search filter!
  const container = document.getElementById('people-list-container');
  if (container) {
    const items = container.querySelectorAll('.person-item');
    items.forEach(item => {
      const onclickAttr = item.getAttribute('onclick') || '';
      if (onclickAttr.includes(`'${personId}'`)) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });
  }
  
  const emptyView = document.getElementById('empty-state-view');
  const workspaceView = document.getElementById('person-workspace-view');
  if (emptyView) emptyView.style.display = 'none';
  if (workspaceView) workspaceView.style.display = 'grid';
  
  try {
    const res = await fetch(`/api/person?id=${personId}`);
    if (!res.ok) throw new Error("Gat ekki sótt persónu.");
    const details = await res.json();
    state.personDetails = details;
    state.selectedPerson = details.person || null;
    state.selectedPersonId = personId;
    if (!fromHistory) {
      recordNavHistory(state.selectedTreeId || 'sigurjon', personId, details.person?.name || '');
    } else {
      updateNavBackButtons();
    }
    renderPersonProfile(details);
  } catch (err) {
    console.error("Error fetching person profile:", err);
    showToast("Villa við að hlaða persónu.");
  }
}

function escapeHtmlSafe(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPersonProfile(details) {
  state.personDetails = details;
  const p = details.person || {};
  const sources = details.sources || [];
  const suggestions = details.suggestions || [];
  const family = details.family || { father: null, mother: null, spouse: [], children: [], siblings: [] };
  if (typeof window.updateLocalEditsBadge === 'function') window.updateLocalEditsBadge();
  
  // Header Info
  const nameEl = document.getElementById('p-full-name');
  if (nameEl) nameEl.textContent = p.name || 'Óþekkt nafn';
  
  const datesEl = document.getElementById('p-life-dates');
  if (datesEl) {
    datesEl.textContent = [
      p.birth_date || p.birth_year ? `f. ${p.birth_date || p.birth_year}` : '',
      p.death_date || p.death_year ? `d. ${p.death_date || p.death_year}` : ''
    ].filter(Boolean).join(' — ');
  }

  // Profile Confidence & Identity Verification Badge
  const confBadge = document.getElementById('p-confidence-badge');
  if (confBadge) {
    const verifiedSourcesCount = sources.length;
    const hasNotes = !!(p.notes && p.notes.length > 50);
    
    if (verifiedSourcesCount >= 2 || (hasNotes && verifiedSourcesCount >= 1)) {
      confBadge.className = 'badge badge-success';
      confBadge.innerHTML = `<i data-lucide="shield-check" style="width:12px;height:12px;"></i> <span>Hátt áreiðanleikastig (${verifiedSourcesCount} staðfestar heimildir)</span>`;
    } else if (hasNotes || (family.father || family.mother || (family.spouse && family.spouse.length > 0))) {
      confBadge.className = 'badge badge-warning';
      confBadge.innerHTML = `<i data-lucide="check-circle" style="width:12px;height:12px;"></i> <span>Staðfest ættartré (${verifiedSourcesCount} vefheimildir)</span>`;
    } else {
      confBadge.className = 'badge badge-secondary';
      confBadge.innerHTML = `<i data-lucide="help-circle" style="width:12px;height:12px;"></i> <span>Óyfirfarin færtla</span>`;
    }
  }
  
  // Descendant Count (Íslendingabók + live tree descendants)
  const descRow = document.getElementById('p-descendant-count-row');
  const descVal = document.getElementById('p-descendant-count-val');
  if (descRow && descVal) {
    const pDescNum = Math.max(parseInt(p.descendant_count, 10) || 0, (family.children || []).length);
    if (pDescNum > 0) {
      descVal.innerHTML = formatDescBadgeHtml(
        Object.assign({}, p, { descendant_count: String(pDescNum) }),
        'rel-desc-badge',
        'margin-left:0;'
      );
      descRow.style.display = 'flex';
    } else {
      descRow.style.display = 'none';
    }
  }

  // Basic Details (include places!)
  const birthInfo = document.getElementById('p-birth-info');
  if (birthInfo) {
    const bMain = p.birth_date || p.birth_year || '';
    const bParts = [bMain, p.birth_place].filter(Boolean);
    birthInfo.textContent = bParts.length ? bParts.join(' — ') : 'Óþekkt';
  }

  const deathInfo = document.getElementById('p-death-info');
  if (deathInfo) {
    const dMain = p.death_date || p.death_year || '';
    const dParts = [dMain, p.death_place].filter(Boolean);
    deathInfo.textContent = dParts.length ? dParts.join(' — ') : 'Lifandi / Óþekkt';
  }

  function renderRelChip(relPerson, relType, extraText = '') {
    const safeId = escapeHtmlSafe(relPerson.id);
    const safeName = escapeHtmlSafe(relPerson.name || 'Óþekkt nafn');
    const safeExtra = extraText ? ` <span style="color:var(--text-muted);font-size:0.78rem;">${escapeHtmlSafe(extraText)}</span>` : '';
    const descBadgeHtml = formatDescBadgeHtml(relPerson, 'rel-desc-badge');
    return `
      <span class="relation-chip-row">
        <span class="relation-value clickable" onclick="selectPerson('${safeId}')" style="color:var(--accent-gold);cursor:pointer;">${safeName}${safeExtra}${descBadgeHtml}</span>
      </span>
    `;
  }

  // Father
  const fatherEl = document.getElementById('p-father-info');
  if (fatherEl) {
    if (family.father) {
      fatherEl.innerHTML = renderRelChip(family.father, 'father');
    } else {
      fatherEl.textContent = 'Óþekktur';
    }
  }

  // Mother
  const motherEl = document.getElementById('p-mother-info');
  if (motherEl) {
    if (family.mother) {
      motherEl.innerHTML = renderRelChip(family.mother, 'mother');
    } else {
      motherEl.textContent = 'Óþekkt';
    }
  }

  // Spouse(s)
  const spouseEl = document.getElementById('p-spouse-info');
  if (spouseEl) {
    if (family.spouse && family.spouse.length > 0) {
      const unique = dedupeFamilyPeople(family.spouse);
      spouseEl.innerHTML = unique.map(s => `<div style="margin-bottom:0.15rem;">${renderRelChip(s, 'spouse')}</div>`).join('');
    } else {
      spouseEl.textContent = 'Enginn skráður';
    }
  }

  // Children
  const childrenEl = document.getElementById('p-children-list');
  if (childrenEl) {
    if (family.children && family.children.length > 0) {
      const unique = [...new Map(family.children.map(c => [c.id, c])).values()];
      childrenEl.innerHTML = unique.map(c => `
        <div style="font-size:0.85rem;margin-bottom:0.15rem;">
          ${renderRelChip(c, 'child', c.birth_year ? `(${c.birth_year})` : '')}
        </div>
      `).join('');
    } else {
      childrenEl.innerHTML = '<span style="color:var(--text-muted);font-size:0.8rem;">Engin börn skráð</span>';
    }
  }

  // Siblings
  const siblingsEl = document.getElementById('p-siblings-list');
  if (siblingsEl) {
    if (family.siblings && family.siblings.length > 0) {
      const unique = [...new Map(family.siblings.map(s => [s.id, s])).values()];
      siblingsEl.innerHTML = unique.map(s => `
        <div style="font-size:0.85rem;margin-bottom:0.15rem;">
          ${renderRelChip(s, 'sibling', s.birth_year ? `(${s.birth_year})` : '')}
        </div>
      `).join('');
    } else {
      siblingsEl.innerHTML = '<span style="color:var(--text-muted);font-size:0.8rem;">Engin systkini skráð</span>';
    }
  }

  // Research Notes Summary / Biography
  const notesEl = document.getElementById('p-research-notes');
  if (notesEl) {
    if (p.notes) {
      let formattedHtml = p.notes
        .replace(/^# (.*$)/gim, '<div style="font-size:1.05rem;font-weight:700;color:var(--accent-gold);margin-bottom:0.4rem;">$1</div>')
        .replace(/^## (.*$)/gim, '<div style="font-size:0.92rem;font-weight:600;color:#fff;margin-top:0.6rem;margin-bottom:0.25rem;border-bottom:1px solid rgba(255,255,255,0.06);padding-bottom:2px;">$1</div>')
        .replace(/\*\*(.*?)\*\*/gim, '<strong>$1</strong>')
        .replace(/^- (.*$)/gim, '<div style="padding-left:0.8rem;margin-bottom:0.2rem;position:relative;"><span style="position:absolute;left:0;color:var(--accent-gold);">•</span>$1</div>')
        .replace(/\n\n/gim, '<div style="height:0.4rem;"></div>');
      notesEl.innerHTML = formattedHtml;
    } else {
      notesEl.textContent = `Ekki er búið að skrá rannsóknarnótur fyrir ${p.name}. Ýttu á 'Keyra Google AI leit' til að afla upplýsinga sjálfvirkt.`;
    }
  }

  const aiBtn = document.getElementById('btn-run-ai-research');
  if (aiBtn && typeof window.SAGA_IS_AI_QUEUED === 'function') {
    if (window.SAGA_IS_AI_QUEUED(p.id)) {
      aiBtn.innerHTML = '<i data-lucide="check-circle" style="width: 16px; height: 16px;"></i> ✓ Í AI rannsóknarbiðröð (p50)';
      aiBtn.style.background = 'rgba(72, 187, 120, 0.2)';
      aiBtn.style.color = '#9ae6b4';
      aiBtn.style.borderColor = 'rgba(72, 187, 120, 0.5)';
    } else {
      aiBtn.innerHTML = '<i data-lucide="sparkles" style="width: 16px; height: 16px;"></i> ☁️ Óska eftir AI leit (p50)';
      aiBtn.style.background = 'var(--accent-gold)';
      aiBtn.style.color = 'black';
      aiBtn.style.borderColor = 'var(--accent-gold)';
    }
  }

  // Also populate Tab 2: Biography & Format
  const formattedBioTextarea = document.getElementById('formatted-bio-text');
  if (formattedBioTextarea && p.notes) {
    formattedBioTextarea.value = p.notes;
  }
  
  // Avatar
  const avatarImg = document.getElementById('p-avatar-img');
  const avatarIcon = document.getElementById('p-avatar-icon');
  if (avatarImg && avatarIcon) {
    const btnRemove = document.getElementById('btn-remove-avatar');
    if (p.avatar_url) {
      avatarImg.src = p.avatar_url.startsWith('images/') ? `./${p.avatar_url}` : p.avatar_url;
      avatarImg.style.display = 'block';
      avatarIcon.style.display = 'none';
      avatarImg.onerror = () => { avatarImg.style.display='none'; avatarIcon.style.display='block'; };
      if (p.avatar_verified) {
        avatarImg.title = "✓ Staðfest prófílmynd (Læst)";
      }
      if (btnRemove) btnRemove.style.display = 'inline-flex';
    } else {
      avatarImg.style.display = 'none';
      avatarIcon.style.display = 'block';
      if (btnRemove) btnRemove.style.display = 'none';
    }
  }

  // Extra / secondary photos strip (never overwrites main avatar!)
  const extraEl = document.getElementById('p-extra-photos');
  if (extraEl) {
    let extras = [];
    if (p.extra_photos) {
      try { extras = Array.isArray(p.extra_photos) ? p.extra_photos : JSON.parse(p.extra_photos); } catch (e) { extras = []; }
    }
    if (extras && extras.length > 0) {
      extraEl.innerHTML = extras.map(item => {
        const rawUrl = typeof item === 'string' ? item : (item.url || '');
        if (!rawUrl) return '';
        const src = getDisplayAvatarSrc(rawUrl);
        const cap = (typeof item === 'object' && item.caption) ? item.caption : 'Aukamynd';
        const srcTag = (typeof item === 'object' && item.source) ? ` (${item.source})` : '';
        const confTag = (typeof item === 'object' && item.confidence) ? ` — ${item.confidence}% líkur` : '';
        const fullCap = `${cap}${srcTag}${confTag}`;
        return `<img src="${escapeHtmlSafe(src)}" alt="${escapeHtmlSafe(fullCap)}" title="${escapeHtmlSafe(fullCap)}" onclick="openImageViewer('${escapeHtmlSafe(src)}', '${escapeHtmlSafe(fullCap)}', '${escapeHtmlSafe(rawUrl)}')" style="width:34px;height:34px;border-radius:8px;object-fit:cover;border:1px solid rgba(212,160,23,0.55);cursor:pointer;">`;
      }).join('');
      extraEl.style.display = 'flex';
    } else {
      extraEl.innerHTML = '';
      extraEl.style.display = 'none';
    }
  }

  // Quick Links
  const encodedName = encodeURIComponent(p.name || '');
  
  const linkTimarit = document.getElementById('link-timarit');
  if (linkTimarit) linkTimarit.href = `https://timarit.is/search?q=${encodedName}`;
  
  const linkMbl = document.getElementById('link-mbl');
  if (linkMbl) linkMbl.href = `https://www.mbl.is/greinasafn/leit/?q=${encodedName}`;

  // Confirmed Sources Gallery
  renderConfirmedSources(sources);
  
  // AI Suggestions Section
  renderAISuggestions(suggestions, p.id);
  
  // Render Interactive Tree immediately and reliably
  try {
    renderInteractiveTree();
  } catch(err) {
    console.error("renderInteractiveTree call error:", err);
  }
  
  try { if (window.lucide) lucide.createIcons(); } catch(e) {}
}

function renderConfirmedSources(sources) {
  const gallery = document.getElementById('p-sources-gallery');
  if (!gallery) return;
  
  if (!sources || sources.length === 0) {
    gallery.innerHTML = `<div style="font-size:0.85rem;color:var(--text-muted);padding:1rem;text-align:center;border:1px dashed var(--border-color);border-radius:6px;">Engar staðfestar heimildir ennþá.</div>`;
    return;
  }

  gallery.innerHTML = sources.map(s => {
    const hasImage = s.image_url || s.local_path;
    const imgSrc = s.local_path
      ? (s.local_path.startsWith('images/') ? `./${encodeURIComponent(s.local_path)}` : s.local_path)
      : (s.image_url
        ? (s.image_url.startsWith('images/') ? `./${encodeURIComponent(s.image_url)}` : s.image_url)
        : null);
    
    const domain = s.link ? (() => { try { return new URL(s.link).hostname.replace('www.',''); } catch(e) { return ''; } })() : '';
    const snippet = s.snippet ? s.snippet.substring(0, 120) + (s.snippet.length > 120 ? '…' : '') : '';

    return `
      <div style="background:rgba(255,255,255,0.03);padding:0.85rem;border-radius:8px;border:1px solid var(--border-color);display:flex;gap:0.75rem;align-items:flex-start;position:relative;">
        ${imgSrc ? `
          <div style="position:relative;flex-shrink:0;">
            <img src="${imgSrc}" style="width:64px;height:64px;object-fit:cover;border-radius:6px;border:1px solid var(--border-color);cursor:pointer;" 
                 onclick="openImageViewer('${imgSrc}', '${(s.title || '').replace(/'/g, "\\'")}', '${s.local_path || s.image_url || ''}')"
                 title="Smella til að skoða mynd í fullri stærð">
            <div style="position:absolute;bottom:2px;right:2px;background:rgba(0,0,0,0.7);border-radius:3px;padding:1px 3px;font-size:9px;color:#fff;" title="Skoða mynd">🔍</div>
          </div>
        ` : `<i data-lucide="book-open" style="width:24px;height:24px;color:var(--accent-gold);flex-shrink:0;margin-top:2px;"></i>`}
        <div style="flex-grow:1;min-width:0;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.2rem;">
            <div style="font-weight:600;font-size:0.88rem;color:var(--accent-gold);">${s.title}</div>
            <span class="badge badge-success" style="font-size:0.62rem;padding:1px 5px;">✓ Staðfest</span>
          </div>
          ${snippet ? `<div style="font-size:0.78rem;color:var(--text-secondary);margin-bottom:0.3rem;line-height:1.4;">${snippet}</div>` : ''}
          ${domain ? `<div style="font-size:0.72rem;color:var(--text-muted);">🔗 ${domain}</div>` : ''}
          ${s.link ? `<a href="${s.link}" target="_blank" style="font-size:0.72rem;color:var(--accent-gold);margin-top:0.25rem;display:inline-flex;align-items:center;gap:4px;">Opna heimild <i data-lucide="external-link" style="width:10px;height:10px;"></i></a>` : ''}
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;flex-shrink:0;">
          <button type="button" onclick="openSourceModal(${s.id})"
                  title="Breyta heimild"
                  style="background:none;border:none;color:var(--text-muted);cursor:pointer;padding:2px;opacity:0.65;transition:opacity 0.2s;"
                  onmouseover="this.style.opacity='1';this.style.color='var(--accent-gold)'"
                  onmouseout="this.style.opacity='0.65';this.style.color='var(--text-muted)'">
            <i data-lucide="pencil" style="width:13px;height:13px;"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
  
  try { if (window.lucide) lucide.createIcons(); } catch(e) {}
}

let currentViewerImagePath = null;
window.openImageViewer = function(imgSrc, title, rawPath) {
  const modal = document.getElementById('modal-image-viewer');
  const img = document.getElementById('image-viewer-img');
  const titleEl = document.getElementById('image-viewer-title');
  const btnSet = document.getElementById('btn-set-avatar-from-viewer');
  if (!modal || !img) return;

  img.src = imgSrc;
  if (titleEl) titleEl.textContent = title || 'Ljósmynd';
  currentViewerImagePath = rawPath || null;
  if (btnSet) {
    const isAdmin = Boolean(window.SAGA_IS_ADMIN);
    btnSet.style.display = (isAdmin && currentViewerImagePath) ? 'inline-flex' : 'none';
  }
  modal.style.display = 'flex';
};

window.closeImageViewer = function() {
  const modal = document.getElementById('modal-image-viewer');
  if (modal) modal.style.display = 'none';
  currentViewerImagePath = null;
};

window.setAvatarFromViewer = async function() {
  if (!currentViewerImagePath || !state.selectedPersonId) return;
  await setProfileImage(state.selectedPersonId, currentViewerImagePath);
  closeImageViewer();
};

window.handleAvatarClick = function() {
  const p = state.selectedPerson || (state.personDetails && state.personDetails.person);
  if (p && p.avatar_url) {
    const isDoc = window.location.pathname.includes('/ancestry') || window.location.hostname.includes('github.io');
    const fullSrc = p.avatar_url.startsWith('images/') ? (isDoc ? `./${p.avatar_url}` : `/api/proxy_image?url=${encodeURIComponent(p.avatar_url)}`) : p.avatar_url;
    openImageViewer(fullSrc, p.name || 'Prófílmynd', p.avatar_url);
  } else {
    triggerAvatarUpload();
  }
};

window.deleteSource = async function(sourceId, personId) {
  if (!confirm('Eyða þessari heimild?')) return;
  try {
    const res = await fetch(`/api/delete_source?source_id=${sourceId}&person_id=${personId}`, { method: 'POST' });
    if (!res.ok) throw new Error('Gat ekki eytt heimild');
    const data = await res.json();
    state.personDetails = data.details;
    renderPersonProfile(data.details);
    showToast('Heimild eytt!');
  } catch(e) {
    showToast('Villa við eyðingu: ' + e.message);
  }
};

window.setProfileImage = async function(personId, imagePath, imgEl) {
  if (!imagePath) return;
  try {
    const res = await fetch(`/api/set_profile_image?person_id=${encodeURIComponent(personId)}&image_path=${encodeURIComponent(imagePath)}`, { method: 'POST' });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(txt || 'Gat ekki vistað mynd');
    }
    const data = await res.json();
    state.personDetails = data.details;
    renderPersonProfile(data.details);

    const cleanId = (personId || '').replace(/@/g, '');
    const pInList = (state.people || []).find(p => p.id === cleanId || p.id === `@${cleanId}@`);
    if (pInList) {
      pInList.avatar_url = imagePath;
      pInList.avatar_verified = 1;
    }
    renderPeopleList(state.people);
    if (typeof renderTree === 'function') renderTree();

    showToast('✓ Prófílmynd uppfærð!');
  } catch(e) {
    console.error('setProfileImage error:', e);
    showToast('Villa: ' + (e.message || 'Gat ekki vistað mynd'));
  }
};

window.removeProfileAvatar = async function() {
  if (!state.selectedPersonId) return;
  if (!confirm('Viltu fjarlægja prófílmyndina af þessum einstaklingi?')) return;
  try {
    const res = await fetch(`/api/set_profile_image?person_id=${state.selectedPersonId}&image_path=`, { method: 'POST' });
    if (!res.ok) throw new Error('Villa');
    const data = await res.json();
    state.personDetails = data.details;
    renderPersonProfile(data.details);

    const cleanId = (state.selectedPersonId || '').replace(/@/g, '');
    const pInList = (state.people || []).find(p => p.id === cleanId || p.id === `@${cleanId}@`);
    if (pInList) {
      pInList.avatar_url = null;
      pInList.avatar_verified = 0;
    }
    renderPeopleList(state.people);
    if (typeof renderTree === 'function') renderTree();

    showToast('Prófílmynd fjarlægð');
  } catch (e) {
    showToast('Ekki tókst að fjarlægja prófílmynd');
  }
};

function renderAISuggestions(suggestions, personId) {
  const container = document.getElementById('web-suggestions-section');
  const gallery = document.getElementById('p-suggestions-gallery');
  const countBadge = document.getElementById('suggestions-count');
  if (!container || !gallery || !countBadge) return;
  
  const allSugs = suggestions || [];
  const activeSugs = allSugs.filter(s => s.status === 'pending');
  const rejectedSugs = allSugs.filter(s => s.status === 'rejected');
  
  if (activeSugs.length === 0 && rejectedSugs.length === 0) {
    container.style.display = 'none';
    return;
  }
  container.style.display = 'block';
  
  countBadge.textContent = activeSugs.length;

  let html = '';
  
  if (activeSugs.length === 0 && rejectedSugs.length === 0) {
    html = `<div style="font-size: 0.85rem; color: var(--text-muted); padding: 1rem; text-align: center; border: 1px dashed var(--border-color); border-radius: 6px;">Engar uppástungur í boði. Ýttu á 'Keyra Google AI leit' til að leita á vefnum.</div>`;
  } else {
    html += activeSugs.map(s => renderSingleSuggestionCard(s, false)).join('');

    if (rejectedSugs.length > 0) {
      html += `
        <div style="margin-top: 1rem; border-top: 1px dashed var(--border-color); padding-top: 0.75rem; text-align: center;">
          <button class="btn btn-secondary" style="font-size: 0.75rem;" onclick="toggleShowRejected()">
            ${state.showRejected ? 'Fela hafnaðar uppástungur' : `Sýna hafnaðar uppástungur (${rejectedSugs.length})`}
          </button>
        </div>
      `;
      if (state.showRejected) {
        html += `<div style="margin-top: 0.75rem; display: flex; flex-direction: column; gap: 0.75rem;">`;
        html += rejectedSugs.map(s => renderSingleSuggestionCard(s, true)).join('');
        html += `</div>`;
      }
    }
  }

  gallery.innerHTML = html;
}

function renderSingleSuggestionCard(sug, isRejected) {
  const imgPath = sug.local_path || sug.image_url;
  const proxyImg = imgPath ? `./${encodeURIComponent(imgPath)}` : null;

  return `
    <div style="background: rgba(13,15,18,0.6); padding: 1rem; border-radius: 8px; border: 1px solid ${isRejected ? 'rgba(255,255,255,0.08)' : 'rgba(184,134,11,0.25)'}; position: relative;">
      <div style="display: flex; gap: 0.75rem; align-items: flex-start;">
        ${proxyImg ? `
          <div style="width: 80px; height: 80px; flex-shrink: 0; background: #000; border-radius: 6px; overflow: hidden; border: 1px solid var(--border-color);">
            <img src="${proxyImg}" style="width: 100%; height: 100%; object-fit: cover;">
          </div>
        ` : ''}
        <div style="flex-grow: 1;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 0.72rem; color: #ffb86c; font-weight: 700; text-transform: uppercase;">
              ${sug.type === 'image' ? '💡 Óstaðfest myndatillaga (Ágiskun)' : (sug.source || 'AI LEIT')}
            </span>
            <span class="badge badge-secondary" style="font-size: 0.65rem;">${sug.confidence}% öryggi</span>
          </div>
          <div style="font-weight: 600; font-size: 0.92rem; color: #fff; margin-top: 0.2rem;">${sug.title}</div>
          <div style="font-size: 0.82rem; color: var(--text-secondary); margin-top: 0.35rem; line-height: 1.5;">${sug.description}</div>
          ${sug.type === 'image' ? '<div style="font-size:0.72rem;color:#f1fa8c;margin-top:0.25rem;">⚠️ Þetta er óstaðfest uppástunga af vefnum. Hún verður ekki prófílmynd nema þú ýtir á „Staðfesta & Vista“.</div>' : ''}
          ${sug.url ? `
            <div style="margin-top: 0.35rem;">
              <a href="${sug.url}" target="_blank" style="font-size: 0.75rem; color: var(--accent-gold); display: inline-flex; align-items: center; gap: 4px; text-decoration: none;">
                🔗 Skoða vefsíðu / heimild <i data-lucide="external-link" style="width: 11px; height: 11px;"></i>
              </a>
            </div>
          ` : ''}
        </div>
      </div>
      
      <div style="margin-top: 0.75rem; display: flex; justify-content: flex-end; gap: 0.5rem; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 0.6rem;">
        ${isRejected ? `
          <button class="btn btn-secondary" style="font-size: 0.75rem;" onclick="confirmSuggestion(${sug.id})">Endurheimta</button>
        ` : `
          <button class="btn btn-secondary" style="font-size: 0.75rem; color: #ff6b6b; border-color: rgba(255,107,107,0.3);" onclick="rejectSuggestion(${sug.id})">Hafna</button>
          <button class="btn btn-primary" style="font-size: 0.75rem; background: var(--accent-gold); color: black;" onclick="confirmSuggestion(${sug.id})">Staðfesta & Vista</button>
        `}
      </div>
    </div>
  `;
}

window.toggleShowRejected = function() {
  state.showRejected = !state.showRejected;
  if (state.personDetails) {
    renderAISuggestions(state.personDetails.suggestions || [], state.selectedPersonId);
    lucide.createIcons();
  }
};

window.regenerateBio = async function() {
  if (!state.selectedPersonId) return;
  const btn = document.getElementById('btn-regen-bio');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Semur ævisögu...';
    try { lucide.createIcons(); } catch(e) {}
  }
  try {
    const res = await fetch(`/api/generate_bio?person_id=${state.selectedPersonId}`, { method: 'POST' });
    if (!res.ok) throw new Error('Gat ekki endurgert samantekt.');
    const data = await res.json();
    state.personDetails = data.details;
    renderPersonProfile(data.details);
    showToast('Lífshlaupssamantekt hefur verið endurgerð!');
  } catch(e) {
    console.error('Bio Regen Error:', e);
    showToast('Villa við að endurgera samantekt: ' + e.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i data-lucide="refresh-cw" style="width:12px;height:12px;"></i> Endurgera samantekt';
      try { lucide.createIcons(); } catch(e) {}
    }
  }
};

window.runAIResearch = async function() {
  if (!state.selectedPersonId || !state.personDetails) return;
  const p = state.personDetails.person;
  if (!p) return;

  const btn = document.getElementById('btn-run-ai-research');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Sendir beiðni í skýið...';
    try { lucide.createIcons(); } catch (e) {}
  }

  let wasQueued = false;
  try {
    const res = await fetch(`/api/run_scraper?id=${p.id}&name=${encodeURIComponent(p.name)}&birth=${p.birth_year || ''}`);
    if (!res.ok) throw new Error("Villa við leit.");
    const data = await res.json();
    wasQueued = Boolean(data.queued);
    if (data.details) {
      state.personDetails = data.details;
      renderPersonProfile(data.details);
    }
    showToast(data.message || "Google AI leit lokið og uppfært!");
  } catch (err) {
    console.error("AI Research Error:", err);
    showToast("Villa kom upp við AI leit: " + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      if (wasQueued || (typeof window.SAGA_IS_AI_QUEUED === 'function' && window.SAGA_IS_AI_QUEUED(p.id))) {
        btn.innerHTML = '<i data-lucide="check-circle" style="width: 16px; height: 16px;"></i> ✓ Í AI rannsóknarbiðröð (p50)';
        btn.style.background = 'rgba(72, 187, 120, 0.2)';
        btn.style.color = '#9ae6b4';
        btn.style.borderColor = 'rgba(72, 187, 120, 0.5)';
      } else {
        btn.innerHTML = '<i data-lucide="sparkles" style="width: 16px; height: 16px;"></i> ☁️ Óska eftir AI leit (p50)';
      }
      try { lucide.createIcons(); } catch (e) {}
    }
  }
};

window.confirmSuggestion = async function(sugId) {
  try {
    const res = await fetch(`/api/confirm_suggestion?id=${state.selectedPersonId}&sug_id=${sugId}`, { method: 'POST' });
    if (!res.ok) throw new Error("Gat ekki staðfest.");
    const data = await res.json();
    state.personDetails = data.details;
    renderPersonProfile(data.details);
    showToast("Uppástunga staðfest!");
  } catch (err) {
    console.error(err);
    showToast("Villa við að staðfesta.");
  }
};

window.rejectSuggestion = async function(sugId) {
  try {
    const res = await fetch(`/api/reject_suggestion?id=${state.selectedPersonId}&sug_id=${sugId}`, { method: 'POST' });
    if (!res.ok) throw new Error("Gat ekki hafnað.");
    const data = await res.json();
    state.personDetails = data.details;
    renderPersonProfile(data.details);
    showToast("Uppástungu hafnað.");
  } catch (err) {
    console.error(err);
    showToast("Villa við að hafna.");
  }
};

window.triggerAvatarUpload = function() {
  const input = document.getElementById('avatar-file-input');
  if (input) input.click();
};

window.handleAvatarUpload = async function() {
  const input = document.getElementById('avatar-file-input');
  if (!input || !input.files || input.files.length === 0) return;
  if (!state.selectedPersonId) return;

  const formData = new FormData();
  formData.append('avatar', input.files[0]);

  try {
    const res = await fetch(`/api/upload_avatar?id=${state.selectedPersonId}`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(txt || "Gat ekki hlaðið inn mynd.");
    }
    const data = await res.json();
    state.personDetails = data.details;
    renderPersonProfile(data.details);

    const cleanId = (state.selectedPersonId || '').replace(/@/g, '');
    const pInList = (state.people || []).find(p => p.id === cleanId || p.id === `@${cleanId}@`);
    if (pInList && data.details && data.details.person) {
      pInList.avatar_url = data.details.person.avatar_url;
      pInList.avatar_verified = 1;
    }
    renderPeopleList(state.people);
    if (typeof renderTree === 'function') renderTree();

    showToast("✓ Prófílmynd uppfærð!");
  } catch (err) {
    console.error(err);
    showToast("Villa við að hlaða inn mynd: " + (err.message || 'Óþekkt villa'));
  } finally {
    input.value = '';
  }
};

function openSettingsModal() {
  const modal = document.getElementById('settings-modal');
  if (modal) modal.style.display = 'flex'; const activeTreeName = (state.currentTree === 'loa' ? 'Lóutrésins' : 'Sigurjónstrésins');
}

function closeSettingsModal() {
  const modal = document.getElementById('settings-modal');
  if (modal) modal.style.display = 'none';
}

async function saveSettings() {
  const keyInput = document.getElementById('input-gemini-key');
  const key = keyInput ? keyInput.value.trim() : '';
  
  if (!key) {
    showToast("Vinsamlegast sláðu inn API lykil.");
    return;
  }

  try {
    const res = await fetch(`/api/save_settings?key=${encodeURIComponent(key)}`, { method: 'POST' });
    if (res.ok) {
      showToast("Stillingar vistaðar!");
      closeSettingsModal();
    }
  } catch (err) {
    console.error(err);
    showToast("Villa við að vista stillingar.");
  }
}



// ==========================================
// GLÆSILEGT GAGNVIRKT ÆTTARTRÉ (DESKTOP + MOBILE ENGINE)
// ==========================================

let treeViewState = {
  collapsed: false,
  compactBranches: false,
  fullView: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  mobile2D: false
};

function getInitials(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getSexClass(person) {
  const sx = String((person && person.sex) || '').trim().toUpperCase();
  if (sx === 'M') return 'st-sex-m';
  if (sx === 'F') return 'st-sex-f';
  const nm = String((person && person.name) || '').toLowerCase();
  if (nm.endsWith('son')) return 'st-sex-m';
  if (nm.endsWith('dóttir')) return 'st-sex-f';
  return '';
}

function formatLifespanCompact(person) {
  if (!person) return '';
  const b = person.birth_year ? String(person.birth_year).trim() : '';
  const d = person.death_year ? String(person.death_year).trim() : '';
  if (b && d) return `${b} – ${d}`;
  if (b) return `f. ${b}`;
  if (d) return `d. ${d}`;
  return '';
}

function is2DCameraActive() {
  return window.innerWidth > 900 || treeViewState.mobile2D;
}

function syncCanvasCameraMode() {
  const canvas = document.getElementById('interactive-tree-canvas');
  if (!canvas) return;
  canvas.classList.toggle('pan-camera-active', is2DCameraActive());
}

function applyTreeZoomTransform() {
  const inner = document.querySelector('#interactive-tree-canvas .st-zoom-stage');
  if (inner) {
    inner.style.zoom = '';
    inner.style.transformOrigin = '0 0';
    inner.style.transform = `translate3d(${Math.round(treeViewState.panX)}px, ${Math.round(treeViewState.panY)}px, 0) scale(${treeViewState.zoom})`;
  }
  const lbl = document.getElementById('tree-zoom-label');
  if (lbl) lbl.textContent = `${Math.round(treeViewState.zoom * 100)}%`;
}

function zoomAtCanvasPoint(nextZoom, cx, cy) {
  const clamped = Math.max(0.3, Math.min(2.0, Math.round(nextZoom * 100) / 100));
  const oldZoom = treeViewState.zoom || 1;
  if (clamped === oldZoom) return;
  const ratio = clamped / oldZoom;
  treeViewState.panX = cx - (cx - treeViewState.panX) * ratio;
  treeViewState.panY = cy - (cy - treeViewState.panY) * ratio;
  treeViewState.zoom = clamped;
  applyTreeZoomTransform();
}

window.adjustTreeZoom = function(delta) {
  const canvas = document.getElementById('interactive-tree-canvas');
  const cx = canvas ? canvas.clientWidth / 2 : 200;
  const cy = canvas ? Math.min(canvas.clientHeight / 2, 220) : 180;
  zoomAtCanvasPoint(treeViewState.zoom + delta, cx, cy);
};

window.fitTreeToScreen = function() {
  syncCanvasCameraMode();
  const canvas = document.getElementById('interactive-tree-canvas');
  const stage = canvas && canvas.querySelector('.st-zoom-stage');
  if (!canvas || !stage || !is2DCameraActive()) {
    treeViewState.zoom = 1;
    treeViewState.panX = 0;
    treeViewState.panY = 0;
    applyTreeZoomTransform();
    return;
  }
  stage.style.transform = 'none';
  const cw = Math.max(280, canvas.clientWidth);
  const stageW = Math.max(stage.scrollWidth, stage.offsetWidth, 720);
  const isMobile = window.innerWidth <= 900;
  const targetZoom = isMobile
    ? Math.max(0.38, Math.min(0.95, Math.round(((cw - 16) / stageW) * 100) / 100))
    : Math.max(0.55, Math.min(1.0, Math.round(((cw - 32) / stageW) * 100) / 100));

  treeViewState.zoom = targetZoom;
  treeViewState.panX = Math.round((cw - stageW * targetZoom) / 2);
  treeViewState.panY = 12;
  applyTreeZoomTransform();
};

window.resetTreeZoom = function() {
  fitTreeToScreen();
};

let treePanPinchBound = false;
function bindTreePanAndPinch() {
  syncCanvasCameraMode();
  if (treePanPinchBound) return;
  const canvas = document.getElementById('interactive-tree-canvas');
  if (!canvas) return;
  treePanPinchBound = true;

  let justDragged = false;
  let justDraggedTimer = null;
  const markDragged = () => {
    justDragged = true;
    clearTimeout(justDraggedTimer);
    justDraggedTimer = setTimeout(() => { justDragged = false; }, 160);
  };

  // Block accidental card taps right after panning
  canvas.addEventListener('click', (e) => {
    if (justDragged) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  // Desktop mouse drag-to-pan (works anywhere on canvas, even starting over a card)
  let mDragging = false, mMoved = false;
  let mStartX = 0, mStartY = 0, mStartPX = 0, mStartPY = 0;

  canvas.addEventListener('mousedown', (e) => {
    if (!is2DCameraActive() || e.button !== 0) return;
    if (e.target.closest('button, summary, input, a')) return;
    mDragging = true;
    mMoved = false;
    mStartX = e.clientX;
    mStartY = e.clientY;
    mStartPX = treeViewState.panX;
    mStartPY = treeViewState.panY;
  });

  window.addEventListener('mousemove', (e) => {
    if (!mDragging) return;
    const dx = e.clientX - mStartX;
    const dy = e.clientY - mStartY;
    if (!mMoved && Math.hypot(dx, dy) > 6) {
      mMoved = true;
      canvas.classList.add('is-panning');
    }
    if (mMoved) {
      treeViewState.panX = mStartPX + dx;
      treeViewState.panY = mStartPY + dy;
      applyTreeZoomTransform();
    }
  });

  window.addEventListener('mouseup', () => {
    if (!mDragging) return;
    mDragging = false;
    canvas.classList.remove('is-panning');
    if (mMoved) markDragged();
  });

  // Desktop wheel pan & pinch/ctrl-wheel zoom
  canvas.addEventListener('wheel', (e) => {
    if (!is2DCameraActive()) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      zoomAtCanvasPoint(treeViewState.zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
    } else {
      treeViewState.panX -= e.deltaX;
      treeViewState.panY -= e.deltaY;
      applyTreeZoomTransform();
    }
  }, { passive: false });

  // Android / iOS Touch: 1-finger 360° pan + 2-finger focal-point pinch-to-zoom
  let tMode = null; // 'pan' | 'pinch'
  let tMoved = false;
  let tStartX = 0, tStartY = 0, tStartPX = 0, tStartPY = 0;
  let pStartDist = 0, pStartZoom = 1, pMidX = 0, pMidY = 0, pStartPX = 0, pStartPY = 0;

  const touchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  canvas.addEventListener('touchstart', (e) => {
    if (!is2DCameraActive()) return;
    if (e.touches.length === 1) {
      if (e.target.closest('button, summary, input, a')) {
        tMode = null;
        return;
      }
      tMode = 'pan';
      tMoved = false;
      tStartX = e.touches[0].clientX;
      tStartY = e.touches[0].clientY;
      tStartPX = treeViewState.panX;
      tStartPY = treeViewState.panY;
    } else if (e.touches.length === 2) {
      tMode = 'pinch';
      tMoved = true;
      const rect = canvas.getBoundingClientRect();
      pStartDist = touchDist(e.touches[0], e.touches[1]);
      pStartZoom = treeViewState.zoom;
      pStartPX = treeViewState.panX;
      pStartPY = treeViewState.panY;
      pMidX = ((e.touches[0].clientX + e.touches[1].clientX) / 2) - rect.left;
      pMidY = ((e.touches[0].clientY + e.touches[1].clientY) / 2) - rect.top;
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (!is2DCameraActive() || !tMode) return;
    if (tMode === 'pan' && e.touches.length === 1) {
      const dx = e.touches[0].clientX - tStartX;
      const dy = e.touches[0].clientY - tStartY;
      if (!tMoved && Math.hypot(dx, dy) > 6) {
        tMoved = true;
      }
      if (tMoved) {
        e.preventDefault();
        treeViewState.panX = tStartPX + dx;
        treeViewState.panY = tStartPY + dy;
        applyTreeZoomTransform();
      }
    } else if (tMode === 'pinch' && e.touches.length === 2 && pStartDist > 10) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const dist = touchDist(e.touches[0], e.touches[1]);
      const curMidX = ((e.touches[0].clientX + e.touches[1].clientX) / 2) - rect.left;
      const curMidY = ((e.touches[0].clientY + e.touches[1].clientY) / 2) - rect.top;
      const nextZoom = Math.max(0.3, Math.min(2.0, Math.round(pStartZoom * (dist / pStartDist) * 100) / 100));
      const ratio = nextZoom / pStartZoom;
      treeViewState.zoom = nextZoom;
      treeViewState.panX = curMidX - (pMidX - pStartPX) * ratio;
      treeViewState.panY = curMidY - (pMidY - pStartPY) * ratio;
      applyTreeZoomTransform();
    }
  }, { passive: false });

  canvas.addEventListener('touchend', (e) => {
    if (tMoved) markDragged();
    if (e.touches.length === 0) {
      tMode = null;
      tMoved = false;
    } else if (e.touches.length === 1 && is2DCameraActive()) {
      tMode = 'pan';
      tStartX = e.touches[0].clientX;
      tStartY = e.touches[0].clientY;
      tStartPX = treeViewState.panX;
      tStartPY = treeViewState.panY;
    }
  }, { passive: true });
}

function applyTreeCollapsedUI(collapsed, persist = true) {
  const card = document.getElementById('interactive-tree-card');
  if (!card) return;
  treeViewState.collapsed = Boolean(collapsed);
  card.classList.toggle('tree-collapsed', treeViewState.collapsed);

  const btn = document.getElementById('btn-collapse-tree');
  const icon = document.getElementById('collapse-tree-icon');
  const txt = document.getElementById('collapse-tree-text');
  if (txt) txt.textContent = treeViewState.collapsed ? '+' : 'Fela';
  if (btn) {
    btn.title = treeViewState.collapsed ? 'Opna ættartré' : 'Fela ættartré';
    btn.setAttribute('aria-label', treeViewState.collapsed ? 'Opna ættartré' : 'Fela ættartré');
  }
  if (icon) {
    icon.setAttribute('data-lucide', treeViewState.collapsed ? 'plus' : 'chevron-up');
    try { if (window.lucide) lucide.createIcons(); } catch (e) {}
  }
  if (persist) {
    try { localStorage.setItem('saga_tree_collapsed_v1', treeViewState.collapsed ? '1' : '0'); } catch (e) {}
  }
}

function initTreeCollapsePreference() {
  let saved = null;
  try { saved = localStorage.getItem('saga_tree_collapsed_v1'); } catch (e) {}
  const isMobile = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 900px)').matches;
  const shouldCollapse = saved === '1' ? true : (saved === '0' ? false : isMobile);
  applyTreeCollapsedUI(shouldCollapse, false);
}

window.toggleCollapseTree = function(forceState) {
  if (treeViewState.fullView) {
    toggleMaximizeTree(false);
  }
  const next = typeof forceState === 'boolean' ? forceState : !treeViewState.collapsed;
  applyTreeCollapsedUI(next, true);
};

// ===== Header Quick Search (Android & Desktop fast person jump) =====
let quickSearchActiveIdx = 0;
let quickSearchMatches = [];

function normalizeSearchFold(str) {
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

function syncQuickSearchTreePills() {
  const sig = document.getElementById('qs-tree-sigurjon');
  const loa = document.getElementById('qs-tree-loa');
  if (sig) sig.classList.toggle('active', state.selectedTreeId === 'sigurjon');
  if (loa) loa.classList.toggle('active', state.selectedTreeId === 'loa');
}

window.openQuickSearchModal = function() {
  const dlg = document.getElementById('dialog-quick-search');
  if (!dlg) return;
  syncQuickSearchTreePills();
  const inp = document.getElementById('quick-search-input');
  if (inp) inp.value = '';
  quickSearchActiveIdx = 0;
  renderQuickSearchResults('');
  if (typeof dlg.showModal === 'function') {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
  }
  requestAnimationFrame(() => {
    if (inp) inp.focus();
  });
};

window.closeQuickSearchModal = function() {
  const dlg = document.getElementById('dialog-quick-search');
  if (!dlg) return;
  if (typeof dlg.close === 'function' && dlg.open) dlg.close();
  else dlg.removeAttribute('open');
};

window.switchQuickSearchTree = async function(treeId) {
  if (!treeId || treeId === state.selectedTreeId) {
    syncQuickSearchTreePills();
    return;
  }
  state.selectedTreeId = treeId;
  const sel = document.getElementById('tree-select');
  if (sel) sel.value = treeId;
  syncQuickSearchTreePills();
  const resEl = document.getElementById('quick-search-results');
  if (resEl) resEl.innerHTML = '<div style="padding:1rem;text-align:center;color:var(--text-muted);font-size:0.82rem;">Hleð inn ættartré...</div>';
  await loadTree(treeId);
  const inp = document.getElementById('quick-search-input');
  renderQuickSearchResults(inp ? inp.value : '');
};

window.renderQuickSearchResults = function(query) {
  const listEl = document.getElementById('quick-search-results');
  const countEl = document.getElementById('qs-result-count');
  if (!listEl) return;

  const qFold = normalizeSearchFold(query);
  const tokens = qFold ? qFold.split(/\s+/).filter(Boolean) : [];
  const all = Array.isArray(state.people) ? state.people : [];

  let scored;
  if (tokens.length === 0) {
    scored = all.slice(0, 40).map(p => ({ p, score: 1 }));
  } else {
    const phonTokens = tokens.map(t => t.replace(/^au/, 'a'));
    scored = [];
    for (const p of all) {
      const nameFold = normalizeSearchFold(p.name);
      const namePhon = nameFold.split(/\s+/).map(w => w.replace(/^au/, 'a')).join(' ');
      const metaFold = `${normalizeSearchFold(p.birth_year)} ${normalizeSearchFold(p.birth_date)} ${normalizeSearchFold(p.birth_place)}`;
      const hay = `${nameFold} ${metaFold}`;
      const hayPhon = `${namePhon} ${metaFold}`;
      const exactAll = tokens.every(t => hay.includes(t));
      const phonAll = !exactAll && phonTokens.every(t => hayPhon.includes(t));
      if (!exactAll && !phonAll) continue;
      let sc = 1;
      const inNameExact = tokens.every(t => nameFold.includes(t));
      const inNamePhon = !inNameExact && phonTokens.every(t => namePhon.includes(t));
      if (nameFold.startsWith(qFold)) sc += 30;
      else if (inNameExact) sc += 20;
      else if (inNamePhon) sc += 16;
      if (p.avatar_url) sc += 2;
      if (p.birth_year && Number(p.birth_year) >= 1920) sc += 1;
      scored.push({ p, score: sc });
    }
    scored.sort((a, b) => b.score - a.score || String(a.p.name || '').localeCompare(String(b.p.name || ''), 'is'));
  }

  quickSearchMatches = scored.slice(0, 50).map(x => x.p);
  quickSearchActiveIdx = 0;

  if (countEl) {
    countEl.textContent = tokens.length
      ? `${scored.length} fundust`
      : `${all.length} einstaklingar`;
  }

  if (quickSearchMatches.length === 0) {
    listEl.innerHTML = '<div style="padding:1.25rem;text-align:center;color:var(--text-muted);font-size:0.84rem;">Enginn einstaklingur fannst.</div>';
    return;
  }

  listEl.innerHTML = quickSearchMatches.map((p, idx) => {
    const safeId = escapeHtmlSafe(p.id);
    const safeName = escapeHtmlSafe(p.name || 'Óþekkt nafn');
    const avatarSrc = getDisplayAvatarSrc(p.avatar_url || '');
    const initials = escapeHtmlSafe(getInitials(p.name));
    const years = [p.birth_year ? `f. ${p.birth_year}` : '', p.death_year ? `d. ${p.death_year}` : ''].filter(Boolean).join(' – ');
    const place = p.birth_place ? escapeHtmlSafe(String(p.birth_place).split(',')[0].trim()) : '';
    const meta = [years, place].filter(Boolean).join(' • ');
    const descBadge = formatDescBadgeHtml(p, 'rel-desc-badge', 'margin-left:auto;flex-shrink:0;');
    return `
      <button type="button" class="qs-result-item ${idx === 0 ? 'active' : ''}" data-qs-idx="${idx}" onclick="selectQuickSearchResult('${safeId}')">
        <div class="qs-avatar">
          ${avatarSrc ? `<img src="${avatarSrc}" alt="" loading="lazy">` : initials}
        </div>
        <div class="qs-item-body">
          <div class="qs-item-name">${safeName}</div>
          ${meta ? `<div class="qs-item-meta">${meta}</div>` : ''}
        </div>
        ${descBadge}
      </button>
    `;
  }).join('');
};

window.handleQuickSearchKeydown = function(e) {
  if (!quickSearchMatches.length) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    quickSearchActiveIdx = (quickSearchActiveIdx + 1) % quickSearchMatches.length;
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    quickSearchActiveIdx = (quickSearchActiveIdx - 1 + quickSearchMatches.length) % quickSearchMatches.length;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const chosen = quickSearchMatches[quickSearchActiveIdx] || quickSearchMatches[0];
    if (chosen) selectQuickSearchResult(chosen.id);
    return;
  } else {
    return;
  }
  document.querySelectorAll('#quick-search-results .qs-result-item').forEach((el, i) => {
    const isAct = i === quickSearchActiveIdx;
    el.classList.toggle('active', isAct);
    if (isAct) el.scrollIntoView({ block: 'nearest' });
  });
};

window.selectQuickSearchResult = function(personId) {
  closeQuickSearchModal();
  if (personId) selectPerson(personId);
};

document.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
  if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)) {
    const authOverlay = document.getElementById('saga-auth-overlay');
    if (authOverlay && authOverlay.style.display !== 'none') return;
    e.preventDefault();
    openQuickSearchModal();
  }
});

window.toggleTreeBranchesCompact = function() {
  treeViewState.compactBranches = !treeViewState.compactBranches;
  const txt = document.getElementById('tree-density-text');
  const icon = document.getElementById('tree-density-icon');
  if (txt) txt.textContent = treeViewState.compactBranches ? 'Sýna allt' : 'Þjappa';
  if (icon) {
    icon.setAttribute('data-lucide', treeViewState.compactBranches ? 'unfold-vertical' : 'fold-vertical');
  }
  document.querySelectorAll('#interactive-tree-canvas details[data-secondary-branch="true"]').forEach(det => {
    det.open = !treeViewState.compactBranches;
  });
  try { if (window.lucide) lucide.createIcons(); } catch (e) {}
};

window.toggleMobileTreeMode = function() {
  treeViewState.mobile2D = !treeViewState.mobile2D;
  const card = document.getElementById('interactive-tree-card');
  const canvas = document.getElementById('interactive-tree-canvas');
  if (card) card.classList.toggle('mobile-2d-active', treeViewState.mobile2D);
  if (canvas) canvas.classList.toggle('force-2d-tree', treeViewState.mobile2D);
  syncCanvasCameraMode();
  const txt = document.getElementById('tree-mobile-mode-text');
  if (txt) txt.textContent = treeViewState.mobile2D ? 'Spjöld' : '2D tré';
  if (treeViewState.mobile2D) {
    bindTreePanAndPinch();
    requestAnimationFrame(() => fitTreeToScreen());
  } else {
    treeViewState.zoom = 1;
    treeViewState.panX = 0;
    treeViewState.panY = 0;
    applyTreeZoomTransform();
  }
};

window.toggleHeaderMoreFallback = function(e) {
  if (Object.hasOwn(HTMLElement.prototype, 'popover')) return;
  if (e) e.preventDefault();
  const pop = document.getElementById('header-more-popover');
  if (pop) pop.classList.toggle('popover-fallback-open');
};

window.closeHeaderMorePopover = function() {
  const pop = document.getElementById('header-more-popover');
  if (!pop) return;
  try {
    if (typeof pop.hidePopover === 'function' && pop.matches(':popover-open')) {
      pop.hidePopover();
    }
  } catch (e) {}
  pop.classList.remove('popover-fallback-open');
};

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && treeViewState.fullView) {
    toggleMaximizeTree(false);
  }
});

async function renderInteractiveTree() {
  const container = document.getElementById('interactive-tree-canvas');
  if (!container) return;
  
  const currentId = state.selectedPersonId;
  if (!currentId) {
    container.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:3rem;">Engin persóna valin.</div>';
    return;
  }

  container.innerHTML = `
    <div style="text-align:center;padding:3rem;color:var(--accent-gold);">
      <i data-lucide="loader-2" class="spin" style="width:28px;height:28px;"></i>
      <div style="margin-top:0.5rem;font-size:0.85rem;">Teikna ættartré...</div>
    </div>
  `;
  try { if (window.lucide) lucide.createIcons(); } catch(e) {}

  try {
    const res = await fetch(`/api/person?id=${currentId}`);
    if (!res.ok) throw new Error("Gat ekki sótt gögn fyrir ættartré.");
    const data = await res.json();
    const p = data.person;
    const fam = data.family || {};

    const focusPill = document.getElementById('tree-toolbar-focus-pill');
    if (focusPill) {
      focusPill.textContent = p.name || '';
    }

    let pGrandParents = { ff: null, fm: null, mf: null, mm: null };
    let pGreatGrandParents = { fff: null, ffm: null, fmf: null, fmm: null, mff: null, mfm: null, mmf: null, mmm: null };

    async function fetchParentsOf(personObj) {
      if (!personObj || !personObj.id) return { father: null, mother: null };
      try {
        const r = await fetch(`/api/person?id=${personObj.id}`);
        if (r.ok) {
          const d = await r.json();
          return { father: d.family?.father || null, mother: d.family?.mother || null };
        }
      } catch (e) {}
      return { father: null, mother: null };
    }

    const [fPar, mPar] = await Promise.all([fetchParentsOf(fam.father), fetchParentsOf(fam.mother)]);
    pGrandParents.ff = fPar.father;
    pGrandParents.fm = fPar.mother;
    pGrandParents.mf = mPar.father;
    pGrandParents.mm = mPar.mother;

    const [ffPar, fmPar, mfPar, mmPar] = await Promise.all([
      fetchParentsOf(pGrandParents.ff),
      fetchParentsOf(pGrandParents.fm),
      fetchParentsOf(pGrandParents.mf),
      fetchParentsOf(pGrandParents.mm)
    ]);
    pGreatGrandParents.fff = ffPar.father;
    pGreatGrandParents.ffm = ffPar.mother;
    pGreatGrandParents.fmf = fmPar.father;
    pGreatGrandParents.fmm = fmPar.mother;
    pGreatGrandParents.mff = mfPar.father;
    pGreatGrandParents.mfm = mfPar.mother;
    pGreatGrandParents.mmf = mmPar.father;
    pGreatGrandParents.mmm = mmPar.mother;

    const spouses = dedupeFamilyPeople(fam.spouse);
    const children = dedupeFamilyPeople(fam.children);
    const siblings = dedupeFamilyPeople(fam.siblings);

    function renderNode(person, role, isFocus = false, addCfg = null, compactSize = false) {
      if (!person) {
        if (addCfg && addCfg.targetId && addCfg.relType) {
          const safeTid = escapeHtmlSafe(addCfg.targetId);
          const safeTName = escapeHtmlSafe(addCfg.targetName || '');
          const safeRole = escapeHtmlSafe(role);
          return `
            <button type="button" class="st-add-slot ${compactSize ? 'st-node-sm' : ''}" title="Smelltu til að bæta við ${safeRole}" onclick="openAddRelationModal('${addCfg.relType}', '${safeTid}', '${safeTName}')">
              <span>+ ${safeRole}</span>
            </button>
          `;
        }
        return `
          <div class="st-node st-node-empty ${compactSize ? 'st-node-sm' : ''}">
            <em>Óþekkt(ur) ${escapeHtmlSafe(role)}</em>
          </div>
        `;
      }
      const pName = escapeHtmlSafe(person.name || 'Óþekkt nafn');
      const dates = formatLifespanCompact(person);
      const bPlace = person.birth_place ? escapeHtmlSafe(String(person.birth_place).split(',')[0].trim()) : '';
      const avatarUrl = getDisplayAvatarSrc(person.avatar_url || '');
      const initials = escapeHtmlSafe(getInitials(person.name));
      const sexCls = isFocus ? 'st-focus' : getSexClass(person);
      const descBadge = formatDescBadgeHtml(person);

      return `
        <div class="st-node ${sexCls} ${compactSize ? 'st-node-sm' : ''}" onclick="selectPerson('${escapeHtmlSafe(person.id)}')">
          ${isFocus ? `
            <span class="st-focus-tag">Valin</span>
            <button type="button" class="st-focus-edit-btn" onclick="event.stopPropagation(); openEditPersonModal()" title="Breyta upplýsingum">✏️</button>
          ` : `<span class="st-role-tag">${escapeHtmlSafe(role)}</span>`}
          <div class="st-node-inner">
            <div class="st-avatar ${sexCls}">
              ${avatarUrl ? `<img src="${avatarUrl}" alt="" loading="lazy">` : `<span class="st-initials">${initials}</span>`}
            </div>
            <div class="st-node-meta">
              <div class="st-node-name" title="${pName}">${pName}</div>
              <div class="st-node-sub">
                ${dates ? `<span class="st-dates">${dates}</span>` : ''}
                ${bPlace ? `<span class="st-place" title="${bPlace}">${bPlace}</span>` : ''}
                ${descBadge}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    function renderMobileCard(person, role, isFocus = false) {
      if (!person) return '';
      const pName = escapeHtmlSafe(person.name || 'Óþekkt');
      const dates = formatLifespanCompact(person);
      const bPlace = person.birth_place ? escapeHtmlSafe(String(person.birth_place).split(',')[0].trim()) : '';
      const avatarUrl = getDisplayAvatarSrc(person.avatar_url || '');
      const initials = escapeHtmlSafe(getInitials(person.name));
      const sexCls = isFocus ? 'st-focus' : getSexClass(person);

      return `
        <div class="st-m-card ${sexCls} ${isFocus ? 'focus' : ''}" onclick="${isFocus ? 'openEditPersonModal()' : `selectPerson('${escapeHtmlSafe(person.id)}')`}">
          <div class="st-avatar st-avatar-md ${sexCls}">
            ${avatarUrl ? `<img src="${avatarUrl}" alt="" loading="lazy">` : `<span class="st-initials">${initials}</span>`}
          </div>
          <div class="st-m-card-body">
            <div class="st-m-card-top">
              <span class="st-m-card-name">${pName}</span>
              ${role ? `<span class="st-m-role-pill">${escapeHtmlSafe(role)}</span>` : ''}
            </div>
            <div class="st-m-card-sub">
              ${dates ? `<span>${dates}</span>` : ''}
              ${bPlace ? `<span>• ${bPlace}</span>` : ''}
              ${formatDescBadgeHtml(person)}
            </div>
          </div>
          ${isFocus ? '<span class="st-m-edit-pill">✏️</span>' : '<i data-lucide="chevron-right" style="width:16px;height:16px;color:var(--accent-gold);flex-shrink:0;"></i>'}
        </div>
      `;
    }

    const gpOpenAttr = treeViewState.compactBranches ? '' : 'open';
    const sibOpenAttr = treeViewState.compactBranches ? '' : 'open';
    const gpCount = [pGrandParents.ff, pGrandParents.fm, pGrandParents.mf, pGrandParents.mm].filter(Boolean).length;
    const ggpList = [
      pGreatGrandParents.fff ? { p: pGreatGrandParents.fff, r: 'Langafi (ff)' } : null,
      pGreatGrandParents.ffm ? { p: pGreatGrandParents.ffm, r: 'Langamma (ff)' } : null,
      pGreatGrandParents.fmf ? { p: pGreatGrandParents.fmf, r: 'Langafi (fm)' } : null,
      pGreatGrandParents.fmm ? { p: pGreatGrandParents.fmm, r: 'Langamma (fm)' } : null,
      pGreatGrandParents.mff ? { p: pGreatGrandParents.mff, r: 'Langafi (mf)' } : null,
      pGreatGrandParents.mfm ? { p: pGreatGrandParents.mfm, r: 'Langamma (mf)' } : null,
      pGreatGrandParents.mmf ? { p: pGreatGrandParents.mmf, r: 'Langafi (mm)' } : null,
      pGreatGrandParents.mmm ? { p: pGreatGrandParents.mmm, r: 'Langamma (mm)' } : null
    ].filter(Boolean);
    const ggpCount = ggpList.length;
    const ggpOpenAttr = (!treeViewState.compactBranches && (treeViewState.fullView || ggpCount > 0)) ? 'open' : '';

    // 1. DESKTOP / 2D PEDIGREE TREE (4 Generations Up + Children + Siblings)
    let desktopHtml = `
      <div class="tree-container-desktop st-zoom-stage">

        ${ggpCount > 0 ? `
          <!-- Generation -3: Langafar & Langömmur (Collapsible) -->
          <details class="st-branch-group st-ggp-group" data-secondary-branch="true" ${ggpOpenAttr}>
            <summary class="st-branch-summary">
              <span class="st-branch-label">🏛️ Langafar & Langömmur <span class="st-count-pill">${ggpCount}/8</span></span>
            </summary>
            <div class="st-ggp-grid">
              <div class="st-ggp-pair" title="Foreldrar föðurafa">
                ${renderNode(pGreatGrandParents.fff, 'Langafi', false, pGrandParents.ff ? { targetId: pGrandParents.ff.id, targetName: pGrandParents.ff.name, relType: 'father' } : null, true)}
                ${renderNode(pGreatGrandParents.ffm, 'Langamma', false, pGrandParents.ff ? { targetId: pGrandParents.ff.id, targetName: pGrandParents.ff.name, relType: 'mother' } : null, true)}
              </div>
              <div class="st-ggp-pair" title="Foreldrar föðurömmu">
                ${renderNode(pGreatGrandParents.fmf, 'Langafi', false, pGrandParents.fm ? { targetId: pGrandParents.fm.id, targetName: pGrandParents.fm.name, relType: 'father' } : null, true)}
                ${renderNode(pGreatGrandParents.fmm, 'Langamma', false, pGrandParents.fm ? { targetId: pGrandParents.fm.id, targetName: pGrandParents.fm.name, relType: 'mother' } : null, true)}
              </div>
              <div class="st-ggp-pair" title="Foreldrar móðurafa">
                ${renderNode(pGreatGrandParents.mff, 'Langafi', false, pGrandParents.mf ? { targetId: pGrandParents.mf.id, targetName: pGrandParents.mf.name, relType: 'father' } : null, true)}
                ${renderNode(pGreatGrandParents.mfm, 'Langamma', false, pGrandParents.mf ? { targetId: pGrandParents.mf.id, targetName: pGrandParents.mf.name, relType: 'mother' } : null, true)}
              </div>
              <div class="st-ggp-pair" title="Foreldrar móðurömmu">
                ${renderNode(pGreatGrandParents.mmf, 'Langafi', false, pGrandParents.mm ? { targetId: pGrandParents.mm.id, targetName: pGrandParents.mm.name, relType: 'father' } : null, true)}
                ${renderNode(pGreatGrandParents.mmm, 'Langamma', false, pGrandParents.mm ? { targetId: pGrandParents.mm.id, targetName: pGrandParents.mm.name, relType: 'mother' } : null, true)}
              </div>
            </div>
            <div class="st-ggp-connectors">
              <span></span><span></span><span></span><span></span>
            </div>
          </details>
        ` : ''}
        
        <!-- Generation -2: Afar & Ömmur (Collapsible) -->
        <details class="st-branch-group" data-secondary-branch="true" ${gpOpenAttr}>
          <summary class="st-branch-summary">
            <span class="st-branch-label">👵👴 Afar & Ömmur <span class="st-count-pill">${gpCount}/4</span></span>
          </summary>
          <div class="st-gp-grid">
            <div class="st-couple-box">
              ${renderNode(pGrandParents.ff, 'Föðurafi', false, fam.father ? { targetId: fam.father.id, targetName: fam.father.name, relType: 'father' } : null)}
              ${renderNode(pGrandParents.fm, 'Föðuramma', false, fam.father ? { targetId: fam.father.id, targetName: fam.father.name, relType: 'mother' } : null)}
            </div>
            <div class="st-couple-box">
              ${renderNode(pGrandParents.mf, 'Móðurafi', false, fam.mother ? { targetId: fam.mother.id, targetName: fam.mother.name, relType: 'father' } : null)}
              ${renderNode(pGrandParents.mm, 'Móðuramma', false, fam.mother ? { targetId: fam.mother.id, targetName: fam.mother.name, relType: 'mother' } : null)}
            </div>
          </div>
          <div class="st-connector-fork">
            <div class="st-fork-leg left"></div>
            <div class="st-fork-leg right"></div>
          </div>
        </details>

        <!-- Generation -1: Foreldrar -->
        <div class="st-gen-block">
          <div class="st-gen-title st-gen-gold">👨‍👩‍👦 Foreldrar</div>
          <div class="st-parents-row">
            ${renderNode(fam.father, 'Faðir', false, { targetId: p.id, targetName: p.name, relType: 'father' })}
            <div class="st-couple-bridge"></div>
            ${renderNode(fam.mother, 'Móðir', false, { targetId: p.id, targetName: p.name, relType: 'mother' })}
          </div>
        </div>

        <div class="st-connector-stem gold"></div>

        <!-- Generation 0: Focus Person & Spouses -->
        <div class="st-focus-stage">
          ${renderNode(p, 'Valin persóna', true)}
          ${spouses.length > 0 ? `
            <div class="st-spouse-cluster">
              <span class="st-ring-badge" title="Maki">💍</span>
              <div class="st-spouse-cards">
                ${spouses.map(s => renderNode(s, 'Maki')).join('')}
              </div>
              <button type="button" class="tree-quick-pill" title="Bæta við maka" onclick="openAddRelationModal('spouse')">+ Maki</button>
            </div>
          ` : `
            <button type="button" class="tree-quick-pill" onclick="openAddRelationModal('spouse')">💍 + Maki</button>
          `}
        </div>

        <!-- Generation +1: Children (Collapsible) -->
        <div class="st-connector-stem ${children.length > 0 ? 'gold' : ''}"></div>
        <details class="st-branch-group" open>
          <summary class="st-branch-summary">
            <span class="st-branch-label st-gen-gold">👶 Börn & Afkomendur <span class="st-count-pill">${children.length}</span></span>
            <button type="button" class="tree-quick-pill" onclick="event.stopPropagation(); openAddRelationModal('child')">+ Barn</button>
          </summary>
          ${children.length > 0 ? `
            <div class="st-cards-wrap">
              ${children.map(c => renderNode(c, 'Barn')).join('')}
            </div>
          ` : '<div class="st-empty-hint">Engin börn skráð í þessari grein.</div>'}
        </details>

        <!-- Generation 0: Siblings (Collapsible) -->
        <details class="st-branch-group" data-secondary-branch="true" ${sibOpenAttr}>
          <summary class="st-branch-summary">
            <span class="st-branch-label">👫 Systkini <span class="st-count-pill">${siblings.length}</span></span>
            <button type="button" class="tree-quick-pill" onclick="event.stopPropagation(); openAddRelationModal('sibling')">+ Systkini</button>
          </summary>
          ${siblings.length > 0 ? `
            <div class="st-cards-wrap">
              ${siblings.map(s => renderNode(s, 'Systkini')).join('')}
            </div>
          ` : '<div class="st-empty-hint">Engin systkini skráð.</div>'}
        </details>
      </div>
    `;

    // 2. MOBILE FLOW (Collapsible Generation Sections with Polished Cards)
    const grandList = [
      pGrandParents.ff ? { p: pGrandParents.ff, r: 'Föðurafi' } : null,
      pGrandParents.fm ? { p: pGrandParents.fm, r: 'Föðuramma' } : null,
      pGrandParents.mf ? { p: pGrandParents.mf, r: 'Móðurafi' } : null,
      pGrandParents.mm ? { p: pGrandParents.mm, r: 'Móðuramma' } : null
    ].filter(Boolean);

    let mobileHtml = `
      <div class="tree-container-mobile">
        <!-- Focus Person -->
        <div class="st-m-section st-m-focus-box">
          <div class="st-m-header">
            <span class="st-m-title"><i data-lucide="user-check" style="width:14px;height:14px;"></i> Valin persóna</span>
            <button type="button" class="tree-quick-pill" onclick="openAddRelationModal('spouse')">+ Ættingi</button>
          </div>
          <div class="st-m-cards">
            ${renderMobileCard(p, 'Valin', true)}
          </div>
        </div>

        <!-- Foreldrar -->
        <details class="st-m-section" open>
          <summary class="st-m-header">
            <span class="st-m-title"><i data-lucide="users" style="width:14px;height:14px;"></i> Foreldrar</span>
          </summary>
          <div class="st-m-cards">
            ${fam.father ? renderMobileCard(fam.father, 'Faðir') : `<button type="button" class="mobile-tree-add-card" onclick="openAddRelationModal('father')">+ Bæta við föður</button>`}
            ${fam.mother ? renderMobileCard(fam.mother, 'Móðir') : `<button type="button" class="mobile-tree-add-card" onclick="openAddRelationModal('mother')">+ Bæta við móður</button>`}
          </div>
        </details>

        <!-- Makar -->
        <details class="st-m-section" open>
          <summary class="st-m-header">
            <span class="st-m-title"><i data-lucide="heart" style="width:14px;height:14px;"></i> Maki <span class="st-count-pill">${spouses.length}</span></span>
            <button type="button" class="tree-quick-pill" onclick="event.stopPropagation(); openAddRelationModal('spouse')">+ Maki</button>
          </summary>
          <div class="st-m-cards">
            ${spouses.length > 0 ? spouses.map(s => renderMobileCard(s, 'Maki')).join('') : `<button type="button" class="mobile-tree-add-card" onclick="openAddRelationModal('spouse')">💍 + Bæta við maka</button>`}
          </div>
        </details>

        <!-- Börn -->
        <details class="st-m-section" open>
          <summary class="st-m-header">
            <span class="st-m-title"><i data-lucide="baby" style="width:14px;height:14px;"></i> Börn <span class="st-count-pill">${children.length}</span></span>
            <button type="button" class="tree-quick-pill" onclick="event.stopPropagation(); openAddRelationModal('child')">+ Barn</button>
          </summary>
          <div class="st-m-cards">
            ${children.length > 0 ? children.map(c => renderMobileCard(c, 'Barn')).join('') : `<button type="button" class="mobile-tree-add-card" onclick="openAddRelationModal('child')">👶 + Bæta við barni</button>`}
          </div>
        </details>

        <!-- Systkini -->
        <details class="st-m-section" data-secondary-branch="true" ${sibOpenAttr}>
          <summary class="st-m-header">
            <span class="st-m-title"><i data-lucide="user-plus" style="width:14px;height:14px;"></i> Systkini <span class="st-count-pill">${siblings.length}</span></span>
            <button type="button" class="tree-quick-pill" onclick="event.stopPropagation(); openAddRelationModal('sibling')">+ Systkini</button>
          </summary>
          <div class="st-m-cards">
            ${siblings.length > 0 ? siblings.map(s => renderMobileCard(s, 'Systkini')).join('') : `<button type="button" class="mobile-tree-add-card" onclick="openAddRelationModal('sibling')">+ Bæta við systkini</button>`}
          </div>
        </details>

        <!-- Afar & Ömmur -->
        ${grandList.length > 0 ? `
          <details class="st-m-section" data-secondary-branch="true" ${gpOpenAttr}>
            <summary class="st-m-header">
              <span class="st-m-title"><i data-lucide="history" style="width:14px;height:14px;"></i> Afar & Ömmur <span class="st-count-pill">${grandList.length}</span></span>
            </summary>
            <div class="st-m-cards">
              ${grandList.map(g => renderMobileCard(g.p, g.r)).join('')}
            </div>
          </details>
        ` : ''}

        <!-- Langafar & Langömmur -->
        ${ggpCount > 0 ? `
          <details class="st-m-section" data-secondary-branch="true" ${treeViewState.compactBranches ? '' : ''}>
            <summary class="st-m-header">
              <span class="st-m-title"><i data-lucide="landmark" style="width:14px;height:14px;"></i> Langafar & Langömmur <span class="st-count-pill">${ggpCount}/8</span></span>
            </summary>
            <div class="st-m-cards">
              ${ggpList.map(g => renderMobileCard(g.p, g.r)).join('')}
            </div>
          </details>
        ` : ''}
      </div>
    `;

    container.innerHTML = desktopHtml + mobileHtml;
    container.classList.toggle('force-2d-tree', treeViewState.mobile2D);
    bindTreePanAndPinch();
    if (is2DCameraActive()) {
      requestAnimationFrame(() => fitTreeToScreen());
    } else {
      treeViewState.panX = 0;
      treeViewState.panY = 0;
      treeViewState.zoom = 1;
      applyTreeZoomTransform();
    }
    try { if (window.lucide) lucide.createIcons(); } catch(e) {}

  } catch(err) {
    console.error("Tree render error:", err);
    container.innerHTML = `<div style="color:#ff6b6b;padding:2rem;text-align:center;">Villa við að teikna ættartré: ${err.message}</div>`;
  }
}


// ==========================================
// STÆKKUN OG MINNKUN Á PANELUM (PANEL TOGGLE)
// ==========================================

function toggleSidebarCollapse() {
  const sidebar = document.getElementById('app-sidebar');
  const icon = document.getElementById('sidebar-toggle-icon');
  const text = document.getElementById('sidebar-toggle-text');
  
  if (!sidebar) return;
  const isCollapsed = sidebar.classList.toggle('collapsed');
  
  if (text) text.textContent = isCollapsed ? 'Sýna lista' : 'Listi';
  if (icon) {
    icon.setAttribute('data-lucide', isCollapsed ? 'panel-left-open' : 'panel-left-close');
    try { if (window.lucide) lucide.createIcons(); } catch(e){}
  }
}
window.toggleSidebarCollapse = toggleSidebarCollapse;

function toggleMaximizeTree(forceState) {
  const card = document.getElementById('interactive-tree-card');
  const grid = document.getElementById('person-workspace-view');
  const icon = document.getElementById('maximize-tree-icon');
  const text = document.getElementById('maximize-tree-text');
  if (!card) return;

  const next = typeof forceState === 'boolean' ? forceState : !treeViewState.fullView;
  treeViewState.fullView = next;

  if (next && treeViewState.collapsed) {
    treeViewState.collapsed = false;
    card.classList.remove('tree-collapsed');
    const cTxt = document.getElementById('collapse-tree-text');
    const cIcon = document.getElementById('collapse-tree-icon');
    if (cTxt) cTxt.textContent = 'Fela';
    if (cIcon) cIcon.setAttribute('data-lucide', 'chevron-up');
  }

  card.classList.toggle('tree-fullview', next);
  document.body.classList.toggle('tree-fullview-open', next);
  if (grid) grid.classList.toggle('maximize-tree', next);

  if (text) text.textContent = next ? 'Loka' : 'Fullskjár';
  if (icon) {
    icon.setAttribute('data-lucide', next ? 'minimize-2' : 'maximize-2');
    try { if (window.lucide) lucide.createIcons(); } catch(e){}
  }
  if (is2DCameraActive()) {
    requestAnimationFrame(() => fitTreeToScreen());
  }
}
window.toggleMaximizeTree = toggleMaximizeTree;


async function uploadPhoneScreenshot(input) {
  if (!input || !input.files || input.files.length === 0) return;
  const files = Array.from(input.files);
  const currentTree = state.currentTree || 'sigurjon';
  const treeLabel = currentTree === 'loa' ? 'Lóutré' : 'Sigurjónstré';
  
  showToast(`Sendi ${files.length} ábendingu/skjáskot fyrir ${treeLabel}...`);

  for (let i = 0; i < files.length; i++) {
    const formData = new FormData();
    formData.append('screenshot', files[i]);
    formData.append('tree_id', currentTree);

    try {
      const res = await fetch('/api/upload_screenshot', {
        method: 'POST',
        body: formData
      });
      if (!res.ok) throw new Error('Gat ekki sent skjáskot');
    } catch (err) {
      showToast('Villa við að senda: ' + err.message);
      return;
    }
  }
  showToast(`💡 ${files.length} ábending(ar)/skjáskot send(ar) fyrir ${treeLabel}!`);
  input.value = '';
}
window.uploadPhoneScreenshot = uploadPhoneScreenshot;


let _notableArticlesCache = [];
let _notableArticlesGraph = null;
let _notableDistMap = new Map();
const _notableState = {
  treeId: 'sigurjon',
  refId: 'I212097023483',
  typeFilter: 'all', // 'all' | 'pdf' | 'press'
  maxGen: 'all',     // 'all' | '2' | '4' | '6' | '8' | 'direct'
  sortBy: 'dist_asc', // 'dist_asc' | 'dist_desc' | 'oldest' | 'newest' | 'name'
  query: ''
};

function computeTreeDistanceMap(refId, graphPeople, graphRelations) {
  const distMap = new Map();
  if (!refId || !Array.isArray(graphPeople)) return distMap;

  const peopleMap = new Map();
  const parentsMap = new Map();
  const childrenMap = new Map();
  const spousesMap = new Map();
  const adjMap = new Map();

  graphPeople.forEach(p => {
    peopleMap.set(p.id, p);
    parentsMap.set(p.id, new Set());
    childrenMap.set(p.id, new Set());
    spousesMap.set(p.id, new Set());
    adjMap.set(p.id, []);
  });

  (graphRelations || []).forEach(r => {
    const a = r.person_id, b = r.related_id, t = r.relation_type;
    if (!a || !b || a === b || !peopleMap.has(a) || !peopleMap.has(b)) return;
    if (t === 'father' || t === 'mother') {
      parentsMap.get(a).add(b);
      childrenMap.get(b).add(a);
    } else if (t === 'child') {
      childrenMap.get(a).add(b);
      parentsMap.get(b).add(a);
    } else if (t === 'spouse') {
      spousesMap.get(a).add(b);
      spousesMap.get(b).add(a);
    }
    adjMap.get(a).push(b);
    adjMap.get(b).push(a);
  });

  if (!peopleMap.has(refId)) return distMap;

  const isFem = (pid) => String(peopleMap.get(pid)?.sex || '').toUpperCase() === 'F';
  const ancLabel = (g, pid) => {
    const f = isFem(pid);
    if (g === 1) return f ? 'Móðir (1. liður)' : 'Faðir (1. liður)';
    if (g === 2) return f ? 'Amma (2. liður)' : 'Afi (2. liður)';
    if (g === 3) return f ? 'Langamma (3. liður)' : 'Langafi (3. liður)';
    if (g === 4) return f ? 'Langalangamma (4. liður)' : 'Langalangafi (4. liður)';
    return `${g}. liður (bein framætt)`;
  };
  const descLabel = (g, pid) => {
    const f = isFem(pid);
    if (g === 1) return f ? 'Dóttir (1. liður)' : 'Sonur (1. liður)';
    if (g === 2) return 'Barnabarn (2. liður)';
    if (g === 3) return 'Langafabarn (3. liður)';
    return `Afkomandi (${g}. liður)`;
  };

  // 0) Self
  distMap.set(refId, { dist: 0, tie: 0, isDirect: true, isDirectAnc: true, label: 'Sjálf/ur (0. liður)', tone: 'self' });

  // 1) Direct ancestors via BFS upward
  const ancDepth = new Map([[refId, 0]]);
  const qAnc = [refId];
  while (qAnc.length) {
    const cur = qAnc.shift();
    const d = ancDepth.get(cur);
    if (d >= 16) continue;
    for (const par of (parentsMap.get(cur) || [])) {
      if (!ancDepth.has(par)) {
        ancDepth.set(par, d + 1);
        distMap.set(par, { dist: d + 1, tie: 0, isDirect: true, isDirectAnc: true, label: ancLabel(d + 1, par), tone: 'direct' });
        qAnc.push(par);
      }
    }
  }

  // 2) Direct descendants via BFS downward
  const descDepth = new Map([[refId, 0]]);
  const qDesc = [refId];
  while (qDesc.length) {
    const cur = qDesc.shift();
    const d = descDepth.get(cur);
    if (d >= 10) continue;
    for (const ch of (childrenMap.get(cur) || [])) {
      if (!descDepth.has(ch)) {
        descDepth.set(ch, d + 1);
        if (!distMap.has(ch) || d + 1 < distMap.get(ch).dist) {
          distMap.set(ch, { dist: d + 1, tie: 0.1, isDirect: true, isDirectAnc: false, label: descLabel(d + 1, ch), tone: 'direct' });
        }
        qDesc.push(ch);
      }
    }
  }

  // 3) Direct spouse of refId
  for (const sp of (spousesMap.get(refId) || [])) {
    if (!distMap.has(sp)) {
      distMap.set(sp, { dist: 1, tie: 0.2, isDirect: false, isDirectAnc: false, label: '💍 Maki (1. liður)', tone: 'spouse' });
    }
  }

  // 4) Blood collaterals: descend from every ancestor of refId
  const collateralBest = new Map();
  for (const [ancId, dRef] of ancDepth.entries()) {
    if (dRef === 0) continue;
    const seenDown = new Map([[ancId, 0]]);
    const qD = [ancId];
    while (qD.length) {
      const cur = qD.shift();
      const dSub = seenDown.get(cur);
      if (dSub >= 8) continue;
      for (const ch of (childrenMap.get(cur) || [])) {
        if (!seenDown.has(ch)) {
          const nd = dSub + 1;
          seenDown.set(ch, nd);
          const genDist = Math.max(dRef, nd);
          const score = genDist * 100 + (dRef + nd);
          const prev = collateralBest.get(ch);
          if (!prev || score < prev.score) {
            collateralBest.set(ch, { dRef, dSub: nd, genDist, score });
          }
          qD.push(ch);
        }
      }
    }
  }

  for (const [pid, info] of collateralBest.entries()) {
    if (distMap.has(pid) && distMap.get(pid).dist <= info.genDist) continue;
    const { dRef, dSub, genDist } = info;
    let lbl = `${genDist}. liður (${dRef}↔${dSub})`;
    if (dRef === 1 && dSub === 1) lbl = 'Systkini (1. liður)';
    else if (dRef === 2 && dSub === 1) lbl = isFem(pid) ? 'Frænka / systir foreldris (2. liður)' : 'Frændi / bróðir foreldris (2. liður)';
    else if (dRef === 1 && dSub === 2) lbl = 'Systkinabarn / frændbarn (2. liður)';
    else if (dRef === 2 && dSub === 2) lbl = 'Systkinabarn (2. liður)';
    else if (dRef === 3 && dSub === 3) lbl = 'Þremenningur (3. liður)';
    else if (dRef === 4 && dSub === 4) lbl = 'Fjórmenningur (4. liður)';
    else if (dRef === 3 && dSub === 1) lbl = isFem(pid) ? 'Systir afa/ömmu (3. liður)' : 'Bróðir afa/ömmu (3. liður)';
    else if (dRef === 4 && dSub === 1) lbl = isFem(pid) ? 'Systir langafa/langömmu (4. liður)' : 'Bróðir langafa/langömmu (4. liður)';
    distMap.set(pid, { dist: genDist, tie: 0.3 + (dRef + dSub) * 0.01, isDirect: false, isDirectAnc: false, label: lbl, tone: 'blood' });
  }

  // 5) Married-in spouses of blood relatives (placed right beside their partner at dist + 0.5)
  const snapshotEntries = Array.from(distMap.entries());
  for (const [pid, info] of snapshotEntries) {
    for (const sp of (spousesMap.get(pid) || [])) {
      if (!distMap.has(sp)) {
        const dSp = info.dist;
        distMap.set(sp, {
          dist: dSp,
          tie: 0.65,
          isDirect: false,
          isDirectAnc: false,
          label: `💍 Maki ættingja (${dSp}. liður)`,
          tone: 'spouse'
        });
      }
    }
  }

  // 6) Fallback undirected shortest path for any remaining connected people
  const bfsDist = new Map([[refId, 0]]);
  const qAll = [refId];
  while (qAll.length) {
    const cur = qAll.shift();
    const d = bfsDist.get(cur);
    if (d >= 18) continue;
    for (const nb of (adjMap.get(cur) || [])) {
      if (!bfsDist.has(nb)) {
        bfsDist.set(nb, d + 1);
        if (!distMap.has(nb)) {
          distMap.set(nb, { dist: d + 1, tie: 0.9, isDirect: false, isDirectAnc: false, label: `Tengsl (${d + 1} skref)`, tone: 'other' });
        }
        qAll.push(nb);
      }
    }
  }

  return distMap;
}

function renderNotableArticlesControls() {
  const ctrlEl = document.getElementById('notable-articles-controls');
  if (!ctrlEl) return;

  const all = _notableArticlesCache || [];
  const pdfCount = all.filter(a => a.is_pdf || String(a.title || '').startsWith('📄 Skjöl Tóta') || String(a.link || '').includes('drive.google.com')).length;
  const pressCount = all.length - pdfCount;
  const rootId = _notableState.treeId === 'loa' ? 'I272771958737' : 'I212097023483';
  const rootShort = _notableState.treeId === 'loa' ? 'Lóa' : 'Sigurjón';
  const curSelId = state.selectedPersonId || '';
  const curSelP = (state.people || []).find(p => p.id === curSelId);

  // Build dropdown of people in active tree (root first, then selected person, then people sorted by dist/name)
  const gPeople = (_notableArticlesGraph && _notableArticlesGraph.people) ? _notableArticlesGraph.people : (state.people || []);
  const sortedOpts = gPeople.slice().sort((a, b) => {
    if (a.id === rootId) return -1;
    if (b.id === rootId) return 1;
    const da = _notableDistMap.get(a.id)?.dist ?? 99;
    const db = _notableDistMap.get(b.id)?.dist ?? 99;
    if (da !== db) return da - db;
    return (a.name || '').localeCompare(b.name || '', 'is');
  });

  const optHtml = sortedOpts.map(p => {
    const yr = p.birth_year ? ` (${p.birth_year})` : '';
    const star = p.id === rootId ? '⭐ ' : '';
    return `<option value="${escapeHtmlSafe(p.id)}"${p.id === _notableState.refId ? ' selected' : ''}>${star}${escapeHtmlSafe(p.name || '')}${escapeHtmlSafe(yr)}</option>`;
  }).join('');

  ctrlEl.innerHTML = `
    <div class="greinar-ctrl-row">
      <div class="greinar-search-wrap">
        <input type="search" id="greinar-search-input" class="greinar-input" placeholder="🔍 Leita að nafni, stað eða efni…" value="${escapeHtmlSafe(_notableState.query)}" oninput="setNotableArticlesQuery(this.value)">
      </div>
      <div class="greinar-ref-wrap">
        <label for="greinar-ref-select" class="greinar-lbl">🎯 Miðað við:</label>
        <select id="greinar-ref-select" class="greinar-select" onchange="setNotableArticlesRef(this.value)">${optHtml}</select>
        ${_notableState.refId !== rootId ? `<button type="button" class="greinar-mini-btn" onclick="setNotableArticlesRef('${rootId}')" title="Miða við ${rootShort}">⭐ ${rootShort}</button>` : ''}
        ${curSelP && curSelId !== _notableState.refId ? `<button type="button" class="greinar-mini-btn" onclick="setNotableArticlesRef('${escapeHtmlSafe(curSelId)}')" title="Miða við opna spjaldið">👤 ${escapeHtmlSafe((curSelP.name || '').split(' ')[0])}</button>` : ''}
      </div>
    </div>
    <div class="greinar-ctrl-row">
      <div class="greinar-pill-group">
        <span class="greinar-lbl">📏 Ættliðir:</span>
        ${[
          ['all', 'Allt'],
          ['2', '≤ 2'],
          ['4', '≤ 4'],
          ['6', '≤ 6'],
          ['8', '≤ 8'],
          ['direct', '🏛️ Bein framætt']
        ].map(([val, lbl]) => `<button type="button" class="qs-tree-pill ${_notableState.maxGen === val ? 'active' : ''}" onclick="setNotableArticlesMaxGen('${val}')">${lbl}</button>`).join('')}
      </div>
      ${pdfCount > 0 ? `
        <div class="greinar-pill-group">
          <button type="button" class="qs-tree-pill ${_notableState.typeFilter === 'all' ? 'active' : ''}" onclick="setNotableArticlesFilter('all')">Allt (${all.length})</button>
          <button type="button" class="qs-tree-pill ${_notableState.typeFilter === 'pdf' ? 'active' : ''}" onclick="setNotableArticlesFilter('pdf')">📄 PDF (${pdfCount})</button>
          <button type="button" class="qs-tree-pill ${_notableState.typeFilter === 'press' ? 'active' : ''}" onclick="setNotableArticlesFilter('press')">📰 Blöð (${pressCount})</button>
        </div>
      ` : ''}
      <div class="greinar-sort-wrap">
        <label for="greinar-sort-select" class="greinar-lbl">⇅</label>
        <select id="greinar-sort-select" class="greinar-select" style="min-width:140px;" onchange="setNotableArticlesSort(this.value)">
          <option value="dist_asc"${_notableState.sortBy === 'dist_asc' ? ' selected' : ''}>Næst (fæstir liðir)</option>
          <option value="dist_desc"${_notableState.sortBy === 'dist_desc' ? ' selected' : ''}>Fjærst fyrst</option>
          <option value="oldest"${_notableState.sortBy === 'oldest' ? ' selected' : ''}>Elst fyrst (ár)</option>
          <option value="newest"${_notableState.sortBy === 'newest' ? ' selected' : ''}>Nýjast fyrst (ár)</option>
          <option value="name"${_notableState.sortBy === 'name' ? ' selected' : ''}>Stafrófsröð</option>
        </select>
      </div>
    </div>
  `;
}

function renderNotableArticlesListOnly() {
  const listEl = document.getElementById('notable-articles-list');
  if (!listEl) return;
  const all = _notableArticlesCache || [];
  const foldQ = typeof normalizeSearchFold === 'function'
    ? normalizeSearchFold(_notableState.query || '')
    : String(_notableState.query || '').toLowerCase().trim();

  const enriched = all.map(a => {
    const dInfo = _notableDistMap.get(a.person_id) || { dist: 99, tie: 1, isDirect: false, isDirectAnc: false, label: 'Ótengt', tone: 'other' };
    const isPdf = Boolean(a.is_pdf || String(a.title || '').startsWith('📄 Skjöl Tóta') || String(a.link || '').includes('drive.google.com'));
    return { ...a, _d: dInfo, _isPdf: isPdf };
  });

  const filtered = enriched.filter(a => {
    if (_notableState.typeFilter === 'pdf' && !a._isPdf) return false;
    if (_notableState.typeFilter === 'press' && a._isPdf) return false;
    if (_notableState.maxGen === 'direct') {
      if (!a._d.isDirectAnc) return false;
    } else if (_notableState.maxGen !== 'all') {
      const cap = Number(_notableState.maxGen);
      if (a._d.dist > cap) return false;
    }
    if (foldQ) {
      const hay = typeof normalizeSearchFold === 'function'
        ? normalizeSearchFold(`${a.name || ''} ${a.title || ''} ${a.snippet || ''} ${a._d.label || ''}`)
        : `${a.name || ''} ${a.title || ''} ${a.snippet || ''}`.toLowerCase();
      if (!hay.includes(foldQ)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (_notableState.sortBy === 'dist_asc') {
      if (a._d.dist !== b._d.dist) return a._d.dist - b._d.dist;
      if (a._d.tie !== b._d.tie) return a._d.tie - b._d.tie;
      if (a._isPdf !== b._isPdf) return b._isPdf ? 1 : -1;
      return (Number(b.birth_year) || 0) - (Number(a.birth_year) || 0);
    }
    if (_notableState.sortBy === 'dist_desc') {
      if (a._d.dist !== b._d.dist) return b._d.dist - a._d.dist;
      return (Number(a.birth_year) || 9999) - (Number(b.birth_year) || 9999);
    }
    if (_notableState.sortBy === 'oldest') {
      return (Number(a.birth_year) || 9999) - (Number(b.birth_year) || 9999);
    }
    if (_notableState.sortBy === 'newest') {
      return (Number(b.birth_year) || 0) - (Number(a.birth_year) || 0);
    }
    return (a.name || '').localeCompare(b.name || '', 'is');
  });

  const refP = ((_notableArticlesGraph && _notableArticlesGraph.people) || state.people || []).find(p => p.id === _notableState.refId);
  const statusLine = `<div class="greinar-status-line">Sýni <strong>${filtered.length}</strong> af ${all.length} greinum — raðað miðað við <strong>${escapeHtmlSafe(refP ? refP.name : '')}</strong></div>`;

  const cardsHtml = filtered.map(a => {
    const datesStr = `(f. ${a.birth_year || '?'}${a.death_year ? ` – d. ${a.death_year}` : ''})`;
    const isDrive = String(a.link || '').includes('drive.google.com');
    const isTimarit = String(a.link || '').includes('timarit.is');
    const linkLabel = isDrive ? '📄 Opna upprunalegt PDF' : (isTimarit ? 'Opna á Tímarit.is' : 'Opna heimild');
    const borderTint = a._isPdf ? 'rgba(212, 175, 55, 0.35)' : 'var(--border-color)';
    const bgTint = a._isPdf ? 'rgba(212, 175, 55, 0.05)' : 'rgba(255,255,255,0.03)';
    const dCls = a._d.dist <= 2 ? 'greinar-dist-close' : (a._d.dist <= 4 ? 'greinar-dist-mid' : (a._d.dist <= 8 ? 'greinar-dist-far' : 'greinar-dist-deep'));
    return `
      <div class="greinar-card" style="background: ${bgTint}; border: 1px solid ${borderTint}; border-radius: 8px; padding: 0.9rem 1rem; transition: border-color 0.2s;" onmouseover="this.style.borderColor='var(--accent-gold)'" onmouseout="this.style.borderColor='${borderTint}'">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.4rem;">
          <div>
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.4rem;">
              <span style="font-weight: 700; font-size: 0.98rem; color: #fff; cursor: pointer;" onclick="closeNotableArticlesModal(); selectPerson('${escapeHtmlSafe(a.person_id)}')" title="Opna spjald einstaklings">
                👤 ${escapeHtmlSafe(a.name)} <span style="font-size: 0.78rem; color: var(--text-muted); font-weight: normal;">${escapeHtmlSafe(datesStr)}</span>
              </span>
              <span class="greinar-dist-pill ${dCls}">📍 ${escapeHtmlSafe(a._d.label)}</span>
            </div>
            <div style="font-weight: 600; font-size: 0.87rem; color: var(--accent-gold); margin-top: 0.25rem;">
              ${a._isPdf ? '' : '📖 '}${escapeHtmlSafe(a.title)}
            </div>
          </div>
          ${a.link ? `<a href="${escapeHtmlSafe(a.link)}" target="_blank" rel="noopener" class="btn btn-secondary" style="font-size: 0.72rem; padding: 0.22rem 0.55rem; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;">${linkLabel} <i data-lucide="external-link" style="width: 12px; height: 12px;"></i></a>` : ''}
        </div>
        <div style="font-size: 0.84rem; color: var(--text-secondary); line-height: 1.5; margin-top: 0.35rem; background: rgba(0,0,0,0.2); padding: 0.6rem; border-radius: 6px;">
          „${escapeHtmlSafe(a.snippet || '')}“
        </div>
      </div>
    `;
  }).join('');

  listEl.innerHTML = statusLine + (cardsHtml || '<div style="text-align:center; padding:1.5rem; color:var(--text-muted);">Engar greinar passa við síuna. Prófaðu að auka hámarksfjölda ættliða eða hreinsa leit.</div>');
  try { if (window.lucide) lucide.createIcons(); } catch (e) {}
}

window.setNotableArticlesFilter = function(f) {
  _notableState.typeFilter = f || 'all';
  renderNotableArticlesControls();
  renderNotableArticlesListOnly();
};

window.setNotableArticlesMaxGen = function(mg) {
  _notableState.maxGen = mg || 'all';
  renderNotableArticlesControls();
  renderNotableArticlesListOnly();
};

window.setNotableArticlesSort = function(s) {
  _notableState.sortBy = s || 'dist_asc';
  renderNotableArticlesListOnly();
};

window.setNotableArticlesQuery = function(q) {
  _notableState.query = q || '';
  renderNotableArticlesListOnly();
};

window.setNotableArticlesRef = function(refId) {
  _notableState.refId = refId;
  if (_notableArticlesGraph) {
    _notableDistMap = computeTreeDistanceMap(refId, _notableArticlesGraph.people, _notableArticlesGraph.relations);
  }
  renderNotableArticlesControls();
  renderNotableArticlesListOnly();
};

window.openNotableArticlesModal = async function() {
  const modal = document.getElementById('modal-notable-articles');
  const listEl = document.getElementById('notable-articles-list');
  const ctrlEl = document.getElementById('notable-articles-controls');
  if (!modal || !listEl) return;
  
  const currentTree = getActiveTreeId();
  const activeTreeName = (currentTree === 'loa' ? 'Lóutré' : 'Sigurjónstré');
  const defaultRootId = currentTree === 'loa' ? 'I272771958737' : 'I212097023483';
  modal.style.display = 'flex';
  if (ctrlEl) ctrlEl.innerHTML = '';
  listEl.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 2rem;">Sæki greinar og reikna ættliði fyrir ${activeTreeName}...</div>`;
  
  try {
    const [artRes, graphRes] = await Promise.all([
      fetch(`/api/notable_articles?tree_id=${currentTree}`),
      fetch(`/api/tree_graph?tree_id=${currentTree}`)
    ]);
    const data = await artRes.json();
    const graph = await graphRes.json();
    const articles = data.articles || [];
    
    if (articles.length === 0) {
      listEl.innerHTML = `<div style="text-align:center; padding: 2rem; color: var(--text-muted);">Engar sögulegar greinar skráðar í ${activeTreeName} ennþá.</div>`;
      return;
    }

    _notableArticlesCache = articles;
    _notableArticlesGraph = graph;
    _notableState.treeId = currentTree;
    _notableState.refId = defaultRootId;
    _notableState.typeFilter = 'all';
    _notableState.maxGen = 'all';
    _notableState.sortBy = 'dist_asc';
    _notableState.query = '';
    _notableDistMap = computeTreeDistanceMap(defaultRootId, graph.people || [], graph.relations || []);

    renderNotableArticlesControls();
    renderNotableArticlesListOnly();
  } catch(err) {
    listEl.innerHTML = `<div style="color:#e53e3e; padding:1rem; text-align:center;">Villa við að sækja greinar: ${err.message}</div>`;
  }
};

window.closeNotableArticlesModal = function() {
  const modal = document.getElementById('modal-notable-articles');
  if (modal) modal.style.display = 'none';
};


function computePedigreeCollapse(graphPeople, graphRelations, treeId) {
  const peopleMap = new Map();
  (graphPeople || []).forEach(p => peopleMap.set(p.id, p));

  // Resolve tree root person
  let rootId = treeId === 'loa' ? 'I272771958737' : 'I212097023483';
  if (!peopleMap.has(rootId)) {
    const target = treeId === 'loa' ? 'ólafía rósbjörg' : 'sigurjón axel';
    const found = (graphPeople || []).find(p => (p.name || '').toLowerCase().includes(target));
    if (found) rootId = found.id;
    else if (graphPeople && graphPeople.length) rootId = graphPeople[0].id;
    else return { uniqueAncestors: 0, totalSlots: 0, repeatedCount: 0, repeatedAncestors: [], couples: [] };
  }

  const parentsMap = new Map(); // id -> { father: id|null, mother: id|null }
  (graphRelations || []).forEach(r => {
    if (r.relation_type !== 'father' && r.relation_type !== 'mother') return;
    if (r.person_id === r.related_id) return;
    if (!peopleMap.has(r.person_id) || !peopleMap.has(r.related_id)) return;
    if (!parentsMap.has(r.person_id)) parentsMap.set(r.person_id, { father: null, mother: null });
    const entry = parentsMap.get(r.person_id);
    if (r.relation_type === 'father' && !entry.father) entry.father = r.related_id;
    if (r.relation_type === 'mother' && !entry.mother) entry.mother = r.related_id;
  });

  // Enumerate all ancestor paths from root up to maxGen (storing depths per ancestor)
  const MAX_GEN = 12;
  const gensByAnc = new Map(); // id -> number[]
  const inPath = new Set([rootId]);
  function dfs(curId, depth) {
    if (depth > 0) {
      if (!gensByAnc.has(curId)) gensByAnc.set(curId, []);
      gensByAnc.get(curId).push(depth);
    }
    if (depth >= MAX_GEN) return;
    const par = parentsMap.get(curId);
    if (!par) return;
    for (const pid of [par.father, par.mother]) {
      if (pid && !inPath.has(pid)) {
        inPath.add(pid);
        dfs(pid, depth + 1);
        inPath.delete(pid);
      }
    }
  }
  dfs(rootId, 0);

  let totalSlots = 0;
  gensByAnc.forEach(arr => { totalSlots += arr.length; });

  // Helper: BFS upward from startId returning Map<ancId, { dist, path }>
  function bfsAnc(startId, maxDepth = 10) {
    const visited = new Map([[startId, { dist: 0, path: [startId] }]]);
    const queue = [startId];
    while (queue.length) {
      const cur = queue.shift();
      const info = visited.get(cur);
      if (info.dist >= maxDepth) continue;
      const par = parentsMap.get(cur);
      if (!par) continue;
      for (const pid of [par.father, par.mother]) {
        if (pid && !visited.has(pid)) {
          visited.set(pid, { dist: info.dist + 1, path: info.path.concat(pid) });
          queue.push(pid);
        }
      }
    }
    return visited;
  }

  // Find consanguineous couples among ancestors (including root's own parents)
  const coupleSeen = new Set();
  const couples = [];
  const checkChildren = [rootId, ...Array.from(gensByAnc.keys())];
  for (const childId of checkChildren) {
    const par = parentsMap.get(childId);
    if (!par || !par.father || !par.mother) continue;
    const pairKey = `${par.father}|${par.mother}`;
    if (coupleSeen.has(pairKey)) continue;
    coupleSeen.add(pairKey);

    const ancF = bfsAnc(par.father, 10);
    const ancM = bfsAnc(par.mother, 10);
    const candidates = [];
    for (const [aid, infoF] of ancF.entries()) {
      const infoM = ancM.get(aid);
      if (!infoM) continue;
      candidates.push({
        ancId: aid,
        dA: infoF.dist,
        dB: infoM.dist,
        total: infoF.dist + infoM.dist,
        pathA: infoF.path,
        pathB: infoM.path
      });
    }
    if (!candidates.length) continue;

    // Keep minimal LCAs only
    const minimal = candidates.filter(c => !candidates.some(o => {
      if (o.ancId === c.ancId) return false;
      const oPar = parentsMap.get(o.ancId);
      if (oPar && (oPar.father === c.ancId || oPar.mother === c.ancId)) return true;
      return c.pathA.includes(o.ancId) && c.pathB.includes(o.ancId);
    }));
    minimal.sort((a, b) => (a.total - b.total) || (Math.max(a.dA, a.dB) - Math.max(b.dA, b.dB)));
    if (!minimal.length) continue;

    const primary = minimal[0];
    const father = peopleMap.get(par.father);
    const mother = peopleMap.get(par.mother);
    const child = peopleMap.get(childId);
    const childGen = childId === rootId ? 0 : Math.min(...(gensByAnc.get(childId) || [0]));
    const label = typeof describeIcelandicBloodKinship === 'function'
      ? describeIcelandicBloodKinship(primary.dA, primary.dB, father, mother, minimal.length)
      : `${primary.dA} ↔ ${primary.dB} liðir`;

    couples.push({
      father,
      mother,
      child,
      childGen,
      dA: primary.dA,
      dB: primary.dB,
      total: primary.total,
      label,
      lcas: minimal.slice(0, 3).map(m => ({ anc: peopleMap.get(m.ancId), dA: m.dA, dB: m.dB })).filter(x => x.anc)
    });
  }

  couples.sort((a, b) => (a.total - b.total) || (a.childGen - b.childGen));

  // Top repeated ancestors (appearing > 1 time)
  const repeatedAncestors = [];
  for (const [aid, gens] of gensByAnc.entries()) {
    if (gens.length < 2) continue;
    const p = peopleMap.get(aid);
    if (!p) continue;
    const sortedGens = gens.slice().sort((a, b) => a - b);
    repeatedAncestors.push({
      person: p,
      count: gens.length,
      gens: sortedGens,
      minGen: sortedGens[0]
    });
  }
  repeatedAncestors.sort((a, b) => (b.count - a.count) || (a.minGen - b.minGen) || (a.person.name || '').localeCompare(b.person.name || '', 'is'));

  return {
    uniqueAncestors: gensByAnc.size,
    totalSlots,
    repeatedCount: repeatedAncestors.length,
    repeatedAncestors,
    couples
  };
}

function renderPedigreeCollapseHtml(pc) {
  if (!pc || (pc.couples.length === 0 && pc.repeatedAncestors.length === 0)) {
    return `
      <div class="pedigree-collapse-section">
        <h4 class="pc-section-title">🧬 Ættfléttur &amp; Margfaldir forfeður</h4>
        <div style="font-size:0.82rem; color:var(--text-muted);">Engir tvöfaldir forfeður fundust í þessu tré ennþá.</div>
      </div>
    `;
  }
  const fmtYr = (p) => {
    const by = p?.birth_year || '';
    const dy = p?.death_year || '';
    if (!by && !dy) return '';
    return ` (${by || '?'}${dy ? '–' + dy : ''})`;
  };
  const pLink = (p) => {
    if (!p) return '';
    const safeId = escapeHtmlSafe(p.id);
    const safeNm = escapeHtmlSafe(p.name || '');
    return `<button type="button" class="pc-link" onclick="closeTreeStatsModal(); selectPerson('${safeId}')">${safeNm}</button><span class="pc-yr">${escapeHtmlSafe(fmtYr(p))}</span>`;
  };

  const couplesHtml = pc.couples.length
    ? pc.couples.map(c => {
        const badgeCls = c.total <= 3 ? 'pc-badge-hot' : (c.total <= 5 ? 'pc-badge-warm' : 'pc-badge-cool');
        const lcaStr = c.lcas.map(l => pLink(l.anc)).join(' &amp; ');
        const genTxt = c.childGen === 0 ? 'Foreldrar rótar' : `${c.childGen + 1}. kynslóð • foreldrar `;
        return `
          <div class="pc-couple-card">
            <div class="pc-couple-head">
              <span class="pc-badge ${badgeCls}">${escapeHtmlSafe(c.label)}</span>
              <div style="display:inline-flex; gap:0.3rem;">
                <button type="button" class="pc-trace-btn" onclick="closeTreeStatsModal(); openPedigree2DModal({ mode: 'diamond', idA: '${escapeHtmlSafe(c.father.id)}', idB: '${escapeHtmlSafe(c.mother.id)}', childId: '${escapeHtmlSafe(c.child ? c.child.id : '')}' })" title="Sjá 2D demantamynd">🕸️ 2D</button>
                <button type="button" class="pc-trace-btn" onclick="closeTreeStatsModal(); openRelationshipCalcModal('${escapeHtmlSafe(c.father.id)}', '${escapeHtmlSafe(c.mother.id)}')" title="Opna í skyldleikareikni">🧬 Rekja</button>
              </div>
            </div>
            <div class="pc-couple-names">${pLink(c.father)} <span style="color:var(--text-muted);">&amp;</span> ${pLink(c.mother)}</div>
            <div class="pc-couple-meta">${genTxt}${c.childGen === 0 ? '' : pLink(c.child)}</div>
            <div class="pc-couple-lca">Sameiginleg(ur) forfaðir (${c.dA} ↔ ${c.dB}): ${lcaStr}</div>
          </div>
        `;
      }).join('')
    : '<div style="font-size:0.82rem; color:var(--text-muted);">Engin skyld pör fundust í framætt.</div>';

  const topRepeated = pc.repeatedAncestors.slice(0, 14);
  const repeatedHtml = topRepeated.length
    ? topRepeated.map(r => {
        const genList = r.gens.map(g => `${g}.`).join(', ') + ' liður';
        const cntCls = r.count >= 4 ? 'pc-cnt-4' : (r.count === 3 ? 'pc-cnt-3' : 'pc-cnt-2');
        return `
          <div class="pc-rep-row">
            <div class="pc-rep-left">
              <span class="pc-cnt ${cntCls}">${r.count}×</span>
              <div>
                <div class="pc-rep-name">${pLink(r.person)}</div>
                <div class="pc-rep-gens">${escapeHtmlSafe(genList)}</div>
              </div>
            </div>
          </div>
        `;
      }).join('')
    : '<div style="font-size:0.82rem; color:var(--text-muted);">Engir margfaldir forfeður fundust.</div>';

  return `
    <div class="pedigree-collapse-section">
      <div class="pc-header-row">
        <h4 class="pc-section-title">🧬 Ættfléttur &amp; Margfaldir forfeður</h4>
        <div class="pc-summary-pills">
          <button type="button" class="pc-trace-btn" onclick="closeTreeStatsModal(); openPedigree2DModal({ mode: 'diamond' })">🕸️ Opna 2D kort</button>
          <button type="button" class="pc-trace-btn" onclick="closeTreeStatsModal(); openDnaGeneticsModal()">🧬 Erfðafræði &amp; cM</button>
          <span class="pc-pill">💍 ${pc.couples.length} skyld pör</span>
          <span class="pc-pill">🔁 ${pc.repeatedCount} margfaldir forfeður</span>
          <span class="pc-pill">🏛️ ${pc.uniqueAncestors} einstakir / ${pc.totalSlots} sæti</span>
        </div>
      </div>
      <div class="stats-grid-2col" style="display: grid; grid-template-columns: 1.25fr 0.95fr; gap: 1rem;">
        <div class="pc-col">
          <div class="pc-col-label">💍 Skyld pör í framætt (smelltu til að skoða eða rekja)</div>
          <div class="pc-list">${couplesHtml}</div>
        </div>
        <div class="pc-col">
          <div class="pc-col-label">🔁 Oftast endurteknir forfeður (topp ${topRepeated.length} af ${pc.repeatedCount})</div>
          <div class="pc-list">${repeatedHtml}</div>
        </div>
      </div>
    </div>
  `;
}

async function computeCrossTreeHighlights() {
  if (typeof loadRelCalcGraph !== 'function' || typeof collectAncestorPaths !== 'function') return null;
  const g = await loadRelCalcGraph('all');
  const { peopleMap, parentsMap, adjMap } = g;
  const SIG_ID = resolveRelCalcId('I212097023483');
  const LOA_ID = resolveRelCalcId('I272771958737');
  const sigP = peopleMap.get(SIG_ID);
  const loaP = peopleMap.get(LOA_ID);
  if (!sigP || !loaP) return null;

  // Build quick helper for minimal LCA between a fixed root's ancestor map and a candidate person
  const ancSig = collectAncestorPaths(SIG_ID, parentsMap);
  const ancLoa = collectAncestorPaths(LOA_ID, parentsMap);

  function findBestBloodKinship(rootAncMap, rootPerson, candId, maxTotal = 14) {
    if (candId === rootPerson.id) return null;
    const candAnc = collectAncestorPaths(candId, parentsMap);
    const cands = [];
    for (const [aid, infoR] of rootAncMap.entries()) {
      const infoC = candAnc.get(aid);
      if (!infoC) continue;
      const dR = infoR.dist;
      const dC = infoC.dist;
      if (dR + dC > maxTotal || dR === 0 || dC === 0) continue;
      cands.push({ aid, dR, dC, total: dR + dC, pR: infoR.path, pC: infoC.path });
    }
    if (!cands.length) return null;
    const minimal = cands.filter(c => !cands.some(o => {
      if (o.aid === c.aid) return false;
      const oPars = parentsMap.get(o.aid);
      if (oPars && oPars.has(c.aid)) return true;
      return c.pR.includes(o.aid) && c.pC.includes(o.aid);
    }));
    minimal.sort((a, b) => (a.total - b.total) || (Math.max(a.dR, a.dC) - Math.max(b.dR, b.dC)));
    const primary = minimal[0];
    const candP = peopleMap.get(candId);
    const label = typeof describeIcelandicBloodKinship === 'function'
      ? describeIcelandicBloodKinship(primary.dR, primary.dC, rootPerson, candP, minimal.length)
      : `${primary.dR} ↔ ${primary.dC} liðir`;
    return {
      person: candP,
      dR: primary.dR,
      dC: primary.dC,
      total: primary.total,
      label,
      lcas: minimal.slice(0, 2).map(m => peopleMap.get(m.aid)).filter(Boolean)
    };
  }

  // Compute blood relatives of Sigurjón (within sigurjon) and Lóa (within loa) to identify married-in spouses
  function getTreeBloodSet(rootId, treeTag) {
    // All descendants of ancestors of rootId
    const anc = rootId === SIG_ID ? ancSig : ancLoa;
    const blood = new Set(anc.keys());
    const q = Array.from(anc.keys());
    while (q.length) {
      const u = q.shift();
      for (const e of (adjMap.get(u) || [])) {
        if (e.type === 'child' && !blood.has(e.to)) {
          const tp = peopleMap.get(e.to);
          if (tp && tp.trees && tp.trees.has(treeTag)) {
            blood.add(e.to);
            q.push(e.to);
          }
        }
      }
    }
    return blood;
  }

  const sigBlood = getTreeBloodSet(SIG_ID, 'sigurjon');
  const loaBlood = getTreeBloodSet(LOA_ID, 'loa');

  function findSpouseLinks(spouseTreeTag, spouseTreeBlood, otherRootId, otherRootAnc, otherRootPerson) {
    const out = [];
    for (const [pid, p] of peopleMap.entries()) {
      if (pid === SIG_ID || pid === LOA_ID) continue;
      if (!p.trees || !p.trees.has(spouseTreeTag)) continue;
      if (spouseTreeBlood.has(pid)) continue;
      // Must be married to / co-parent with a blood relative in spouseTreeTag, and born >= 1900 (modern/recent)
      const by = parseInt(p.birth_year);
      if (isNaN(by) || by < 1900) continue;
      const partnerIds = new Set();
      for (const e of (adjMap.get(pid) || [])) {
        if (e.type === 'spouse' && spouseTreeBlood.has(e.to)) partnerIds.add(e.to);
        if (e.type === 'child' && spouseTreeBlood.has(e.to)) {
          for (const parId of (parentsMap.get(e.to) || [])) {
            if (parId !== pid && spouseTreeBlood.has(parId)) partnerIds.add(parId);
          }
        }
      }
      if (!partnerIds.size) continue;
      const kin = findBestBloodKinship(otherRootAnc, otherRootPerson, pid, 13);
      if (!kin) continue;
      const partners = Array.from(partnerIds).map(x => peopleMap.get(x)).filter(Boolean);
      out.push({ ...kin, partners, rootId: otherRootId });
    }
    out.sort((a, b) => (a.total - b.total) || (Math.max(a.dR, a.dC) - Math.max(b.dR, b.dC)) || (a.person.name || '').localeCompare(b.person.name || '', 'is'));
    return out;
  }

  const sigLoaKin = findBestBloodKinship(ancSig, sigP, LOA_ID, 18);
  const loaSpousesVsSig = findSpouseLinks('loa', loaBlood, SIG_ID, ancSig, sigP);
  const sigSpousesVsLoa = findSpouseLinks('sigurjon', sigBlood, LOA_ID, ancLoa, loaP);

  return { sigP, loaP, sigLoaKin, loaSpousesVsSig, sigSpousesVsLoa };
}

function renderCrossTreeHighlightsHtml(ct) {
  if (!ct) return '';
  const fmtYr = (p) => {
    const by = p?.birth_year || '';
    const dy = p?.death_year || '';
    if (!by && !dy) return '';
    return ` (${by || '?'}${dy ? '–' + dy : ''})`;
  };
  const xLink = (p) => {
    if (!p) return '';
    return `<button type="button" class="pc-link" onclick="closeTreeStatsModal(); jumpFromRelCalc('${escapeHtmlSafe(p.id)}')">${escapeHtmlSafe(p.name || '')}</button><span class="pc-yr">${escapeHtmlSafe(fmtYr(p))}</span>`;
  };
  const renderList = (arr, rootId) => arr.length
    ? arr.map(item => {
        const badgeCls = item.total <= 8 ? 'pc-badge-hot' : (item.total <= 10 ? 'pc-badge-warm' : 'pc-badge-cool');
        const partnerStr = item.partners.map(pt => xLink(pt)).join(', ');
        const lcaStr = item.lcas.map(l => xLink(l)).join(' &amp; ');
        return `
          <div class="pc-couple-card">
            <div class="pc-couple-head">
              <span class="pc-badge ${badgeCls}">${escapeHtmlSafe(item.label)}</span>
              <div style="display:inline-flex; gap:0.3rem;">
                <button type="button" class="pc-trace-btn" onclick="closeTreeStatsModal(); openPedigree2DModal({ mode: 'diamond', idA: '${escapeHtmlSafe(rootId)}', idB: '${escapeHtmlSafe(item.person.id)}' })" title="Sjá 2D mynd">🕸️ 2D</button>
                <button type="button" class="pc-trace-btn" onclick="closeTreeStatsModal(); openRelationshipCalcModal('${escapeHtmlSafe(rootId)}', '${escapeHtmlSafe(item.person.id)}')" title="Rekja í skyldleikareikni">🧬 Rekja</button>
              </div>
            </div>
            <div class="pc-couple-names">${xLink(item.person)}</div>
            <div class="pc-couple-meta">Maki: ${partnerStr}</div>
            <div class="pc-couple-lca">Sameiginleg(ur) forfaðir (${item.dR} ↔ ${item.dC}): ${lcaStr}</div>
          </div>
        `;
      }).join('')
    : '<div style="font-size:0.82rem; color:var(--text-muted);">Engar tengingar skráðar ennþá.</div>';

  const coupleBanner = ct.sigLoaKin
    ? `
      <div class="pc-couple-card" style="background: rgba(56, 189, 248, 0.08); border-color: rgba(56, 189, 248, 0.3); margin-bottom: 0.85rem;">
        <div class="pc-couple-head">
          <span class="pc-badge pc-badge-cool">💑 ${escapeHtmlSafe(ct.sigLoaKin.label)} • 5 sameiginlegir forfeður innan 8 liða</span>
          <div style="display:inline-flex; gap:0.3rem;">
            <button type="button" class="pc-trace-btn" onclick="closeTreeStatsModal(); openPedigree2DModal({ mode: 'diamond', idA: '${escapeHtmlSafe(ct.sigP.id)}', idB: '${escapeHtmlSafe(ct.loaP.id)}' })">🕸️ 2D</button>
            <button type="button" class="pc-trace-btn" onclick="closeTreeStatsModal(); openRelationshipCalcModal('${escapeHtmlSafe(ct.sigP.id)}', '${escapeHtmlSafe(ct.loaP.id)}')">🧬 Rekja okkur</button>
          </div>
        </div>
        <div class="pc-couple-names">${xLink(ct.sigP)} <span style="color:var(--text-muted);">&amp;</span> ${xLink(ct.loaP)}</div>
        <div class="pc-couple-lca">Nánustu forfeður: ${ct.sigLoaKin.lcas.map(l => xLink(l)).join(' &amp; ')}</div>
      </div>
    `
    : '';

  return `
    <div class="pedigree-collapse-section" style="background: rgba(56, 189, 248, 0.035); border-color: rgba(56, 189, 248, 0.25);">
      <div class="pc-header-row">
        <h4 class="pc-section-title" style="color: #7dd3fc;">🤝 Skemmtilegar krosstengingar (Sigurjón ↔ Lóa)</h4>
        <div class="pc-summary-pills">
          <span class="pc-pill">S ↔ Lóu-makar: ${ct.loaSpousesVsSig.length}</span>
          <span class="pc-pill">L ↔ Sigurjóns-makar: ${ct.sigSpousesVsLoa.length}</span>
        </div>
      </div>
      ${coupleBanner}
      <div class="stats-grid-2col" style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
        <div class="pc-col">
          <div class="pc-col-label">💍 Makar í Lóutré skyldir Sigurjóni</div>
          <div class="pc-list">${renderList(ct.loaSpousesVsSig, ct.sigP.id)}</div>
        </div>
        <div class="pc-col">
          <div class="pc-col-label">💍 Makar í Sigurjónstré skyldir Lóu</div>
          <div class="pc-list">${renderList(ct.sigSpousesVsLoa, ct.loaP.id)}</div>
        </div>
      </div>
    </div>
  `;
}

function renderTopDescendantLinesHtml(people, relations) {
  if (!Array.isArray(people) || !people.length) return '';
  // Compute live in-Saga descendant count per person using BFS over parent->child
  const childMap = new Map();
  (relations || []).forEach(r => {
    if (r.relation_type === 'child') {
      if (!childMap.has(r.person_id)) childMap.set(r.person_id, new Set());
      childMap.get(r.person_id).add(r.related_id);
    } else if (r.relation_type === 'father' || r.relation_type === 'mother') {
      if (!childMap.has(r.related_id)) childMap.set(r.related_id, new Set());
      childMap.get(r.related_id).add(r.person_id);
    }
  });
  const countInSaga = (startId) => {
    const vis = new Set();
    const q = Array.from(childMap.get(startId) || []);
    while (q.length) {
      const u = q.shift();
      if (!u || u === startId || vis.has(u)) continue;
      vis.add(u);
      const next = childMap.get(u);
      if (next) next.forEach(c => { if (!vis.has(c) && c !== startId) q.push(c); });
    }
    return vis.size;
  };

  const ranked = people
    .map(p => {
      const ibTotal = parseInt(p.descendant_count, 10) || 0;
      const inSaga = countInSaga(p.id);
      const total = Math.max(ibTotal, inSaga);
      return { p, total, inSaga, pct: total > 0 ? Math.min(100, Math.round((inSaga / total) * 100)) : 0 };
    })
    .filter(x => x.total >= 50)
    .sort((a, b) => (b.total - a.total) || (b.inSaga - a.inSaga))
    .slice(0, 12);

  if (!ranked.length) return '';
  const maxTot = ranked[0].total;

  const rowsHtml = ranked.map((x, idx) => {
    const barW = Math.max(6, Math.round((x.total / maxTot) * 100));
    const sagaW = Math.max(2, Math.round((x.inSaga / maxTot) * 100));
    const yrs = [x.p.birth_year, x.p.death_year].filter(Boolean).join('–');
    const lbl = x.total > x.inSaga ? `${x.total} (${x.inSaga})` : `${x.total}`;
    return `
      <div style="display:flex; flex-direction:column; gap:3px; padding:0.45rem 0.6rem; border-radius:8px; background:rgba(255,255,255,0.025); border:1px solid rgba(255,255,255,0.06);">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; font-size:0.82rem;">
          <button type="button" class="pc-link" onclick="closeTreeStatsModal(); selectPerson('${escapeHtmlSafe(x.p.id)}')" style="text-align:left;">
            ${idx + 1}. ${escapeHtmlSafe(x.p.name || '')} ${yrs ? `<span class="pc-yr">(${escapeHtmlSafe(yrs)})</span>` : ''}
          </button>
          <span class="st-desc-badge rel-desc-badge" title="Íslendingabók: ${x.total} • Í Sögu: ${x.inSaga} (${x.pct}%)">🌿 ${lbl}</span>
        </div>
        <div style="position:relative; height:6px; border-radius:999px; background:rgba(255,255,255,0.06); overflow:hidden;">
          <div style="position:absolute; inset:0 auto 0 0; width:${barW}%; background:rgba(212,160,23,0.35); border-radius:999px;"></div>
          <div style="position:absolute; inset:0 auto 0 0; width:${sagaW}%; background:#34d399; border-radius:999px;"></div>
        </div>
        <div style="font-size:0.68rem; color:var(--text-muted);">${x.pct}% komið í Sögu (${x.inSaga} af ${x.total})</div>
      </div>
    `;
  }).join('');

  return `
    <div class="pedigree-collapse-section" style="background: rgba(52, 211, 153, 0.035); border-color: rgba(52, 211, 153, 0.25); margin-top: 1rem;">
      <div class="pc-header-row">
        <h4 class="pc-section-title" style="color: #6ee7b7;">🌿 Stærstu ættstofnar (Íslendingabók vs. Saga)</h4>
        <div class="pc-summary-pills">
          <span class="pc-pill" style="color:#6ee7b7;">■ Í Sögu</span>
          <span class="pc-pill" style="color:#fde68a;">■ Íslendingabók</span>
        </div>
      </div>
      <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap:0.5rem;">
        ${rowsHtml}
      </div>
    </div>
  `;
}

window.openTreeStatsModal = async function() {
  const modal = document.getElementById('modal-tree-stats');
  const bodyEl = document.getElementById('tree-stats-body');
  if (!modal || !bodyEl) return;
  
  const currentTree = getActiveTreeId();
  const activeTreeName = (currentTree === 'loa' ? 'Lóutrésins (Ólafía)' : 'Sigurjónstrésins (Sigurjón)');
  modal.style.display = 'flex';
  bodyEl.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 2rem;">Reikna tölfræði og ættfléttur fyrir ${activeTreeName}...</div>`;
  
  try {
    const [statsRes, graphRes, crossHighlights] = await Promise.all([
      fetch(`/api/tree_stats?tree_id=${currentTree}`),
      fetch(`/api/tree_graph?tree_id=${currentTree}`),
      computeCrossTreeHighlights().catch(() => null)
    ]);
    const d = await statsRes.json();
    let pedigreeHtml = '';
    let topLinesHtml = '';
    try {
      const g = await graphRes.json();
      if (g && Array.isArray(g.people) && Array.isArray(g.relations)) {
        const pc = computePedigreeCollapse(g.people, g.relations, currentTree);
        pedigreeHtml = renderPedigreeCollapseHtml(pc);
        topLinesHtml = renderTopDescendantLinesHtml(g.people, g.relations);
      }
    } catch (pcErr) {
      console.warn('Pedigree collapse calc failed:', pcErr);
    }
    const crossHtml = renderCrossTreeHighlightsHtml(crossHighlights);
    const adultAvg = d.avg_lifespan_adult != null ? d.avg_lifespan_adult : d.avg_lifespan;
    const medianTxt = d.median_lifespan_adult ? `Miðgildi ${d.median_lifespan_adult} ár` : 'Fullorðnir (15+ ára)';
    const infantNote = d.infant_deaths_under5 > 0
      ? ` • Allir m.t.t. ungbarnadauða: ${d.avg_lifespan} ár (${d.infant_deaths_under5} &lt; 5 ára)`
      : '';
    
    bodyEl.innerHTML = `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; margin-bottom: 1.5rem;">
        <div style="background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem; text-align: center;">
          <div style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Heildarfjöldi (${currentTree === 'loa' ? 'Lóutré' : 'Sigurjónstré'})</div>
          <div style="font-size: 1.6rem; font-weight: 700; color: var(--accent-gold); margin-top: 0.2rem;">${d.total_people}</div>
          <div style="font-size: 0.72rem; color: var(--text-secondary); margin-top: 0.2rem;">👨 ${d.males} karlar | 👩 ${d.females} konur</div>
        </div>
        <div style="background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem; text-align: center;">
          <div style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Tímaspann ættar</div>
          <div style="font-size: 1.6rem; font-weight: 700; color: #fff; margin-top: 0.2rem;">${d.span_years} ár</div>
          <div style="font-size: 0.72rem; color: var(--text-secondary); margin-top: 0.2rem;">Árin ${d.earliest_birth} – ${d.latest_birth}</div>
        </div>
        <div style="background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem; text-align: center;">
          <div style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Meðalaldur fullorðinna (15+)</div>
          <div style="font-size: 1.6rem; font-weight: 700; color: #2ecc71; margin-top: 0.2rem;">${adultAvg} ár</div>
          <div style="font-size: 0.71rem; color: var(--text-secondary); margin-top: 0.2rem; line-height: 1.3;">${medianTxt}${infantNote}</div>
        </div>
      </div>

      ${crossHtml}

      ${pedigreeHtml}
      ${topLinesHtml}

      <div class="stats-grid-2col" style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: 1rem;">
        <!-- Langlífasta fólkið -->
        <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem;">
          <h4 style="color: var(--accent-gold); font-size: 0.95rem; margin-top: 0; margin-bottom: 0.8rem; display: flex; align-items: center; gap: 6px;">
            🏆 Langlífustu forfeðurnir
          </h4>
          <div style="display: flex; flex-direction: column; gap: 0.5rem;">
            ${(d.oldest_people || []).map((p, idx) => `
              <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.84rem; border-bottom: 1px dashed rgba(255,255,255,0.05); padding-bottom: 0.3rem;">
                <span>${idx+1}. <strong>${p.name}</strong> <span style="font-size:0.75rem; color:var(--text-muted);">(${p.birth}-${p.death})</span></span>
                <span class="badge badge-success" style="font-size:0.75rem;">${p.age} ára</span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Stærstu barnafjölskyldurnar -->
        <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem;">
          <h4 style="color: var(--accent-gold); font-size: 0.95rem; margin-top: 0; margin-bottom: 0.8rem; display: flex; align-items: center; gap: 6px;">
            👶 Stærstu fjölskyldurnar (Flest börn)
          </h4>
          <div style="display: flex; flex-direction: column; gap: 0.5rem;">
            ${(d.biggest_families || d.large_families || []).map((f, idx) => `
              <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.84rem; border-bottom: 1px dashed rgba(255,255,255,0.05); padding-bottom: 0.3rem;">
                <span>${idx+1}. <strong>${(f.parent_name || f.name)}</strong> <span style="font-size:0.75rem; color:var(--text-muted);">${f.spouse_name ? `& ${f.spouse_name}` : ''}</span></span>
                <span class="badge badge-primary" style="font-size:0.75rem;">${f.child_count} börn</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- Afmælisdagar og dánardagar -->
      <div class="stats-grid-2col" style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: 1rem;">
        <!-- Afmælisdagar -->
        <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem;">
          <h4 style="color: var(--accent-gold); font-size: 0.95rem; margin-top: 0; margin-bottom: 0.8rem; display: flex; align-items: center; gap: 6px;">
            🎂 Vinsælustu afmælisdagar
          </h4>
          <div style="display: flex; flex-direction: column; gap: 0.4rem;">
            ${(d.top_birth_days || []).map((b, idx) => `
              <div style="display: flex; justify-content: space-between; font-size: 0.84rem; border-bottom: 1px dashed rgba(255,255,255,0.05); padding-bottom: 0.2rem;">
                <span>${idx+1}. <strong>${(b.date || (Array.isArray(b) ? b[0] : ''))}</strong></span>
                <span style="color: var(--accent-gold);">${(b.count || (Array.isArray(b) ? b[1] : ''))} fæðingar</span>
              </div>
            `).join('')}
          </div>
          <div style="margin-top: 0.8rem; padding-top: 0.6rem; border-top: 1px solid rgba(255,255,255,0.08); font-size: 0.78rem; color: var(--text-secondary);">
            <strong>☀️ Vinsælustu mánuðir:</strong> ${(d.top_birth_months || []).slice(0, 3).map(m => `${(m.month || (Array.isArray(m) ? m[0] : ''))} (${(m.count || (Array.isArray(m) ? m[1] : ''))})`).join(' • ')}
          </div>
        </div>

        <!-- Dánardagar -->
        <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem;">
          <h4 style="color: var(--accent-gold); font-size: 0.95rem; margin-top: 0; margin-bottom: 0.8rem; display: flex; align-items: center; gap: 6px;">
            🕊️ Vinsælustu dánardagar
          </h4>
          <div style="display: flex; flex-direction: column; gap: 0.4rem;">
            ${(d.top_death_days || []).map((b, idx) => `
              <div style="display: flex; justify-content: space-between; font-size: 0.84rem; border-bottom: 1px dashed rgba(255,255,255,0.05); padding-bottom: 0.2rem;">
                <span>${idx+1}. <strong>${(b.date || (Array.isArray(b) ? b[0] : ''))}</strong></span>
                <span style="color: var(--accent-gold);">${(b.count || (Array.isArray(b) ? b[1] : ''))} andlát</span>
              </div>
            `).join('')}
          </div>
          <div style="margin-top: 0.8rem; padding-top: 0.6rem; border-top: 1px solid rgba(255,255,255,0.08); font-size: 0.78rem; color: var(--text-secondary);">
            <strong>🍂 Vinsælustu mánuðir:</strong> ${(d.top_death_months || []).slice(0, 3).map(m => `${(m.month || (Array.isArray(m) ? m[0] : ''))} (${(m.count || (Array.isArray(m) ? m[1] : ''))})`).join(' • ')}
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    bodyEl.innerHTML = `<div style="color: #e53e3e; padding: 1rem; text-align: center;">Villa við að reikna tölfræði: ${err.message}</div>`;
  }
};

window.closeTreeStatsModal = function() {
  const modal = document.getElementById('modal-tree-stats');
  if (modal) modal.style.display = 'none';
};


function getActiveTreeId() {
  const sel = document.getElementById('tree-select');
  if (sel && sel.value) return sel.value;
  return state.selectedTreeId || 'sigurjon';
}
window.getActiveTreeId = getActiveTreeId;

// ========================================================
// ÁBENDINGAR OG MASTER STJÓRNBYRÐI (CLOUD & PIN: 6243)
// ========================================================

const MASTER_PIN = '6243';
const SAGA_CLOUD_FEEDBACK_URL = 'https://api.restful-api.dev/objects/ff808181a067127101a095508cee0132';

window.saveFeedbackDraft = function(val) {
  try {
    localStorage.setItem('saga_feedback_draft', val);
  } catch(e) {}
};

function getFeedbackData() {
  const textInput = document.getElementById('feedback-text');
  const note = textInput ? textInput.value.trim() : '';
  const currentTree = getActiveTreeId();
  const treeLabel = currentTree === 'loa' ? 'Lóutré' : 'Sigurjónstré';
  const p = state.selectedPerson || (state.people && state.selectedPersonId ? state.people.find(x => x.id === state.selectedPersonId) : null);
  const personText = p ? `${p.name} (${p.birth_year || '?'}-${p.death_year || ''}) [ID: ${p.id}]` : 'Almenn ábending / Enginn valinn';
  return { note, currentTree, treeLabel, p, personText };
}

window.copyFeedbackText = function() {
  const { note, treeLabel, personText } = getFeedbackData();
  if (!note) {
    showToast('Skrifaðu fyrst texta í athugasemdareitinn.');
    return;
  }
  const fullText = `💡 Ábending fyrir Saga Ættfræði (${treeLabel})\n👤 Tengt: ${personText}\n\n📝 Athugasemd:\n${note}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(fullText).then(() => {
      showToast('📋 Texti afritaður! Þú getur límt hann í Messenger eða SMS til Sigurjóns.');
      try { localStorage.removeItem('saga_feedback_draft'); } catch(e){}
    }).catch(() => {
      prompt('Afritaðu textann hér til að líma í Messenger eða SMS:', fullText);
    });
  } else {
    prompt('Afritaðu textann hér til að líma í Messenger eða SMS:', fullText);
  }
};

window.openFeedbackModal = function() {
  const modal = document.getElementById('modal-feedback');
  const treeLabel = document.getElementById('feedback-active-tree-label');
  const personLabel = document.getElementById('feedback-active-person-label');
  const textInput = document.getElementById('feedback-text');
  const statusEl = document.getElementById('feedback-status-msg');
  const submitBtn = document.getElementById('btn-submit-feedback');
  const submitBtnText = document.getElementById('btn-submit-feedback-text');
  
  if (!modal) return;
  const currentTree = getActiveTreeId();
  if (treeLabel) treeLabel.textContent = currentTree === 'loa' ? '🌳 Lóa ættartré (Ólafía Rósbjörg)' : '🌳 Sigurjón ættartré (Sigurjón Axel)';
  
  const p = state.selectedPerson || (state.people && state.selectedPersonId ? state.people.find(x => x.id === state.selectedPersonId) : null);
  if (personLabel) {
    if (p) {
      personLabel.innerHTML = `👤 Tengt: <strong>${p.name || ''}</strong> (${p.birth_year || '?'}-${p.death_year || ''})`;
    } else {
      personLabel.textContent = 'Almenn ábending / Enginn sérstakur valinn';
    }
  }

  if (statusEl) {
    statusEl.style.display = 'none';
    statusEl.innerHTML = '';
  }

  if (submitBtn) submitBtn.disabled = false;
  if (submitBtnText) submitBtnText.textContent = 'Senda ábendingu';

  // Restore draft if user was previously typing
  if (textInput) {
    try {
      const draft = localStorage.getItem('saga_feedback_draft');
      if (draft) textInput.value = draft;
    } catch(e) {}
  }

  modal.style.display = 'flex';
  if (window.lucide && window.lucide.createIcons) {
    window.lucide.createIcons();
  }
};

window.closeFeedbackModal = function() {
  const modal = document.getElementById('modal-feedback');
  if (modal) modal.style.display = 'none';
};

// --- SUBMIT TO CLOUD 24/7 ---
window.submitFeedbackToCloud = async function() {
  const { note, currentTree, treeLabel, p, personText } = getFeedbackData();

  if (!note) {
    showToast('Vinsamlegast skrifaðu texta í athugasemdareitinn.');
    return;
  }

  const submitBtn = document.getElementById('btn-submit-feedback');
  const submitBtnText = document.getElementById('btn-submit-feedback-text');
  if (submitBtn) submitBtn.disabled = true;
  if (submitBtnText) submitBtnText.textContent = 'Sendi í skýið...';

  const newFeedback = {
    id: 'fb_' + Date.now(),
    tree_id: currentTree,
    tree_label: treeLabel,
    person_id: p ? p.id : '',
    person_name: p ? p.name : '',
    person_dates: p ? `${p.birth_year || '?'}-${p.death_year || ''}` : '',
    user_note: note,
    status: 'open',
    created_at: new Date().toISOString()
  };

  try {
    // 1. Fetch current feedbacks from cloud
    let feedbacks = [];
    try {
      const res = await fetch(SAGA_CLOUD_FEEDBACK_URL);
      if (res.ok) {
        const json = await res.json();
        if (json && json.data && Array.isArray(json.data.feedbacks)) {
          feedbacks = json.data.feedbacks;
        }
      }
    } catch(err) {
      console.warn('Could not fetch existing cloud feedbacks, creating new batch:', err);
    }

    // Add new feedback to top
    feedbacks.unshift(newFeedback);

    // 2. Put back to cloud
    const putRes = await fetch(SAGA_CLOUD_FEEDBACK_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Saga Ættfræði Feedback Storage',
        data: { feedbacks: feedbacks }
      })
    });

    if (!putRes.ok) {
      throw new Error(`Cloud DB HTTP ${putRes.status}`);
    }

    // Clear draft
    try { localStorage.removeItem('saga_feedback_draft'); } catch(e){}

    showToast('✅ Takk fyrir! Ábendingin hefur verið send til Sigurjóns.');
    closeFeedbackModal();

    // If master is currently active, update badge
    if (isMaster()) {
      checkMasterBadgeCount();
    }
  } catch (err) {
    console.error('Villa við sendingu í skýjagrunn:', err);
    showToast('Villa við að senda í skýið. Notaðu Afrita texta eða reyndu aftur.');
    if (submitBtn) submitBtn.disabled = false;
    if (submitBtnText) submitBtnText.textContent = 'Senda ábendingu';
  }
};

window.submitFeedbackForm = function() {
  submitFeedbackToCloud();
};

// --- MASTER PORTAL & PIN AUTH ---

window.isMaster = function() {
  return localStorage.getItem('saga_master_pin') === MASTER_PIN;
};

window.updateMasterUI = function() {
  const btn = document.getElementById('btn-master-portal');
  const icon = document.getElementById('master-btn-icon');
  const text = document.getElementById('master-btn-text');
  const badge = document.getElementById('master-badge-count');

  if (!btn) return;

  if (isMaster()) {
    btn.style.background = 'rgba(184,134,11,0.25)';
    btn.style.borderColor = 'var(--accent-gold)';
    btn.style.color = '#fff';
    btn.title = 'Master stjórnborð: Mótteknar ábendingar';
    if (icon) {
      icon.setAttribute('data-lucide', 'crown');
      icon.style.color = 'var(--accent-gold)';
    }
    if (text) text.textContent = '👑 Ábendingar';
    checkMasterBadgeCount();
  } else {
    btn.style.background = 'rgba(255,255,255,0.06)';
    btn.style.borderColor = 'rgba(255,255,255,0.2)';
    btn.style.color = 'var(--text-secondary)';
    btn.title = 'Master umsjón (PIN: 6243)';
    if (icon) {
      icon.setAttribute('data-lucide', 'key');
      icon.style.color = 'inherit';
    }
    if (text) text.textContent = '🔑 Master';
    if (badge) badge.style.display = 'none';
  }

  if (window.lucide && window.lucide.createIcons) {
    window.lucide.createIcons();
  }
};

window.handleMasterButtonClick = function() {
  if (isMaster()) {
    openMasterInboxModal();
  } else {
    openMasterLoginModal();
  }
};

window.openMasterLoginModal = function() {
  const modal = document.getElementById('modal-master-login');
  const input = document.getElementById('master-pin-input');
  const err = document.getElementById('master-pin-error');
  if (!modal) return;
  if (input) input.value = '';
  if (err) err.style.display = 'none';
  modal.style.display = 'flex';
  setTimeout(() => { if (input) input.focus(); }, 100);
  if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
};

window.closeMasterLoginModal = function() {
  const modal = document.getElementById('modal-master-login');
  if (modal) modal.style.display = 'none';
};

window.verifyMasterPin = function() {
  const input = document.getElementById('master-pin-input');
  const err = document.getElementById('master-pin-error');
  const val = input ? input.value.trim() : '';

  if (val === MASTER_PIN) {
    localStorage.setItem('saga_master_pin', MASTER_PIN);
    closeMasterLoginModal();
    updateMasterUI();
    showToast('👑 Velkominn Sigurjón! Master aðgangur virkur.');
    openMasterInboxModal();
  } else {
    if (err) err.style.display = 'block';
    if (input) {
      input.value = '';
      input.focus();
    }
    showToast('Rangt Master PIN.');
  }
};

window.logoutMaster = function() {
  localStorage.removeItem('saga_master_pin');
  closeMasterInboxModal();
  updateMasterUI();
  showToast('🔒 Master aðgangi lokað.');
};

// --- MASTER INBOX MODAL & MANAGEMENT ---

let cachedMasterFeedbacks = [];
let currentMasterFilter = 'all';

window.openMasterInboxModal = function() {
  const modal = document.getElementById('modal-master-inbox');
  if (!modal) return;
  modal.style.display = 'flex';
  loadMasterFeedbacks();
  if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
};

window.closeMasterInboxModal = function() {
  const modal = document.getElementById('modal-master-inbox');
  if (modal) modal.style.display = 'none';
};

window.checkMasterBadgeCount = async function() {
  const badge = document.getElementById('master-badge-count');
  if (!isMaster() || !badge) return;

  try {
    const res = await fetch(SAGA_CLOUD_FEEDBACK_URL);
    if (res.ok) {
      const json = await res.json();
      const list = (json && json.data && Array.isArray(json.data.feedbacks)) ? json.data.feedbacks : [];
      const openCount = list.filter(x => x.status !== 'resolved').length;
      if (openCount > 0) {
        badge.style.display = 'inline-block';
        badge.textContent = openCount;
      } else {
        badge.style.display = 'none';
      }
    }
  } catch(e) {}
};

window.loadMasterFeedbacks = async function() {
  const listEl = document.getElementById('master-inbox-list');
  const subtitleEl = document.getElementById('master-inbox-subtitle');
  if (!listEl) return;

  listEl.innerHTML = '<div style="text-align: center; padding: 2.5rem; color: var(--accent-gold); font-size: 0.9rem;"><i data-lucide="loader-2" class="spin"></i> Sæki ábendingar úr skýjagrunni...</div>';
  if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

  try {
    const res = await fetch(SAGA_CLOUD_FEEDBACK_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    cachedMasterFeedbacks = (json && json.data && Array.isArray(json.data.feedbacks)) ? json.data.feedbacks : [];

    renderMasterFeedbacksList();
    checkMasterBadgeCount();
  } catch(err) {
    console.error('Villa við að sækja Master feedbacks:', err);
    listEl.innerHTML = `
      <div style="text-align: center; padding: 2rem; color: #ff8888;">
        Gat ekki sótt ábendingar úr skýjagrunni: ${err.message}<br>
        <button class="btn btn-secondary btn-sm" onclick="loadMasterFeedbacks()" style="margin-top: 0.8rem;">Reyna aftur</button>
      </div>
    `;
  }
};

window.filterMasterFeedbacks = function(filter) {
  currentMasterFilter = filter;
  document.querySelectorAll('.master-tab').forEach(el => el.classList.remove('active'));
  const activeTab = document.getElementById(`tab-fb-${filter}`);
  if (activeTab) activeTab.classList.add('active');
  renderMasterFeedbacksList();
};

function renderMasterFeedbacksList() {
  const listEl = document.getElementById('master-inbox-list');
  const subtitleEl = document.getElementById('master-inbox-subtitle');
  if (!listEl) return;

  let items = [...cachedMasterFeedbacks];
  if (currentMasterFilter === 'open') {
    items = items.filter(x => x.status !== 'resolved');
  } else if (currentMasterFilter === 'resolved') {
    items = items.filter(x => x.status === 'resolved');
  }

  const openCount = cachedMasterFeedbacks.filter(x => x.status !== 'resolved').length;
  if (subtitleEl) {
    subtitleEl.textContent = `${cachedMasterFeedbacks.length} ábendingar alls (${openCount} óafgreiddar)`;
  }

  if (items.length === 0) {
    listEl.innerHTML = `
      <div style="text-align: center; padding: 2.5rem 1rem; color: var(--text-muted); font-size: 0.9rem;">
        <i data-lucide="inbox" style="width: 32px; height: 32px; margin-bottom: 0.5rem; opacity: 0.5;"></i><br>
        Engar ábendingar fundust í þessum flokki.
      </div>
    `;
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
    return;
  }

  listEl.innerHTML = items.map(fb => {
    const isResolved = fb.status === 'resolved';
    const dateStr = fb.created_at ? fb.created_at.substring(0, 16).replace('T', ' ') : 'Nýlegt';
    const escapedNote = (fb.user_note || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const borderColor = isResolved ? 'rgba(72,187,120,0.4)' : 'rgba(184,134,11,0.35)';

    return `
      <div style="background: rgba(255,255,255,0.04); border: 1px solid ${borderColor}; border-radius: 8px; padding: 0.9rem 1.1rem; display: flex; flex-direction: column; gap: 0.6rem;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; flex-wrap: wrap;">
          <div>
            <span style="font-size: 0.74rem; font-weight: 700; color: var(--accent-gold); background: rgba(184,134,11,0.15); padding: 2px 7px; border-radius: 4px;">
              ${fb.tree_label || (fb.tree_id === 'loa' ? 'Lóutré' : 'Sigurjónstré')}
            </span>
            ${fb.person_name ? `
              <span style="font-size: 0.84rem; font-weight: 600; color: #fff; margin-left: 6px;">
                👤 ${fb.person_name} ${fb.person_dates ? `<span style="color:var(--text-muted); font-weight:normal;">(${fb.person_dates})</span>` : ''}
              </span>
            ` : `<span style="font-size: 0.8rem; color: var(--text-muted); margin-left: 6px;">Almenn ábending</span>`}
          </div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="font-size: 0.72rem; color: var(--text-muted);">${dateStr}</span>
            <span style="font-size: 0.7rem; font-weight: 700; padding: 2px 6px; border-radius: 4px; ${isResolved ? 'background: rgba(72,187,120,0.2); color: #48bb78;' : 'background: rgba(236,201,75,0.2); color: #ecc94b;'}">
              ${isResolved ? '✅ Afgreitt' : '⏳ Óafgreitt'}
            </span>
          </div>
        </div>

        <div style="font-size: 0.88rem; line-height: 1.45; color: #edf2f7; background: rgba(0,0,0,0.35); padding: 0.75rem; border-radius: 6px; border-left: 3px solid ${isResolved ? '#48bb78' : 'var(--accent-gold)'}; white-space: pre-wrap;">${escapedNote}</div>

        <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-top: 0.2rem; flex-wrap: wrap;">
          <div>
            ${fb.person_id ? `
              <button class="btn btn-secondary btn-sm" onclick="viewPersonFromFeedback('${fb.tree_id}', '${fb.person_id}')" style="font-size: 0.75rem; padding: 0.25rem 0.6rem; display: inline-flex; align-items: center; gap: 4px; background: rgba(184,134,11,0.15); border-color: var(--accent-gold); color: var(--accent-gold);">
                <i data-lucide="eye" style="width: 12px; height: 12px;"></i>
                <span>Skoða í trénu</span>
              </button>
            ` : ''}
          </div>
          <div style="display: flex; gap: 0.4rem;">
            <button class="btn btn-secondary btn-sm" onclick="toggleFeedbackStatus('${fb.id}')" style="font-size: 0.74rem; padding: 0.25rem 0.6rem;">
              ${isResolved ? 'Opna aftur' : '✅ Merkja sem afgreitt'}
            </button>
            <button class="btn btn-secondary btn-sm" onclick="deleteFeedback('${fb.id}')" style="color: #ff8888; font-size: 0.74rem; padding: 0.25rem 0.5rem;" title="Eyða ábendingu úr skýi">
              <i data-lucide="trash-2" style="width: 13px; height: 13px;"></i>
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
}

window.viewPersonFromFeedback = function(treeId, personId) {
  closeMasterInboxModal();
  if (treeId && treeId !== getActiveTreeId()) {
    const treeSelect = document.getElementById('tree-select');
    if (treeSelect) {
      treeSelect.value = treeId;
      treeSelect.dispatchEvent(new Event('change'));
    }
  }
  setTimeout(() => {
    if (typeof selectPerson === 'function' && personId) {
      selectPerson(personId);
    }
  }, 350);
};

window.toggleFeedbackStatus = async function(id) {
  const item = cachedMasterFeedbacks.find(x => x.id === id);
  if (!item) return;
  item.status = (item.status === 'resolved') ? 'open' : 'resolved';
  renderMasterFeedbacksList();

  try {
    await fetch(SAGA_CLOUD_FEEDBACK_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Saga Ættfræði Feedback Storage',
        data: { feedbacks: cachedMasterFeedbacks }
      })
    });
    checkMasterBadgeCount();
    showToast(item.status === 'resolved' ? '✅ Merkt sem afgreitt.' : 'Opnað aftur.');
  } catch(e) {
    showToast('Villa við að uppfæra stöðu í skýi.');
  }
};

window.deleteFeedback = async function(id) {
  if (!confirm('Ertu viss um að vilja eyða þessari ábendingu úr skýjagrunninum?')) return;
  cachedMasterFeedbacks = cachedMasterFeedbacks.filter(x => x.id !== id);
  renderMasterFeedbacksList();

  try {
    await fetch(SAGA_CLOUD_FEEDBACK_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Saga Ættfræði Feedback Storage',
        data: { feedbacks: cachedMasterFeedbacks }
      })
    });
    checkMasterBadgeCount();
    showToast('🗑️ Ábendingu eytt.');
  } catch(e) {
    showToast('Villa við að eyða úr skýi.');
  }
};


// ========================================================
// ÚTGÁFUSTJÓRNUN (VERSIONING & ROLLBACK / SNAPSHOTS)
// ========================================================

window.openPersonHistoryModal = async function() {
  const modal = document.getElementById('modal-person-history');
  const listEl = document.getElementById('person-history-list');
  const titleEl = document.getElementById('history-modal-title');
  if (!modal || !listEl) return;

  const currentPerson = state.selectedPerson || state.personDetails?.person || (state.people && state.selectedPersonId ? state.people.find(p => p.id === state.selectedPersonId) : null);
  if (!currentPerson) {
    showToast('Veldu fyrst einstakling.');
    return;
  }

  modal.style.display = 'flex';
  if (titleEl) titleEl.textContent = `Breytingasaga: ${currentPerson.name}`;
  listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 1.5rem;">Sæki breytingasögu...</div>';

  try {
    const res = await fetch(`/api/person_history?person_id=${encodeURIComponent(currentPerson.id)}&tree_id=${encodeURIComponent(getActiveTreeId())}`);
    const data = await res.json();
    const history = data.history || [];

    if (history.length === 0) {
      listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 1.5rem;">Engin breytingasaga skráð enn fyrir þennan einstakling.</div>';
      return;
    }

    listEl.innerHTML = history.map((h, idx) => {
      const snap = JSON.parse(h.snapshot_data || '{}');
      const prev = (idx + 1 < history.length) ? JSON.parse(history[idx + 1].snapshot_data || '{}') : null;
      const isLatest = (idx === 0);

      // Reikna hvað er nýtt eða breytt miðað við fyrri útgáfu (Diff)
      let diffItems = [];
      if (prev) {
        if (snap.name !== prev.name) diffItems.push(`📝 <strong>Nafn leiðrétt:</strong> <span style="text-decoration:line-through;color:#ff8888;">${prev.name || 'tómt'}</span> ➔ <span style="color:#a8ffb2;">${snap.name}</span>`);
        if (snap.birth_date !== prev.birth_date) diffItems.push(`🎂 <strong>Fæðing:</strong> ${snap.birth_date || 'óþekkt'}`);
        if (snap.birth_place !== prev.birth_place && snap.birth_place) diffItems.push(`📍 <strong>Fæðingarstaður:</strong> ${snap.birth_place}`);
        if (snap.death_date !== prev.death_date && snap.death_date) diffItems.push(`🕊️ <strong>Andlát:</strong> ${snap.death_date}`);
        if (snap.ib_sources !== prev.ib_sources && snap.ib_sources) diffItems.push(`🏛️ <strong>Íslendingabókarheimildir:</strong> ${snap.ib_sources}`);
        if (snap.notes !== prev.notes) {
          const notesLenDiff = (snap.notes || '').length - (prev.notes || '').length;
          diffItems.push(`📖 <strong>Lífshlaup & Samantekt uppfærð</strong> (${notesLenDiff >= 0 ? '+' : ''}${notesLenDiff} stafir)`);
        }
      }

      // Full line-by-line diff of notes if they changed
      let notesDiffHtml = '';
      if (prev && snap.notes !== prev.notes) {
        const linesPrev = (prev.notes || '').split('\n');
        const linesCurr = (snap.notes || '').split('\n');
        const addedLines = linesCurr.filter(l => l.trim() && !linesPrev.includes(l));
        const removedLines = linesPrev.filter(l => l.trim() && !linesCurr.includes(l));

        notesDiffHtml = `
          <div style="margin-top: 0.4rem; background: rgba(0,0,0,0.4); border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; padding: 0.6rem; font-family: monospace; font-size: 0.75rem; max-height: 180px; overflow-y: auto;">
            <div style="font-weight: 700; color: var(--text-muted); margin-bottom: 0.3rem; font-family: sans-serif;">🔍 Textabreytingar (Diff):</div>
            ${removedLines.slice(0, 5).map(l => `<div style="color: #ff8888; background: rgba(255,0,0,0.1); padding: 1px 4px; margin-bottom: 2px;">- ${l}</div>`).join('')}
            ${addedLines.slice(0, 8).map(l => `<div style="color: #a8ffb2; background: rgba(0,255,0,0.1); padding: 1px 4px; margin-bottom: 2px;">+ ${l}</div>`).join('')}
            ${(addedLines.length > 8 || removedLines.length > 5) ? `<div style="color: var(--text-muted); padding: 2px;">... og fleiri línur</div>` : ''}
          </div>
        `;
      }

      return `
        <div style="background: rgba(255,255,255,0.03); border: 1px solid ${isLatest ? 'var(--accent-gold)' : 'var(--border-color)'}; border-radius: 8px; padding: 1rem 1.2rem; display: flex; flex-direction: column; gap: 0.5rem;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-weight: 700; font-size: 1rem; color: ${isLatest ? 'var(--accent-gold)' : '#fff'}; display: flex; align-items: center; gap: 6px;">
              🏷️ Útgáfa ${h.version_num} ${isLatest ? '<span class="badge badge-success" style="font-size:0.68rem;">Núverandi</span>' : ''}
            </span>
            <span style="font-size: 0.76rem; color: var(--text-muted);">${h.changed_at}</span>
          </div>
          
          <div style="font-size: 0.86rem; color: #eee;">
            <strong>Aðgerð:</strong> ${h.change_summary || h.change_type}
          </div>

          ${diffItems.length > 0 ? `
            <div style="font-size: 0.82rem; color: var(--accent-gold); background: rgba(184,134,11,0.08); border-left: 3px solid var(--accent-gold); padding: 0.6rem 0.8rem; border-radius: 0 6px 6px 0; display: flex; flex-direction: column; gap: 0.35rem;">
              <div style="font-weight: 700; font-size: 0.76rem; text-transform: uppercase; letter-spacing: 0.5px;">✨ Hvað breyttist frá Útgáfu ${h.version_num - 1}:</div>
              ${diffItems.map(d => `<div>${d}</div>`).join('')}
            </div>
            ${notesDiffHtml}
          ` : (prev ? `<div style="font-size: 0.78rem; color: var(--text-muted); font-style: italic; background: rgba(255,255,255,0.02); padding: 0.4rem 0.6rem; border-radius: 4px;">Engin gögn breyttust frá v1 (Staðfesting & jöfnun á spjaldi).</div>` : '')}

          <div style="font-size: 0.78rem; color: var(--text-secondary); background: rgba(0,0,0,0.25); padding: 0.6rem; border-radius: 6px; margin-top: 0.2rem;">
            <div><strong>Nafn:</strong> ${snap.name || '-'} (${snap.birth_year || '?'}-${snap.death_year || '?'})</div>
            ${snap.birth_place ? `<div><strong>Fæðingarstaður:</strong> ${snap.birth_place}</div>` : ''}
            ${snap.ib_sources ? `<div><strong>Heimildir:</strong> ${snap.ib_sources}</div>` : ''}
          </div>

          ${!isLatest ? `
            <div style="display: flex; justify-content: flex-end; margin-top: 0.4rem;">
              <button class="btn btn-secondary" onclick="rollbackPersonVersion(${h.id})" style="font-size: 0.76rem; padding: 0.25rem 0.7rem; color: var(--accent-gold); border-color: rgba(184,134,11,0.3); display: flex; align-items: center; gap: 5px;">
                ↩️ Endurheimta þessa útgáfu (${h.version_num})
              </button>
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    try { if (window.lucide) lucide.createIcons(); } catch(e) {}
  } catch(err) {
    listEl.innerHTML = `<div style="color: #e53e3e; padding: 1rem; text-align: center;">Villa við að sækja sögu: ${err.message}</div>`;
  }
};

window.closePersonHistoryModal = function() {
  const modal = document.getElementById('modal-person-history');
  if (modal) modal.style.display = 'none';
};

window.rollbackPersonVersion = async function(historyId) {
  if (!confirm('Ertu viss um að vilja endurheimta þessa eldri útgáfu?')) return;
  showToast('Endurheimti útgáfu...');
  try {
    const res = await fetch(`/api/rollback_person?history_id=${historyId}`, { method: 'POST' });
    const d = await res.json();
    if (d.status === 'ok') {
      showToast('✓ Útgáfa endurheimt!');
      closePersonHistoryModal();
      if (d.details) {
        state.selectedPerson = d.details.person;
        renderPersonDetails(d.details);
      }
    } else {
      showToast('Villa: ' + (d.message || 'Gat ekki endurheimt'));
    }
  } catch(err) {
    showToast('Villa: ' + err.message);
  }
};


window.openTreeSnapshotsModal = async function() {
  const modal = document.getElementById('modal-tree-snapshots');
  const listEl = document.getElementById('tree-snapshots-list');
  if (!modal || !listEl) return;

  const currentTree = getActiveTreeId();
  modal.style.display = 'flex';
  listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 1.5rem;">Sæki útgáfur trés...</div>';

  try {
    const res = await fetch(`/api/tree_snapshots?tree_id=${encodeURIComponent(currentTree)}`);
    const data = await res.json();
    const snaps = data.snapshots || [];

    if (snaps.length === 0) {
      listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 1.5rem;">Engar útgáfur (snapshots) vistaðar enn.</div>';
      return;
    }

    listEl.innerHTML = snaps.map((s, idx) => `
      <div style="background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px; padding: 0.9rem 1.1rem; display: flex; flex-direction: column; gap: 0.4rem;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-weight: 700; font-size: 1rem; color: var(--accent-gold); display: flex; align-items: center; gap: 6px;">
            🏷️ ${s.tag}
          </span>
          <span style="font-size: 0.76rem; color: var(--text-muted);">${s.created_at}</span>
        </div>
        <div style="font-size: 0.85rem; color: #eee; margin-top: 0.2rem;">
          ${s.description || 'Engin lýsing'}
        </div>
        <div style="font-size: 0.76rem; color: var(--text-secondary); display: flex; gap: 1rem; margin-top: 0.2rem;">
          <span>👥 ${s.total_people} einstaklingar</span>
          <span>📜 ${s.total_sources} staðfestar heimildir</span>
        </div>
      </div>
    `).join('');

    try { if (window.lucide) lucide.createIcons(); } catch(e) {}
  } catch(err) {
    listEl.innerHTML = `<div style="color: #e53e3e; padding: 1rem; text-align: center;">Villa við að sækja útgáfur: ${err.message}</div>`;
  }
};

window.closeTreeSnapshotsModal = function() {
  const modal = document.getElementById('modal-tree-snapshots');
  if (modal) modal.style.display = 'none';
};

window.createNewTreeSnapshot = async function() {
  const tagInput = document.getElementById('new-snapshot-tag');
  const descInput = document.getElementById('new-snapshot-desc');
  const tag = tagInput ? tagInput.value.trim() : '';
  const desc = descInput ? descInput.value.trim() : '';
  const currentTree = getActiveTreeId();

  if (!tag) {
    showToast('Sláðu inn heiti útgáfu (t.d. v2.1-loka)');
    return;
  }

  showToast('Vista heildarútgáfu af trénu...');
  try {
    const res = await fetch(`/api/create_snapshot?tree_id=${encodeURIComponent(currentTree)}&tag=${encodeURIComponent(tag)}&description=${encodeURIComponent(desc)}`, { method: 'POST' });
    const data = await res.json();
    if (data.status === 'ok') {
      showToast(`✓ Útgáfa ${tag} vistuð!`);
      if (tagInput) tagInput.value = '';
      if (descInput) descInput.value = '';
      openTreeSnapshotsModal();
    } else {
      showToast('Villa: ' + data.message);
    }
  } catch(err) {
    showToast('Villa: ' + err.message);
  }
};

// ============================================================================
// FULL PERSON, RELATIVE, RELATIONSHIP, AVATAR & SOURCE EDITING UI
// ============================================================================

function getDisplayAvatarSrc(avatarUrl) {
  if (!avatarUrl) return '';
  if (avatarUrl.startsWith('images/')) {
    const isStatic = !!window.SAGA_IS_STATIC || window.location.hostname.includes('github.io');
    return isStatic ? `./${avatarUrl}` : `/api/proxy_image?url=${encodeURIComponent(avatarUrl)}`;
  }
  return avatarUrl;
}

function wireDialogLightDismiss() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  document.querySelectorAll('dialog.saga-dialog').forEach(dlg => {
    if (dlg.dataset.lightDismissWired) return;
    dlg.dataset.lightDismissWired = '1';
    dlg.addEventListener('click', (e) => {
      if (e.target !== dlg) return;
      const rect = dlg.getBoundingClientRect();
      const inside = rect.top <= e.clientY && e.clientY <= rect.top + rect.height && rect.left <= e.clientX && e.clientX <= rect.left + rect.width;
      if (!inside) dlg.close();
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wireDialogLightDismiss);
} else {
  wireDialogLightDismiss();
}

window.updateCloudSyncIndicator = function(status) {
  const pill = document.getElementById('cloud-sync-pill');
  const hdrBtn = document.getElementById('header-cloud-sync-btn');
  const hdrTxt = document.getElementById('header-cloud-sync-text');

  const applyStyle = (el, textEl, icon, label, bg, border, color, title) => {
    if (!el) return;
    const html = `${icon}<span class="cloud-sync-label"> ${label}</span>`;
    if (textEl) textEl.innerHTML = html;
    else el.textContent = `${icon} ${label}`;
    el.style.display = 'inline-flex';
    el.style.background = bg;
    el.style.borderColor = border;
    el.style.color = color;
    if (title) el.title = title;
  };

  if (status === 'connected') {
    applyStyle(pill, null, '☁️', 'Skýjatengt', 'rgba(56,161,105,0.18)', 'rgba(56,161,105,0.45)', '#9ae6b4', 'Allar breytingar vistast sjálfkrafa í skýið (dulkóðað)');
    applyStyle(hdrBtn, hdrTxt, '☁️', 'Ský', 'rgba(56,161,105,0.2)', 'rgba(56,161,105,0.55)', '#9ae6b4', 'Skýjatengt — smelltu til að samstilla breytingar frá öðrum tækjum núna');
  } else if (status === 'connecting') {
    applyStyle(pill, null, '☁️', 'Tengist...', 'rgba(184,134,11,0.16)', 'rgba(184,134,11,0.4)', 'var(--accent-gold)');
    applyStyle(hdrBtn, hdrTxt, '☁️', 'Tengist...', 'rgba(184,134,11,0.16)', 'rgba(184,134,11,0.45)', 'var(--accent-gold)');
  } else if (status === 'offline') {
    applyStyle(pill, null, '☁️', 'Ótengt', 'rgba(229,62,62,0.14)', 'rgba(229,62,62,0.45)', '#feb2b2', 'Skýjatenging óvirk — breytingar vistast í vafra');
    applyStyle(hdrBtn, hdrTxt, '☁️', 'Ótengt', 'rgba(229,62,62,0.16)', 'rgba(229,62,62,0.5)', '#feb2b2', 'Smelltu til að reyna aftur tengingu við skýið');
  }
};

window.syncCloudNow = async function() {
  if (typeof window.syncSagaFromCloudNow !== 'function') {
    showToast('Skýjasamstilling er aðeins virk í vefútgáfu (GitHub Pages).');
    return;
  }
  const hdrTxt = document.getElementById('header-cloud-sync-text');
  if (hdrTxt) hdrTxt.textContent = '☁️ Samstilli...';
  const res = await window.syncSagaFromCloudNow();
  if (res && res.ok) {
    await refreshPeopleListFromApi();
    if (state.selectedPersonId) {
      await selectPerson(state.selectedPersonId);
    }
    showToast(`☁️ Samstillt við skýið! (${res.opsCount} breytingar, ${res.avatarsCount} myndir)`);
  } else {
    showToast('☁️ Gat ekki samstillt: ' + ((res && res.error) || 'Óþekkt villa'));
  }
};

// Apply initial status if cloud_sync finished before app.js ran
if (window.SAGA_CLOUD_STATUS) {
  window.updateCloudSyncIndicator(window.SAGA_CLOUD_STATUS);
}

window.updateLocalEditsBadge = function() {
  const btn = document.getElementById('btn-export-local-edits');
  const clearBtn = document.getElementById('btn-clear-local-edits');
  const lbl = document.getElementById('local-edits-count-label');
  if (!btn || !lbl) return;
  if (window.SAGA_IS_STATIC && typeof window.getLocalEditsCount === 'function') {
    const n = window.getLocalEditsCount();
    if (n > 0) {
      lbl.textContent = String(n);
      btn.style.display = 'inline-flex';
      if (clearBtn) clearBtn.style.display = 'inline-flex';
      return;
    }
  }
  btn.style.display = 'none';
  if (clearBtn) clearBtn.style.display = 'none';
};

window.handleClearLocalEdits = function() {
  if (!confirm('Hreinsa staðbundnar vafra-breytingar og hlaða inn nýjasta grunni af netinu?')) return;
  if (typeof window.clearLocalEdits === 'function') window.clearLocalEdits();
  localStorage.removeItem('saga_person_avatar_overrides');
  window.location.reload();
};

window.handleExportLocalEdits = function() {
  if (typeof window.exportLocalEdits !== 'function') return;
  window.exportLocalEdits();
  showToast('✓ Breytingar fluttar út sem JSON! (keyrðu apply_exported_edits.py til að vista í grunn)');
};

function syncPersonInLocalList(updatedPerson) {
  if (!updatedPerson || !updatedPerson.id) return;
  state.people = state.people || [];
  const idx = state.people.findIndex(p => p.id === updatedPerson.id);
  if (idx >= 0) {
    state.people[idx] = Object.assign({}, state.people[idx], updatedPerson);
  } else {
    state.people.push(Object.assign({}, updatedPerson));
  }
  const statsEl = document.getElementById('tree-stats');
  if (statsEl) statsEl.textContent = `${state.people.length} færslur`;
  const q = document.getElementById('search-input')?.value || '';
  if (q.trim()) {
    filterPeopleList(q);
  } else {
    renderPeopleList(state.people);
  }
}

async function refreshPeopleListFromApi() {
  const treeId = getActiveTreeId();
  try {
    const res = await fetch(`/api/tree?id=${encodeURIComponent(treeId)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.people)) {
      state.people = data.people;
      const statsEl = document.getElementById('tree-stats');
      if (statsEl) statsEl.textContent = `${state.people.length} færslur`;
      const q = document.getElementById('search-input')?.value || '';
      if (q.trim()) filterPeopleList(q);
      else renderPeopleList(state.people);
    }
  } catch (e) {
    console.warn('refreshPeopleListFromApi error:', e);
  }
}

function updateEditDialogAvatarPreview(avatarUrl) {
  const img = document.getElementById('edit-person-avatar-preview');
  const icon = document.getElementById('edit-person-avatar-icon');
  const rmBtn = document.getElementById('edit-person-avatar-remove-btn');
  if (!img || !icon) return;
  if (avatarUrl) {
    img.src = getDisplayAvatarSrc(avatarUrl);
    img.style.display = 'block';
    icon.style.display = 'none';
    if (rmBtn) rmBtn.style.display = 'inline-flex';
  } else {
    img.src = '';
    img.style.display = 'none';
    icon.style.display = 'block';
    if (rmBtn) rmBtn.style.display = 'none';
  }
}

function renderEditDialogRelationsList() {
  const listEl = document.getElementById('edit-person-relations-list');
  if (!listEl) return;
  const fam = (state.personDetails && state.personDetails.family) || {};
  const rows = [];
  const addRow = (label, relType, person) => {
    if (!person || !person.id) return;
    const safeId = escapeHtmlSafe(person.id);
    const safeName = escapeHtmlSafe(person.name || 'Óþekkt nafn');
    rows.push(`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;padding:0.4rem 0.6rem;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);">
        <span style="font-size:0.8rem;color:var(--text-primary);"><strong style="color:var(--text-muted);font-weight:600;">${label}:</strong> ${safeName}</span>
        <button type="button" class="btn btn-secondary" onclick="removeRelation('${relType}', '${safeId}', '${safeName}')" style="font-size:0.72rem;padding:0.22rem 0.55rem;color:#ff8888;border-color:rgba(255,107,107,0.35);">Aftengja</button>
      </div>
    `);
  };
  if (fam.father) addRow('Faðir', 'father', fam.father);
  if (fam.mother) addRow('Móðir', 'mother', fam.mother);
  (fam.spouses || []).forEach(s => addRow('Maki', 'spouse', s));
  (fam.siblings || []).forEach(s => addRow('Systkini', 'sibling', s));
  (fam.children || []).forEach(c => addRow('Barn', 'child', c));
  listEl.innerHTML = rows.length
    ? rows.join('')
    : '<div style="font-size:0.76rem;color:var(--text-muted);font-style:italic;">Engin tengsl skráð.</div>';
}

window.onDeleteConfirmInputChange = function(val) {
  const btn = document.getElementById('btn-delete-person-in-dialog');
  if (!btn) return;
  const ok = (val || '').trim().toUpperCase() === 'EYÐA';
  btn.disabled = !ok;
  btn.style.opacity = ok ? '1' : '0.45';
  btn.style.cursor = ok ? 'pointer' : 'not-allowed';
};

window.openEditPersonModal = function() {
  const p = state.personDetails && state.personDetails.person;
  if (!p) {
    showToast('Veldu einstakling fyrst.');
    return;
  }
  wireDialogLightDismiss();
  const dlg = document.getElementById('dialog-edit-person');
  if (!dlg) return;

  document.getElementById('edit-person-heading').textContent = `Breyta: ${p.name || 'Einstaklingur'}`;
  document.getElementById('edit-person-id').value = p.id || '';
  document.getElementById('edit-p-name').value = p.name || '';
  document.getElementById('edit-p-given').value = p.given_names || '';
  document.getElementById('edit-p-surname').value = p.surname || '';
  document.getElementById('edit-p-sex').value = (p.sex || '').toUpperCase();
  document.getElementById('edit-p-descendants').value = p.descendant_count || '';
  document.getElementById('edit-p-birth-date').value = p.birth_date || '';
  document.getElementById('edit-p-birth-year').value = p.birth_year || '';
  document.getElementById('edit-p-birth-place').value = p.birth_place || '';
  document.getElementById('edit-p-death-date').value = p.death_date || '';
  document.getElementById('edit-p-death-year').value = p.death_year || '';
  document.getElementById('edit-p-death-place').value = p.death_place || '';
  document.getElementById('edit-p-notes').value = p.notes || '';

  const avatarSec = document.getElementById('edit-person-avatar-section');
  if (avatarSec) avatarSec.style.display = 'flex';
  updateEditDialogAvatarPreview(p.avatar_url || '');
  const avInput = document.getElementById('edit-person-avatar-input');
  if (avInput) avInput.value = '';

  const relDetails = document.getElementById('edit-person-relations-details');
  if (relDetails) { relDetails.style.display = 'block'; relDetails.open = false; }
  renderEditDialogRelationsList();

  const dangerDetails = document.getElementById('edit-person-danger-details');
  if (dangerDetails) { dangerDetails.style.display = 'block'; dangerDetails.open = false; }
  const delConfirmInput = document.getElementById('edit-delete-confirm-input');
  if (delConfirmInput) delConfirmInput.value = '';
  onDeleteConfirmInputChange('');

  const submitBtn = document.getElementById('btn-submit-edit-person');
  if (submitBtn) submitBtn.textContent = '💾 Vista breytingar';

  dlg.showModal();
  try { if (window.lucide) lucide.createIcons(); } catch (e) {}
};

window.openCreatePersonModal = function() {
  wireDialogLightDismiss();
  const dlg = document.getElementById('dialog-edit-person');
  if (!dlg) return;

  document.getElementById('edit-person-heading').textContent = 'Nýr einstaklingur í ættartré';
  document.getElementById('edit-person-id').value = '';
  document.getElementById('form-edit-person').reset();

  const avatarSec = document.getElementById('edit-person-avatar-section');
  if (avatarSec) avatarSec.style.display = 'flex';
  updateEditDialogAvatarPreview('');
  const avInput = document.getElementById('edit-person-avatar-input');
  if (avInput) avInput.value = '';

  const relDetails = document.getElementById('edit-person-relations-details');
  if (relDetails) { relDetails.style.display = 'none'; relDetails.open = false; }
  const dangerDetails = document.getElementById('edit-person-danger-details');
  if (dangerDetails) { dangerDetails.style.display = 'none'; dangerDetails.open = false; }
  const delConfirmInput = document.getElementById('edit-delete-confirm-input');
  if (delConfirmInput) delConfirmInput.value = '';
  onDeleteConfirmInputChange('');

  const submitBtn = document.getElementById('btn-submit-edit-person');
  if (submitBtn) submitBtn.textContent = '➕ Bæta við einstaklingi';

  dlg.showModal();
  try { if (window.lucide) lucide.createIcons(); } catch (e) {}
  setTimeout(() => document.getElementById('edit-p-name')?.focus(), 50);
};

window.closeEditPersonModal = function() {
  const dlg = document.getElementById('dialog-edit-person');
  if (dlg && dlg.open) dlg.close();
};

window.handleEditDialogAvatarChange = async function(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  const pid = document.getElementById('edit-person-id')?.value || '';

  // Immediate preview
  const previewUrl = URL.createObjectURL(file);
  updateEditDialogAvatarPreview(previewUrl);

  // If editing existing person, upload immediately
  if (pid) {
    showToast('Hleð upp prófílmynd... ⏳');
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const res = await fetch(`/api/upload_avatar?id=${encodeURIComponent(pid)}`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Villa við upphleðslu');
      if (data.details) {
        state.personDetails = data.details;
        renderPersonProfile(data.details);
        syncPersonInLocalList(data.details.person);
        updateEditDialogAvatarPreview(data.details.person.avatar_url || '');
      }
      showToast('✓ Prófílmynd uppfærð!');
    } catch (err) {
      showToast('Villa við mynd: ' + err.message);
    }
  }
};

window.removeProfileAvatarFromDialog = async function() {
  const pid = document.getElementById('edit-person-id')?.value || '';
  if (!pid) {
    const avInput = document.getElementById('edit-person-avatar-input');
    if (avInput) avInput.value = '';
    updateEditDialogAvatarPreview('');
    return;
  }
  await removeProfileAvatar();
  updateEditDialogAvatarPreview('');
};

window.submitEditPersonForm = async function(e) {
  if (e) e.preventDefault();
  const pid = (document.getElementById('edit-person-id')?.value || '').trim();
  const payload = {
    id: pid || undefined,
    tree_id: getActiveTreeId(),
    name: document.getElementById('edit-p-name')?.value.trim() || '',
    given_names: document.getElementById('edit-p-given')?.value.trim() || '',
    surname: document.getElementById('edit-p-surname')?.value.trim() || '',
    sex: document.getElementById('edit-p-sex')?.value || '',
    descendant_count: document.getElementById('edit-p-descendants')?.value.trim() || '',
    birth_date: document.getElementById('edit-p-birth-date')?.value.trim() || '',
    birth_year: document.getElementById('edit-p-birth-year')?.value.trim() || '',
    birth_place: document.getElementById('edit-p-birth-place')?.value.trim() || '',
    death_date: document.getElementById('edit-p-death-date')?.value.trim() || '',
    death_year: document.getElementById('edit-p-death-year')?.value.trim() || '',
    death_place: document.getElementById('edit-p-death-place')?.value.trim() || '',
    notes: document.getElementById('edit-p-notes')?.value || ''
  };

  if (!payload.name) {
    showToast('Vinsamlegast sláðu inn nafn.');
    return;
  }

  const endpoint = pid ? '/api/update_person' : '/api/create_person';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gat ekki vistað');

    let targetId = pid || data.person_id || (data.details && data.details.person && data.details.person.id);

    // If creating a new person and user picked a photo in the dialog, upload it now!
    const avInput = document.getElementById('edit-person-avatar-input');
    if (!pid && targetId && avInput && avInput.files && avInput.files[0]) {
      const formData = new FormData();
      formData.append('avatar', avInput.files[0]);
      const avRes = await fetch(`/api/upload_avatar?id=${encodeURIComponent(targetId)}`, {
        method: 'POST',
        body: formData
      });
      if (avRes.ok) {
        const avData = await avRes.json();
        if (avData.details) data.details = avData.details;
      }
    }

    closeEditPersonModal();
    if (data.details && data.details.person) {
      state.selectedPersonId = data.details.person.id;
      syncPersonInLocalList(data.details.person);
      const emptyView = document.getElementById('empty-state-view');
      const wsView = document.getElementById('person-workspace-view');
      if (emptyView) emptyView.style.display = 'none';
      if (wsView) wsView.style.display = 'grid';
      renderPersonProfile(data.details);
    }
    showToast(data.message || '✓ Vistað!');
  } catch (err) {
    showToast('Villa: ' + err.message);
  }
};

window.deleteCurrentPerson = async function() {
  const p = state.personDetails && state.personDetails.person;
  if (!p) return;
  const typed = (document.getElementById('edit-delete-confirm-input')?.value || '').trim().toUpperCase();
  if (typed !== 'EYÐA') {
    showToast('Skrifaðu EYÐA til að staðfesta eyðingu.');
    return;
  }
  if (!confirm(`LOKASTAÐFESTING: Ertu alveg viss um að þú viljir eyða „${p.name}“ og öllum tengslum varanlega?`)) return;

  try {
    const res = await fetch('/api/delete_person', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gat ekki eytt');

    closeEditPersonModal();
    state.people = (state.people || []).filter(x => x.id !== p.id);
    const statsEl = document.getElementById('tree-stats');
    if (statsEl) statsEl.textContent = `${state.people.length} færslur`;
    renderPeopleList(state.people);
    showToast(data.message || 'Einstaklingi eytt.');
    if (state.people.length > 0) {
      selectPerson(state.people[0].id);
    }
  } catch (err) {
    showToast('Villa: ' + err.message);
  }
};

// --- Add / Link / Remove Relative & Relationship ---
let activeRelationMode = 'existing';
let relationTargetPersonId = null;

window.openAddRelationModal = function(defaultType = 'spouse', targetPersonId = null, targetPersonName = null) {
  const p = state.personDetails && state.personDetails.person;
  const effectiveId = targetPersonId || (p && p.id) || state.selectedPersonId;
  const effectiveName = targetPersonName || (p && p.name) || '';
  if (!effectiveId) {
    showToast('Veldu einstakling fyrst.');
    return;
  }
  relationTargetPersonId = effectiveId;
  wireDialogLightDismiss();
  const dlg = document.getElementById('dialog-add-relation');
  if (!dlg) return;

  document.getElementById('form-add-relation').reset();
  document.getElementById('rel-subject-name').textContent = effectiveName;
  document.getElementById('rel-type-select').value = defaultType;
  document.getElementById('rel-selected-existing-id').value = '';
  const summary = document.getElementById('rel-selected-summary');
  if (summary) summary.style.display = 'none';

  switchRelationMode('existing');
  onRelationTypeChange();
  filterExistingRelationCandidates('');

  dlg.showModal();
  try { if (window.lucide) lucide.createIcons(); } catch (e) {}
  setTimeout(() => document.getElementById('rel-existing-search')?.focus(), 50);
};

window.closeAddRelationModal = function() {
  const dlg = document.getElementById('dialog-add-relation');
  if (dlg && dlg.open) dlg.close();
};

window.switchRelationMode = function(mode) {
  activeRelationMode = mode === 'new' ? 'new' : 'existing';
  const tabEx = document.getElementById('rel-tab-existing');
  const tabNew = document.getElementById('rel-tab-new');
  const panelEx = document.getElementById('rel-panel-existing');
  const panelNew = document.getElementById('rel-panel-new');
  if (tabEx) {
    tabEx.classList.toggle('active', activeRelationMode === 'existing');
    tabEx.setAttribute('aria-selected', String(activeRelationMode === 'existing'));
  }
  if (tabNew) {
    tabNew.classList.toggle('active', activeRelationMode === 'new');
    tabNew.setAttribute('aria-selected', String(activeRelationMode === 'new'));
  }
  if (panelEx) panelEx.style.display = activeRelationMode === 'existing' ? 'flex' : 'none';
  if (panelNew) panelNew.style.display = activeRelationMode === 'new' ? 'block' : 'none';

  const newNameInput = document.getElementById('rel-new-name');
  if (newNameInput) newNameInput.required = (activeRelationMode === 'new');
  if (activeRelationMode === 'new') {
    setTimeout(() => newNameInput?.focus(), 40);
  }
};

window.onRelationTypeChange = function() {
  const relType = document.getElementById('rel-type-select')?.value || 'spouse';
  const sexEl = document.getElementById('rel-new-sex');
  if (sexEl) {
    if (relType === 'father') sexEl.value = 'M';
    else if (relType === 'mother') sexEl.value = 'F';
  }
};

window.filterExistingRelationCandidates = function(query) {
  const listEl = document.getElementById('rel-existing-picker-list');
  if (!listEl) return;
  const selfId = relationTargetPersonId || state.selectedPersonId;
  const selectedId = document.getElementById('rel-selected-existing-id')?.value || '';
  const qNorm = normalizeText(query || '');

  const candidates = (state.people || []).filter(p => {
    if (p.id === selfId) return false;
    if (!qNorm) return true;
    const hay = normalizeText(`${p.name || ''} ${p.birth_year || ''} ${p.birth_place || ''}`);
    return hay.includes(qNorm);
  }).slice(0, 40);

  if (candidates.length === 0) {
    listEl.innerHTML = '<div style="padding:0.9rem;text-align:center;font-size:0.82rem;color:var(--text-muted);">Enginn fannst. Skiptu yfir í „Búa til nýjan ættingja“ hér að ofan.</div>';
    return;
  }

  listEl.innerHTML = candidates.map(c => {
    const yrs = [c.birth_year ? `f. ${c.birth_year}` : '', c.death_year ? `d. ${c.death_year}` : ''].filter(Boolean).join(' – ');
    const safeId = escapeHtmlSafe(c.id);
    const safeName = escapeHtmlSafe(c.name || 'Óþekkt nafn');
    const safeYrs = escapeHtmlSafe(yrs);
    const isSel = c.id === selectedId;
    return `
      <button type="button" class="saga-picker-item ${isSel ? 'selected' : ''}" onclick="selectExistingRelationCandidate('${safeId}', '${safeName}${yrs ? ' (' + safeYrs + ')' : ''}')">
        <span>${safeName}</span>
        <span style="font-size:0.75rem;color:var(--text-muted);">${safeYrs}</span>
      </button>
    `;
  }).join('');
};

window.selectExistingRelationCandidate = function(id, label) {
  document.getElementById('rel-selected-existing-id').value = id;
  const summary = document.getElementById('rel-selected-summary');
  if (summary) {
    summary.textContent = `✓ Valinn einstaklingur: ${label}`;
    summary.style.display = 'block';
  }
  filterExistingRelationCandidates(document.getElementById('rel-existing-search')?.value || '');
};

window.submitAddRelationForm = async function(e) {
  if (e) e.preventDefault();
  const personId = relationTargetPersonId || state.selectedPersonId;
  if (!personId) return;
  const relation_type = document.getElementById('rel-type-select')?.value || 'spouse';

  const payload = {
    person_id: personId,
    tree_id: getActiveTreeId(),
    relation_type
  };

  if (activeRelationMode === 'existing') {
    const relId = (document.getElementById('rel-selected-existing-id')?.value || '').trim();
    if (!relId) {
      showToast('Veldu einstakling af listanum (eða búðu til nýjan).');
      return;
    }
    payload.related_id = relId;
  } else {
    const relName = (document.getElementById('rel-new-name')?.value || '').trim();
    if (!relName) {
      showToast('Sláðu inn nafn á nýjum ættingja.');
      return;
    }
    payload.name = relName;
    payload.sex = document.getElementById('rel-new-sex')?.value || '';
    payload.birth_year = document.getElementById('rel-new-birth-year')?.value.trim() || '';
    payload.birth_date = document.getElementById('rel-new-birth-date')?.value.trim() || '';
    payload.birth_place = document.getElementById('rel-new-birth-place')?.value.trim() || '';
    payload.death_date = document.getElementById('rel-new-death-date')?.value.trim() || '';
    payload.death_place = document.getElementById('rel-new-death-place')?.value.trim() || '';
    payload.notes = document.getElementById('rel-new-notes')?.value.trim() || '';
  }

  try {
    const res = await fetch('/api/add_relation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gat ekki vistað tengsl');

    closeAddRelationModal();
    if (data.created_new) {
      await refreshPeopleListFromApi();
    }
    if (personId === state.selectedPersonId && data.details) {
      renderPersonProfile(data.details);
    } else if (state.selectedPersonId) {
      await renderInteractiveTree();
    }
    showToast(data.message || '✓ Tengsl vistuð!');
  } catch (err) {
    showToast('Villa: ' + err.message);
  }
};

window.removeRelation = async function(relType, relatedId, relName) {
  if (!state.selectedPersonId || !relatedId) return;
  if (!confirm(`Aftengja ${relName || 'þennan ættingja'}? (Einstaklingurinn sjálfur verður áfram í trénu.)`)) return;
  try {
    const res = await fetch('/api/remove_relation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_id: state.selectedPersonId,
        related_id: relatedId,
        relation_type: relType
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gat ekki fjarlægt tengsl');
    if (data.details) {
      state.personDetails = data.details;
      renderPersonProfile(data.details);
      renderEditDialogRelationsList();
    }
    showToast('✓ Tengsl fjarlægð.');
  } catch (err) {
    showToast('Villa: ' + err.message);
  }
};

// --- Add / Edit Manual Source ---
window.openSourceModal = function(sourceId = null) {
  if (!state.selectedPersonId) {
    showToast('Veldu einstakling fyrst.');
    return;
  }
  wireDialogLightDismiss();
  const dlg = document.getElementById('dialog-edit-source');
  if (!dlg) return;

  document.getElementById('form-edit-source').reset();
  const srcDanger = document.getElementById('edit-source-danger-details');
  if (sourceId) {
    const src = (state.personDetails?.sources || []).find(s => String(s.id) === String(sourceId));
    document.getElementById('edit-source-heading').textContent = 'Breyta heimild';
    document.getElementById('edit-source-id').value = String(sourceId);
    document.getElementById('edit-src-title').value = src?.title || '';
    document.getElementById('edit-src-link').value = src?.link || '';
    document.getElementById('edit-src-snippet').value = src?.snippet || '';
    if (srcDanger) { srcDanger.style.display = 'block'; srcDanger.open = false; }
  } else {
    document.getElementById('edit-source-heading').textContent = 'Bæta við heimild';
    document.getElementById('edit-source-id').value = '';
    if (srcDanger) { srcDanger.style.display = 'none'; srcDanger.open = false; }
  }
  dlg.showModal();
  try { if (window.lucide) lucide.createIcons(); } catch (e) {}
  setTimeout(() => document.getElementById('edit-src-title')?.focus(), 50);
};

window.closeSourceModal = function() {
  const dlg = document.getElementById('dialog-edit-source');
  if (dlg && dlg.open) dlg.close();
};

window.submitSourceForm = async function(e) {
  if (e) e.preventDefault();
  const personId = state.selectedPersonId;
  if (!personId) return;
  const sourceId = (document.getElementById('edit-source-id')?.value || '').trim();
  const title = (document.getElementById('edit-src-title')?.value || '').trim();
  const link = (document.getElementById('edit-src-link')?.value || '').trim();
  const snippet = (document.getElementById('edit-src-snippet')?.value || '').trim();

  if (!title) {
    showToast('Titill heimildar er nauðsynlegur.');
    return;
  }

  const endpoint = sourceId ? '/api/update_source' : '/api/add_source';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_id: sourceId ? Number(sourceId) : undefined,
        person_id: personId,
        title,
        link,
        snippet
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gat ekki vistað heimild');
    closeSourceModal();
    if (data.details) renderPersonProfile(data.details);
    showToast(data.message || '✓ Heimild vistuð!');
  } catch (err) {
    showToast('Villa: ' + err.message);
  }
};


window.deleteSourceFromDialog = async function() {
  const sourceId = (document.getElementById('edit-source-id')?.value || '').trim();
  const personId = state.selectedPersonId;
  if (!sourceId || !personId) return;
  await deleteSource(Number(sourceId), personId);
  closeSourceModal();
};

// ============================================================
// RELATIONSHIP & COMMON ANCESTOR CALCULATOR ("Hvernig erum við skyld?")
// Supports unified cross-tree tracing (sigurjon + loa = 1,528+) + Íslendingabók deep-link & p50 cloud trace queue
// ============================================================

const KNOWN_IB_IND_IDS = {
  'I212097023483': '6980228',
  'I_ADD_100': '6980228',
  'I272771958737': '8145598',
  'I_ADD_LOA_I212097023483': '8145598',
  'I212565598633': '14724031',
  'I_IB_loa_14724031': '14724031',
  'I212565598447': '11905983',
  'I_IB_loa_11905983': '11905983',
  'I212565201202': '1757038',
  'I212565201805': '11808379',
  'I212565580541': '2961019',
  'I212565583779': '6041211',
  'I212565598395': '4107199'
};

// Known cross-tree duplicate identities (secondaryId -> canonicalId)
const CROSS_TREE_BRIDGES = {
  'I_ADD_100': 'I212097023483',                  // Sigurjón Axel Guðjónsson
  'I_ADD_LOA_I212097023483': 'I272771958737',    // Ólafía Rósbjörg Ingólfsdóttir
  'I_IB_loa_14724031': 'I212565598633',          // Hallur „ríki“ Þorleifsson (1762–1825)
  'I_IB_loa_11905983': 'I212565598447'           // Vilborg Benediktsdóttir (1765–1833)
};

function getIbIndIdForPerson(pid) {
  if (!pid) return null;
  if (KNOWN_IB_IND_IDS[pid]) return KNOWN_IB_IND_IDS[pid];
  const m = String(pid).match(/^I_IB_(?:sigurjon|loa)_(\d+)$/);
  return m ? m[1] : null;
}

let relCalcScope = 'all';
let relCalcGraphCache = { treeId: null, peopleMap: new Map(), parentsMap: new Map(), adjMap: new Map(), peopleList: [], aliasMap: new Map() };

function resolveRelCalcId(id) {
  return (relCalcGraphCache.aliasMap && relCalcGraphCache.aliasMap.get(id)) || id;
}

async function loadRelCalcGraph(scope) {
  const targetScope = scope || relCalcScope || 'all';
  relCalcScope = targetScope;
  const res = await fetch(`/api/tree_graph?tree_id=${encodeURIComponent(targetScope)}`);
  if (!res.ok) throw new Error('Gat ekki sótt ættartré');
  const data = await res.json();

  const aliasMap = new Map();
  if (targetScope === 'all') {
    for (const [sec, canon] of Object.entries(CROSS_TREE_BRIDGES)) {
      aliasMap.set(sec, canon);
    }
    // Bridge identical numeric I_IB_<tree>_<digits> across trees AND identical historical ancestors
    // (same normalized name + same birth_year + compatible non-empty death_year across sigurjon & loa)
    const seenIbNum = new Map();
    const seenHistKey = new Map();
    const normBridge = (s) => (typeof normalizeSearchFold === 'function' ? normalizeSearchFold(s) : String(s || '').toLowerCase().trim())
      .replace(/[„“"'`]/g, '')
      .replace(/\b(riki|hreppstjori|yngri|eldri|prestur|bondi)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    for (const p of (data.people || [])) {
      if (aliasMap.has(p.id)) continue;
      const by = String(p.birth_year || '').trim();
      const dy = String(p.death_year || '').trim();
      const bn = normBridge(p.name);
      const num = getIbIndIdForPerson(p.id);
      if (num && bn) {
        const prevIb = seenIbNum.get(num);
        if (prevIb && prevIb.bn === bn) {
          aliasMap.set(p.id, prevIb.id);
          continue;
        }
        if (!prevIb) seenIbNum.set(num, { id: p.id, bn });
      }
      if (bn && by && Number(by) <= 1900) {
        const hkExact = `${bn}|${by}|${dy}`;
        const hkBase = `${bn}|${by}`;
        const prev = seenHistKey.get(hkExact) || seenHistKey.get(hkBase);
        if (prev && prev.tree_id !== p.tree_id) {
          const dyOk = !dy || !prev.dy || Math.abs(Number(dy) - Number(prev.dy)) <= 2;
          if (dyOk) {
            aliasMap.set(p.id, prev.id);
            continue;
          }
        }
        if (!seenHistKey.has(hkExact)) seenHistKey.set(hkExact, { id: p.id, tree_id: p.tree_id, dy });
        if (!seenHistKey.has(hkBase)) seenHistKey.set(hkBase, { id: p.id, tree_id: p.tree_id, dy });
      }
    }
  }
  const canonOf = (id) => aliasMap.get(id) || id;

  const peopleMap = new Map();
  const parentsMap = new Map();
  const adjMap = new Map();

  (data.people || []).forEach(p => {
    const cid = canonOf(p.id);
    if (!peopleMap.has(cid)) {
      const merged = Object.assign({}, p, { id: cid, trees: new Set([p.tree_id || targetScope]) });
      peopleMap.set(cid, merged);
      parentsMap.set(cid, new Set());
      adjMap.set(cid, []);
    } else {
      const ex = peopleMap.get(cid);
      if (p.tree_id) ex.trees.add(p.tree_id);
      if (!ex.birth_year && p.birth_year) ex.birth_year = p.birth_year;
      if (!ex.death_year && p.death_year) ex.death_year = p.death_year;
      if (!ex.birth_place && p.birth_place) ex.birth_place = p.birth_place;
      if (!ex.death_place && p.death_place) ex.death_place = p.death_place;
      if (!ex.avatar_url && p.avatar_url) ex.avatar_url = p.avatar_url;
      if (!ex.sex && p.sex) ex.sex = p.sex;
    }
  });

  const addAdj = (u, v, type) => {
    if (u === v || !adjMap.has(u) || !peopleMap.has(v)) return;
    const arr = adjMap.get(u);
    if (!arr.some(e => e.to === v && e.type === type)) {
      arr.push({ to: v, type });
    }
  };

  (data.relations || []).forEach(r => {
    const a = canonOf(r.person_id), b = canonOf(r.related_id), t = r.relation_type;
    if (a === b || !peopleMap.has(a) || !peopleMap.has(b)) return;
    if (t === 'father' || t === 'mother') {
      parentsMap.get(a).add(b);
      addAdj(a, b, t);
      addAdj(b, a, 'child');
    } else if (t === 'child') {
      parentsMap.get(b).add(a);
      addAdj(a, b, 'child');
      const aSex = String(peopleMap.get(a)?.sex || '').toUpperCase();
      addAdj(b, a, aSex === 'F' ? 'mother' : 'father');
    } else if (t === 'spouse') {
      addAdj(a, b, 'spouse');
      addAdj(b, a, 'spouse');
    }
  });

  relCalcGraphCache = {
    treeId: targetScope,
    peopleMap,
    parentsMap,
    adjMap,
    aliasMap,
    peopleList: Array.from(peopleMap.values()).sort((x, y) => (x.name || '').localeCompare(y.name || '', 'is'))
  };
  return relCalcGraphCache;
}

function syncRelCalcScopePills() {
  ['all', 'sigurjon', 'loa'].forEach(sc => {
    const el = document.getElementById(`rel-scope-${sc}`);
    if (el) el.classList.toggle('active', relCalcScope === sc);
  });
  const cntEl = document.getElementById('rel-scope-count');
  if (cntEl) cntEl.textContent = `${relCalcGraphCache.peopleList.length} einstaklingar`;
}

window.setRelCalcScope = async function(scope) {
  const prevA = document.getElementById('rel-calc-id-a')?.value || '';
  const prevB = document.getElementById('rel-calc-id-b')?.value || '';
  try {
    await loadRelCalcGraph(scope);
  } catch (e) {
    showToast('Villa: ' + e.message);
    return;
  }
  syncRelCalcScopePills();
  const nextA = relCalcGraphCache.peopleMap.has(resolveRelCalcId(prevA)) ? resolveRelCalcId(prevA) : '';
  const nextB = relCalcGraphCache.peopleMap.has(resolveRelCalcId(prevB)) ? resolveRelCalcId(prevB) : '';
  setRelCalcSelection('a', nextA);
  setRelCalcSelection('b', nextB);
  filterRelCalcPicker('a', document.getElementById('rel-calc-search-a')?.value || '');
  filterRelCalcPicker('b', document.getElementById('rel-calc-search-b')?.value || '');
  computeAndRenderRelationship();
};

window.presetRelCalcSigurjonLoa = async function() {
  if (relCalcScope !== 'all') {
    await loadRelCalcGraph('all');
    syncRelCalcScopePills();
  }
  setRelCalcSelection('a', 'I212097023483');
  setRelCalcSelection('b', 'I272771958737');
  filterRelCalcPicker('a', '');
  filterRelCalcPicker('b', '');
  computeAndRenderRelationship();
};

window.openRelationshipCalcModal = async function(preselectIdA, preselectIdB) {
  wireDialogLightDismiss();
  const dlg = document.getElementById('dialog-relationship-calc');
  if (!dlg) return;

  try {
    await loadRelCalcGraph('all');
  } catch (e) {
    showToast('Villa: ' + e.message);
    return;
  }
  syncRelCalcScopePills();

  const rawId = preselectIdA || state.selectedPersonId || '';
  const curId = resolveRelCalcId(rawId);
  const curP = relCalcGraphCache.peopleMap.get(curId);
  const curIdB = preselectIdB ? resolveRelCalcId(preselectIdB) : '';
  const curPB = curIdB ? relCalcGraphCache.peopleMap.get(curIdB) : null;
  document.getElementById('rel-calc-search-a').value = '';
  document.getElementById('rel-calc-search-b').value = '';

  if (curP) {
    setRelCalcSelection('a', curP.id);
  } else {
    setRelCalcSelection('a', '');
  }
  if (curPB) {
    setRelCalcSelection('b', curPB.id);
  } else {
    setRelCalcSelection('b', '');
  }
  filterRelCalcPicker('a', '');
  filterRelCalcPicker('b', '');
  const resEl = document.getElementById('rel-calc-result');
  if (resEl) {
    resEl.innerHTML = '<div style="text-align:center; color: var(--text-muted); font-size: 0.84rem; padding: 1.1rem 0.5rem;">Veldu tvo einstaklinga (úr Sigurjóns- eða Lóu-tré) til að sjá skyldleika, sameiginlega forfeður og tengslaleið.</div>';
  }

  dlg.showModal();
  try { if (window.lucide) lucide.createIcons(); } catch (e) {}
  if (curP && curPB && typeof computeAndRenderRelationship === 'function') {
    computeAndRenderRelationship();
  } else {
    setTimeout(() => document.getElementById('rel-calc-search-b')?.focus(), 50);
  }
};

window.closeRelationshipCalcModal = function() {
  const dlg = document.getElementById('dialog-relationship-calc');
  if (dlg && dlg.open) dlg.close();
};

function renderRelTreeBadge(p) {
  if (!p || relCalcScope !== 'all') return '';
  const trees = p.trees ? Array.from(p.trees) : (p.tree_id ? [p.tree_id] : []);
  if (trees.includes('sigurjon') && trees.includes('loa')) {
    return '<span class="rel-tree-badge both" title="Í báðum trjám">S+L</span>';
  }
  if (trees.includes('loa')) {
    return '<span class="rel-tree-badge loa" title="Lóu-tré">L</span>';
  }
  return '<span class="rel-tree-badge sig" title="Sigurjóns-tré">S</span>';
}

function setRelCalcSelection(slot, id) {
  const hidden = document.getElementById(`rel-calc-id-${slot}`);
  const chip = document.getElementById(`rel-calc-selected-${slot}`);
  if (hidden) hidden.value = id || '';
  const p = relCalcGraphCache.peopleMap.get(id);
  if (chip) {
    if (p) {
      const yrs = formatLifespanCompact(p);
      chip.textContent = `✓ ${p.name}${yrs ? ' (' + yrs + ')' : ''}`;
      chip.style.display = 'block';
    } else {
      chip.textContent = '';
      chip.style.display = 'none';
    }
  }
}

window.filterRelCalcPicker = function(slot, query) {
  const listEl = document.getElementById(`rel-calc-list-${slot}`);
  if (!listEl) return;
  const selId = document.getElementById(`rel-calc-id-${slot}`)?.value || '';
  const qFold = typeof normalizeSearchFold === 'function' ? normalizeSearchFold(query || '') : normalizeText(query || '');
  const tokens = qFold ? qFold.split(/\s+/).filter(Boolean) : [];
  const list = (relCalcGraphCache.peopleList || []).filter(p => {
    if (!tokens.length) return true;
    const raw = `${p.name || ''} ${p.birth_year || ''} ${p.death_year || ''}`;
    const hay = typeof normalizeSearchFold === 'function' ? normalizeSearchFold(raw) : normalizeText(raw);
    return tokens.every(t => hay.includes(t));
  }).slice(0, 40);

  if (list.length === 0) {
    listEl.innerHTML = '<div style="padding:0.55rem;text-align:center;font-size:0.76rem;color:var(--text-muted);">Enginn fannst.</div>';
    return;
  }

  listEl.innerHTML = list.map(p => {
    const yrs = formatLifespanCompact(p);
    const safeId = escapeHtmlSafe(p.id);
    const safeName = escapeHtmlSafe(p.name || 'Óþekkt');
    return `
      <button type="button" class="saga-picker-item ${p.id === selId ? 'selected' : ''}" onclick="selectRelCalcPerson('${slot}', '${safeId}')">
        <span style="display:inline-flex;align-items:center;gap:5px;min-width:0;">${renderRelTreeBadge(p)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${safeName}</span></span>
        <span style="font-size:0.72rem;color:var(--text-muted);flex-shrink:0;">${escapeHtmlSafe(yrs)}</span>
      </button>
    `;
  }).join('');
};

window.selectRelCalcPerson = function(slot, id) {
  setRelCalcSelection(slot, id);
  filterRelCalcPicker(slot, document.getElementById(`rel-calc-search-${slot}`)?.value || '');
  computeAndRenderRelationship();
};

window.swapRelCalcPeople = function() {
  const a = document.getElementById('rel-calc-id-a')?.value || '';
  const b = document.getElementById('rel-calc-id-b')?.value || '';
  setRelCalcSelection('a', b);
  setRelCalcSelection('b', a);
  filterRelCalcPicker('a', document.getElementById('rel-calc-search-a')?.value || '');
  filterRelCalcPicker('b', document.getElementById('rel-calc-search-b')?.value || '');
  computeAndRenderRelationship();
};

window.jumpFromRelCalc = async function(personId) {
  const p = relCalcGraphCache.peopleMap.get(personId);
  closeRelationshipCalcModal();
  if (!personId) return;
  // Auto-switch tree if the clicked person's canonical record is in the other tree
  const curTree = state.selectedTreeId || 'sigurjon';
  const targetTree = p && (p.tree_id || (p.trees && !p.trees.has(curTree) ? (p.trees.has('loa') ? 'loa' : 'sigurjon') : curTree));
  if (targetTree && targetTree !== curTree) {
    state.selectedTreeId = targetTree;
    const sel = document.getElementById('tree-select');
    if (sel) sel.value = targetTree;
    await loadTree(targetTree);
  }
  selectPerson(personId);
};

function buildIbCompareUrl(pA, pB) {
  const indA = getIbIndIdForPerson(pA?.id);
  const indB = getIbIndIdForPerson(pB?.id);
  // Logged-in IB account is usually Sigurjón (6980228) or Lóa (8145598): /compare?indId=<other> traces directly!
  if (indA === '6980228' && indB) return `https://www.islendingabok.is/compare?indId=${indB}`;
  if (indB === '6980228' && indA) return `https://www.islendingabok.is/compare?indId=${indA}`;
  if (indB) return `https://www.islendingabok.is/compare?indId=${indB}`;
  if (indA) return `https://www.islendingabok.is/compare?indId=${indA}`;
  return `https://www.islendingabok.is/front`;
}

function renderRelCalcIbActions(pA, pB) {
  const ibUrl = buildIbCompareUrl(pA, pB);
  const queued = typeof window.SAGA_IS_IB_TRACE_QUEUED === 'function' && window.SAGA_IS_IB_TRACE_QUEUED(pA.id, pB.id);
  const safeA = escapeHtmlSafe(pA.id);
  const safeB = escapeHtmlSafe(pB.id);
  return `
    <div class="rel-ib-actions-bar">
      <a href="${ibUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary rel-ib-btn">
        🇮🇸 Rekja í Íslendingabók ↗
      </a>
      <button type="button" id="btn-request-ib-trace" class="btn btn-secondary rel-ib-btn ${queued ? 'queued' : ''}" onclick="requestIbTraceFromCalc('${safeA}', '${safeB}')">
        ${queued ? '✅ Í biðröð á p50 (Íslendingabók)' : '☁️ Sækja rakningu úr Íslendingabók (p50)'}
      </button>
    </div>
  `;
}

window.requestIbTraceFromCalc = async function(idA, idB) {
  const pA = relCalcGraphCache.peopleMap.get(idA);
  const pB = relCalcGraphCache.peopleMap.get(idB);
  if (!pA || !pB) return;
  const btn = document.getElementById('btn-request-ib-trace');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Sendi í skýið...'; }
  try {
    const res = await fetch('/api/request_ib_trace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_a_id: pA.id,
        person_a_name: pA.name,
        person_a_year: pA.birth_year || '',
        person_a_tree: pA.tree_id || state.selectedTreeId || 'sigurjon',
        person_b_id: pB.id,
        person_b_name: pB.name,
        person_b_year: pB.birth_year || '',
        person_b_tree: pB.tree_id || state.selectedTreeId || 'sigurjon'
      })
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'Villa við beiðni');
    if (btn) {
      btn.disabled = false;
      btn.classList.add('queued');
      btn.textContent = '✅ Í biðröð á p50 (Íslendingabók)';
    }
    showToast(out.message || '☁️ Rakning sett í biðröð á p50!');
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '☁️ Sækja rakningu úr Íslendingabók (p50)'; }
    showToast('Villa: ' + e.message);
  }
};

function collectAncestorPaths(startId, parentsMap) {
  // Returns Map<ancestorId, { dist, path }> using BFS upward along father/mother edges
  const result = new Map();
  result.set(startId, { dist: 0, path: [startId] });
  const queue = [startId];
  while (queue.length > 0) {
    const cur = queue.shift();
    const curInfo = result.get(cur);
    if (curInfo.dist >= 18) continue;
    const pars = parentsMap.get(cur);
    if (!pars) continue;
    for (const par of pars) {
      if (!result.has(par)) {
        result.set(par, { dist: curInfo.dist + 1, path: [...curInfo.path, par] });
        queue.push(par);
      }
    }
  }
  return result;
}

function describeIcelandicBloodKinship(dA, dB, pA, pB, lcaCount) {
  if (dA === 0 && dB === 0) return 'Sami einstaklingur';
  if (dA === 0 || dB === 0) {
    const gen = Math.max(dA, dB);
    const anc = dA === 0 ? pA : pB;
    const isF = String(anc?.sex || '').toUpperCase() === 'F';
    const labels = {
      1: isF ? 'Móðir / Barn' : 'Faðir / Barn',
      2: isF ? 'Amma / Barnabarn' : 'Afi / Barnabarn',
      3: isF ? 'Langamma / Langömmubarn' : 'Langafi / Langafabarn',
      4: isF ? 'Langalangamma' : 'Langalangafi'
    };
    return labels[gen] || `Beinn ættliður (${gen} kynslóðir á milli)`;
  }
  if (dA === 1 && dB === 1) {
    return lcaCount >= 2 ? 'Alsystkini' : 'Hálfsystkini';
  }
  if ((dA === 1 && dB === 2) || (dA === 2 && dB === 1)) {
    return 'Föður-/Móðursystkini og systkinabarn';
  }
  if (dA === dB) {
    const cousinMap = {
      2: 'Systkinabörn (2. liður)',
      3: 'Þremenningar (3. liður)',
      4: 'Fjórmenningar (4. liður)',
      5: 'Fimmmenningar (5. liður)',
      6: 'Sexmenningar (6. liður)',
      7: 'Sjömenningar (7. liður)',
      8: 'Áttmenningar (8. liður)',
      9: 'Nímenningar (9. liður)',
      10: 'Tímenningar (10. liður)'
    };
    return cousinMap[dA] || `Skyld í ${dA}. lið`;
  }
  const minD = Math.min(dA, dB);
  const maxD = Math.max(dA, dB);
  const diff = maxD - minD;
  if (minD === 1) {
    return `Bein hliðarætt (${maxD}. liður — systkini forföður)`;
  }
  const ordMap = { 2: 'öðrum', 3: 'þriðja', 4: 'fjórða', 5: 'fimmta', 6: 'sjötta', 7: 'sjöunda', 8: 'áttunda', 9: 'níunda', 10: 'tíunda' };
  if (ordMap[minD] && ordMap[maxD]) {
    return `Skyld í ${ordMap[minD]} og ${ordMap[maxD]} lið (${dA} ↔ ${dB})`;
  }
  const baseNames = { 2: 'Systkinabörn', 3: 'Þremenningar', 4: 'Fjórmenningar', 5: 'Fimmmenningar', 6: 'Sexmenningar', 7: 'Sjömenningar' };
  const base = baseNames[minD] || `${minD}. liður`;
  return `${base} + ${diff} kynslóð${diff > 1 ? 'ir' : ''} (${dA} ↔ ${dB} liðir)`;
}

function findUndirectedShortestPath(startId, endId, adjMap) {
  const visited = new Set([startId]);
  const parentEdge = new Map();
  const queue = [startId];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === endId) {
      const steps = [];
      let node = endId;
      while (node !== startId) {
        const pe = parentEdge.get(node);
        steps.unshift({ from: pe.from, to: node, type: pe.type });
        node = pe.from;
      }
      return steps;
    }
    for (const edge of (adjMap.get(cur) || [])) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        parentEdge.set(edge.to, { from: cur, type: edge.type });
        queue.push(edge.to);
      }
    }
  }
  return null;
}

function renderRelCalcNodePill(pid, highlight = false) {
  const p = relCalcGraphCache.peopleMap.get(pid);
  if (!p) return '';
  const yrs = formatLifespanCompact(p);
  return `
    <button type="button" class="rel-path-pill ${highlight ? 'highlight' : ''}" onclick="jumpFromRelCalc('${escapeHtmlSafe(pid)}')">
      <span>${renderRelTreeBadge(p)} ${escapeHtmlSafe(p.name || 'Óþekkt')}</span>
      ${yrs ? `<small>${escapeHtmlSafe(yrs)}</small>` : ''}
    </button>
  `;
}

function computeAndRenderRelationship() {
  const resEl = document.getElementById('rel-calc-result');
  if (!resEl) return;
  const idA = document.getElementById('rel-calc-id-a')?.value || '';
  const idB = document.getElementById('rel-calc-id-b')?.value || '';
  if (!idA || !idB) return;

  const { peopleMap, parentsMap, adjMap } = relCalcGraphCache;
  const pA = peopleMap.get(idA);
  const pB = peopleMap.get(idB);
  if (!pA || !pB) return;

  if (idA === idB) {
    resEl.innerHTML = `<div class="rel-calc-banner">Þetta er sami einstaklingurinn: <strong>${escapeHtmlSafe(pA.name)}</strong>.</div>`;
    return;
  }

  const areSpouses = (adjMap.get(idA) || []).some(e => e.to === idB && e.type === 'spouse');
  const ibActionsHtml = renderRelCalcIbActions(pA, pB);

  // 1. Check blood ancestors (Lowest Common Ancestors)
  const ancA = collectAncestorPaths(idA, parentsMap);
  const ancB = collectAncestorPaths(idB, parentsMap);
  const common = [];
  for (const [aid, infoA] of ancA.entries()) {
    if (ancB.has(aid)) {
      const infoB = ancB.get(aid);
      common.push({ id: aid, dA: infoA.dist, dB: infoB.dist, total: infoA.dist + infoB.dist, pathA: infoA.path, pathB: infoB.path });
    }
  }

  // Filter out ancestors whose child is ALSO a common ancestor (keep only minimal LCAs!)
  const minimalLCAs = common.filter(c => {
    for (const other of common) {
      if (other.id === c.id) continue;
      const otherPars = parentsMap.get(other.id);
      if (otherPars && otherPars.has(c.id)) return false;
      if (c.pathA.includes(other.id) && c.pathB.includes(other.id)) return false;
    }
    return true;
  }).sort((x, y) => x.total - y.total);

  if (minimalLCAs.length > 0) {
    const primary = minimalLCAs[0];
    const headline = describeIcelandicBloodKinship(primary.dA, primary.dB, pA, pB, minimalLCAs.length);
    const lcaHtml = minimalLCAs.slice(0, 6).map((lca, idx) => {
      const anc = peopleMap.get(lca.id);
      const colA = lca.pathA.slice().reverse().map((pid, i) => renderRelCalcNodePill(pid, i === 0 || pid === idA)).join('<span class="rel-arrow">↓</span>');
      const colB = lca.pathB.slice().reverse().map((pid, i) => renderRelCalcNodePill(pid, i === 0 || pid === idB)).join('<span class="rel-arrow">↓</span>');
      const isDirect = lca.dA === 0 || lca.dB === 0;
      const directChain = (lca.dA === 0 ? lca.pathB.slice().reverse() : lca.pathA.slice().reverse())
        .map(pid => renderRelCalcNodePill(pid, pid === idA || pid === idB))
        .join('<span class="rel-arrow">↓</span>');

      return `
        <div class="rel-lca-card">
          <div class="rel-lca-header">
            <span>🏛️ ${minimalLCAs.length > 1 ? `Sameiginlegur forfaðir #${idx + 1}: ` : 'Sameiginlegur forfaðir: '}<strong>${escapeHtmlSafe(anc?.name || '')}</strong></span>
            <span class="st-count-pill">${lca.dA} ↔ ${lca.dB} liðir</span>
          </div>
          ${isDirect ? `
            <div class="rel-direct-chain">${directChain}</div>
          ` : `
            <div class="rel-dual-paths">
              <div class="rel-path-col">
                <div class="rel-path-col-title">Leið til ${escapeHtmlSafe(pA.name.split(' ')[0])} (${lca.dA})</div>
                ${colA}
              </div>
              <div class="rel-path-col">
                <div class="rel-path-col-title">Leið til ${escapeHtmlSafe(pB.name.split(' ')[0])} (${lca.dB})</div>
                ${colB}
              </div>
            </div>
          `}
        </div>
      `;
    }).join('');

    resEl.innerHTML = `
      <div class="rel-calc-banner">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; flex-wrap:wrap;">
          <div class="rel-calc-headline">🧬 ${escapeHtmlSafe(headline)}${areSpouses ? ' • 💍 Makar' : ''}</div>
          <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
            <button type="button" class="pc-trace-btn" onclick="closeRelationshipCalcModal(); openDnaGeneticsModal('${escapeHtmlSafe(pA.id)}', '${escapeHtmlSafe(pB.id)}')">🧬 cM &amp; φ</button>
            <button type="button" class="pc-trace-btn" onclick="closeRelationshipCalcModal(); openPedigree2DModal({ mode: 'diamond', idA: '${escapeHtmlSafe(pA.id)}', idB: '${escapeHtmlSafe(pB.id)}' })">🕸️ Sjá 2D mynd</button>
          </div>
        </div>
        <div class="rel-calc-sub">${minimalLCAs.length > 1 ? `Fann ${minimalLCAs.length} sameiginlega forfeður/ættleiðir í grunni.` : 'Blóðskyldleiki staðfestur í gegnum beinan forföður.'}</div>
      </div>
      ${lcaHtml}
      ${ibActionsHtml}
    `;
    return;
  }

  // 2. Fallback: shortest connection including marriage / in-laws
  const steps = findUndirectedShortestPath(idA, idB, adjMap);
  if (steps && steps.length > 0) {
    const edgeLabels = { father: '↑ Faðir', mother: '↑ Móðir', child: '↓ Barn', spouse: '💍 Maki' };
    let chainHtml = renderRelCalcNodePill(idA, true);
    for (const st of steps) {
      chainHtml += `<span class="rel-edge-chip">${edgeLabels[st.type] || st.type}</span>`;
      chainHtml += renderRelCalcNodePill(st.to, st.to === idB);
    }
    resEl.innerHTML = `
      <div class="rel-calc-banner">
        <div class="rel-calc-headline">💍 Tengsl í gegnum hjónaband / fjölskyldu (${steps.length} skref)</div>
        <div class="rel-calc-sub">Enginn sameiginlegur blóðforfaðir fannst í okkar grunni ennþá — hér er stysta tengingin (eða sæktu blóðrakningu úr Íslendingabók hér að neðan):</div>
      </div>
      <div class="rel-direct-chain">${chainHtml}</div>
      ${ibActionsHtml}
    `;
    return;
  }

  resEl.innerHTML = `
    <div class="rel-calc-banner">
      <div class="rel-calc-headline">Engin tenging fannst í okkar grunni ennþá</div>
      <div class="rel-calc-sub">Þú getur rakið þau beint í Íslendingabók eða sent beiðni á p50 til að bæta ættleiðinni inn í Sögu:</div>
    </div>
    ${ibActionsHtml}
  `;
}
