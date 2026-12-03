# SheSafe — Play Store Preparation, QA Checklist & Pilot Plan

## 1. Google Play Store Listing (English)

- **App Name:** SheSafe — Women Safety & SOS
- **Short Description (<= 80 chars):**
  One-hold SOS alerts, live location, nearby police & fake call in Hindi/English.
- **Full Description:**
  SheSafe is a fast, no-login women safety app designed to work in seconds during an emergency.

  **Key Features:**
  - **1.5-Second Hold SOS:** Press and hold the red SOS button to immediately open a pre-filled emergency SMS for up to 5 trusted contacts and share your live GPS location, parents' details, permanent address, and nearest police station.
  - **Works Offline-First:** Even with no mobile internet, SheSafe builds the alert locally using your last known GPS location and opens the SMS composer right away, syncing API updates when network returns.
  - **Live Tracking Link:** Contacts receive a private, unguessable tracking link showing live location updates, nearest police station, and one-tap buttons ("I have seen this", "I'm on my way", "I called the police").
  - **Nearby Police, Hospitals & Pharmacies:** Find help within 5 km using OpenStreetMap data with one-tap Call and Google Maps Navigate buttons.
  - **Safe Trip Timer:** Set an expected arrival time; if you don't check in, SheSafe triggers a 30-second alarm and alerts contacts automatically (with server fallback if your phone is off).
  - **Shake to SOS & Fake Call:** Optional 3-shake emergency trigger with a 5-second cancel countdown, plus a realistic Fake Incoming Call to exit uncomfortable situations.
  - **English & Hindi:** Full interface and alerts in simple everyday Hindi and English.

  *Disclaimer: SheSafe helps alert your emergency contacts quickly. It does not replace calling 112 or local police.*

- **What's New (v1.0.0):**
  Initial release: One-hold SOS, offline SMS queue, live tracking page with contact responses, Safe Trip timer, Shake to SOS, Fake Call, nearby police finder, email & SMS alerts, and Hindi/English support.

---

## 2. Google Play Store Listing (हिंदी)

- **ऐप का नाम:** SheSafe — महिला सुरक्षा और SOS
- **संक्षिप्त विवरण:**
  1.5 सेकंड में SOS अलर्ट, लाइव लोकेशन, नजदीकी पुलिस और नकली कॉल (हिंदी/English)।
- **पूरा विवरण:**
  SheSafe बिना पासवर्ड और लॉगिन के तुरंत काम करने वाला महिला सुरक्षा ऐप है।
  - **1.5 सेकंड में SOS:** लाल SOS बटन को 1.5 सेकंड दबाकर रखने से आपके 5 भरोसेमंद संपर्कों को तुरंत आपकी लाइव लोकेशन, माता-पिता का नाम, पता और नजदीकी पुलिस स्टेशन की जानकारी SMS व ईमेल द्वारा मिल जाती है।
  - **बिना इंटरनेट भी काम करे:** नेटवर्क कमजोर या बंद होने पर भी ऐप अंतिम लोकेशन के साथ SMS तुरंत तैयार करता है।
  - **नजदीकी पुलिस व अस्पताल:** 5 किमी के अंदर पुलिस स्टेशन, अस्पताल और मेडिकल स्टोर की सूची व नक्शा।
  - **सुरक्षित यात्रा टाइमर (Safe Trip):** तय समय में सुरक्षित न पहुंचने पर संपर्कों को अपने आप अलर्ट।
  - **नकली कॉल और Shake SOS:** किसी भी असहज स्थिति से निकलने के लिए नकली कॉल और फोन हिलाकर SOS की सुविधा।

---

## 3. Google Play Permission Justifications

1. **`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`:**
   Needed to attach accurate GPS coordinates to SOS alerts and show nearby police stations within 5 km.
2. **`ACCESS_BACKGROUND_LOCATION`:**
   Used **strictly during an active SOS session** (with a visible persistent foreground notification `"SOS active, sharing live location"`) so contacts continue receiving live location updates if the user's screen is locked or app is minimized. Stopped immediately when the user taps `"I'm safe"`.
3. **`SEND_SMS` (via system SMS composer):**
   Used to pre-fill the emergency alert message for saved contacts so alerts work even when mobile internet is unavailable.
4. **`CALL_PHONE` (via `tel:` dialer):**
   Used for one-tap calling to `112`, `1091`, `108`, primary contacts, and nearby police stations.
5. **`RECORD_AUDIO`:**
   Optional permission used only during an active SOS to record 30-second audio chunks as evidence for the user's emergency event. SOS continues normally if denied.
6. **`READ_CONTACTS`:**
   Optional convenience so the user can pick emergency contacts from their phone address book instead of typing numbers manually.

---

## 4. Google Play Data Safety Form Answers

