# SMART LIVER — public demo

**Open the synthetic-data patient demo:**

https://ajayaghoshru-collab.github.io/masld-digital-companion/?demo=1&role=patient

![QR code for the patient demo](docs/patient-demo-qr.png)

The public GitHub Pages deployment is a static, demo-only Progressive Web App. It does not start or connect to the API. All example records are synthetic, and changes stay in browser memory. The QR code opens the patient preview; the page also offers a nurse demo.

> **Do not enter real patient information.** This project is a research/demo prototype, not a clinically validated or production-ready medical system. The backend included in this repository uses development-only JSON-file storage, in-memory sessions, and a single configured nurse account. Do not expose it to the public internet or use it for patient care. Real-patient use requires institution-approved secure hosting, durable encrypted storage, managed authentication, audit controls, backups, privacy/legal and clinical review, and security testing.

## Deployment

GitHub Actions builds and deploys the static demo to GitHub Pages when changes are pushed to `main`. If Pages has not been enabled yet, open **Settings → Pages** and set the build source to **GitHub Actions**. The build forces demo mode, so opening the public URL directly always shows the synthetic-data demo. The API and Flutter scaffold are not deployed.

## Local development

To run the web demo locally:

```sh
cd dashboard
npm ci
VITE_DEMO_MODE=1 npm run dev
```

For the API and additional local-only development instructions, see the original setup guidance below. **Do not deploy the API publicly or use it with real patient information.**

---

# Original project notes

A single responsive Progressive Web App (PWA) for participants and nurses. Patients scan the clinic QR code, open the app in their mobile browser, and verify their enrolled phone using a one-time SMS code. They can install it on their home screen without an app-store download. Nurses use the same app to sign in, enroll participants, and review submitted information.

## Important safety and privacy notice

This is a research/demo prototype, not a clinically validated or production-ready medical system. The starter dataset contains synthetic demo records. Do not enter real patient information or expose the demo server to the public internet.

Before any real-patient pilot, the institution must provide and review secure hosting, a durable encrypted database, managed sessions and multi-factor nurse authentication, access and audit controls, backups, consent and privacy/legal approvals, accessibility testing, security testing, clinical review of all content, and an incident-response plan. The current JSON-file datastore, in-memory sessions, single configured nurse account, and process-local SMS throttling are development scaffolding only. This app does not diagnose, prescribe, provide emergency monitoring, or replace clinical care.

## Run locally

Requirements: Node.js 18+ and npm.

1. Start the API. Configure clinic access and a Twilio Verify service in the environment:

   ```sh
   cd backend
   export NURSE_EMAIL="nurse@example.org"
   export NURSE_PASSWORD="use-a-long-unique-password"
   export TWILIO_ACCOUNT_SID="your-account-sid"
   export TWILIO_AUTH_TOKEN="your-auth-token"
   export TWILIO_VERIFY_SERVICE_SID="your-verify-service-sid"
   npm install
   npm start
   ```

   The API listens on `http://localhost:3000`. It creates `backend/data.json` with synthetic demo records on first start. Configure these values as environment secrets in the hosting platform for deployment; do not commit credentials.

2. In another terminal, start the responsive web app:

   ```sh
   cd dashboard
   npm install
   npm run dev
   ```

   Open the Vite URL printed in the terminal. The Vite development server proxies `/api` requests to `http://localhost:3000`. Set `API_PROXY_TARGET` if the API runs elsewhere.

3. For a same-origin production build, build the web app and start the API with `NODE_ENV=production`:

   ```sh
   cd dashboard
   npm run build
   cd ../backend
   NODE_ENV=production npm start
   ```

   The API serves `dashboard/dist` when that directory exists. Production must use HTTPS so session cookies are secure. Configure the clinic's public URL, then create and print a **shared clinic QR code** containing `https://your-clinic-host/?role=patient`. The QR contains no patient ID or health information; each participant verifies the phone number recorded by the nurse. Keep the nurse entry link private and use the configured nurse credentials.

   On Android/Chrome, use the app's **Install app** button when available. On iPhone/iPad, open the QR link in Safari, tap Share, then **Add to Home Screen**. The service worker caches only the app shell; API requests and patient data are never cached and require an internet connection.

## Main API routes

- `POST /api/auth/patient/request-code` and `POST /api/auth/patient/verify`: Twilio Verify phone challenge.
- `POST /api/auth/nurse/login`: configured nurse credentials.
- `GET /api/auth/me` and `POST /api/auth/logout`: session status and logout.
- `GET /api/patients`, `POST /api/patients`, and `GET /api/summary`: nurse-only operations.
- `GET /api/patient/me`: only the authenticated participant's own profile.
- `POST /api/patients/:id/weights`, `/logs`, and `/queries`: authenticated patient may write only to their own record; nurses may access enrolled records.

The uploaded archive did not include the referenced Word document. The current screens therefore use only the demo concepts already present in the starter; replace or clinically review educational content before a study.

The original `mobile/` Flutter scaffold is retained as a reference. The unified patient-and-nurse app is the responsive web app in `dashboard/`.

For a no-authentication screen preview, open the app with `?demo=1&role=patient` or `?demo=1&role=nurse`. This mode uses synthetic examples and browser-memory-only changes; it is not connected to the API. Do not enter real participant information in demo mode.
