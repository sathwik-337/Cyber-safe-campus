import React, { useMemo, useState } from "react";
import { Toaster, toast } from "react-hot-toast";
import bcrypt from "bcryptjs";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db, ensureSignedIn } from "./firebase";

export default function ResetPassword() {
  const query = useMemo(() => new URLSearchParams(window.location.search), []);
  const id = query.get("id") || "";
  const user = query.get("user") || "";
  const codeParam = query.get("code") || "";
  const [code, setCode] = useState(codeParam);
  const [pwd, setPwd] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleReset(e) {
    e.preventDefault();
    if (!id || !user || !code) { toast.error("Missing reset details"); return; }
    if (pwd.length < 6) { toast.error("Password too short"); return; }
    if (pwd !== confirm) { toast.error("Passwords do not match"); return; }
    setLoading(true);
    try {
      await ensureSignedIn();
      const snap = await getDoc(doc(db, "password_resets", id));
      if (!snap.exists()) { toast.error("Invalid request"); return; }
      const data = snap.data();
      if (data.username !== user) { toast.error("Invalid user"); return; }
      if (data.status === "completed") { toast.error("Already used"); return; }
      if ((data.code || "") !== code) { toast.error("Invalid code"); return; }
      const hash = await bcrypt.hash(pwd, 10);
      await setDoc(doc(db, "users", user), { passwordHash: hash, updatedAt: serverTimestamp() }, { merge: true });
      await updateDoc(doc(db, "password_resets", id), { status: "completed", completedAt: serverTimestamp() });
      toast.success("Password updated");
      window.location.href = window.location.origin;
    } catch (e) {
      toast.error(e?.message ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "linear-gradient(180deg, rgba(6,26,52,0.92), rgba(6,26,52,0.92))" }}>
      <Toaster position="top-right" />
      <form onSubmit={handleReset} style={{ width: 360, padding: 24, borderRadius: 12, background: "#0f172a", color: "#e6eef6", boxShadow: "0 8px 24px rgba(0,0,0,0.35)", border: "1px solid #1f2937" }}>
        <h2 style={{ margin: 0, marginBottom: 16, textAlign: "center" }}>Reset Password</h2>
        <div style={{ marginBottom: 8, color: "#9fb0c9" }}>Request: {id}</div>
        <div style={{ marginBottom: 8, color: "#9fb0c9" }}>User: {user}</div>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: "block", marginBottom: 6 }}>Code</label>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Reset code" style={{ width: "100%", padding: 10, borderRadius: 8, background: "#0b1220", color: "#e6eef6", border: "1px solid #253047" }} />
        </div>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: "block", marginBottom: 6 }}>New password</label>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type={showPwd ? "text" : "password"} value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="New password" style={{ width: "100%", padding: 10, borderRadius: 8, background: "#0b1220", color: "#e6eef6", border: "1px solid #253047" }} />
            <button type="button" onClick={() => setShowPwd((v) => !v)} aria-label={showPwd ? "Hide password" : "Show password"} title={showPwd ? "Hide" : "Show"} style={{ padding: "8px 10px", borderRadius: 8, background: "#1e293b", color: "#e6eef6", border: "1px solid #253047", cursor: "pointer" }}>{showPwd ? "🙈" : "👁"}</button>
          </div>
        </div>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: "block", marginBottom: 6 }}>Confirm password</label>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type={showConfirm ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm password" style={{ width: "100%", padding: 10, borderRadius: 8, background: "#0b1220", color: "#e6eef6", border: "1px solid #253047" }} />
            <button type="button" onClick={() => setShowConfirm((v) => !v)} aria-label={showConfirm ? "Hide password" : "Show password"} title={showConfirm ? "Hide" : "Show"} style={{ padding: "8px 10px", borderRadius: 8, background: "#1e293b", color: "#e6eef6", border: "1px solid #253047", cursor: "pointer" }}>{showConfirm ? "🙈" : "👁"}</button>
          </div>
        </div>
        <button type="submit" disabled={loading} style={{ width: "100%", padding: 12, borderRadius: 8, background: "#2563eb", color: "#fff", fontWeight: 600 }}>{loading ? "Saving..." : "Save"}</button>
      </form>
    </div>
  );
}