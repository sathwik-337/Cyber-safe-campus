import React, { useEffect, useState } from "react";
import { Toaster, toast } from "react-hot-toast";
import bcrypt from "bcryptjs";
import emailjs from "@emailjs/browser";
import { doc, getDoc, setDoc, serverTimestamp, collection } from "firebase/firestore";
import { db, ensureSignedIn } from "./firebase";

export default function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await ensureSignedIn();
        const adminSnap = await getDoc(doc(db, "users", "admin"));
        const staffSnap = await getDoc(doc(db, "users", "staff"));

        if (!adminSnap.exists()) {
          const hash = await bcrypt.hash("Cyber@123", 10);
          await setDoc(doc(db, "users", "admin"), {
            passwordHash: hash,
            role: "admin",
            createdAt: serverTimestamp(),
          });
        }

        if (!staffSnap.exists()) {
          const hash = await bcrypt.hash("Girl@789", 10);
          await setDoc(doc(db, "users", "staff"), {
            passwordHash: hash,
            role: "staff",
            createdAt: serverTimestamp(),
          });
        }
      } catch (e) {
        if (!cancelled)
          toast.error(e?.message ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
    };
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

      if (!snap.exists()) {
        toast.error("Invalid credentials");
        return;
      }

      const data = snap.data();
      const ok = await bcrypt.compare(password, data.passwordHash || "");

      if (!ok) {
        toast.error("Invalid credentials");
        return;
      }

      sessionStorage.setItem(
        "csgc_auth",
        JSON.stringify({ user: u, ts: Date.now(), role: data.role || "user" })
      );

      toast.success("Logged in");
      if (onLogin) onLogin();
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot() {
    const u = username.trim();
    if (!u) {
      toast.error("Enter username to request a reset");
      return;
    }
    try {
      await ensureSignedIn();
      const id = `req_${Math.random().toString(36).slice(2, 10)}`;
      const code = Math.random().toString(36).slice(2, 8).toUpperCase();
      await setDoc(doc(collection(db, "password_resets"), id), {
        username: u,
        code,
        status: "pending",
        createdAt: serverTimestamp(),
      });
      const params = new URLSearchParams({ reset: "1", id, user: u, code });
      const link = `${window.location.origin}/?${params.toString()}`;
      const subject = encodeURIComponent(`CSGC Password Reset (${id})`);
      const body = encodeURIComponent(`Reset link: ${link}\nUsername: ${u}\nCode: ${code}`);
      const toEmail = import.meta.env.VITE_RESET_EMAIL || "sathwikkamath31@gmail.com";
      const pub = import.meta.env.VITE_EMAILJS_PUBLIC_KEY || "";
      const svc = import.meta.env.VITE_EMAILJS_SERVICE_ID || "";
      const tpl = import.meta.env.VITE_EMAILJS_TEMPLATE_ID || "";
      let sent = false;
      if (pub && svc && tpl) {
        try {
          emailjs.init(pub);
          await emailjs.send(svc, tpl, { email: toEmail, link, username: u, request_id: id, code });
          toast.success("Email sent");
          sent = true;
        } catch (err) {
          toast.error(err?.text || err?.message || String(err));
        }
      }
      if (!sent) {
        const mailto = `mailto:${toEmail}?subject=${subject}&body=${body}`;
        const a = document.createElement("a");
        a.href = mailto;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(mailto);
          toast.success("Mail draft copied to clipboard");
        }
      }
      toast.success("Reset request submitted");
    } catch (e) {
      toast.error(e?.message ? e.message : String(e));
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background:
          "linear-gradient(180deg, rgba(6,26,52,0.92), rgba(6,26,52,0.92))",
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
        <h2 style={{ margin: 0, marginBottom: 16, textAlign: "center" }}>
          Admin Login
        </h2>

        <div style={{ marginBottom: 12 }}>
          <label style={{ display: "block", marginBottom: 6 }}>Username</label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            style={{
              width: "100%",
              padding: 10,
              borderRadius: 8,
              background: "#0b1220",
              color: "#e6eef6",
              border: "1px solid #253047",
            }}
          />
        </div>

        <div style={{ marginBottom: 6 }}>
          <label style={{ display: "block", marginBottom: 6 }}>Password</label>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type={showPwd ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              style={{
                width: "100%",
                padding: 10,
                borderRadius: 8,
                background: "#0b1220",
                color: "#e6eef6",
                border: "1px solid #253047",
              }}
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              aria-label={showPwd ? "Hide password" : "Show password"}
              title={showPwd ? "Hide" : "Show"}
              style={{
                padding: "8px 10px",
                borderRadius: 8,
                background: "#1e293b",
                color: "#e6eef6",
                border: "1px solid #253047",
                cursor: "pointer",
              }}
            >
              {showPwd ? "🙈" : "👁"}
            </button>
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              marginTop: 6,
            }}
          >
            <button
              type="button"
              onClick={handleForgot}
              style={{ background: "transparent", color: "#60a5fa" }}
            >
              Forgot password?
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <small style={{ color: "#9fb0c9" }}>
            Closing the browser logs you out for security.
          </small>
        </div>

        <button
          type="submit"
          disabled={loading}
          style={{
            width: "100%",
            padding: 12,
            borderRadius: 8,
            background: "#2563eb",
            color: "#fff",
            fontWeight: 600,
          }}
        >
          {loading ? "Logging in..." : "Login"}
        </button>
      </form>
    </div>
  );
}
