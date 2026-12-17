const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use("/api", (_, res, next) => {
  res.set("Cache-Control", "no-store, private");
  next();
});

const DB = path.join(__dirname, "data.json");
const SESSION_COOKIE = "masld_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const PATIENT_SESSION_TTL_MS = 30 * 60 * 1000;
const sessions = new Map();
const otpRequests = new Map();
const nurseFailures = new Map();
const initial = {
  patients: [
    {
      id: "MASLD-001", name: "Demo Participant 001", age: 46, phone: "0000000000",
      enrolledOn: "2026-12-01", goalWeight: 72, currentWeight: 78.4,
      medicines: ["Medicine A — as prescribed"], notes: "Synthetic demo record",
      weights: [{date:"2026-12-01",weight:80.2},{date:"2026-12-15",weight:78.4}],
      logs: [{date:"2026-12-16",type:"exercise",status:"completed"},{date:"2026-12-16",type:"medication",status:"taken"}],
      queries: []
    },
    {
      id: "MASLD-002", name: "Demo Participant 002", age: 52, phone: "0000000000",
      enrolledOn: "2026-12-03", goalWeight: 68, currentWeight: 84.1,
      medicines: [], notes: "Synthetic demo record",
      weights: [{date:"2026-12-03",weight:84.1}],
      logs: [{date:"2026-12-16",type:"diet",status:"completed"}],
      queries: [{date:"2026-12-16",message:"Request a call regarding appointment."}]
    }
  ]
};

