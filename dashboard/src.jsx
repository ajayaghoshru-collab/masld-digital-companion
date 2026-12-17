import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers }
  });
  if (response.status === 204) return null;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
  return result;
}

function App() {
  const search = new URLSearchParams(window.location.search);
  const requestedRole = search.get("role");
  const demoMode = import.meta.env.VITE_DEMO_MODE === "1" || search.get("demo") === "1";
  const [auth, setAuth] = useState(undefined);
  const [role, setRole] = useState(requestedRole === "nurse" ? "nurse" : "patient");
  const [error, setError] = useState("");
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    const handleInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service-worker.js`)
        .catch((registrationError) => console.error("Could not register the app for offline shell access.", registrationError));
    }
    if (demoMode) {
      setAuth(null);
      return () => window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
    }
    api("/api/auth/me")
      .then((session) => setAuth(session.role ? session : null))
      .catch((connectionError) => {
        setAuth(null);
        setError(`Could not connect to the clinic server: ${connectionError.message}`);
      });
    return () => window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
  }, [demoMode]);

  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setAuth(null);
    setError("");
  }

  if (demoMode) return <DemoApp initialRole={role} />;
  if (auth === undefined) return <div className="loading">Opening your secure companion…</div>;
  if (auth) return auth.role === "nurse"
    ? <NurseApp onLogout={logout} />
    : <PatientApp onLogout={logout} />;

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-topline">
          <div className="brand-mark">SL</div>
          {installPrompt && <button className="install-button" onClick={installApp}>Install app</button>}
        </div>
        <p className="eyebrow">SMART LIVER</p>
        <h1>Care, connected.</h1>
        <p className="intro">A private space for participants and their clinic team.</p>
        <div className="role-switch" aria-label="Choose access type">
          <button className={role === "patient" ? "selected" : ""} onClick={() => { setRole("patient"); setError(""); }}>Patient</button>
          <button className={role === "nurse" ? "selected" : ""} onClick={() => { setRole("nurse"); setError(""); }}>Nurse</button>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        {role === "patient"
          ? <PatientSignIn onSignedIn={setAuth} onError={setError} />
          : <NurseSignIn onSignedIn={setAuth} onError={setError} />}
        <p className="privacy-note">Your health information is private. A clinic QR code opens this app; patient records require phone verification.</p>
        <small className="prototype-note">Research prototype · Not for emergencies or clinical decision-making</small>
      </section>
    </main>
  );
}

const DEMO_PATIENTS = [
  {
    id: "DEMO-001",
    name: "Demo Participant 001",
    age: 46,
    goalWeight: 72,
    currentWeight: 78.4,
    enrolledOn: "2026-12-01",
    weights: [{ date: "2026-12-01", weight: 80.2 }, { date: "2026-12-15", weight: 78.4 }],
    logs: [{ date: "2026-12-16", type: "exercise", status: "completed" }],
    queries: []
  }
];

const appHomeUrl = `${import.meta.env.BASE_URL}?demo=1&role=patient`;

function DemoApp({ initialRole }) {
  const [role, setRole] = useState(initialRole);
  const [tab, setTab] = useState("overview");
  const [patients, setPatients] = useState(DEMO_PATIENTS);
  const [selectedId, setSelectedId] = useState(DEMO_PATIENTS[0].id);

  return <div className="demo-shell">
    <header className="patient-header">
      <a className="wordmark" href={appHomeUrl}>SMART <span>LIVER</span></a>
      <div className="demo-role-switch" aria-label="Demo role">
        <button className={role === "patient" ? "selected" : ""} onClick={() => setRole("patient")}>Patient demo</button>
        <button className={role === "nurse" ? "selected" : ""} onClick={() => { setRole("nurse"); setTab("overview"); }}>Nurse demo</button>
      </div>
    </header>
    <div className="demo-banner" role="note"><b>DEMO MODE</b> Synthetic examples only. Changes stay in this browser session and are not sent to the clinic server. Do not enter real patient information.</div>
    {role === "patient"
      ? <DemoPatient patient={patients.find((patient) => patient.id === selectedId) || patients[0]} onUpdate={(updated) => setPatients((items) => items.map((item) => item.id === updated.id ? updated : item))} />
      : <DemoNurse patients={patients} setPatients={setPatients} tab={tab} setTab={setTab} selectedId={selectedId} setSelectedId={setSelectedId} />}
  </div>;
}

function DemoPatient({ patient, onUpdate }) {
  const [weight, setWeight] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");

  function record(type, status) {
    onUpdate({ ...patient, logs: [...(patient.logs || []), { date: new Date().toISOString().slice(0, 10), type, status }] });
    setMessage("Demo check-in saved in this browser session.");
  }
  function saveWeight(event) {
    event.preventDefault();
    const value = Number(weight);
    if (!Number.isFinite(value) || value < 20 || value > 400) return;
    const entry = { date: new Date().toISOString().slice(0, 10), weight: value };
    onUpdate({ ...patient, currentWeight: value, weights: [...(patient.weights || []), entry] });
    setWeight("");
    setMessage("Demo weight saved in this browser session.");
  }
  function saveQuery(event) {
    event.preventDefault();
    onUpdate({ ...patient, queries: [...(patient.queries || []), { date: new Date().toISOString().slice(0, 10), message: query }] });
    setQuery("");
    setMessage("Demo message added locally; it was not sent to the clinic.");
  }

  return <main className="patient-content">
    {message && <div className="success" role="status">{message}</div>}
    <section className="welcome"><p className="eyebrow">PATIENT PREVIEW</p><h1>Hello, {patient.name}</h1><p>This sample profile lets you preview the patient experience on your phone.</p></section>
    <section className="record-metrics patient-metrics"><div><span>Latest weight</span><b>{patient.currentWeight} kg</b></div><div><span>Your agreed target</span><b>{patient.goalWeight} kg</b></div></section>
    <div className="patient-grid">
      <section className="panel"><p className="eyebrow">DAILY CHECK-IN</p><h2>How did today go?</h2>
        {[["exercise", "Exercise completed", "completed"], ["diet", "Healthy eating goal", "completed"], ["medication", "Medicine taken as prescribed", "taken"]].map(([type, label, status]) =>
          <button className="checkin" key={type} onClick={() => record(type, status)}><span className="check-icon">✓</span>{label}<span className="chevron">›</span></button>)}
      </section>
      <section className="panel"><p className="eyebrow">YOUR PROGRESS</p><h2>Weight check</h2>
        <form className="inline-form" onSubmit={saveWeight}><label htmlFor="demo-weight">Weight in kilograms</label><div><input id="demo-weight" type="number" min="20" max="400" step="0.1" value={weight} onChange={(event) => setWeight(event.target.value)} placeholder="e.g. 75.5" required/><button className="primary">Save</button></div></form>
        {(patient.weights || []).slice().reverse().slice(0, 5).map((item, index) => <div className="history-row" key={`${item.date}-${index}`}><span>{item.date}</span><b>{item.weight} kg</b></div>)}
      </section>
      <section className="panel"><p className="eyebrow">YOUR CARE TEAM</p><h2>Ask a non-urgent question</h2>
        <form className="query-form" onSubmit={saveQuery}><label htmlFor="demo-query">Message to your clinic</label><textarea id="demo-query" rows="3" maxLength="2000" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Write a sample message…" required/><button className="primary">Preview message</button></form>
        <p className="muted">Demo messages are not delivered to a clinic. This app is not an emergency service.</p>
      </section>
      <section className="panel"><p className="eyebrow">YOUR PLAN</p><h2>Clinic information</h2><p>Follow the care plan discussed with your nurse. Do not start, stop, or change medicines or targets based on this demo.</p><p className="clinical-note">Sample content only; clinical content must be approved before use.</p></section>
    </div>
    <footer>SMART LIVER demo · No patient data is transmitted or stored</footer>
  </main>;
}

function DemoNurse({ patients, setPatients, tab, setTab, selectedId, setSelectedId }) {
  const [form, setForm] = useState({ name: "", age: "", goalWeight: "" });
  const [message, setMessage] = useState("");
  const current = patients.find((patient) => patient.id === selectedId);

  function enroll(event) {
    event.preventDefault();
    const patient = {
      id: `DEMO-${String(patients.length + 1).padStart(3, "0")}`,
      name: form.name.trim(),
      age: Number(form.age) || null,
      goalWeight: Number(form.goalWeight) || null,
      currentWeight: null,
      enrolledOn: new Date().toISOString().slice(0, 10),
      weights: [],
      logs: [],
      queries: []
    };
    setPatients((items) => [...items, patient]);
    setSelectedId(patient.id);
    setForm({ name: "", age: "", goalWeight: "" });
    setMessage("Added to this demo session only. Nothing was sent or saved to the server.");
    setTab("patients");
  }

  return <div className="app-shell demo-nurse-shell">
    <aside className="sidebar"><a className="wordmark" href="#" onClick={(event) => event.preventDefault()}>SMART <span>LIVER</span></a><p className="sidebar-caption">Nurse demo workspace</p>
      <nav aria-label="Nurse demo navigation">{[["overview", "Overview"], ["patients", "Participants"], ["enroll", "＋ Enroll sample"]].map(([value, label]) => <button key={value} className={`nav-link ${tab === value ? "active" : ""}`} onClick={() => setTab(value)}>{label}</button>)}</nav>
      <div className="sidebar-bottom"><p>Demo data only</p></div>
    </aside>
    <main className="workspace"><header className="topbar"><div><p className="eyebrow">NURSE DEMO WORKSPACE</p><h1>{tab === "overview" ? "Clinic overview" : tab === "patients" ? "Participants" : "Enroll sample"}</h1></div></header>
      {message && <div className="success" role="status">{message}</div>}
      {tab === "overview" && <>
        <section className="stats"><Stat label="Demo participants" value={patients.length}/><Stat label="Weight checks due" value={patients.filter((patient) => !patient.weights?.length).length}/><Stat label="Demo messages" value={patients.reduce((count, patient) => count + (patient.queries?.length || 0), 0)}/><Stat label="Study records" value="0"/></section>
        <section className="panel"><div className="panel-heading"><div><p className="eyebrow">SAMPLE WORKSPACE</p><h2>Participants</h2></div><button className="secondary" onClick={() => setTab("enroll")}>Add sample</button></div>
          {patients.map((patient) => <div className="alert-row" key={patient.id}><span className="avatar">{patient.name.slice(0, 1)}</span><div><b>{patient.name}</b><small>{patient.id} · Latest weight {patient.currentWeight ?? "—"} kg</small></div><button className="secondary" onClick={() => { setSelectedId(patient.id); setTab("patients"); }}>Review</button></div>)}
        </section>
      </>}
      {tab === "patients" && <div className="patient-layout"><section className="panel patient-list"><h2>Participants <span className="count">{patients.length}</span></h2>{patients.map((patient) => <button key={patient.id} className={`participant-row ${current?.id === patient.id ? "chosen" : ""}`} onClick={() => setSelectedId(patient.id)}><span className="avatar">{patient.name.slice(0, 1)}</span><span><b>{patient.name}</b><small>{patient.id}</small></span></button>)}</section>
        {current && <section className="panel record"><p className="eyebrow">SAMPLE PARTICIPANT</p><h2>{current.name}</h2><p className="muted">{current.id} · {current.age || "—"} years · Enrolled {current.enrolledOn}</p><div className="record-metrics"><div><span>Latest weight</span><b>{current.currentWeight ?? "—"} kg</b></div><div><span>Agreed target</span><b>{current.goalWeight ?? "—"} kg</b></div></div><h3>Weight history</h3>{(current.weights || []).map((weight, index) => <div className="history-row" key={index}><span>{weight.date}</span><b>{weight.weight} kg</b></div>)}<p className="clinical-note">Demo record only. This information is held in browser memory and is not submitted.</p></section>}
      </div>}
      {tab === "enroll" && <section className="panel form-panel"><p className="eyebrow">LOCAL DEMO ONLY</p><h2>Enroll sample participant</h2><form className="data-form" onSubmit={enroll}>
        <label>Sample participant name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required/></label>
        <div className="form-grid"><label>Age<input type="number" min="1" max="120" value={form.age} onChange={(event) => setForm({ ...form, age: event.target.value })}/></label><label>Agreed target weight (kg)<input type="number" min="20" max="400" step="0.1" value={form.goalWeight} onChange={(event) => setForm({ ...form, goalWeight: event.target.value })}/></label></div>
        <p className="muted">Do not enter real names, phone numbers, or health information. This preview keeps entries only in memory until you close it.</p><button className="primary">Add sample participant</button>
      </form></section>}
      <footer>SMART LIVER demo · No patient data is transmitted or stored</footer>
    </main>
  </div>;
}

function PatientSignIn({ onSignedIn, onError }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function requestCode(event) {
    event.preventDefault();
    onError("");
    setBusy(true);
    try {
      await api("/api/auth/patient/request-code", { method: "POST", body: JSON.stringify({ phone }) });
      setSent(true);
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    onError("");
    setBusy(true);
    try {
      await api("/api/auth/patient/verify", { method: "POST", body: JSON.stringify({ phone, code }) });
      onSignedIn({ role: "patient" });
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={sent ? verifyCode : requestCode}>
      <h2>{sent ? "Check your messages" : "Open your patient record"}</h2>
      <p>{sent ? "Enter the one-time code sent to your enrolled phone." : "Use the phone number your nurse registered for you."}</p>
      <label htmlFor="patient-phone">Phone number</label>
      <input id="patient-phone" type="tel" autoComplete="tel" placeholder="+1 415 555 2671" value={phone} onChange={(event) => setPhone(event.target.value)} required disabled={sent} />
      {sent && <>
        <label htmlFor="patient-code">One-time code</label>
        <input id="patient-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} required />
      </>}
      <button className="primary full" disabled={busy}>{busy ? "Please wait…" : sent ? "Verify and continue" : "Send me a code"}</button>
      {sent && <button className="text-button" type="button" onClick={() => { setSent(false); setCode(""); onError(""); }}>Use a different phone number</button>}
    </form>
  );
}

function NurseSignIn({ onSignedIn, onError }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event) {
    event.preventDefault();
    onError("");
    setBusy(true);
    try {
      await api("/api/auth/nurse/login", { method: "POST", body: JSON.stringify({ email, password }) });
      onSignedIn({ role: "nurse" });
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={signIn}>
      <h2>Nurse team sign-in</h2>
      <p>Sign in with your clinic account to enroll and support participants.</p>
      <label htmlFor="nurse-email">Clinic email</label>
      <input id="nurse-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
      <label htmlFor="nurse-password">Password</label>
      <input id="nurse-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
      <button className="primary full" disabled={busy}>{busy ? "Signing in…" : "Sign in securely"}</button>
    </form>
  );
}

function NurseApp({ onLogout }) {
  const [tab, setTab] = useState("overview");
  const [patients, setPatients] = useState([]);
  const [summary, setSummary] = useState({});
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const [list, overview] = await Promise.all([api("/api/patients"), api("/api/summary")]);
      setPatients(list);
      setSummary(overview);
      setSelectedId((current) => current || list[0]?.id || "");
      setError("");
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const current = patients.find((patient) => patient.id === selectedId);
  const alerts = useMemo(() => patients.flatMap((patient) => {
    const last = patient.weights?.at(-1);
    const overdue = !last || (Date.now() - new Date(last.date).getTime()) > 14 * 86400000;
    const hasQuery = (patient.queries || []).length > 0;
    return [
      ...(overdue ? [{ id: patient.id, title: "Weight check may be due", name: patient.name }] : []),
      ...(hasQuery ? [{ id: patient.id, title: "Participant message", name: patient.name }] : [])
    ];
  }), [patients]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="wordmark" href="#" onClick={(event) => { event.preventDefault(); setTab("overview"); }}>SMART <span>LIVER</span></a>
        <p className="sidebar-caption">Clinic workspace</p>
        <nav aria-label="Nurse navigation">
          {[["overview", "Overview"], ["patients", "Participants"], ["alerts", "Follow-up"], ["enroll", "＋ Enroll participant"]].map(([value, label]) =>
            <button key={value} className={`nav-link ${tab === value ? "active" : ""}`} onClick={() => setTab(value)}>{label}</button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <p>Research prototype<br />Use synthetic records only</p>
          <button className="signout" onClick={onLogout}>Sign out</button>
        </div>
      </aside>
      <main className="workspace">
        <header className="topbar">
          <div><p className="eyebrow">NURSE WORKSPACE</p><h1>{tab === "overview" ? "Clinic overview" : tab === "patients" ? "Participants" : tab === "alerts" ? "Follow-up queue" : "Enroll participant"}</h1></div>
          <button className="mobile-signout" onClick={onLogout}>Sign out</button>
        </header>
        {error && <div className="error" role="alert">{error}</div>}
        {loading ? <div className="loading">Loading clinic workspace…</div> : <>
          {tab === "overview" && <NurseOverview summary={summary} alerts={alerts} onOpen={(id) => { setSelectedId(id); setTab("patients"); }} />}
          {tab === "patients" && <div className="patient-layout">
            <section className="panel patient-list"><h2>Participants <span className="count">{patients.length}</span></h2>
              {patients.map((patient) => <button key={patient.id} className={`participant-row ${current?.id === patient.id ? "chosen" : ""}`} onClick={() => setSelectedId(patient.id)}>
                <span className="avatar">{patient.name?.slice(0, 1) || "P"}</span><span><b>{patient.name}</b><small>{patient.id} · Enrolled {patient.enrolledOn}</small></span>
              </button>)}
            </section>
            {current ? <PatientRecord patient={current} /> : <section className="panel empty">No participants yet. Enroll the first participant to begin.</section>}
          </div>}
          {tab === "alerts" && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">CLINIC TEAM</p><h2>Follow-up queue</h2></div><span className="count">{alerts.length}</span></div>
            {alerts.length ? alerts.map((alert, index) => <div className="alert-row" key={`${alert.id}-${index}`}><span className="alert-dot" /><div><b>{alert.title}</b><small>{alert.name} · {alert.id}</small></div><button className="secondary" onClick={() => { setSelectedId(alert.id); setTab("patients"); }}>Open record</button></div>) : <p className="muted">No follow-up flags in the demo data.</p>}
          </section>}
          {tab === "enroll" && <EnrollForm onCreated={async (patient) => { await load(); setSelectedId(patient.id); setTab("patients"); }} />}
        </>}
        <footer>Prototype only · No diagnosis, prescribing or emergency monitoring</footer>
      </main>
    </div>
  );
}

function NurseOverview({ summary, alerts, onOpen }) {
  return <>
    <section className="stats">
      <Stat label="Enrolled participants" value={summary.totalPatients ?? "—"} />
      <Stat label="Weight checks due" value={summary.weightsDue?.length ?? "—"} />
      <Stat label="Participant messages" value={summary.queries?.length ?? "—"} />
      <Stat label="Follow-up flags" value={alerts.length} />
    </section>
    <section className="panel">
      <div className="panel-heading"><div><p className="eyebrow">LATEST ACTIVITY</p><h2>Recent weight entries</h2></div></div>
      <div className="table-scroll"><table><thead><tr><th>Participant</th><th>Date</th><th>Weight</th></tr></thead><tbody>
        {(summary.recentWeights || []).map((weight) => <tr key={`${weight.patientId}-${weight.date}`}><td>{weight.name}</td><td>{weight.date}</td><td>{weight.weight} kg</td></tr>)}
        {!summary.recentWeights?.length && <tr><td colSpan="3" className="muted">No weight entries yet.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="panel"><div className="panel-heading"><div><p className="eyebrow">NEEDS ATTENTION</p><h2>Priority follow-up</h2></div></div>
      {alerts.slice(0, 5).map((alert, index) => <div className="alert-row" key={`${alert.id}-${index}`}><span className="alert-dot" /><div><b>{alert.title}</b><small>{alert.name} · {alert.id}</small></div><button className="secondary" onClick={() => onOpen(alert.id)}>Review</button></div>)}
      {!alerts.length && <p className="muted">No follow-up flags in the demo data.</p>}
    </section>
  </>;
}

function Stat({ label, value }) {
  return <div className="stat"><span>{label}</span><strong>{value}</strong></div>;
}

function PatientRecord({ patient }) {
  return <section className="panel record">
    <p className="eyebrow">PARTICIPANT RECORD</p><h2>{patient.name}</h2><p className="muted">{patient.id} · {patient.age || "—"} years · Enrolled {patient.enrolledOn}</p>
    <div className="record-metrics"><div><span>Latest weight</span><b>{patient.currentWeight ?? "—"} kg</b></div><div><span>Agreed target</span><b>{patient.goalWeight ?? "—"} kg</b></div></div>
    <h3>Weight history</h3>{(patient.weights || []).slice().reverse().map((weight, index) => <div className="history-row" key={`${weight.date}-${index}`}><span>{weight.date}</span><b>{weight.weight} kg</b></div>)}
    <h3>Recent check-ins</h3>{(patient.logs || []).slice(-8).reverse().map((log, index) => <div className="history-row" key={`${log.date}-${index}`}><span>{log.date} · {log.type}</span><b>{log.status}</b></div>)}
    <h3>Participant messages</h3>{(patient.queries || []).slice().reverse().map((query, index) => <div className="query-item" key={`${query.date}-${index}`}><small>{query.date}</small><p>{query.message}</p></div>)}
    <p className="clinical-note">Self-reported entries and follow-up flags are prompts for clinical review, not clinical decisions.</p>
  </section>;
}

function EnrollForm({ onCreated }) {
  const [form, setForm] = useState({ name: "", age: "", phone: "", goalWeight: "", consentConfirmed: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const patient = await api("/api/patients", { method: "POST", body: JSON.stringify(form) });
      await onCreated(patient);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <section className="panel form-panel">
    <p className="eyebrow">NEW ENROLLMENT</p><h2>Participant details</h2>
    {error && <div className="error" role="alert">{error}</div>}
    <form className="data-form" onSubmit={submit}>
      <label>Participant name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
      <div className="form-grid">
        <label>Age<input type="number" min="1" max="120" value={form.age} onChange={(event) => setForm({ ...form, age: event.target.value })} /></label>
        <label>Agreed target weight (kg)<input type="number" min="20" max="400" step="0.1" value={form.goalWeight} onChange={(event) => setForm({ ...form, goalWeight: event.target.value })} /></label>
      </div>
      <label>Mobile phone, including country code<input type="tel" placeholder="+14155552671" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></label>
      <p className="muted">The patient uses this registered number to receive a one-time SMS code after scanning the clinic QR code. Confirm consent and phone ownership during enrollment.</p>
      <label className="consent-check"><input type="checkbox" checked={form.consentConfirmed} onChange={(event) => setForm({ ...form, consentConfirmed: event.target.checked })} required />I confirm the participant has completed the study consent process.</label>
      <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save participant"}</button>
    </form>
  </section>;
}

function PatientApp({ onLogout }) {
  const [patient, setPatient] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [weight, setWeight] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setPatient(await api("/api/patient/me"));
      setError("");
    } catch (error) {
      setError(error.message);
    }
  }
  useEffect(() => { load(); }, []);

  async function submit(url, body, success) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await api(url, { method: "POST", body: JSON.stringify(body) });
      await load();
      setMessage(success);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  const patientUrl = (suffix) => `/api/patients/${encodeURIComponent(patient.id)}/${suffix}`;

  return <div className="patient-app">
    <header className="patient-header"><a className="wordmark" href={appHomeUrl}>SMART <span>LIVER</span></a><button className="secondary" onClick={onLogout}>Sign out</button></header>
    <main className="patient-content">
      {error && <div className="error" role="alert">{error}</div>}
      {message && <div className="success" role="status">{message}</div>}
      {!patient ? <div className="loading">Loading your record…</div> : <>
        <section className="welcome">
          <p className="eyebrow">YOUR PRIVATE COMPANION</p><h1>Hello, {patient.name}</h1>
          <p>Small, steady steps support long-term health. Your clinic team can review the entries you choose to share.</p>
        </section>
        <section className="record-metrics patient-metrics"><div><span>Latest weight</span><b>{patient.currentWeight ?? "—"} kg</b></div><div><span>Your agreed target</span><b>{patient.goalWeight ?? "—"} kg</b></div></section>
        <div className="patient-grid">
          <section className="panel"><p className="eyebrow">DAILY CHECK-IN</p><h2>How did today go?</h2>
            {[["exercise", "Exercise completed", "completed"], ["diet", "Healthy eating goal", "completed"], ["medication", "Medicine taken as prescribed", "taken"]].map(([type, label, status]) =>
              <button className="checkin" key={type} disabled={busy} onClick={() => submit(patientUrl("logs"), { type, status }, "Check-in saved.")}><span className="check-icon">✓</span>{label}<span className="chevron">›</span></button>)}
            <p className="muted">Record only activities that match the plan agreed with your care team.</p>
          </section>
          <section className="panel"><p className="eyebrow">YOUR PROGRESS</p><h2>Weight check</h2>
            <form className="inline-form" onSubmit={(event) => { event.preventDefault(); submit(patientUrl("weights"), { weight: Number(weight) }, "Weight entry saved."); setWeight(""); }}>
              <label htmlFor="weight-entry">Weight in kilograms</label><div><input id="weight-entry" type="number" min="20" max="400" step="0.1" value={weight} onChange={(event) => setWeight(event.target.value)} placeholder="e.g. 75.5" required /><button className="primary" disabled={busy}>Save</button></div>
            </form>
            {(patient.weights || []).slice().reverse().slice(0, 5).map((item, index) => <div className="history-row" key={`${item.date}-${index}`}><span>{item.date}</span><b>{item.weight} kg</b></div>)}
          </section>
          <section className="panel"><p className="eyebrow">YOUR CARE TEAM</p><h2>Ask a non-urgent question</h2>
            <form className="query-form" onSubmit={(event) => { event.preventDefault(); submit(patientUrl("queries"), { message: query }, "Your message was sent to the clinic queue."); setQuery(""); }}>
              <label htmlFor="patient-query">Message to your clinic</label><textarea id="patient-query" rows="3" maxLength="2000" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Write a question for your care team…" required />
              <button className="primary" disabled={busy}>Send message</button>
            </form>
            <p className="muted">Do not use this app for urgent or emergency care. Seek immediate medical help if needed.</p>
          </section>
          <section className="panel"><p className="eyebrow">YOUR PLAN</p><h2>Clinic information</h2>
            <p>Follow the care plan discussed with your nurse. Do not start, stop, or change medicines or targets based on this app.</p>
            <h3>Medicines on file</h3>{(patient.medicines || []).length ? patient.medicines.map((item, index) => <p key={index}>{item}</p>) : <p className="muted">No medicines listed. Contact your clinic to confirm your plan.</p>}
            <p className="clinical-note">Educational content is a prototype and should be reviewed by your clinical team.</p>
          </section>
        </div>
      </>}
      <footer>Prototype only · This is not medical advice or an emergency service</footer>
    </main>
  </div>;
}

createRoot(document.getElementById("root")).render(<App />);
