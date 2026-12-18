/* Buscaminas — cuenta con Google, amigos y retos a duelo (Firebase Auth + Firestore). */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const cfg = window.BM_FIREBASE_CONFIG || {};
  const FB_VERSION = '10.14.1';
  const FB_BASE = 'https://www.gstatic.com/firebasejs/' + FB_VERSION + '/';
  const LS_ACCOUNT = 'bm.account.v1';
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const LEVEL_NAMES = {
    beginner: 'Principiante', intermediate: 'Intermedio', advanced: 'Avanzado',
    expert: 'Experto', master: 'Maestro',
  };
  const ONLINE_MS = 90000;
  const INVITE_TTL_MS = 20 * 60 * 1000;

  function loadJSON(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function appToast(msg) {
    if (window.BMApp && typeof BMApp.toast === 'function') BMApp.toast(msg);
  }
  function cleanNameLocal(v) {
    const s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
    return s && s !== 'Jugador' ? s : '';
  }
  function cleanProfileName(v) {
    const s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
    return s || 'Jugador';
  }
  function normalizeCode(v) {
    return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }
  function pairId(a, b) {
    return a < b ? a + '_' + b : b + '_' + a;
  }
  function safePhoto(url) {
    return (typeof url === 'string' && /^https?:\/\//i.test(url)) ? url : '';
  }
  function randomCode(len) {
    let s = '';
    for (let i = 0; i < (len || 6); i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    return s;
  }
  function levelName(k) { return LEVEL_NAMES[k] || 'Intermedio'; }

  const savedAccountHint = loadJSON(LS_ACCOUNT, null) || {};
  const A = {
    app: null, auth: null, db: null, ownerUid: savedAccountHint.ownerUid || '',
    loading: null, fbReady: false, authGen: 0,
    user: null, profile: null, userLoading: false, signingIn: false,
    requests: new Map(), friendships: new Map(), friendProfiles: new Map(), invites: new Map(),
    reqUnsub: null, friendsUnsub: null, invitesUnsub: null, friendUnsubs: new Map(),
    firstReqSnap: true, presenceTimer: null, syncTimer: null, lastSyncedData: '',
    overlayOpen: false, error: '', formMsg: '', formOk: false,
    pendingAdd: '', clearAddInput: false, actionBusy: false, inviteBusy: false,
    activeInviteId: '',
  };

  function friendlyError(e) {
    const msg = (e && (e.code || e.message)) ? String(e.code || '') + ' ' + String(e.message || '') : '';
    if (/operation-not-allowed/i.test(msg)) return 'El inicio de sesión con Google no está habilitado en Firebase (Authentication → Sign-in method → Google).';
    if (/unauthorized-domain/i.test(msg)) return 'Este dominio no está autorizado en Firebase Authentication (Authentication → Settings → Authorized domains).';
    if (/referer|api-key-not-valid|api key not valid/i.test(msg)) return 'La clave web de Firebase no admite este dominio. Revisa las restricciones de la clave en Google Cloud.';
    if (/permission-denied|insufficient permissions|missing or insufficient/i.test(msg)) return 'Firestore ha rechazado la operación. Revisa que las reglas de seguridad estén publicadas.';
    if (/unavailable|network|offline|failed to fetch/i.test(msg)) return 'Sin conexión con Firebase. Comprueba tu conexión a internet e inténtalo de nuevo.';
    if (/popup-closed-by-user|cancelled-popup-request/i.test(msg)) return 'Inicio de sesión cancelado.';
    if (/popup-blocked/i.test(msg)) return 'El navegador bloqueó la ventana de Google. Inténtalo de nuevo.';
    return (e && e.message) ? String(e.message) : 'No se pudo completar la operación.';
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = Array.from(document.scripts || []).find((s) => s.src === src);
      if (existing) {
        if (existing.dataset.loaded === '1') resolve();
        else {
          existing.addEventListener('load', () => resolve(), { once: true });
          existing.addEventListener('error', () => reject(new Error('No se pudo cargar Firebase.')), { once: true });
        }
        return;
      }
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => { s.dataset.loaded = '1'; resolve(); };
      s.onerror = () => reject(new Error('No se pudo cargar Firebase. Comprueba tu conexión.'));
      document.head.appendChild(s);
    });
  }

  async function ensureFirebase() {
    if (A.db && A.auth) return;
    if (A.loading) return A.loading;
    A.loading = (async () => {
      if (!cfg || !cfg.apiKey || !cfg.projectId || /REPLACE/i.test(String(cfg.apiKey))) {
        throw new Error('Firebase no está configurado.');
      }
      if (!window.firebase || typeof window.firebase.initializeApp !== 'function') {
        await loadScript(FB_BASE + 'firebase-app-compat.js');
      }
      if (!window.firebase.auth) await loadScript(FB_BASE + 'firebase-auth-compat.js');
      if (!window.firebase.firestore) await loadScript(FB_BASE + 'firebase-firestore-compat.js');
      if (!A.app) {
        A.app = (window.firebase.apps && window.firebase.apps.length) ? window.firebase.app() : window.firebase.initializeApp(cfg);
        A.auth = window.firebase.auth();
        A.auth.languageCode = 'es';
        A.db = window.firebase.firestore();
        A.auth.onAuthStateChanged((u) => {
          handleAuthState(u).catch((e) => {
            A.fbReady = true; A.userLoading = false; A.error = friendlyError(e);
            console.error(e);
            renderAccount(); updateMenuLabel();
          });
        });
      }
    })().catch((e) => { A.loading = null; throw e; });
    return A.loading;
  }

  // ---------- datos locales: vinculación automática y sincronización ----------
  function mergeStats(local, remote) {
    const out = {};
    const keys = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
    keys.forEach((k) => {
      const a = local && local[k], b = remote && remote[k];
      if (!a || typeof a !== 'object') { if (b && typeof b === 'object') out[k] = b; return; }
      if (!b || typeof b !== 'object') { out[k] = a; return; }
      const ap = Number(a.played) || 0, bp = Number(b.played) || 0;
      if (ap !== bp) { out[k] = ap > bp ? a : b; return; }
      const bests = [a.best, b.best].map((v) => (v == null || !isFinite(Number(v))) ? null : Number(v)).filter((v) => v != null);
      out[k] = {
        played: ap,
        won: Math.max(Number(a.won) || 0, Number(b.won) || 0),
        streak: Math.max(Number(a.streak) || 0, Number(b.streak) || 0),
        bestStreak: Math.max(Number(a.bestStreak) || 0, Number(b.bestStreak) || 0),
        best: bests.length ? Math.min.apply(null, bests) : null,
      };
    });
    return out;
  }
  function mergeHistory(local, remote) {
    const out = {};
    [local, remote].forEach((map) => {
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach((day) => {
        const r = map[day];
        if (!r || typeof r !== 'object' || r.day !== day) return;
        const prev = out[day];
        if (!prev || (Number(r.at) || 0) >= (Number(prev.at) || 0)) out[day] = r;
      });
    });
    const keys = Object.keys(out).sort();
    if (keys.length > 90) keys.slice(0, keys.length - 90).forEach((k) => delete out[k]);
    return out;
  }

  async function generateUniqueCode() {
    for (let i = 0; i < 8; i++) {
      const code = randomCode(6);
      const snap = await A.db.collection('bmProfiles').where('friendCode', '==', code).limit(1).get();
      if (snap.empty) return code;
    }
    throw new Error('No se pudo generar un código de amigo. Inténtalo de nuevo.');
  }

  async function syncUserProfile(user) {
    const uid = user.uid;
    const pRef = A.db.collection('bmProfiles').doc(uid);
    const dRef = A.db.collection('bmUserData').doc(uid);
    const [pSnap, dSnap] = await Promise.all([pRef.get(), dRef.get()]);
    const existingP = pSnap.exists ? pSnap.data() : null;
    const existingD = dSnap.exists ? dSnap.data() : null;
    const local = (window.BMApp && typeof BMApp.getLocalAccountData === 'function') ? BMApp.getLocalAccountData() : {};
    const linkLocal = !A.ownerUid || A.ownerUid === uid;
    let friendCode = existingP && typeof existingP.friendCode === 'string' && existingP.friendCode.length === 6 ? existingP.friendCode : '';
    if (!friendCode) friendCode = await generateUniqueCode();
    const localName = linkLocal ? cleanNameLocal(local.name) : '';
    const name = localName || cleanLocalProfileName(existingP && existingP.name) || cleanProfileName(user.displayName);
    const mergedStats = linkLocal ? mergeStats(local.stats || {}, existingD && existingD.stats) : (existingD && existingD.stats) || {};
    const mergedHistory = linkLocal ? mergeHistory(local.dailyHistory || {}, existingD && existingD.history) : (existingD && existingD.history) || {};
    const now = Date.now();
    const profile = {
      uid: uid,
      name: cleanProfileName(name),
      photoURL: safePhoto(user.photoURL) || safePhoto(existingP && existingP.photoURL),
      friendCode: friendCode,
      createdAt: (existingP && Number(existingP.createdAt)) || now,
      updatedAt: now,
      lastSeen: now,
    };
    await Promise.all([
      pRef.set(profile, { merge: true }),
      dRef.set({ stats: mergedStats, history: mergedHistory, updatedAt: now }),
    ]);
    A.lastSyncedData = JSON.stringify({ stats: mergedStats, history: mergedHistory });
    A.ownerUid = uid;
    if (window.BMApp && typeof BMApp.applyAccountData === 'function') {
      BMApp.applyAccountData({ stats: mergedStats, dailyHistory: mergedHistory, name: profile.name });
    }
    return profile;
  }
  function cleanLocalProfileName(v) {
    const s = String(v == null ? '' : v).trim().slice(0, 16);
    return s || '';
  }

  function scheduleDataSync() {
    if (!A.user || !A.profile) return;
    if (A.syncTimer) clearTimeout(A.syncTimer);
    A.syncTimer = setTimeout(() => { A.syncTimer = null; syncDataNow(); }, 1200);
  }
  async function syncDataNow() {
    if (!A.user || !A.profile || !window.BMApp || typeof BMApp.getLocalAccountData !== 'function') return;
    const local = BMApp.getLocalAccountData();
    const data = { stats: local.stats || {}, history: local.dailyHistory || {} };
    const serialized = JSON.stringify(data);
    if (serialized !== A.lastSyncedData) {
      try {
        await A.db.collection('bmUserData').doc(A.user.uid).set({ stats: data.stats, history: data.history, updatedAt: Date.now() });
        A.lastSyncedData = serialized;
      } catch (e) { /* se reintentará en el próximo cambio */ }
    }
    const localName = cleanNameLocal(local.name);
    if (localName && A.profile.name !== localName) {
      A.profile.name = localName;
      try {
        await A.db.collection('bmProfiles').doc(A.user.uid).set({ name: localName, updatedAt: Date.now() }, { merge: true });
      } catch (e) {}
    }
  }

  // ---------- listeners en tiempo real ----------
  function cleanupUserListeners() {
    ['reqUnsub', 'friendsUnsub', 'invitesUnsub'].forEach((k) => {
      if (A[k]) { try { A[k](); } catch (e) {} A[k] = null; }
    });
    A.friendUnsubs.forEach((un) => { try { un(); } catch (e) {} });
    A.friendUnsubs.clear();
    if (A.presenceTimer) { clearInterval(A.presenceTimer); A.presenceTimer = null; }
    if (A.syncTimer) { clearTimeout(A.syncTimer); A.syncTimer = null; }
  }

  function updateMenuLabel() {
    const el = $('#menu-account-sub'); if (!el) return;
    if (A.profile) {
      const n = A.requests.size;
      el.textContent = A.profile.name + (n ? ' · ' + n + (n === 1 ? ' solicitud' : ' solicitudes') : ' · amigos y código');
    } else if (A.userLoading) el.textContent = 'Conectando con tu cuenta…';
    else if (A.user) el.textContent = (A.user.displayName || 'Cuenta de Google') + ' · amigos';
    else el.textContent = 'Inicia sesión con Google';
  }

  function handleAuthState(user) {
    const gen = ++A.authGen;
    A.fbReady = true;
    A.signingIn = false;
    cleanupUserListeners();
    if (!user) {
      A.user = null; A.profile = null; A.userLoading = false;
      A.requests.clear(); A.friendships.clear(); A.friendProfiles.clear(); A.invites.clear();
      A.lastSyncedData = '';
      saveJSON(LS_ACCOUNT, { signed: false, ownerUid: A.ownerUid });
      hideInviteBanner();
      updateMenuLabel(); renderAccount();
      return Promise.resolve();
    }
    A.user = user;
    A.profile = null; A.userLoading = true;
    saveJSON(LS_ACCOUNT, { signed: true, ownerUid: A.ownerUid || '' });
    updateMenuLabel(); renderAccount();
    return (async () => {
      try {
        const profile = await syncUserProfile(user);
        if (gen !== A.authGen) return;
        A.profile = profile; A.userLoading = false;
        saveJSON(LS_ACCOUNT, { signed: true, ownerUid: A.ownerUid });
        subscribeRequests(); subscribeFriends(); subscribeInvites(); startPresence();
      } catch (e) {
        if (gen !== A.authGen) return;
        A.userLoading = false;
        A.error = friendlyError(e);
        console.error(e);
      }
      updateMenuLabel(); renderAccount();
    })();
  }

  function subscribeRequests() {
    const uid = A.user.uid;
    A.firstReqSnap = true;
    A.reqUnsub = A.db.collection('bmInbox').doc(uid).collection('requests').onSnapshot((snap) => {
      const prev = new Set(A.requests.keys());
      A.requests.clear();
      snap.forEach((d) => {
        const v = d.data() || {};
        A.requests.set(d.id, { id: d.id, fromUid: v.fromUid || d.id, name: cleanProfileName(v.name), photoURL: safePhoto(v.photoURL), createdAt: Number(v.createdAt) || 0 });
      });
      if (!A.firstReqSnap) {
        A.requests.forEach((r, id) => {
          if (!prev.has(id)) appToast('Nueva solicitud de amistad de ' + r.name);
        });
      }
      A.firstReqSnap = false;
      updateMenuLabel();
      if (A.overlayOpen) renderAccount();
    }, (err) => {
      console.warn(err);
      if (A.overlayOpen) { A.error = friendlyError(err); renderAccount(); }
    });
  }

  function subscribeFriends() {
    const uid = A.user.uid;
    A.friendsUnsub = A.db.collection('bmFriendships').where('users', 'array-contains', uid).onSnapshot((snap) => {
      A.friendships.clear();
      snap.forEach((d) => {
        const v = d.data() || {};
        if (!Array.isArray(v.users) || v.users.length !== 2) return;
        const other = v.users[0] === uid ? v.users[1] : v.users[0];
        if (!other || other === uid) return;
        A.friendships.set(d.id, { id: d.id, otherUid: other, createdAt: Number(v.createdAt) || 0 });
      });
      syncFriendProfiles();
      if (A.overlayOpen) renderAccount();
    }, (err) => {
      console.warn(err);
      if (A.overlayOpen) { A.error = friendlyError(err); renderAccount(); }
    });
  }

  function syncFriendProfiles() {
    const needed = new Set(Array.from(A.friendships.values()).map((f) => f.otherUid));
    A.friendUnsubs.forEach((unsub, uid) => {
      if (!needed.has(uid)) {
        try { unsub(); } catch (e) {}
        A.friendUnsubs.delete(uid);
        A.friendProfiles.delete(uid);
      }
    });
    needed.forEach((uid) => {
      if (A.friendUnsubs.has(uid)) return;
      const unsub = A.db.collection('bmProfiles').doc(uid).onSnapshot((d) => {
        if (d.exists) {
          const v = d.data() || {};
          A.friendProfiles.set(uid, { uid: uid, name: cleanProfileName(v.name), photoURL: safePhoto(v.photoURL), friendCode: v.friendCode || '', lastSeen: Number(v.lastSeen) || 0 });
        } else {
          A.friendProfiles.set(uid, { uid: uid, name: 'Jugador', photoURL: '', friendCode: '', lastSeen: 0 });
        }
        if (A.overlayOpen) renderAccount();
      }, () => {});
      A.friendUnsubs.set(uid, unsub);
    });
  }

  function subscribeInvites() {
    const uid = A.user.uid;
    A.invitesUnsub = A.db.collection('bmInbox').doc(uid).collection('duelInvites').onSnapshot((snap) => {
      const now = Date.now();
      A.invites.clear();
      snap.forEach((d) => {
        const v = d.data() || {};
        if (!v.code || v.fromUid === uid || !/^[A-Z]{4}$/.test(String(v.code))) return;
        if (now - (Number(v.createdAt) || 0) > INVITE_TTL_MS) return;
        A.invites.set(d.id, {
          id: d.id, fromUid: v.fromUid || '', fromName: cleanProfileName(v.fromName),
          code: String(v.code), level: v.level || 'intermediate', createdAt: Number(v.createdAt) || 0,
        });
      });
      updateInviteBanner();
    }, (err) => { console.warn(err); });
  }

  function touchPresence() {
    if (!A.user || !A.profile) return;
    const now = Date.now();
    A.profile.lastSeen = now;
    A.db.collection('bmProfiles').doc(A.user.uid).set({ lastSeen: now }, { merge: true }).catch(() => {});
  }
  function startPresence() {
    if (A.presenceTimer) clearInterval(A.presenceTimer);
    touchPresence();
    A.presenceTimer = setInterval(() => { if (!document.hidden) touchPresence(); }, 45000);
  }

  // ---------- acciones de amistad y duelos ----------
  function clearFormMsg() { A.formMsg = ''; A.formOk = false; }

  async function signInGoogle() {
    if (A.signingIn) return;
    A.error = ''; A.signingIn = true; renderAccount();
    try {
      await ensureFirebase();
      if (!A.auth) await new Promise((r) => setTimeout(r, 150));
      const provider = new window.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await A.auth.signInWithPopup(provider);
      } catch (e) {
        const c = (e && e.code) || '';
        if (c === 'auth/popup-blocked' || c === 'auth/operation-not-supported-in-this-environment' || c === 'auth/argument-error') {
          try { sessionStorage.setItem('bm.auth.redirect', '1'); } catch (err) {}
          await A.auth.signInWithRedirect(provider);
          return;
        }
        throw e;
      }
    } catch (e) {
      A.error = friendlyError(e);
      A.signingIn = false;
      renderAccount(); updateMenuLabel();
    }
  }

  async function signOutAccount() {
    A.error = ''; clearFormMsg();
    A.actionBusy = true; renderAccount();
    try {
      if (A.auth) await A.auth.signOut();
    } catch (e) { A.error = friendlyError(e); }
    A.actionBusy = false;
    renderAccount(); updateMenuLabel();
  }

  async function acceptRequest(fromUid) {
    if (!A.user || !A.profile || A.actionBusy) return;
    const req = A.requests.get(fromUid);
    if (!req) return;
    const uid = A.user.uid;
    const pair = pairId(uid, fromUid);
    const friendshipRef = A.db.collection('bmFriendships').doc(pair);
    A.actionBusy = true; clearFormMsg(); renderAccount();
    try {
      let exists = false;
      try { const fs = await friendshipRef.get(); exists = fs.exists; } catch (e) { exists = false; }
      if (!exists) {
        await friendshipRef.set({
          users: uid < fromUid ? [uid, fromUid] : [fromUid, uid],
          pair: pair,
          acceptedBy: uid,
          acceptedFrom: fromUid,
          createdAt: Date.now(),
        });
      }
      await A.db.collection('bmInbox').doc(uid).collection('requests').doc(fromUid).delete();
      A.formMsg = 'Ahora sois amigos.'; A.formOk = true;
    } catch (e) {
      A.formMsg = friendlyError(e); A.formOk = false;
      console.warn(e);
    }
    A.actionBusy = false; renderAccount(); updateMenuLabel();
  }

  async function rejectRequest(fromUid) {
    if (!A.user || A.actionBusy) return;
    A.actionBusy = true; clearFormMsg(); renderAccount();
    try {
      await A.db.collection('bmInbox').doc(A.user.uid).collection('requests').doc(fromUid).delete();
    } catch (e) { A.formMsg = friendlyError(e); A.formOk = false; }
    A.actionBusy = false; renderAccount(); updateMenuLabel();
  }

  async function addFriendByCode(rawInput) {
    if (!A.user || !A.profile || A.actionBusy) return;
    const code = normalizeCode(rawInput);
    if (code.length !== 6) { A.formMsg = 'El código de amigo tiene 6 caracteres.'; A.formOk = false; renderAccount(); return; }
    if (code === A.profile.friendCode) { A.formMsg = 'Ese es tu propio código.'; A.formOk = false; renderAccount(); return; }
    const uid = A.user.uid;
    A.actionBusy = true; clearFormMsg(); renderAccount();
    try {
      const snap = await A.db.collection('bmProfiles').where('friendCode', '==', code).limit(1).get();
      if (snap.empty) throw new Error('No existe ningún jugador con ese código.');
      const targetDoc = snap.docs[0];
      const target = targetDoc.data() || {};
      const toUid = target.uid || targetDoc.id;
      if (toUid === uid) throw new Error('Ese es tu propio código.');
      const pair = pairId(uid, toUid);
      const friendshipRef = A.db.collection('bmFriendships').doc(pair);
      let exists = false;
      try { const fSnap = await friendshipRef.get(); exists = fSnap.exists; } catch (e) { exists = false; }
      if (exists) throw new Error('Ya sois amigos.');
      const inRef = A.db.collection('bmInbox').doc(uid).collection('requests').doc(toUid);
      let incoming = null;
      try { const inSnap = await inRef.get(); if (inSnap.exists) incoming = inSnap.data() || {}; } catch (e) {}
      if (incoming) {
        let inExists = false;
        try { const fs = await friendshipRef.get(); inExists = fs.exists; } catch (e) { inExists = false; }
        if (!inExists) {
          await friendshipRef.set({
            users: uid < toUid ? [uid, toUid] : [toUid, uid],
            pair: pair, acceptedBy: uid, acceptedFrom: toUid, createdAt: Date.now(),
          });
        }
        await inRef.delete();
        A.formMsg = 'Ahora sois amigos.'; A.formOk = true;
      } else {
        const outRef = A.db.collection('bmInbox').doc(toUid).collection('requests').doc(uid);
        let outgoing = false;
        try { const oSnap = await outRef.get(); outgoing = oSnap.exists; } catch (e) {}
        if (outgoing) throw new Error('Ya has enviado una solicitud a este jugador.');
        await outRef.set({
          fromUid: uid,
          name: A.profile.name,
          photoURL: A.profile.photoURL || '',
          createdAt: Date.now(),
        });
        A.formMsg = 'Solicitud enviada a ' + cleanProfileName(target.name) + '.';
        A.formOk = true;
      }
      A.pendingAdd = '';
      A.clearAddInput = true;
    } catch (e) {
      A.formMsg = friendlyError(e); A.formOk = false;
      console.warn(e);
    }
    A.actionBusy = false; renderAccount();
  }

  async function challengeFriend(friendUid) {
    if (!A.user || !A.profile || A.actionBusy) return;
    const friendProfile = A.friendProfiles.get(friendUid) || {};
    const friendName = cleanProfileName(friendProfile.name || 'tu amigo');
    A.actionBusy = true; clearFormMsg(); A.formMsg = 'Creando sala para ' + friendName + '…'; A.formOk = true; renderAccount();
    try {
      const info = await window.BMApp.startAccountDuel(A.profile.name);
      if (!info || !info.code) throw new Error('No se pudo crear la sala.');
      await A.db.collection('bmInbox').doc(friendUid).collection('duelInvites').add({
        fromUid: A.user.uid,
        fromName: A.profile.name,
        toUid: friendUid,
        code: info.code,
        level: info.level || 'intermediate',
        createdAt: Date.now(),
      });
      appToast('Reto enviado a ' + friendName);
      A.formMsg = ''; A.formOk = false; A.actionBusy = false;
      if (A.overlayOpen) window.BMApp.closeOverlay('ov-account', true);
      A.overlayOpen = false;
      return;
    } catch (e) {
      A.formMsg = friendlyError(e); A.formOk = false;
      console.warn(e);
    }
    A.actionBusy = false;
    if (A.overlayOpen) renderAccount();
  }

  // ---------- invitación a duelo recibida ----------
  function hideInviteBanner() {
    const b = $('#duel-invite-banner'); if (b) b.hidden = true;
    A.activeInviteId = '';
  }
  function activeInviteList() {
    return Array.from(A.invites.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  function updateInviteBanner() {
    const banner = $('#duel-invite-banner'); if (!banner) return;
    const can = !window.BMApp || typeof BMApp.canAcceptDuelInvite !== 'function' || BMApp.canAcceptDuelInvite();
    const list = activeInviteList();
    if (!can || !list.length || A.inviteBusy) { hideInviteBanner(); return; }
    const inv = list[0];
    if (A.activeInviteId !== inv.id) {
      A.activeInviteId = inv.id;
      const title = $('#invite-title'), sub = $('#invite-sub');
      if (title) title.textContent = inv.fromName + ' te reta a un duelo';
      if (sub) sub.textContent = levelName(inv.level) + ' · mismo campo para los dos';
    }
    banner.hidden = false;
  }
  async function acceptActiveInvite() {
    if (A.inviteBusy || !A.user || !A.profile) return;
    const list = activeInviteList();
    if (!list.length) { hideInviteBanner(); return; }
    const inv = list[0];
    A.inviteBusy = true;
    const banner = $('#duel-invite-banner'); if (banner) banner.hidden = true;
    try {
      await A.db.collection('bmInbox').doc(A.user.uid).collection('duelInvites').doc(inv.id).delete().catch(() => {});
      A.invites.delete(inv.id);
      await window.BMApp.acceptAccountDuel(inv.code, A.profile.name);
    } catch (e) {
      appToast(friendlyError(e));
      console.warn(e);
    }
    A.inviteBusy = false;
    updateInviteBanner();
  }
  async function dismissActiveInvite() {
    if (A.inviteBusy || !A.user) return;
    const list = activeInviteList();
    if (!list.length) { hideInviteBanner(); return; }
    const inv = list[0];
    A.inviteBusy = true;
    try {
      await A.db.collection('bmInbox').doc(A.user.uid).collection('duelInvites').doc(inv.id).delete();
      A.invites.delete(inv.id);
    } catch (e) {}
    A.inviteBusy = false;
    updateInviteBanner();
  }

  // ---------- interfaz ----------
  function avatarHtml(name, photoUrl) {
    const u = safePhoto(photoUrl);
    if (u) return '<img class="acc-avatar" src="' + escapeHtml(u) + '" alt="" referrerpolicy="no-referrer">';
    const ch = (String(name || '?').trim()[0] || '?').toUpperCase();
    return '<span class="acc-avatar" aria-hidden="true">' + escapeHtml(ch) + '</span>';
  }
  function isOnline(profile) {
    return !!profile && (Date.now() - (Number(profile.lastSeen) || 0)) < ONLINE_MS;
  }
  function friendLink() {
    const code = A.profile ? A.profile.friendCode : '';
    const basePath = location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
    return location.origin + basePath + '?amigo=' + code;
  }
  async function copyTextAccount(text, okMsg) {
    let ok = false;
    if (window.BMApp && typeof BMApp.copyText === 'function') ok = await BMApp.copyText(text);
    else {
      try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {}
    }
    appToast(ok ? okMsg : 'No se pudo copiar. Mantén pulsado para copiar.');
  }

  function renderSignedOut() {
    let html = '';
    if (A.pendingAdd) html += '<p class="acc-note acc-pending">Te han invitado a añadir el código de amigo <strong>' + escapeHtml(A.pendingAdd) + '</strong>. Inicia sesión para continuar.</p>';
    if (A.error) html += '<p class="acc-msg error">' + escapeHtml(A.error) + '</p>';
    html += '<div class="acc-intro"><p>Entra con tu cuenta de Google para añadir amigos y retarlos a duelo. Tu nombre, récords e historial de este navegador se vincularán automáticamente.</p>' +
      '<button type="button" class="btn btn-primary btn-block acc-google" id="acc-google" ' + (A.signingIn ? 'disabled' : '') + '>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.8 3-4.3 3-7.4z"/><path fill="currentColor" d="M12 22c2.7 0 5-.9 6.7-2.4l-3.2-2.5c-.9.6-2 1-3.5 1-2.7 0-5-1.8-5.8-4.3H3v2.6A10 10 0 0 0 12 22z"/><path fill="currentColor" d="M6.2 13.8a6 6 0 0 1 0-3.6V7.6H3a10 10 0 0 0 0 8.8l3.2-2.6z"/><path fill="currentColor" d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.9A9.8 9.8 0 0 0 12 2a10 10 0 0 0-9 5.6l3.2 2.6C7 7.7 9.3 6 12 6z"/></svg>' +
      (A.signingIn ? 'Conectando con Google…' : 'Iniciar sesión con Google') + '</button>' +
      '<button type="button" class="btn-ghost btn-small acc-skip" data-acc="close">Seguir como invitado</button></div>' +
      '<p class="acc-note">Solo se guardan tu nombre, foto, récords e historial para los amigos. Sin cuentas de pago ni publicidad.</p>';
    return html;
  }

  function renderSignedIn() {
    const p = A.profile;
    if (A.userLoading && !p) {
      return '<p class="acc-loading">Conectando con tu cuenta de Google…</p>' + (A.error ? '<p class="acc-msg error">' + escapeHtml(A.error) + '</p>' : '');
    }
    if (!p) {
      return (A.error ? '<p class="acc-msg error">' + escapeHtml(A.error) + '</p>' : '') +
        '<p class="acc-loading">Preparando tu cuenta…</p>';
    }
    let html = '';
    if (A.error) html += '<p class="acc-msg error">' + escapeHtml(A.error) + '</p>';
    html += '<div class="acc-card acc-profile">' + avatarHtml(p.name, p.photoURL) +
      '<div class="acc-name"><strong>' + escapeHtml(p.name) + '</strong><small>' + escapeHtml(A.user && A.user.email ? A.user.email : 'Cuenta de Google') + '</small></div>' +
      '<button type="button" class="btn-ghost btn-small" data-acc="signout" ' + (A.actionBusy ? 'disabled' : '') + '>Cerrar sesión</button></div>';
    html += '<div class="acc-card"><span class="acc-label">Tu código de amigo</span>' +
      '<div class="acc-code-row"><strong class="acc-code" id="acc-my-code">' + escapeHtml(p.friendCode) + '</strong>' +
      '<button type="button" class="btn btn-secondary btn-small" data-acc="copy-code">Copiar código</button></div>' +
      '<button type="button" class="btn-ghost btn-small" data-acc="copy-link">Copiar enlace de amistad</button>' +
      '<p class="acc-note">Comparte tu código o enlace; cuando te añadan verás aquí la solicitud.</p></div>';
    html += '<div class="acc-card"><label class="acc-label" for="acc-add-code">Añadir amigo por código</label>' +
      '<form id="acc-add-form" class="acc-add-form" novalidate><input id="acc-add-code" class="acc-code-input" type="text" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CÓDIGO" value="' + escapeHtml(A.pendingAdd || '') + '">' +
      '<button type="submit" class="btn btn-primary btn-small" id="acc-add-btn" ' + (A.actionBusy ? 'disabled' : '') + '>Añadir</button></form>' +
      '<p class="acc-msg ' + (A.formOk ? 'ok' : 'error') + '" id="acc-msg"' + (A.formMsg ? '' : ' hidden') + '>' + escapeHtml(A.formMsg) + '</p></div>';
    if (A.requests.size) {
      const list = Array.from(A.requests.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      html += '<section class="acc-section"><h4>Solicitudes de amistad <span>' + list.length + '</span></h4><ul class="acc-list">';
      list.forEach((r) => {
        html += '<li class="acc-row">' + avatarHtml(r.name, r.photoURL) +
          '<div class="acc-row-info"><strong>' + escapeHtml(r.name) + '</strong><small>quiere ser tu amigo</small></div>' +
          '<div class="acc-row-actions"><button type="button" class="btn btn-primary btn-small" data-acc="accept" data-uid="' + escapeHtml(r.fromUid) + '" ' + (A.actionBusy ? 'disabled' : '') + '>Aceptar</button>' +
          '<button type="button" class="btn-ghost btn-small" data-acc="reject" data-uid="' + escapeHtml(r.fromUid) + '" ' + (A.actionBusy ? 'disabled' : '') + '>Rechazar</button></div></li>';
      });
      html += '</ul></section>';
    }
    const friends = Array.from(A.friendships.values()).map((f) => {
      const fp = A.friendProfiles.get(f.otherUid) || { uid: f.otherUid, name: 'Cargando…', photoURL: '', lastSeen: 0 };
      return { friendship: f, profile: fp };
    }).sort((a, b) => {
      const on = (isOnline(b.profile) ? 1 : 0) - (isOnline(a.profile) ? 1 : 0);
      if (on) return on;
      return String(a.profile.name).localeCompare(String(b.profile.name), 'es');
    });
    html += '<section class="acc-section"><h4>Amigos <span>' + friends.length + '</span></h4>';
    if (!friends.length) {
      html += '<p class="acc-empty">Aún no tienes amigos. Comparte tu código o enlace para que te añadan.</p>';
    } else {
      html += '<ul class="acc-list">';
      friends.forEach(({ friendship, profile }) => {
        const online = isOnline(profile);
        html += '<li class="acc-row">' + avatarHtml(profile.name, profile.photoURL) +
          '<div class="acc-row-info"><strong>' + escapeHtml(profile.name) + '</strong><small class="' + (online ? 'acc-online' : '') + '"><i></i>' + (online ? 'En línea' : 'Sin conexión') + '</small></div>' +
          '<div class="acc-row-actions"><button type="button" class="btn btn-primary btn-small" data-acc="duel" data-uid="' + escapeHtml(friendship.otherUid) + '" ' + (A.actionBusy ? 'disabled' : '') + '>Retar a duelo</button></div></li>';
      });
      html += '</ul>';
    }
    html += '</section>';
    html += '<p class="acc-note">Los retos a duelo se crean con tu dificultad de duelo actual y le llegan al amigo al instante.</p>';
    return html;
  }

  function renderAccount() {
    const body = $('#account-body'); if (!body) return;
    const oldInput = $('#acc-add-code');
    const oldVal = oldInput ? oldInput.value : '';
    const oldFocus = oldInput && document.activeElement === oldInput;
    const oldPos = oldInput && typeof oldInput.selectionStart === 'number' ? oldInput.selectionStart : null;
    let html;
    if (!A.fbReady && !A.error) html = '<p class="acc-loading">Cargando cuenta…</p>';
    else if (!A.user) html = renderSignedOut();
    else html = renderSignedIn();
    body.innerHTML = html;
    const input = $('#acc-add-code');
    if (input) {
      if (A.clearAddInput) { input.value = ''; A.clearAddInput = false; }
      else if (oldVal) input.value = oldVal;
      else if (A.pendingAdd && !input.value) input.value = A.pendingAdd;
      if (oldFocus) {
        try {
          input.focus();
          const pos = oldPos == null ? input.value.length : Math.min(oldPos, input.value.length);
          input.setSelectionRange(pos, pos);
        } catch (e) {}
      }
    }
  }

  function openAccountOverlay() {
    const ov = $('#ov-account'); if (!ov) return;
    A.error = ''; clearFormMsg();
    A.overlayOpen = true;
    if (window.BMApp && typeof BMApp.openOverlay === 'function') BMApp.openOverlay('ov-account');
    renderAccount();
    ensureFirebase()
      .then(() => { if (!A.fbReady) A.fbReady = true; renderAccount(); })
      .catch((e) => { A.error = friendlyError(e); A.fbReady = true; renderAccount(); });
  }

  function cleanFriendUrl() {
    try {
      const u = new URL(location.href);
      if (!u.searchParams.has('amigo') && !u.searchParams.has('friend')) return;
      u.searchParams.delete('amigo'); u.searchParams.delete('friend');
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    } catch (e) {}
  }

  function bindUi() {
    const menuBtn = $('#menu-account');
    if (menuBtn) menuBtn.addEventListener('click', () => {
      if (window.BMApp && typeof BMApp.closeOverlay === 'function') BMApp.closeOverlay('ov-menu', true);
      openAccountOverlay();
    });
    const ov = $('#ov-account');
    if (ov) {
      ov.addEventListener('click', (e) => {
        const b = e.target && e.target.closest ? e.target.closest('button[data-acc]') : null;
        if (!b || b.disabled) return;
        const act = b.dataset.acc;
        if (act === 'close') { if (window.BMApp) BMApp.closeOverlay('ov-account'); A.overlayOpen = false; return; }
        if (act === 'signout') { signOutAccount(); return; }
        if (act === 'copy-code') { if (A.profile) copyTextAccount(A.profile.friendCode, 'Código copiado'); return; }
        if (act === 'copy-link') { if (A.profile) copyTextAccount(friendLink(), 'Enlace de amistad copiado'); return; }
        if (act === 'accept') { acceptRequest(b.dataset.uid); return; }
        if (act === 'reject') { rejectRequest(b.dataset.uid); return; }
        if (act === 'duel') { challengeFriend(b.dataset.uid); return; }
      });
      ov.addEventListener('submit', (e) => {
        if (!e.target || e.target.id !== 'acc-add-form') return;
        e.preventDefault();
        const inp = $('#acc-add-code');
        addFriendByCode(inp ? inp.value : '');
      });
      const input = $('#acc-add-code');
      // el listener de input se delega porque el campo se vuelve a pintar
      ov.addEventListener('input', (e) => {
        if (!e.target || e.target.id !== 'acc-add-code') return;
        const pos = e.target.selectionStart;
        const v = normalizeCode(e.target.value);
        e.target.value = v;
        try { if (pos != null) e.target.setSelectionRange(typeof pos === 'number' ? pos : v.length, typeof pos === 'number' ? pos : v.length); } catch (err) {}
      });
    }
    const ov2 = $('#ov-account');
    if (ov2 && !ov2.dataset.accBoundClose) {
      // cierre con botón X/fondo/Escape gestionado por app.js; aquí solo limpiamos estado
      ov2.dataset.accBoundClose = '1';
      const obs = new MutationObserver(() => { if (ov2.hidden) A.overlayOpen = false; });
      obs.observe(ov2, { attributes: true, attributeFilter: ['hidden'] });
    }
    const googleBtn = $('#acc-google');
    // delegación para el botón de Google (está dentro de account-body)
    if (ov) {
      ov.addEventListener('click', (e) => {
        const target = e.target && e.target.closest ? e.target.closest('#acc-google') : null;
        if (target && !target.disabled) signInGoogle();
      });
    }
    const banner = $('#duel-invite-banner');
    if (banner) {
      const acc = $('#invite-accept'), dis = $('#invite-dismiss');
      if (acc) acc.addEventListener('click', acceptActiveInvite);
      if (dis) dis.addEventListener('click', dismissActiveInvite);
    }
    window.addEventListener('pagehide', () => { if (A.user) syncDataNow(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (A.user) syncDataNow(); }
      else if (A.user && A.profile) touchPresence();
    });
    setInterval(() => { if (A.user) syncDataNow(); }, 20000);
  }

  function initAccount() {
    bindUi();
    updateMenuLabel();
    const params = new URLSearchParams(location.search);
    const amigo = normalizeCode(params.get('amigo') || params.get('friend') || '');
    if (amigo.length === 6) {
      A.pendingAdd = amigo;
      cleanFriendUrl();
      setTimeout(openAccountOverlay, 150);
    }
    let hint = null;
    try { hint = JSON.parse(localStorage.getItem(LS_ACCOUNT) || 'null'); } catch (e) {}
    let redirecting = false;
    try { redirecting = sessionStorage.getItem('bm.auth.redirect') === '1'; } catch (e) {}
    if (redirecting) {
      try { sessionStorage.removeItem('bm.auth.redirect'); } catch (e) {}
      openAccountOverlay();
    } else if (hint && hint.signed) {
      ensureFirebase().then(() => {
        if (!A.fbReady) A.fbReady = true;
        renderAccount(); updateMenuLabel();
      }).catch(() => {});
    }
  }

  // API mínima para que la app notifique cambios locales o de modo
  window.BMAccount = {
    open: openAccountOverlay,
    dataChanged: scheduleDataSync,
    onModeChange: () => updateInviteBanner(),
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAccount);
  else initAccount();
})();
