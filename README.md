# SheSafe — Women Safety Mobile App

SheSafe is a fast, no-password, offline-first women safety mobile application built with **React Native (Expo Dev Build, TypeScript strict mode)**, **FastAPI (Python)**, and **MongoDB**.

> **Important Disclaimer:** SheSafe helps alert your trusted emergency contacts quickly. It does **not** replace calling **112** or local police directly.

---

## Project Structure

```text
shesafe/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, lifespan, CORS, Sentry, security middleware
│   │   ├── config.py            # Environment settings
│   │   ├── db.py                # Motor MongoDB client, indexes, reconnect & DNS SRV fallback
│   │   ├── logging_config.py    # Structured JSON logging with PII scrubbing
│   │   ├── models.py            # Pydantic v2 validation models
│   │   ├── security.py          # 1-year device JWT, rate limiting, security headers, size limits
│   │   ├── routes/              # auth, profile, contacts, sos, timers, nearby, tracking, system
│   │   └── services/            # places (Overpass), messages (EN/HI), sms (Twilio), email_service, background_tasks
│   ├── tests/
│   │   ├── test_api.py          # Pytest suite (register, OTP, contacts, SOS, audio, timers, email, delete)
│   │   ├── locustfile.py        # Locust 200-user load test
│   │   └── load_test_async.py   # Standalone 200-user async load test
│   ├── Dockerfile
│   ├── requirements.txt
│   └── .env.example
├── mobile/
│   ├── App.tsx                  # Navigation, Quick Actions, Shake countdown, Permission modal
│   ├── app.json                 # Expo plugins, Android permissions, icon & splash
│   ├── eas.json                 # Development, preview APK, production AAB profiles
│   ├── tsconfig.json            # TypeScript strict mode
│   └── src/
│       ├── api.ts               # Single API_URL config + Bearer fetch client
│       ├── context/             # AppContext (auth state, NetInfo offline sync, theme, i18n)
│       ├── components/          # HoldSosButton, OfflineBanner, PermissionModal, ShakeCountdownModal, AppLockGate
│       ├── hooks/               # useLocation, useSos, useShake, useTimers
│       ├── i18n/                # Full English & Hindi dictionaries
│       ├── screens/             # Onboarding, Setup, Restore, SOS, ActiveSOS, SafeTrip, Police, FakeCall, Contacts, Settings, History, Privacy
│       ├── services/            # storage, offlineQueue, locationTask, notifications, audioRecorder, sosMessage, permissions
│       ├── theme/colors.ts      # Light (#F6F3F8 / #3B2A7A / #D3202F) & Dark themes
│       └── types/index.ts
├── docs/
│   └── PLAY_STORE_AND_QA.md     # Store listings (EN/HI), Data Safety answers, real-phone checklist, 5-user pilot plan
└── docker-compose.yml
```

---

## 1. Running MongoDB & the Backend

### Option A: MongoDB Atlas (Configured in `backend/.env`) or Local Python
1. Navigate to `shesafe/backend`:
   ```powershell
   cd shesafe\backend
   ```
2. Copy `.env.example` to `.env` (already pre-configured with your Atlas URL) and verify:
   - `MONGO_URL` — your MongoDB Atlas SRV string (make sure your IP or `0.0.0.0/0` is allowed in Atlas Network Access).
   - `JWT_SECRET` — change to a random 32+ character string before production.
   - `PUBLIC_BASE_URL` — your public HTTPS backend URL (used in tracking links).
   - `DEV_OTP=true` — prints 6-digit OTPs in server console when Twilio is not configured (set `DEV_OTP=false` in production!).
3. Create venv & install dependencies:
   ```powershell
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   ```
4. Start the backend server:
   ```powershell
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
5. Verify in browser:
   - Swagger Docs: `http://localhost:8000/docs`
   - Health: `http://localhost:8000/health`
   - Readiness (MongoDB ping): `http://localhost:8000/ready`

### Option B: Local Docker Compose (Backend + MongoDB)
```bash
cd shesafe
docker compose up --build -d
```

---

## 2. Optional Twilio SMS & OTP Setup

1. Create a Twilio account and obtain:
   - `TWILIO_SID` (Account SID)
   - `TWILIO_TOKEN` (Auth Token)
   - `TWILIO_FROM` (Twilio phone number, e.g. `+14155551234`)
   - Optionally `TWILIO_VERIFY_SID` (for Twilio Verify OTP service)