- **Does your app collect or share any required user data types?** Yes.
- **Data collected & purpose:**
  - *Personal info (Name, Phone number, Address, Optional Email):* App functionality & Emergency alerts.
  - *Location (Precise location during SOS/Safe Trip):* App functionality — shared only with user-selected emergency contacts.
  - *Audio files (30s SOS clips):* App functionality — stored linked to user's SOS event, auto-deleted after 30 days.
- **Is all data encrypted in transit?** Yes (HTTPS/TLS in production).
- **Do you provide a way for users to request data deletion?** Yes — in-app `"Delete My Data Permanently"` button in Settings permanently deletes profile, contacts, events, timers, and audio files immediately.
- **Is data sold or shared with third-party advertisers?** No.

---

## 5. Screenshots Checklist (1080x1920 Portrait)

1. **SOS Home Screen** (big red SOS button, Safe Trip & Fake Call cards)
2. **Active SOS Screen** (live status, Primary contact Call button, 112/1091/108, nearest police card, contact responses)
3. **Public Live Tracking Page** (mobile browser view showing map + response buttons)
4. **Nearby Police Map & List** (5 km police stations with Call & Navigate)
5. **Fake Incoming Call Screen** (realistic incoming call UI)
6. **Safe Trip Timer & Settings** (Hindi language toggle + Test SOS)

---

## 6. Real-Phone Test Checklist (Before Launch)

- [ ] **First Setup:** Register profile (Step 1), add 2 contacts including one email & mark Primary (Step 2), reopen app -> verify it opens straight to SOS screen without any login screen.
- [ ] **Airplane Mode / Offline SOS:** Turn on Airplane Mode -> hold SOS 1.5s -> verify `"Offline"` banner appears, local message builds with last known GPS + cached contacts, and SMS composer opens immediately. Turn internet back on -> verify queued SOS syncs automatically to `/sos` and `/sos/{id}/location`.
- [ ] **Weak Network SOS:** Throttle to 2G/3G -> trigger Test SOS -> verify SMS opens and backend catches up cleanly.
- [ ] **Screen-Locked Background Tracking:** Start Test SOS -> lock phone screen for 2 minutes -> verify persistent notification `"SOS active, sharing live location"` stays visible and `/track/{id}/data` receives new coordinates every ~10s.
- [ ] **Battery Saver Mode:** Enable Android Battery Saver -> verify tracking/alerts still function (or note OEM battery optimization exemption steps).
- [ ] **Shake Trigger:** Enable Shake to SOS -> shake 3 times within 2s -> verify 5-second countdown with beep + vibration appears and Cancel aborts SOS cleanly.
- [ ] **Fake Call:** Schedule 10s delay -> lock screen -> verify notification & ringing screen appear, Accept starts live call timer, End closes it.
- [ ] **Safe Trip Timer Expiry:** Start 1-min Safe Trip -> ignore 30s warning -> verify SOS triggers automatically; also test server fallback by closing app before expiry and waiting 3 minutes.
- [ ] **OTP Restore on Second Device:** Tap `"Already registered? Restore my profile"` on second phone -> verify OTP restores profile & contacts and invalidates first phone's token.
- [ ] **SMS & Email Delivery:** Verify Twilio SMS (if configured), native SMS composer, and SMTP email HTML formatting + 5-min follow-up + `"now safe"` email.
- [ ] **Hindi Language & TalkBack:** Switch to हिंदी in Settings -> enable Android TalkBack -> navigate SOS, Contacts, Police, and Active SOS verifying every button has clear spoken labels.

---

## 7. One-Week Pilot Plan (5 Trusted Users)

- **Participants:** 5 trusted friends/family members using Android phones (varying brands: e.g., Samsung, Xiaomi, Realme, Pixel, OnePlus).
- **Duration:** 7 days.
- **Daily Protocol:**
  - Day 1: Install APK, complete setup + add 2 contacts + run **Test SOS** (verify SMS/email + tracking link).
  - Day 2: Practice **Fake Call** with 10s delay while screen is locked.
  - Day 3: Run a 5-minute **Safe Trip** to a nearby shop and tap `"I'm Safe — I Arrived"`.
  - Day 4: Enable **Shake to SOS** (Medium), test triggering & cancelling the 5s countdown.
  - Day 5: Check **Nearby Police** tab in two different neighborhoods.
  - Day 6: Test **Offline SOS** (Airplane mode) -> reconnect -> verify history route syncs.
  - Day 7: Switch language to Hindi/English, review **Privacy** screen, and fill feedback form.

### Pilot Feedback Form (Questions)
1. How many seconds did first-time setup take? (Target: < 90s)
2. On a scale of 1-5, how easy was it to find and hold the SOS button?
3. Did your emergency contact receive the SMS, email, and live tracking link cleanly? Any delay?
4. Did location keep updating with the screen locked? (Phone brand & Android version: ____)
5. Were Hindi/English translations clear and natural?
6. Any crashes, confusing labels, or battery drain noticed?