function readDb() {
  if (!fs.existsSync(DB)) fs.writeFileSync(DB, JSON.stringify(initial, null, 2));
  return JSON.parse(fs.readFileSync(DB, "utf8"));
}
function writeDb(db) {
  fs.writeFileSync(DB, JSON.stringify(db, null, 2));
}
function normalizePhone(value) {
  return String(value || "").replace(/[^\d+]/g, "");
}
function safeEqual(left, right) {
  const a = crypto.createHash("sha256").update(String(left || "")).digest();
  const b = crypto.createHash("sha256").update(String(right || "")).digest();
  return crypto.timingSafeEqual(a, b);
}
function sendSmsRequest(pathname, form) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !process.env.TWILIO_VERIFY_SERVICE_SID) {
    throw new Error("SMS verification is not configured. Set the Twilio Verify environment variables.");
  }
  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64");
  return fetch(`https://verify.twilio.com/v2/Services/${process.env.TWILIO_VERIFY_SERVICE_SID}/${pathname}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams(form)
  });
}
function setSession(res, role, patientId) {
  const id = crypto.randomBytes(32).toString("hex");
  const ttl = role === "patient" ? PATIENT_SESSION_TTL_MS : SESSION_TTL_MS;
  sessions.set(id, { role, patientId, expiresAt: Date.now() + ttl });
  res.cookie(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ttl
  });
  res.json({ role });
}
function clearSession(req, res) {
  const id = req.cookies?.[SESSION_COOKIE];
  if (id) sessions.delete(id);
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: "lax", path: "/" });
}
function sessionFrom(req) {
  const id = req.cookies?.[SESSION_COOKIE];
  const session = id && sessions.get(id);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(id);
    return null;
  }
  return session;
}
function requireRole(...roles) {
  return (req, res, next) => {
    const session = sessionFrom(req);
    if (!session || !roles.includes(session.role)) {
      return res.status(401).json({ error: "Authentication required" });
    }
    req.session = session;
    next();
  };
}
function getPatient(req, res) {
  const patient = readDb().patients.find((item) => item.id === req.params.id);
  if (!patient) {
    res.status(404).json({ error: "Patient not found" });
    return null;
  }
  if (req.session.role === "patient" && req.session.patientId !== patient.id) {
    res.status(403).json({ error: "Access denied" });
    return null;
  }
  return patient;
}

app.use((req, res, next) => {
  const cookie = req.headers.cookie || "";
  req.cookies = Object.fromEntries(cookie.split(";").filter(Boolean).map((part) => {
    const separator = part.indexOf("=");
    return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }));
  next();
});

app.get("/api/health", (_, res) => res.json({ ok: true, service: "SMART LIVER API" }));
app.get("/api/auth/me", (req, res) => {
  const session = sessionFrom(req);
  if (!session) return res.json({ role: null });
  res.json({ role: session.role });
});
app.post("/api/auth/logout", (req, res) => {
  clearSession(req, res);
  res.status(204).end();
});
app.post("/api/auth/nurse/login", (req, res) => {
  const { NURSE_EMAIL, NURSE_PASSWORD } = process.env;
  if (!NURSE_EMAIL || !NURSE_PASSWORD) {
    return res.status(503).json({ error: "Nurse sign-in is not configured." });
  }
  const key = `${req.ip}:${String(req.body?.email || "").trim().toLowerCase()}`;
  const attempt = nurseFailures.get(key) || { count: 0, resetAt: Date.now() + 15 * 60 * 1000 };
  if (attempt.resetAt <= Date.now()) {
    attempt.count = 0;
    attempt.resetAt = Date.now() + 15 * 60 * 1000;
  }
  if (attempt.count >= 5) return res.status(429).json({ error: "Too many sign-in attempts. Try again in 15 minutes." });
  const emailMatches = safeEqual(String(req.body?.email || "").trim().toLowerCase(), NURSE_EMAIL.trim().toLowerCase());
  const passwordMatches = safeEqual(req.body?.password, NURSE_PASSWORD);
  if (!emailMatches || !passwordMatches) {
    attempt.count += 1;
    nurseFailures.set(key, attempt);
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  nurseFailures.delete(key);
  setSession(res, "nurse");
});
app.post("/api/auth/patient/request-code", async (req, res) => {
  const phone = normalizePhone(req.body?.phone);
  if (!/^\+?[1-9]\d{7,14}$/.test(phone)) {
    return res.status(400).json({ error: "Enter the enrolled phone number, including country code." });
  }
  const now = Date.now();
  const lastRequest = otpRequests.get(phone) || 0;
  if (now - lastRequest < 60_000) {
    return res.status(429).json({ error: "Please wait one minute before requesting another code." });
  }
  const patient = readDb().patients.find((item) => normalizePhone(item.phone) === phone);
  if (!patient) {
    return res.status(200).json({ message: "If the number is enrolled, a verification code will be sent." });
  }
  otpRequests.set(phone, now);
  try {
    const response = await sendSmsRequest("Verifications", { To: phone, Channel: "sms" });
    if (!response.ok) {
      console.error("SMS verification provider rejected a code request:", response.status);
      return res.status(502).json({ error: "Could not send a verification code. Contact the clinic." });
    }
    res.json({ message: "If the number is enrolled, a verification code will be sent." });
  } catch (error) {
    res.status(503).json({ error: error.message });
  }
});
app.post("/api/auth/patient/verify", async (req, res) => {
  const phone = normalizePhone(req.body?.phone);
  const code = String(req.body?.code || "").trim();
  if (!/^\+?[1-9]\d{7,14}$/.test(phone) || !/^\d{4,10}$/.test(code)) {
    return res.status(400).json({ error: "Enter a valid phone number and verification code." });
  }
  const patient = readDb().patients.find((item) => normalizePhone(item.phone) === phone);
  if (!patient) return res.status(401).json({ error: "The phone number or code is incorrect." });
  try {
    const response = await sendSmsRequest("VerificationCheck", { To: phone, Code: code });
    if (!response.ok) {
      console.error("SMS verification provider rejected a code check:", response.status);
      return res.status(502).json({ error: "Could not verify the code. Please try again." });
    }
    const result = await response.json();
    if (result.status !== "approved") return res.status(401).json({ error: "The phone number or code is incorrect." });
    setSession(res, "patient", patient.id);
  } catch (error) {
    res.status(503).json({ error: error.message });
  }
});

app.get("/api/patients", requireRole("nurse"), (_, res) => res.json(readDb().patients));
app.get("/api/patient/me", requireRole("patient"), (req, res) => {
  const patient = readDb().patients.find((item) => item.id === req.session.patientId);
  if (!patient) return res.status(404).json({ error: "Patient record not found." });
  res.json(patient);
});
app.get("/api/patients/:id", requireRole("nurse", "patient"), (req, res) => {
  const patient = getPatient(req, res);
  if (patient) res.json(patient);
});
app.post("/api/patients", requireRole("nurse"), (req, res) => {
  const db = readDb();
  const { name, age, phone, goalWeight, consentConfirmed } = req.body || {};
  const normalizedPhone = normalizePhone(phone);
  if (!String(name || "").trim()) return res.status(400).json({ error: "Name is required." });
  if (consentConfirmed !== true) return res.status(400).json({ error: "Confirm that study consent has been completed before enrolling." });
  if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
    return res.status(400).json({ error: "Enter a phone number in international format, such as +14155552671." });
  }
  if (db.patients.some((item) => normalizePhone(item.phone) === normalizedPhone)) {
    return res.status(409).json({ error: "That phone number is already enrolled." });
  }
  const id = `MASLD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const patient = {
    id,
    name: String(name).trim(),
    age: Number(age) || null,
    phone: normalizedPhone,
    goalWeight: Number(goalWeight) || null,
    currentWeight: null,
    enrolledOn: new Date().toISOString().slice(0, 10),
    medicines: [],
    weights: [],
    logs: [],
    queries: [],
    consentConfirmedAt: new Date().toISOString(),
    notes: ""
  };
  db.patients.push(patient);
  writeDb(db);
  res.status(201).json(patient);
});
app.patch("/api/patients/:id", requireRole("nurse"), (req, res) => {
  const db = readDb();
  const patient = db.patients.find((item) => item.id === req.params.id);
  if (!patient) return res.status(404).json({ error: "Patient not found." });
  const { goalWeight, medicines, notes } = req.body || {};
  if (goalWeight !== undefined) patient.goalWeight = Number(goalWeight) || null;
  if (medicines !== undefined) patient.medicines = Array.isArray(medicines) ? medicines.map(String) : patient.medicines;
  if (notes !== undefined) patient.notes = String(notes);
  writeDb(db);
  res.json(patient);
});
app.post("/api/patients/:id/weights", requireRole("nurse", "patient"), (req, res) => {
  const patient = getPatient(req, res);
  if (!patient) return;
  const weight = Number(req.body?.weight);
  if (!Number.isFinite(weight) || weight < 20 || weight > 400) {
    return res.status(400).json({ error: "Enter a valid weight in kg." });
  }
  const entry = { date: new Date().toISOString().slice(0, 10), weight };
  patient.weights = patient.weights || [];
  patient.weights.push(entry);
  patient.currentWeight = weight;
  const db = readDb();
  db.patients[db.patients.findIndex((item) => item.id === patient.id)] = patient;
  writeDb(db);
  res.status(201).json(entry);
});
app.post("/api/patients/:id/logs", requireRole("nurse", "patient"), (req, res) => {
  const patient = getPatient(req, res);
  if (!patient) return;
  const { type, status } = req.body || {};
  if (!["exercise", "diet", "medication"].includes(type) || !["completed", "not completed", "taken", "missed"].includes(status)) {
    return res.status(400).json({ error: "Invalid check-in entry." });
  }
  const entry = { date: new Date().toISOString().slice(0, 10), type, status };
  patient.logs = patient.logs || [];
  patient.logs.push(entry);
  const db = readDb();
  db.patients[db.patients.findIndex((item) => item.id === patient.id)] = patient;
  writeDb(db);
  res.status(201).json(entry);
});
app.post("/api/patients/:id/queries", requireRole("nurse", "patient"), (req, res) => {
  const patient = getPatient(req, res);
  if (!patient) return;
  const message = String(req.body?.message || "").trim();
  if (!message || message.length > 2000) return res.status(400).json({ error: "Enter a message (up to 2,000 characters)." });
  const entry = { date: new Date().toISOString().slice(0, 10), message };
  patient.queries = patient.queries || [];
  patient.queries.push(entry);
  const db = readDb();
  db.patients[db.patients.findIndex((item) => item.id === patient.id)] = patient;
  writeDb(db);
  res.status(201).json(entry);
});
app.get("/api/summary", requireRole("nurse"), (_, res) => {
  const patients = readDb().patients;
  const queries = patients.flatMap((patient) =>
    (patient.queries || []).map((query) => ({ ...query, patientId: patient.id, patientName: patient.name }))
  );
  const weightsDue = patients.filter((patient) => {
    const last = patient.weights?.at(-1);
    return !last || (Date.now() - new Date(last.date).getTime()) > 14 * 86400000;
  });
  res.json({
    totalPatients: patients.length,
    queries,
    weightsDue: weightsDue.map((patient) => ({ id: patient.id, name: patient.name })),
    recentWeights: patients.flatMap((patient) =>
      (patient.weights || []).slice(-1).map((weight) => ({ patientId: patient.id, name: patient.name, ...weight }))
    )
  });
});

const dashboardDir = path.join(__dirname, "..", "dashboard", "dist");
if (fs.existsSync(dashboardDir)) {
  app.use(express.static(dashboardDir, { index: false }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(dashboardDir, "index.html"));
  });
}
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`SMART LIVER API listening on ${port}`));
