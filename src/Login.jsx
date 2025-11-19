import React, { useEffect, useState } from "react";
import { Toaster, toast } from "react-hot-toast";
import bcrypt from "bcryptjs";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db, ensureSignedIn } from "./firebase";

export default function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await ensureSignedIn();
        const adminSnap = await getDoc(doc(db, "users", "admin"));
        const staffSnap = await getDoc(doc(db, "users", "staff"));
        if (!adminSnap.exists()) {
          const hash = await bcrypt.hash("Cyber@123", 10);
          await setDoc(doc(db, "users", "admin"), { passwordHash: hash, role: "admin", createdAt: serverTimestamp() });
        }
        if (!staffSnap.exists()) {
          const hash = await bcrypt.hash("Girl@789", 10);
          await setDoc(doc(db, "users", "staff"), { passwordHash: hash, role: "staff", createdAt: serverTimestamp() });
        }
      } catch (e) {
        if (!cancelled) toast.error(e && e.message ? e.message : String(e));
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function handleLogin(e) {
    e.preventDefault();
    if (!username.trim() || !password) {
      toast.error("Enter username and password");
      return;
    }
    setLoading(true);
    try {
      await ensureSignedIn();
      const u = username.trim();
      const snap = await getDoc(doc(db, "users", u));
      if (!snap.exists()) { toast.error("Invalid credentials"); return; }
      const data = snap.data();
      const ok = await bcrypt.compare(password, data.passwordHash || "");
      if (!ok) { toast.error("Invalid credentials"); return; }
      localStorage.setItem("csgc_auth", JSON.stringify({ user: u, ts: Date.now(), role: data.role || "user" }));
      toast.success("Logged in");
      if (onLogin) onLogin();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "linear-gradient(180deg, rgba(6,26,52,0.92), rgba(6,26,52,0.92))",
      }}
    >
      <Toaster position="top-right" />
      <form
        onSubmit={handleLogin}
        style={{
          width: 360,
          padding: 24,
          borderRadius: 12,
          background: "#0f172a",
          color: "#e6eef6",
          boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
          border: "1px solid #1f2937",
        }}
      >
        <h2 style={{ margin: 0, marginBottom: 16, textAlign: "center" }}>Admin Login</h2>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: "block", marginBottom: 6 }}>Username</label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            style={{ width: "100%", padding: 10, borderRadius: 8, background: "#0b1220", color: "#e6eef6", border: "1px solid #253047" }}
          />
        </div>
        <div style={{ marginBottom: 18 }}>
          <label style={{ display: "block", marginBottom: 6 }}>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            style={{ width: "100%", padding: 10, borderRadius: 8, background: "#0b1220", color: "#e6eef6", border: "1px solid #253047" }}
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          style={{ width: "100%", padding: 12, borderRadius: 8, background: "#2563eb", color: "#fff", fontWeight: 600 }}
        >
          {loading ? "Logging in..." : "Login"}
        </button>
      </form>
    </div>
  );
}