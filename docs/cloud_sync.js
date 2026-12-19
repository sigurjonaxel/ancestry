// End-to-End Encrypted Cloud Sync for Saga (Firebase Auth + Cloud Firestore)
// All genealogy edits and phone photos are encrypted client-side with AES-256-GCM
// using the family password before ever leaving the browser.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  orderBy
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const FIREBASE_CONFIG = {
  projectId: 'saga-ancestry-2026',
  appId: '1:49726508813:web:1ebb9f5de64e7221832a44',
  storageBucket: 'saga-ancestry-2026.firebasestorage.app',
  apiKey: 'AIzaSyAKSwdXFiBbAJnV9dBDgKfyw-iqQv0lzno',
  authDomain: 'saga-ancestry-2026.firebaseapp.com',
  messagingSenderId: '49726508813'
};

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);

let activePassword = null;
let activeVaultId = null;
let activeVaultSaltB64 = null;
let keyCacheBySalt = new Map();
let cloudStatus = 'disconnected';

const CLIENT_ID_KEY = 'saga_cloud_client_id';
function getClientId() {
  let cid = localStorage.getItem(CLIENT_ID_KEY);
  if (!cid) {
    const rand = new Uint8Array(8);
    crypto.getRandomValues(rand);
    cid = 'c_' + Array.from(rand, b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(CLIENT_ID_KEY, cid);
  }
  return cid;
}

function bytesToB64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

async function getKeyForSalt(password, saltB64) {
  const cacheKey = `${saltB64}:${password.length}`;
  if (keyCacheBySalt.has(cacheKey)) return keyCacheBySalt.get(cacheKey);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: b64ToBytes(saltB64),
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  keyCacheBySalt.set(cacheKey, key);
  return key;
}

async function encryptPayload(obj) {
  const saltB64 = activeVaultSaltB64;
  const key = await getKeyForSalt(activePassword, saltB64);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(obj));
  const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    v: 1,
    ts: Date.now(),
    salt: saltB64,
    iv: bytesToB64(iv),
    ct: bytesToB64(new Uint8Array(ctBuf)),
    clientId: getClientId()
  };
}

async function decryptPayload(docData) {
  if (!docData || !docData.salt || !docData.iv || !docData.ct) return null;
  const key = await getKeyForSalt(activePassword, docData.salt);
  const ptBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64ToBytes(docData.iv) },
    key,
    b64ToBytes(docData.ct)
  );
  return JSON.parse(new TextDecoder('utf-8').decode(ptBuf));
}

function sanitizeDocId(raw) {
  return String(raw || '').replace(/[^A-Za-z0-9_@-]/g, '_').slice(0, 80);
}

function setCloudStatus(next) {
  cloudStatus = next;
  window.SAGA_CLOUD_STATUS = next;
  if (typeof window.updateCloudSyncIndicator === 'function') {
    window.updateCloudSyncIndicator(next);
  }
}

export async function initCloudSync(password) {
  activePassword = password;
  keyCacheBySalt.clear();
  activeVaultId = await sha256Hex('saga-vault-v1:' + password);
  // Deterministic 16-byte vault salt derived from vaultId (each write uses a unique random 12-byte IV)
  const saltBytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    saltBytes[i] = parseInt(activeVaultId.slice(i * 2, i * 2 + 2), 16);
  }
  activeVaultSaltB64 = bytesToB64(saltBytes);

  try {
    setCloudStatus('connecting');
    await signInAnonymously(auth);

    const opsRef = collection(db, 'vaults', activeVaultId, 'ops');
    const opsSnap = await getDocs(query(opsRef, orderBy('ts', 'asc')));
    const ops = [];
    for (const d of opsSnap.docs) {
      try {
        const dec = await decryptPayload(d.data());
        if (dec) ops.push(dec);
      } catch (e) {
        console.warn('Skipping undecryptable cloud op:', d.id);
      }
    }

    const avRef = collection(db, 'vaults', activeVaultId, 'avatars');
    const avSnap = await getDocs(avRef);
    const avatars = {};
    for (const d of avSnap.docs) {
      try {
        const dec = await decryptPayload(d.data());
        if (dec && dec.person_id && dec.avatar_url) {
          avatars[dec.person_id] = dec.avatar_url;
        }
      } catch (e) {
        console.warn('Skipping undecryptable cloud avatar:', d.id);
      }
    }

    setCloudStatus('connected');
    console.log(`☁️ Saga Cloud tengt! Sótti ${ops.length} breytingar og ${Object.keys(avatars).length} myndir.`);
    return { ops, avatars };
  } catch (err) {
    console.warn('Cloud sync unavailable (falling back to local browser storage):', err);
    setCloudStatus('offline');
    return { ops: [], avatars: {}, error: err };
  }
}

export async function pushCloudOp(opPayload) {
  if (!activeVaultId || !activePassword) return false;
  try {
    if (!auth.currentUser) await signInAnonymously(auth);
    const enc = await encryptPayload(opPayload);
    const rand = new Uint8Array(4);
    crypto.getRandomValues(rand);
    const suffix = Array.from(rand, b => b.toString(16).padStart(2, '0')).join('');
    const opId = `op_${enc.ts}_${suffix}`;
    await setDoc(doc(db, 'vaults', activeVaultId, 'ops', opId), enc);
    setCloudStatus('connected');
    return true;
  } catch (err) {
    console.warn('pushCloudOp failed:', err);
    setCloudStatus('offline');
    return false;
  }
}

export async function pushCloudAvatar(personId, dataUrl) {
  if (!activeVaultId || !activePassword) return false;
  try {
    if (!auth.currentUser) await signInAnonymously(auth);
    const docId = sanitizeDocId(personId);
    const ref = doc(db, 'vaults', activeVaultId, 'avatars', docId);
    if (!dataUrl) {
      await deleteDoc(ref);
    } else {
      const enc = await encryptPayload({ person_id: personId, avatar_url: dataUrl, ts: Date.now() });
      await setDoc(ref, enc);
    }
    setCloudStatus('connected');
    return true;
  } catch (err) {
    console.warn('pushCloudAvatar failed:', err);
    setCloudStatus('offline');
    return false;
  }
}

export function getCloudStatus() {
  return cloudStatus;
}

window.SAGA_CLOUD_SYNC = {
  initCloudSync,
  pushCloudOp,
  pushCloudAvatar,
  getCloudStatus
};
