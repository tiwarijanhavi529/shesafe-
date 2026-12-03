/* SheSafe Web Application — Complete Multi-Page Client */
const STORAGE = {
  TOKEN: 'shesafe_web_jwt',
  PROFILE: 'shesafe_web_profile',
  CONTACTS: 'shesafe_web_contacts',
  PLACES: 'shesafe_web_places',
  ACTIVE_SOS: 'shesafe_web_active_sos',
  ACTIVE_TIMER: 'shesafe_web_active_timer',
  QUEUE: 'shesafe_web_offline_queue',
  LANG: 'shesafe_web_lang',
  DARK: 'shesafe_web_dark',
};

const I18N = {
  en: {
    tabSos: 'SOS',
    tabPolice: 'Police',
    tabFakeCall: 'Fake Call',
    tabContacts: 'Contacts',
    tabSettings: 'Settings',
    setupTitle: 'Quick One-Time Setup',
    setupSub: 'No password or login needed. Next time your browser opens straight to SOS.',
    holdHint: 'PRESS & HOLD 1.5s FOR SOS',
    holdingHint: 'Keep holding...',
    disclaimer: 'SheSafe helps alert your emergency contacts quickly. It does not replace calling 112 or the police.',
  },
  hi: {
    tabSos: 'SOS',
    tabPolice: 'पुलिस',
    tabFakeCall: 'नकली कॉल',
    tabContacts: 'संपर्क',
    tabSettings: 'सेटिंग्स',
    setupTitle: 'एक बार की आसान सेटअप',
    setupSub: 'कोई पासवर्ड या लॉगिन नहीं। अगली बार ऐप सीधे SOS स्क्रीन पर खुलेगा।',
    holdHint: 'SOS के लिए 1.5 सेकंड दबाकर रखें',
    holdingHint: 'दबाए रखें...',
    disclaimer: 'SheSafe आपके संपर्कों को तुरंत अलर्ट भेजने में मदद करता है। यह 112 या पुलिस को कॉल करने का विकल्प नहीं है।',
  },
};

const state = {
  token: localStorage.getItem(STORAGE.TOKEN) || '',
  profile: JSON.parse(localStorage.getItem(STORAGE.PROFILE) || 'null'),
  contacts: JSON.parse(localStorage.getItem(STORAGE.CONTACTS) || '[]'),
  activeSos: JSON.parse(localStorage.getItem(STORAGE.ACTIVE_SOS) || 'null'),
  activeTimer: JSON.parse(localStorage.getItem(STORAGE.ACTIVE_TIMER) || 'null'),
  lang: localStorage.getItem(STORAGE.LANG) || (navigator.language.startsWith('hi') ? 'hi' : 'en'),
  dark: localStorage.getItem(STORAGE.DARK) === 'true',
  tab: 'sos',
  subScreen: 'main', // main | restore | setupContacts | safeTrip | editProfile | history | privacy
  policeCategory: 'police',
  places: JSON.parse(localStorage.getItem(STORAGE.PLACES) || '[]'),
  lastCoords: null,
  sosInterval: null,
  pollInterval: null,
  timerInterval: null,
  mediaRecorder: null,
  audioStream: null,
  leafletMap: null,
  fakeTimer: null,
  fakeRingOsc: null,
  fakeCallSeconds: 0,
  fakeCallClock: null,
};

function t(k) {
  return (I18N[state.lang] && I18N[state.lang][k]) || I18N.en[k] || k;
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (!(opts.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }
  const resp = await fetch(path, { ...opts, headers });
  const txt = await resp.text();
  let data = null;
  try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
  if (!resp.ok) {
    throw new Error((data && data.detail) || `Error ${resp.status}`);
  }
  return data;
}

function applyThemeAndLang() {
  document.body.classList.toggle('dark', state.dark);
  document.getElementById('langToggleBtn').textContent = state.lang === 'en' ? 'हिंदी' : 'English';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
}

function getBrowserCoords() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(state.lastCoords);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.lastCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        resolve(state.lastCoords);
      },
      () => resolve(state.lastCoords),
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }
    );
  });
}

async function enqueueOffline(item) {
  const q = JSON.parse(localStorage.getItem(STORAGE.QUEUE) || '[]');
  q.push(item);
  localStorage.setItem(STORAGE.QUEUE, JSON.stringify(q));
  updateOfflineBanner();
}

async function flushOfflineQueue() {
  const q = JSON.parse(localStorage.getItem(STORAGE.QUEUE) || '[]');
  if (!q.length || !navigator.onLine) return;
  const map = {};
  while (q.length > 0) {
    const item = q[0];
    try {
      if (item.kind === 'sos_start') {
        const res = await api('/sos', { method: 'POST', body: JSON.stringify(item.payload) });
        map[item.clientEventId] = res.event_id;
        if (state.activeSos && state.activeSos.client_event_id === item.clientEventId) {
          state.activeSos = { ...state.activeSos, ...res, pending_sync: false };
          localStorage.setItem(STORAGE.ACTIVE_SOS, JSON.stringify(state.activeSos));
        }
      } else if (item.kind === 'sos_location') {
        const eid = item.eventId && !item.eventId.startsWith('offline_') ? item.eventId : map[item.clientEventId];
        if (!eid) break;
        await api(`/sos/${eid}/location`, { method: 'POST', body: JSON.stringify(item.payload) });
      } else if (item.kind === 'sos_stop') {
        const eid = item.eventId && !item.eventId.startsWith('offline_') ? item.eventId : map[item.clientEventId];
        if (!eid) break;
        await api(`/sos/${eid}/stop`, { method: 'POST', body: JSON.stringify(item.payload) });
      }
      q.shift();
      localStorage.setItem(STORAGE.QUEUE, JSON.stringify(q));
    } catch {
      break;
    }
  }
  updateOfflineBanner();
}

function updateOfflineBanner() {
  const q = JSON.parse(localStorage.getItem(STORAGE.QUEUE) || '[]');
  const el = document.getElementById('offlineBanner');
  if (!navigator.onLine || q.length > 0) {
    el.classList.remove('hidden');
    el.textContent = `Offline — changes will sync automatically${q.length ? ` (${q.length})` : ''}`;
  } else {
    el.classList.add('hidden');
  }
}