2. Add them to `backend/.env`. If omitted, the backend skips server-side SMS silently while the mobile app still opens the phone's native SMS composer (`expo-sms`).

---

## 3. Optional Email Alerts Setup (Gmail App Password / SMTP / Resend / SendGrid)

### Using Gmail App Password
1. Go to your Google Account -> **Security** -> turn on **2-Step Verification**.
2. Search for **App passwords** -> create one named `SheSafe` -> copy the 16-character password.
3. Set in `backend/.env`:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=youraddress@gmail.com
   SMTP_PASSWORD=xxxx xxxx xxxx xxxx
   EMAIL_FROM_NAME=SheSafe Emergency Alert
   EMAIL_FROM_ADDRESS=youraddress@gmail.com
   ```
4. Alternatively, set `RESEND_API_KEY` or `SENDGRID_API_KEY` instead of SMTP.
5. Test from the mobile app via **Settings > Send Test Email to Myself**.

---

## 4. Running the Mobile App (Expo Development Build)

> **Note:** Background location (`expo-task-manager`), audio recording (`expo-av`), notifications, and quick actions require an **Expo development build**, not Expo Go.

1. Install Node.js LTS (v20+) if not already installed.
2. Point `shesafe/mobile/src/api.ts` (or `EXPO_PUBLIC_API_URL`) to your PC's LAN IP (e.g., `http://192.168.1.15:8000`) — find it with `ipconfig` on Windows.
3. Install JS dependencies and run on an Android phone/emulator connected via USB debugging:
   ```bash
   cd shesafe/mobile
   npm install
   npx expo run:android
   ```
4. For future JS-only reloads with the installed dev client:
   ```bash
   npx expo start --dev-client
   ```

### Building Android APK & Play Store AAB with EAS Build
1. Install EAS CLI & log in:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Update `EXPO_PUBLIC_API_URL` in `mobile/eas.json` to your production HTTPS backend URL.
3. Build an installable APK for testing/pilot users:
   ```bash
   eas build --platform android --profile preview
   ```
4. Build a signed AAB for Google Play Console:
   ```bash
   eas build --platform android --profile production
   ```

---

## 5. Deploying the Backend (Render / Railway + MongoDB Atlas)

1. Provision a free **MongoDB Atlas (M0)** cluster, create a database user, and allow `0.0.0.0/0` in Network Access (or Render/Railway outbound IPs).
2. Create a new Web Service on **Render** or **Railway** pointing to `shesafe/backend` (using `Dockerfile` or build command `pip install -r requirements.txt` and start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers`).
3. Set all environment variables (`MONGO_URL`, `DB_NAME`, `JWT_SECRET`, `PUBLIC_BASE_URL=https://your-app.onrender.com`, `ENVIRONMENT=production`, `DEV_OTP=false`, optional `TWILIO_*`, `SMTP_*`, `SENTRY_DSN`).
4. Both Render and Railway automatically provide **HTTPS** (required for production mobile builds and tracking links).

### Daily MongoDB Backup Instructions
Run a daily `mongodump` cron job (or enable MongoDB Atlas Continuous Backup / scheduled snapshots):
```bash
mongodump --uri="$MONGO_URL" --out="/backups/shesafe-$(date +%F)"
find /backups -maxdepth 1 -mtime +14 -exec rm -rf {} +
```

---

## 6. Running Automated Tests & Load Test

```powershell
cd shesafe\backend
.venv\Scripts\python.exe -m pytest tests/test_api.py -v
.venv\Scripts\python.exe tests/load_test_async.py
.venv\Scripts\python.exe -m pip_audit -s osv
```

---

## 7. Known Limitations

- **OpenStreetMap Overpass Rate Limits:** Overpass is free and community-hosted; under heavy load it can occasionally time out (handled with 3 mirrors, 10-minute backend cache, and local device cache fallback).
- **Android OEM Battery Killers:** Aggressive background battery savers (Xiaomi MIUI, Vivo, Oppo) may pause background tasks unless the user sets Battery usage for SheSafe to "Unrestricted".
- **Native SMS Composer:** On Android/iOS, `expo-sms` opens the SMS app pre-filled (the user taps Send once), whereas Twilio sends SMS completely silently in the background when configured.
- **Node.js Runtime:** Ensure Node.js LTS is installed locally before running `npm install` or `npx expo run:android` inside `/mobile`.