async function refreshMeAndContacts() {
  if (!state.token) return;
  try {
    const [me, contacts] = await Promise.all([api('/me'), api('/contacts')]);
    state.profile = me;
    state.contacts = contacts;
    localStorage.setItem(STORAGE.PROFILE, JSON.stringify(me));
    localStorage.setItem(STORAGE.CONTACTS, JSON.stringify(contacts));
  } catch {
    // keep cached
  }
}

function setNavVisible(show) {
  document.getElementById('bottomNav').classList.toggle('hidden', !show);
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-tab') === state.tab);
  });
}

/* ==================== SOS EXECUTION ==================== */
async function triggerSos(isTest = false) {
  const coords = await getBrowserCoords();
  const clientEventId = `web_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const payload = {
    lat: coords ? coords.lat : null,
    lng: coords ? coords.lng : null,
    accuracy: coords ? coords.accuracy : null,
    location_unavailable: !coords,
    location_is_last_known: false,
    is_test: isTest,
    client_event_id: clientEventId,
  };

  let active = {
    event_id: `offline_${clientEventId}`,
    client_event_id: clientEventId,
    tracking_url: '',
    alert_message: `EMERGENCY! ${state.profile?.name || 'User'} needs urgent help.`,
    nearest_police: state.places[0] || null,
    contacts: state.contacts,
    is_test: isTest,
    responses: [],
    last_location: coords,
    pending_sync: true,
    started_at: new Date().toISOString(),
  };

  try {
    const res = await api('/sos', { method: 'POST', body: JSON.stringify(payload) });
    active = { ...active, ...res, pending_sync: false };
  } catch {
    await enqueueOffline({ kind: 'sos_start', clientEventId, payload });
  }

  state.activeSos = active;
  localStorage.setItem(STORAGE.ACTIVE_SOS, JSON.stringify(active));
  state.tab = 'sos';
  state.subScreen = 'main';
  startSosLoops();
  render();
}

function startSosLoops() {
  stopSosLoops();
  if (!state.activeSos) return;

  // Send GPS location every 10 seconds
  state.sosInterval = setInterval(async () => {
    if (!state.activeSos) return;
    const coords = await getBrowserCoords();
    if (!coords) return;
    state.activeSos.last_location = coords;
    const payload = { lat: coords.lat, lng: coords.lng, accuracy: coords.accuracy };
    if (state.activeSos.event_id.startsWith('offline_')) {
      await enqueueOffline({
        kind: 'sos_location',
        clientEventId: state.activeSos.client_event_id,
        eventId: state.activeSos.event_id,
        payload,
      });
    } else {
      try {
        await api(`/sos/${state.activeSos.event_id}/location`, { method: 'POST', body: JSON.stringify(payload) });
      } catch {
        await enqueueOffline({
          kind: 'sos_location',
          clientEventId: state.activeSos.client_event_id,
          eventId: state.activeSos.event_id,
          payload,
        });
      }
    }
  }, 10000);

  // Poll contact responses every 10 seconds
  state.pollInterval = setInterval(async () => {
    if (!state.activeSos || state.activeSos.event_id.startsWith('offline_')) return;
    try {
      const data = await api(`/track/${state.activeSos.event_id}/data`);
      state.activeSos.responses = data.responses || [];
      localStorage.setItem(STORAGE.ACTIVE_SOS, JSON.stringify(state.activeSos));
      if (state.tab === 'sos') render();
    } catch {}
  }, 10000);

  // Optional browser 30-second audio recording chunks
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      state.audioStream = stream;
      const rec = new MediaRecorder(stream);
      state.mediaRecorder = rec;
      rec.ondataavailable = async (ev) => {
        if (!ev.data || ev.data.size === 0 || !state.activeSos || state.activeSos.event_id.startsWith('offline_')) return;
        const fd = new FormData();
        fd.append('file', ev.data, `chunk_${Date.now()}.webm`);
        try { await api(`/sos/${state.activeSos.event_id}/audio`, { method: 'POST', body: fd }); } catch {}
      };
      rec.start(30000);
    }).catch(() => {});
  }
}

function stopSosLoops() {
  if (state.sosInterval) clearInterval(state.sosInterval);
  if (state.pollInterval) clearInterval(state.pollInterval);
  state.sosInterval = null;
  state.pollInterval = null;
  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
    try { state.mediaRecorder.stop(); } catch {}
  }
  if (state.audioStream) {
    state.audioStream.getTracks().forEach((tr) => tr.stop());
  }
  state.mediaRecorder = null;
  state.audioStream = null;
}

async function stopActiveSos() {
  if (!state.activeSos) return;
  if (!confirm("Are you safe now? This stops live tracking and sends a safe message to contacts.")) return;
  const cur = state.activeSos;
  stopSosLoops();
  const coords = await getBrowserCoords();
  const payload = { lat: coords ? coords.lat : null, lng: coords ? coords.lng : null };
  if (cur.event_id.startsWith('offline_')) {
    await enqueueOffline({ kind: 'sos_stop', clientEventId: cur.client_event_id, eventId: cur.event_id, payload });
  } else {
    try { await api(`/sos/${cur.event_id}/stop`, { method: 'POST', body: JSON.stringify(payload) }); }
    catch { await enqueueOffline({ kind: 'sos_stop', clientEventId: cur.client_event_id, eventId: cur.event_id, payload }); }
  }
  state.activeSos = null;
  localStorage.removeItem(STORAGE.ACTIVE_SOS);
  render();
}

/* ==================== RENDERERS ==================== */
function render() {
  applyThemeAndLang();
  updateOfflineBanner();
  const main = document.getElementById('mainView');

  if (!state.token || !state.profile) {
    setNavVisible(false);
    if (state.subScreen === 'restore') return renderRestore(main);
    if (state.subScreen === 'setupContacts') return renderSetupContacts(main);
    return renderSetupProfile(main);
  }

  setNavVisible(true);
  if (state.tab === 'sos') {
    if (state.subScreen === 'safeTrip') return renderSafeTrip(main);
    if (state.activeSos) return renderActiveSos(main);
    return renderSosHome(main);
  }
  if (state.tab === 'police') return renderPolice(main);
  if (state.tab === 'fakecall') return renderFakeCall(main);
  if (state.tab === 'contacts') return renderContacts(main);
  if (state.tab === 'settings') {
    if (state.subScreen === 'editProfile') return renderEditProfile(main);
    if (state.subScreen === 'history') return renderHistory(main);
    if (state.subScreen === 'privacy') return renderPrivacy(main);
    return renderSettings(main);
  }
}

function renderSetupProfile(main) {
  main.innerHTML = `
    <div class="card">
      <div class="step-hint">Step 1 of 2 — Your Profile</div>
      <h2>${esc(t('setupTitle'))}</h2>
      <p class="muted">${esc(t('setupSub'))}</p>
      <button id="goRestoreBtn" class="btn btn-alt" type="button">Already registered? Restore my profile (OTP)</button>
      <form id="regForm">
        <label>Full Name *</label><input id="regName" required placeholder="Janhavi Tiwari" />
        <label>Your Phone Number * (+91)</label><input id="regPhone" required value="+91" placeholder="+919555240369" />
        <label>Your Email (gets a copy of SOS alerts)</label><input id="regEmail" type="email" placeholder="name@gmail.com" />
        <label>Father's Name</label><input id="regFather" />
        <label>Mother's Name</label><input id="regMother" />
        <label>Permanent Address</label>
        <input id="regHouse" placeholder="House / Street" style="margin-bottom:6px" />
        <div class="row">
          <input id="regCity" placeholder="City / Village" />
          <input id="regDistrict" placeholder="District" />
        </div>
        <div class="row" style="margin-top:6px">
          <input id="regState" placeholder="State" />
          <input id="regPin" placeholder="Pincode" />
        </div>
        <div class="row">
          <div><label>Blood Group</label><input id="regBlood" placeholder="O+" /></div>
          <div><label>Medical Notes</label><input id="regMed" placeholder="Optional" /></div>
        </div>
        <div id="regErr" class="alert-box hidden"></div>
        <button class="btn btn-primary" type="submit">Continue to Emergency Contacts →</button>
      </form>
    </div>
  `;
  document.getElementById('goRestoreBtn').onclick = () => { state.subScreen = 'restore'; render(); };
  document.getElementById('regForm').onsubmit = async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('regErr');
    errBox.classList.add('hidden');
    try {
      const res = await api('/register', {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('regName').value.trim(),
          phone: document.getElementById('regPhone').value.trim(),
          email: document.getElementById('regEmail').value.trim() || null,
          father_name: document.getElementById('regFather').value.trim(),
          mother_name: document.getElementById('regMother').value.trim(),
          permanent_address: {
            house_street: document.getElementById('regHouse').value.trim(),
            city_village: document.getElementById('regCity').value.trim(),
            district: document.getElementById('regDistrict').value.trim(),
            state: document.getElementById('regState').value.trim(),
            pincode: document.getElementById('regPin').value.trim(),
          },
          blood_group: document.getElementById('regBlood').value.trim(),
          medical_notes: document.getElementById('regMed').value.trim(),
          language: state.lang,
        }),
      });
      state.token = res.token;
      state.profile = res.user;
      localStorage.setItem(STORAGE.TOKEN, res.token);
      localStorage.setItem(STORAGE.PROFILE, JSON.stringify(res.user));
      state.subScreen = 'setupContacts';
      render();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  };
}

function renderSetupContacts(main) {
  main.innerHTML = `
    <div class="card">
      <div class="step-hint">Step 2 of 2 — Emergency Contacts (${state.contacts.length}/5)</div>
      <h2>Add Trusted Contacts</h2>
      <p class="muted">Enter phone number, email, or both. Emails are sent automatically via SMTP on SOS.</p>
      <form id="setupCntForm">
        <label>Contact Name *</label><input id="scName" required placeholder="Dinesh Kumar Yadav" />
        <label>Phone Number (+91)</label><input id="scPhone" value="+91" placeholder="+919555240369" />
        <label>Email Address</label><input id="scEmail" type="email" placeholder="dineshkumaryadav12651@gmail.com" />
        <label>Relation</label><input id="scRel" placeholder="Family / Friend" />
        <label style="display:flex;align-items:center;gap:8px;margin-top:10px">
          <input id="scPri" type="checkbox" checked style="width:auto" /> Mark as Primary Contact
        </label>
        <div id="scErr" class="alert-box hidden"></div>
        <button class="btn btn-primary" type="submit">Add Contact</button>
      </form>
      <div id="scList" style="margin-top:12px">
        ${state.contacts.map((c) => `<div class="card"><strong>${esc(c.name)}</strong> ${c.is_primary ? '<span class="badge">PRIMARY</span>' : ''}<div class="muted">${esc([c.phone, c.email, c.relation].filter(Boolean).join(' • '))}</div></div>`).join('')}
      </div>
      <button id="finishSetupBtn" class="btn btn-danger" type="button">Finish &amp; Open SOS Screen</button>
    </div>
  `;
  document.getElementById('setupCntForm').onsubmit = async (e) => {
    e.preventDefault();
    const err = document.getElementById('scErr');
    err.classList.add('hidden');
    const rawP = document.getElementById('scPhone').value.trim();
    const phone = rawP === '+91' || rawP === '+' ? null : (rawP || null);
    const email = document.getElementById('scEmail').value.trim() || null;
    try {
      const created = await api('/contacts', {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('scName').value.trim(),
          phone,
          email,
          relation: document.getElementById('scRel').value.trim(),
          is_primary: document.getElementById('scPri').checked,
        }),
      });
      state.contacts.push(created);
      localStorage.setItem(STORAGE.CONTACTS, JSON.stringify(state.contacts));
      render();
    } catch (ex) {
      err.textContent = ex.message;
      err.classList.remove('hidden');
    }
  };
  document.getElementById('finishSetupBtn').onclick = () => {
    state.subScreen = 'main';
    state.tab = 'sos';
    render();
  };
}

function renderRestore(main) {
  main.innerHTML = `
    <div class="card">
      <h2>Restore My Profile (OTP)</h2>
      <p class="muted">Enter your registered phone number to restore your profile and contacts.</p>
      <label>Phone Number</label><input id="rstPhone" value="+91" />
      <button id="sendOtpBtn" class="btn btn-primary" type="button">Send 6-Digit OTP</button>
      <div id="otpBox" class="hidden" style="margin-top:12px">
        <label>Enter OTP Code</label><input id="rstCode" maxlength="6" placeholder="123456" />
        <button id="verifyOtpBtn" class="btn btn-safe" type="button">Verify &amp; Restore</button>
      </div>
      <div id="rstMsg" class="muted" style="margin-top:8px"></div>
      <button id="backRegBtn" class="btn btn-alt" type="button">← Back to Setup</button>
    </div>
  `;
  document.getElementById('backRegBtn').onclick = () => { state.subScreen = 'main'; render(); };
  document.getElementById('sendOtpBtn').onclick = async () => {
    const msg = document.getElementById('rstMsg');
    try {
      const res = await api('/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: document.getElementById('rstPhone').value.trim() }) });
      document.getElementById('otpBox').classList.remove('hidden');
      msg.textContent = res.dev_note || 'OTP sent! Check your SMS.';
    } catch (e) { msg.textContent = e.message; }
  };
  document.getElementById('verifyOtpBtn').onclick = async () => {
    const msg = document.getElementById('rstMsg');
    try {
      const res = await api('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: document.getElementById('rstPhone').value.trim(), code: document.getElementById('rstCode').value.trim() }),
      });
      if (!res.account_exists) { msg.textContent = 'Account not found. Please register first.'; return; }
      state.token = res.token;
      state.profile = res.user;
      state.contacts = res.contacts || [];
      localStorage.setItem(STORAGE.TOKEN, res.token);
      localStorage.setItem(STORAGE.PROFILE, JSON.stringify(res.user));
      localStorage.setItem(STORAGE.CONTACTS, JSON.stringify(state.contacts));
      state.subScreen = 'main';
      render();
    } catch (e) { msg.textContent = e.message; }
  };
}

function renderSosHome(main) {
  main.innerHTML = `
    <div style="text-align:center;margin-bottom:6px">
      <h2>${esc(state.profile.name)}</h2>
      <div class="muted">${state.contacts.length} emergency contact(s) saved</div>
    </div>
    <div class="sos-wrap">
      <div class="sos-ring">
        <svg width="224" height="224" viewBox="0 0 224 224">
          <circle cx="112" cy="112" r="102" stroke="var(--border)" stroke-width="10" fill="none"></circle>
          <circle id="sosProgCircle" cx="112" cy="112" r="102" stroke="var(--sos)" stroke-width="10"
            stroke-dasharray="641" stroke-dashoffset="641" stroke-linecap="round" fill="none"></circle>
        </svg>
        <button id="sosHoldBtn" class="sos-circle-btn" type="button">
          <span class="big">SOS</span>
          <span class="small" id="sosSubTxt">1.5s</span>
        </button>
      </div>
      <p id="sosHoldLabel" style="font-weight:800;margin-top:12px">${esc(t('holdHint'))}</p>
    </div>

    <div class="row">
      <button id="openTripBtn" class="btn btn-alt" type="button">⏱️ Safe Trip Timer</button>
      <button id="quickFakeBtn" class="btn btn-alt" type="button">📞 Quick Fake Call</button>
    </div>
    <a class="btn btn-primary" href="tel:112">📞 Call Police 112</a>
    <p class="muted" style="text-align:center;margin-top:12px">${esc(t('disclaimer'))}</p>
  `;

  const btn = document.getElementById('sosHoldBtn');
  const prog = document.getElementById('sosProgCircle');
  const sub = document.getElementById('sosSubTxt');
  const lbl = document.getElementById('sosHoldLabel');
  let holdTimer = null;
  let rafId = null;
  let startTs = 0;

  const cancelHold = () => {
    btn.classList.remove('holding');
    clearTimeout(holdTimer);
    cancelAnimationFrame(rafId);
    prog.style.strokeDashoffset = '641';
    sub.textContent = '1.5s';
    lbl.textContent = t('holdHint');
  };

  const startHold = (e) => {
    e.preventDefault();
    btn.classList.add('holding');
    sub.textContent = t('holdingHint');
    lbl.textContent = t('holdingHint');
    startTs = performance.now();
    const anim = () => {
      const pct = Math.min(1, (performance.now() - startTs) / 1500);
      prog.style.strokeDashoffset = String(641 * (1 - pct));
      if (pct < 1) rafId = requestAnimationFrame(anim);
    };
    rafId = requestAnimationFrame(anim);
    holdTimer = setTimeout(() => {
      cancelHold();
      triggerSos(false);
    }, 1500);
  };

  btn.addEventListener('pointerdown', startHold);
  btn.addEventListener('pointerup', cancelHold);
  btn.addEventListener('pointerleave', cancelHold);
  btn.addEventListener('pointercancel', cancelHold);

  document.getElementById('openTripBtn').onclick = () => { state.subScreen = 'safeTrip'; render(); };
  document.getElementById('quickFakeBtn').onclick = () => { state.tab = 'fakecall'; render(); triggerFakeCallNow(); };
}

function renderActiveSos(main) {
  const s = state.activeSos;
  const sorted = [...(s.contacts || state.contacts)].sort((a, b) => (a.is_primary === b.is_primary ? 0 : a.is_primary ? -1 : 1));
  const smsPhones = (s.is_test ? [state.profile.phone] : sorted.map((c) => c.phone)).filter(Boolean).join(',');
  const smsHref = smsPhones ? `sms:${encodeURIComponent(smsPhones)}?body=${encodeURIComponent(s.alert_message || '')}` : '';

  main.innerHTML = `
    <div class="active-banner ${s.is_test ? 'test' : ''}">
      <h2>${s.is_test ? 'TEST SOS ACTIVE' : 'SOS ACTIVE'}</h2>
      <div>Live location &amp; email alerts dispatched${s.pending_sync ? ' (queued offline)' : ''}</div>
      ${s.tracking_url ? `<div style="margin-top:8px"><a href="${esc(s.tracking_url)}" target="_blank" style="color:#fff;font-weight:800">Open Live Tracking Page ↗</a></div>` : ''}
    </div>

    <div class="card">
      <h3>Alert Message Preview</h3>
      <pre style="white-space:pre-wrap;font-family:inherit;font-size:13px;background:var(--bg);padding:10px;border-radius:10px">${esc(s.alert_message)}</pre>
      ${smsHref ? `<a class="btn btn-primary" href="${esc(smsHref)}">💬 Open SMS App (Pre-filled)</a>` : ''}
    </div>

    <div class="card">
      <h3>Call Contacts &amp; Helplines</h3>
      ${sorted.map((c) => c.phone ? `<a class="btn ${c.is_primary ? 'btn-danger' : 'btn-primary'}" href="tel:${esc(c.phone)}">📞 Call ${esc(c.name)} ${c.is_primary ? '(PRIMARY)' : ''}</a>` : '').join('')}
      <a class="btn btn-danger" href="tel:112">🚨 Call Police 112</a>
      <div class="row">
        <a class="btn btn-alt" href="tel:1091">Women 1091</a>
        <a class="btn btn-alt" href="tel:108">Ambulance 108</a>
      </div>
    </div>

    ${s.nearest_police ? `
      <div class="card">
        <h3>Nearest Police Station</h3>
        <div><strong>${esc(s.nearest_police.name)}</strong> (${esc(s.nearest_police.distance_km)} km)</div>
        <div class="muted">${esc(s.nearest_police.phone || 'Phone not listed. Call 112')}</div>
        <div class="row">
          <a class="btn btn-primary" href="tel:${esc(s.nearest_police.phone || '112')}">Call</a>
          <a class="btn btn-alt" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${s.nearest_police.lat},${s.nearest_police.lng}">Navigate</a>
        </div>
      </div>` : ''}

    <div class="card">
      <h3>Contact Responses</h3>
      ${(s.responses && s.responses.length)
        ? s.responses.slice().reverse().map((r) => `<div style="padding:6px 0"><strong>${esc(r.responder_name)}</strong>: ${esc(r.status)}</div>`).join('')
        : '<div class="muted">Waiting for contacts to tap on the live tracking page...</div>'}
    </div>

    <button id="stopSosBtn" class="btn btn-safe" type="button">✅ I'm safe, stop sharing</button>
  `;
  document.getElementById('stopSosBtn').onclick = stopActiveSos;
}

function renderSafeTrip(main) {
  const tm = state.activeTimer;
  main.innerHTML = `
    <button id="tripBackBtn" class="pill-btn" type="button" style="margin-bottom:10px">← Back</button>
    <div class="card">
      <h2>Safe Trip Timer</h2>
      <p class="muted">If you do not mark yourself safe before time runs out, SheSafe escalates to SOS automatically.</p>
      ${tm && tm.status === 'active' ? `
        <div style="text-align:center;padding:14px 0">
          <div class="muted">${esc(tm.note || 'Trip in progress')}</div>
          <div id="tripClock" style="font-size:44px;font-weight:900;margin:10px 0">--:--</div>
          <button id="tripArrivedBtn" class="btn btn-safe" type="button">✅ I'm Safe — I Arrived</button>
          <div class="row">
            <button id="ext10Btn" class="btn btn-primary" type="button">+10 min</button>
            <button id="ext15Btn" class="btn btn-alt" type="button">+15 min</button>
          </div>
        </div>
      ` : `
        <form id="tripForm">
          <label>Duration (minutes)</label>
          <select id="tripDur">
            <option value="15">15 minutes</option>
            <option value="30" selected>30 minutes</option>
            <option value="60">60 minutes</option>
            <option value="90">90 minutes</option>
          </select>
          <label>Trip Note (optional)</label><input id="tripNote" placeholder="Going to college / Taking cab home" />
          <label style="display:flex;align-items:center;gap:8px;margin-top:10px">
            <input id="tripNotify" type="checkbox" checked style="width:auto" /> Notify contacts with tracking link
          </label>
          <button class="btn btn-primary" type="submit">Start Safe Trip</button>
        </form>
      `}
    </div>
  `;
  document.getElementById('tripBackBtn').onclick = () => { state.subScreen = 'main'; render(); };

  if (tm && tm.status === 'active') {
    const updateClock = () => {
      const rem = Math.max(0, Math.floor((new Date(tm.end_time).getTime() - Date.now()) / 1000));
      const el = document.getElementById('tripClock');
      if (el) el.textContent = `${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}`;
      if (rem === 0) {
        clearInterval(state.timerInterval);
        state.activeTimer = null;
        localStorage.removeItem(STORAGE.ACTIVE_TIMER);
        triggerSos(false);
      }
    };
    clearInterval(state.timerInterval);
    updateClock();
    state.timerInterval = setInterval(updateClock, 1000);
    document.getElementById('tripArrivedBtn').onclick = async () => {
      clearInterval(state.timerInterval);
      await api(`/timers/${tm.timer_id}/arrived`, { method: 'POST' });
      state.activeTimer = null;
      localStorage.removeItem(STORAGE.ACTIVE_TIMER);
      render();
    };
    document.getElementById('ext10Btn').onclick = async () => {
      const u = await api(`/timers/${tm.timer_id}/extend`, { method: 'POST', body: JSON.stringify({ extra_minutes: 10 }) });
      state.activeTimer = u; localStorage.setItem(STORAGE.ACTIVE_TIMER, JSON.stringify(u)); render();
    };
    document.getElementById('ext15Btn').onclick = async () => {
      const u = await api(`/timers/${tm.timer_id}/extend`, { method: 'POST', body: JSON.stringify({ extra_minutes: 15 }) });
      state.activeTimer = u; localStorage.setItem(STORAGE.ACTIVE_TIMER, JSON.stringify(u)); render();
    };
  } else {
    document.getElementById('tripForm').onsubmit = async (e) => {
      e.preventDefault();
      const coords = await getBrowserCoords();
      const tRes = await api('/timers', {
        method: 'POST',
        body: JSON.stringify({
          duration_minutes: parseInt(document.getElementById('tripDur').value, 10),
          note: document.getElementById('tripNote').value.trim(),
          notify_contacts: document.getElementById('tripNotify').checked,
          lat: coords ? coords.lat : null,
          lng: coords ? coords.lng : null,
        }),
      });
      state.activeTimer = tRes;
      localStorage.setItem(STORAGE.ACTIVE_TIMER, JSON.stringify(tRes));
      render();
    };
  }
}

async function renderPolice(main) {
  main.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
      <h2>Nearby Help (5 km)</h2>
      <button id="refreshPlacesBtn" class="pill-btn" type="button">Refresh</button>
    </div>
    <div class="chips">
      <button class="chip ${state.policeCategory === 'police' ? 'active' : ''}" data-cat="police" type="button">Police</button>
      <button class="chip ${state.policeCategory === 'hospital' ? 'active' : ''}" data-cat="hospital" type="button">Hospitals</button>
      <button class="chip ${state.policeCategory === 'pharmacy' ? 'active' : ''}" data-cat="pharmacy" type="button">Pharmacies</button>
    </div>
    <div id="policeMap" class="map-box"></div>
    <div id="placesList" class="muted">Loading nearby locations...</div>
  `;

  document.querySelectorAll('[data-cat]').forEach((b) => {
    b.onclick = () => { state.policeCategory = b.getAttribute('data-cat'); render(); };
  });
  document.getElementById('refreshPlacesBtn').onclick = () => render();

  const coords = (await getBrowserCoords()) || { lat: 28.6139, lng: 77.2090 };
  let list = state.places;
  try {
    const res = await api(`/nearby/police?lat=${coords.lat}&lng=${coords.lng}&category=${state.policeCategory}`);
    list = res.results || [];
    if (state.policeCategory === 'police' && list.length) {
      state.places = list;
      localStorage.setItem(STORAGE.PLACES, JSON.stringify(list));
    }
  } catch {}

  if (window.L) {
    const map = L.map('policeMap').setView([coords.lat, coords.lng], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map);
    L.marker([coords.lat, coords.lng]).addTo(map).bindPopup('You');
    list.forEach((p) => L.marker([p.lat, p.lng]).addTo(map).bindPopup(`${p.name} (${p.distance_km} km)`));
  }

  const box = document.getElementById('placesList');
  if (!list.length) {
    box.innerHTML = `<div class="card">No results found right now. <a class="btn btn-danger" href="tel:112">Call 112</a></div>`;
    return;
  }
  box.innerHTML = list.map((p) => `
    <div class="card">
      <strong>${esc(p.name)}</strong>
      <div style="color:var(--primary);font-weight:700">${esc(p.distance_km)} km away</div>
      <div class="muted">${esc(p.phone || 'Phone not listed. Call 112')}</div>
      <div class="row">
        <a class="btn btn-primary" href="tel:${esc(p.phone || '112')}">Call</a>
        <a class="btn btn-alt" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}">Navigate</a>
      </div>
    </div>
  `).join('');
}

function triggerFakeCallNow() {
  const modal = document.getElementById('fakeCallModal');
  const name = localStorage.getItem('shesafe_fake_caller') || 'Mom';
  document.getElementById('fakeCallerDisplay').textContent = name;
  document.getElementById('fakeCallStatus').textContent = 'Incoming Voice Call...';
  document.getElementById('fakeCallRingingBtns').classList.remove('hidden');
  document.getElementById('fakeCallActiveBtns').classList.add('hidden');
  modal.classList.remove('hidden');

  if (navigator.vibrate) navigator.vibrate([500, 400, 500, 400]);
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 440;
    gain.gain.value = 0.08;
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start();
    state.fakeRingOsc = { osc, ctx };
  } catch {}
}

function stopFakeRingtone() {
  if (navigator.vibrate) navigator.vibrate(0);
  if (state.fakeRingOsc) {
    try { state.fakeRingOsc.osc.stop(); state.fakeRingOsc.ctx.close(); } catch {}
    state.fakeRingOsc = null;
  }
}

function renderFakeCall(main) {
  const def = localStorage.getItem('shesafe_fake_caller') || 'Mom';
  main.innerHTML = `
    <div class="card">
      <h2>Fake Incoming Call</h2>
      <p class="muted">Simulate an incoming phone call to safely leave an uncomfortable situation.</p>
      <label>Caller Name</label><input id="fcName" value="${esc(def)}" />
      <label>Delay</label>
      <select id="fcDelay">
        <option value="0">Now</option>
        <option value="10">10 seconds</option>
        <option value="30">30 seconds</option>
        <option value="60">1 minute</option>
      </select>
      <button id="fcStartBtn" class="btn btn-primary" type="button">Schedule Fake Call</button>
      <button id="fcNowBtn" class="btn btn-safe" type="button">📞 Ring Right Now</button>
      <div id="fcNote" class="muted" style="margin-top:8px"></div>
    </div>
  `;
  document.getElementById('fcStartBtn').onclick = () => {
    const nm = document.getElementById('fcName').value.trim() || 'Mom';
    localStorage.setItem('shesafe_fake_caller', nm);
    const sec = parseInt(document.getElementById('fcDelay').value, 10);
    if (sec === 0) return triggerFakeCallNow();
    document.getElementById('fcNote').textContent = `Fake call scheduled in ${sec} seconds...`;
    clearTimeout(state.fakeTimer);
    state.fakeTimer = setTimeout(triggerFakeCallNow, sec * 1000);
  };
  document.getElementById('fcNowBtn').onclick = () => {
    localStorage.setItem('shesafe_fake_caller', document.getElementById('fcName').value.trim() || 'Mom');
    triggerFakeCallNow();
  };
}

function renderContacts(main) {
  main.innerHTML = `
    <h2>Emergency Contacts (${state.contacts.length}/5)</h2>
    ${state.contacts.length === 0 ? '<div class="card muted">No contacts yet. Add up to 5 trusted contacts.</div>' : state.contacts.map((c) => `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>${esc(c.name)}</strong>
          ${c.is_primary ? '<span class="badge">PRIMARY</span>' : ''}
        </div>
        <div class="muted">${esc([c.phone, c.email, c.relation].filter(Boolean).join(' • '))}</div>
        <div class="row">
          <button class="btn btn-alt" data-edit="${esc(c.contact_id)}" type="button">Edit</button>
          <button class="btn btn-danger" data-del="${esc(c.contact_id)}" type="button">Delete</button>
        </div>
      </div>
    `).join('')}

    <div class="card">
      <h3 id="cntFormTitle">Add Emergency Contact</h3>
      <form id="cntForm">
        <input type="hidden" id="cntId" />
        <label>Name *</label><input id="cntName" required />
        <label>Phone (+91)</label><input id="cntPhone" value="+91" />
        <label>Email</label><input id="cntEmail" type="email" />
        <label>Relation</label><input id="cntRel" />
        <label style="display:flex;align-items:center;gap:8px;margin-top:10px">
          <input id="cntPri" type="checkbox" style="width:auto" /> Primary Contact
        </label>
        <div id="cntErr" class="alert-box hidden"></div>
        <button class="btn btn-primary" type="submit">Save Contact</button>
      </form>
    </div>
  `;

  document.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = () => {
      const c = state.contacts.find((x) => x.contact_id === b.getAttribute('data-edit'));
      if (!c) return;
      document.getElementById('cntId').value = c.contact_id;
      document.getElementById('cntName').value = c.name;
      document.getElementById('cntPhone').value = c.phone || '+91';
      document.getElementById('cntEmail').value = c.email || '';
      document.getElementById('cntRel').value = c.relation || '';
      document.getElementById('cntPri').checked = c.is_primary;
      document.getElementById('cntFormTitle').textContent = 'Edit Contact';
    };
  });

  document.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Remove this contact?')) return;
      await api(`/contacts/${b.getAttribute('data-del')}`, { method: 'DELETE' });
      await refreshMeAndContacts();
      render();
    };
  });

  document.getElementById('cntForm').onsubmit = async (e) => {
    e.preventDefault();
    const err = document.getElementById('cntErr');
    err.classList.add('hidden');
    const id = document.getElementById('cntId').value;
    const rawP = document.getElementById('cntPhone').value.trim();
    const phone = rawP === '+91' || rawP === '+' ? null : (rawP || null);
    const body = {
      name: document.getElementById('cntName').value.trim(),
      phone,
      email: document.getElementById('cntEmail').value.trim() || null,
      relation: document.getElementById('cntRel').value.trim(),
      is_primary: document.getElementById('cntPri').checked,
    };
    try {
      if (id) await api(`/contacts/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/contacts', { method: 'POST', body: JSON.stringify(body) });
      await refreshMeAndContacts();
      render();
    } catch (ex) {
      err.textContent = ex.message;
      err.classList.remove('hidden');
    }
  };
}

function renderSettings(main) {
  main.innerHTML = `
    <h2>Settings</h2>
    <button id="editProfBtn" class="btn btn-primary" type="button">👤 My Profile</button>
    <button id="testSosBtn" class="btn btn-warn" type="button">🧪 Run Test SOS (Practice Only to You)</button>
    <button id="testEmailBtn" class="btn btn-alt" type="button">✉️ Send Test Email to Myself</button>
    <button id="histBtn" class="btn btn-alt" type="button">🕒 SOS History &amp; Route Map</button>
    <button id="privBtn" class="btn btn-alt" type="button">🔒 Privacy &amp; Data Usage</button>
    <button id="logoutOtherBtn" class="btn btn-alt" type="button">📱 Log Out All Other Devices</button>
    <button id="delAllBtn" class="btn btn-danger" type="button">🗑️ Delete My Data Permanently</button>
    <div id="setMsg" class="muted" style="margin-top:10px"></div>
  `;
  document.getElementById('editProfBtn').onclick = () => { state.subScreen = 'editProfile'; render(); };
  document.getElementById('testSosBtn').onclick = () => triggerSos(true);
  document.getElementById('testEmailBtn').onclick = async () => {
    const msg = document.getElementById('setMsg');
    try {
      const res = await api('/me/test-email', { method: 'POST' });
      msg.textContent = `Test email sent to ${res.to}`;
    } catch (e) { msg.textContent = e.message; }
  };
  document.getElementById('histBtn').onclick = () => { state.subScreen = 'history'; render(); };
  document.getElementById('privBtn').onclick = () => { state.subScreen = 'privacy'; render(); };
  document.getElementById('logoutOtherBtn').onclick = async () => {
    const res = await api('/auth/logout-other-devices', { method: 'POST' });
    state.token = res.token;
    localStorage.setItem(STORAGE.TOKEN, res.token);
    document.getElementById('setMsg').textContent = res.message;
  };
  document.getElementById('delAllBtn').onclick = async () => {
    if (!confirm('Permanently delete your profile, contacts, SOS events, timers, and audio files?')) return;
    await api('/me', { method: 'DELETE' });
    localStorage.clear();
    state.token = ''; state.profile = null; state.contacts = []; state.activeSos = null;
    render();
  };
}

function renderEditProfile(main) {
  const p = state.profile;
  const a = p.permanent_address || {};
  main.innerHTML = `
    <button id="epBack" class="pill-btn" type="button" style="margin-bottom:10px">← Back</button>
    <div class="card">
      <h2>My Profile</h2>
      <form id="epForm">
        <label>Full Name *</label><input id="epName" value="${esc(p.name)}" required />
        <label>Phone *</label><input id="epPhone" value="${esc(p.phone)}" required />
        <label>Email</label><input id="epEmail" type="email" value="${esc(p.email || '')}" />
        <label>Father's Name</label><input id="epFather" value="${esc(p.father_name || '')}" />
        <label>Mother's Name</label><input id="epMother" value="${esc(p.mother_name || '')}" />
        <label>Address</label>
        <input id="epHouse" value="${esc(a.house_street || '')}" placeholder="House / Street" style="margin-bottom:6px" />
        <div class="row">
          <input id="epCity" value="${esc(a.city_village || '')}" placeholder="City / Village" />
          <input id="epDist" value="${esc(a.district || '')}" placeholder="District" />
        </div>
        <div class="row" style="margin-top:6px">
          <input id="epState" value="${esc(a.state || '')}" placeholder="State" />
          <input id="epPin" value="${esc(a.pincode || '')}" placeholder="Pincode" />
        </div>
        <div class="row">
          <div><label>Blood Group</label><input id="epBlood" value="${esc(p.blood_group || '')}" /></div>
          <div><label>Medical Notes</label><input id="epMed" value="${esc(p.medical_notes || '')}" /></div>
        </div>
        <button class="btn btn-primary" type="submit">Save Profile</button>
      </form>
    </div>
  `;
  document.getElementById('epBack').onclick = () => { state.subScreen = 'main'; render(); };
  document.getElementById('epForm').onsubmit = async (e) => {
    e.preventDefault();
    const updated = await api('/me', {
      method: 'PUT',
      body: JSON.stringify({
        name: document.getElementById('epName').value.trim(),
        phone: document.getElementById('epPhone').value.trim(),
        email: document.getElementById('epEmail').value.trim() || null,
        father_name: document.getElementById('epFather').value.trim(),
        mother_name: document.getElementById('epMother').value.trim(),
        permanent_address: {
          house_street: document.getElementById('epHouse').value.trim(),
          city_village: document.getElementById('epCity').value.trim(),
          district: document.getElementById('epDist').value.trim(),
          state: document.getElementById('epState').value.trim(),
          pincode: document.getElementById('epPin').value.trim(),
        },
        blood_group: document.getElementById('epBlood').value.trim(),
        medical_notes: document.getElementById('epMed').value.trim(),
      }),
    });
    state.profile = updated;
    localStorage.setItem(STORAGE.PROFILE, JSON.stringify(updated));
    state.subScreen = 'main';
    render();
  };
}

async function renderHistory(main) {
  main.innerHTML = `<button id="histBack" class="pill-btn" type="button" style="margin-bottom:10px">← Back</button><h2>SOS History</h2><div id="histMapBox" class="map-box hidden"></div><div id="histList" class="muted">Loading...</div>`;
  document.getElementById('histBack').onclick = () => { state.subScreen = 'main'; render(); };
  const events = await api('/sos');
  const box = document.getElementById('histList');
  if (!events.length) { box.innerHTML = '<div class="card">No past SOS events recorded.</div>'; return; }
  box.innerHTML = events.map((ev) => `
    <div class="card">
      <div style="display:flex;justify-content:space-between">
        <strong>${new Date(ev.created_at).toLocaleString()}</strong>
        <span class="badge ${ev.is_test ? 'warn' : ev.active ? '' : 'ok'}">${ev.is_test ? 'TEST' : ev.active ? 'ACTIVE' : 'ENDED'}</span>
      </div>
      <div class="muted">${(ev.trail || []).length} GPS point(s) • ${ev.audio_count} audio clip(s)</div>
      <div class="row">
        ${(ev.trail && ev.trail.length) ? `<button class="btn btn-primary" data-route="${esc(ev.event_id)}" type="button">View Route</button>` : ''}
        <button class="btn btn-danger" data-hevd="${esc(ev.event_id)}" type="button">Delete</button>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('[data-route]').forEach((b) => {
    b.onclick = () => {
      const ev = events.find((x) => x.event_id === b.getAttribute('data-route'));
      if (!ev || !ev.trail.length || !window.L) return;
      const mb = document.getElementById('histMapBox');
      mb.classList.remove('hidden');
      mb.innerHTML = '';
      const map = L.map(mb).setView([ev.trail[0].lat, ev.trail[0].lng], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
      L.polyline(ev.trail.map((p) => [p.lat, p.lng]), { color: '#D3202F', weight: 4 }).addTo(map);
    };
  });
  document.querySelectorAll('[data-hevd]').forEach((b) => {
    b.onclick = async () => {
      await api(`/sos/${b.getAttribute('data-hevd')}`, { method: 'DELETE' });
      render();
    };
  });
}

function renderPrivacy(main) {
  main.innerHTML = `
    <button id="privBack" class="pill-btn" type="button" style="margin-bottom:10px">← Back</button>
    <div class="card">
      <h2>Privacy &amp; Data Usage</h2>
      <p class="muted">During SOS, your profile, parents' names, address, live GPS location, and optional audio are shared ONLY with your saved emergency contacts via SMS, email, and the private tracking link.</p>
      <p class="muted">Trails and audio clips are automatically deleted after 30 days, and you can delete everything immediately from Settings.</p>
      <a class="btn btn-primary" href="/privacy" target="_blank">Full Privacy Policy (EN/HI)</a>
      <a class="btn btn-alt" href="/terms" target="_blank">Terms of Service (EN/HI)</a>
    </div>
  `;
  document.getElementById('privBack').onclick = () => { state.subScreen = 'main'; render(); };
}

/* ==================== BOOTSTRAP ==================== */
document.querySelectorAll('.nav-btn').forEach((b) => {
  b.onclick = () => {
    state.tab = b.getAttribute('data-tab');
    state.subScreen = 'main';
    render();
  };
});

document.getElementById('langToggleBtn').onclick = async () => {
  state.lang = state.lang === 'en' ? 'hi' : 'en';
  localStorage.setItem(STORAGE.LANG, state.lang);
  if (state.token) {
    try { await api('/me', { method: 'PUT', body: JSON.stringify({ language: state.lang }) }); } catch {}
  }
  render();
};

document.getElementById('darkToggleBtn').onclick = () => {
  state.dark = !state.dark;
  localStorage.setItem(STORAGE.DARK, String(state.dark));
  render();
};

document.getElementById('acceptFakeBtn').onclick = () => {
  stopFakeRingtone();
  document.getElementById('fakeCallRingingBtns').classList.add('hidden');
  document.getElementById('fakeCallActiveBtns').classList.remove('hidden');
  state.fakeCallSeconds = 0;
  clearInterval(state.fakeCallClock);
  state.fakeCallClock = setInterval(() => {
    state.fakeCallSeconds += 1;
    const mm = String(Math.floor(state.fakeCallSeconds / 60)).padStart(2, '0');
    const ss = String(state.fakeCallSeconds % 60).padStart(2, '0');
    document.getElementById('fakeCallStatus').textContent = `On Call • ${mm}:${ss}`;
  }, 1000);
};

document.getElementById('declineFakeBtn').onclick = document.getElementById('endFakeBtn').onclick = () => {
  stopFakeRingtone();
  clearInterval(state.fakeCallClock);
  document.getElementById('fakeCallModal').classList.add('hidden');
};

window.addEventListener('online', () => { flushOfflineQueue(); updateOfflineBanner(); });
window.addEventListener('offline', updateOfflineBanner);

(async () => {
  await refreshMeAndContacts();
  if (state.activeSos) startSosLoops();
  render();
})();
