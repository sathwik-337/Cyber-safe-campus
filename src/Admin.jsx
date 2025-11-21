// src/Admin.jsx
import React, { useRef, useState, useEffect } from "react";
import { doc, setDoc, getDoc, collection, getDocs, updateDoc, serverTimestamp } from "firebase/firestore";
import { db, firebaseReady as firebaseReadyFlag, firebaseConfig, ensureSignedIn } from "./firebase";
import { encryptJSON, decryptJSON, dataKeyPresent } from "./crypto";
import bgDesign from "./assets/loginbg.png";
import { Toaster, toast } from "react-hot-toast";

/**
 * IMPORTANT: replace with your Firebase config
 */
 

/* -------------------- Helpers -------------------- */
// generate uppercase letters + digits suffix of length N
function randomSuffixUpper(len = 9) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

// ensure uniqueness in Firestore (tries multiple times)
async function generateUniqueCertID() {
  for (let i = 0; i < 12; i++) {
    const candidate = `CSG-${randomSuffixUpper(9)}`;
    try {
      const snap = await getDoc(doc(db, "certificates", candidate));
      if (!snap.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  throw new Error("Unable to generate unique certificate ID. Try again.");
}

function computeValidityISO(issueISO) {
  const d = new Date(issueISO + "T00:00:00");
  const next = new Date(d);
  next.setFullYear(d.getFullYear() + 1);
  next.setDate(next.getDate() + 1);
  return next.toISOString().slice(0, 10);
}

function formatDateHuman(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString();
}

/* -------------------- Component -------------------- */
export default function Admin() {
  const [template, setTemplate] = useState("campus"); // 'campus' or 'master'
  const [recipient, setRecipient] = useState("");
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [validityDate, setValidityDate] = useState(() => computeValidityISO(new Date().toISOString().slice(0, 10)));
  const [certNumber, setCertNumber] = useState("");
  const [loading, setLoading] = useState(false); // eslint-disable-line no-unused-vars
  const [firebaseStatus, setFirebaseStatus] = useState("unknown");
  const [firebaseError, setFirebaseError] = useState(""); // eslint-disable-line no-unused-vars
  

  const firebaseReady = firebaseReadyFlag;
  const [metadataSaved, setMetadataSaved] = useState(false);
  const [certs, setCerts] = useState([]);
  const [tableLoading, setTableLoading] = useState(false);
  

  // preview scale for on-screen display (change to taste)
  const [previewScale, setPreviewScale] = useState(0.45);

  // IMPORTANT: previewRef must point to the exact-size certificate element (unscaled)
  const previewRef = useRef(null);

  // Exact filenames in /public/templates/
  const templateMap = {
    campus: "Campus.png",
    master: "MasterTrainer.png",
  };
  const backgroundUrl = `/templates/${templateMap[template]}`;
  const defaultLayout = {
    campus: {
      certNo: { x: 940, y: 640, fontSize: 22, color: "#222", anchor: "start" },
      validity: { x: 1549, y: 640, fontSize: 22, color: "#222", anchor: "start" },
      name: { x: 1233, y: 776, fontSize: 40, color: "#000", fontWeight: 700, anchor: "middle" },
      issue: { x: 938, y: 1098, fontSize: 22, color: "#222", anchor: "start" },
    },
    master: {
      certNo: { x: 940, y: 640, fontSize: 22, color: "#222", anchor: "start" },
      validity: { x: 1541, y: 640, fontSize: 22, color: "#222", anchor: "start" },
      name: { x: 1233, y: 776, fontSize: 40, color: "#0B3553", fontWeight: 700, anchor: "middle" },
      courseTitle: { x: 960, y: 780, fontSize: 18, color: "#0575E6", anchor: "middle" },
      issue: { x: 933, y: 1098, fontSize: 22, color: "#222", anchor: "start" },
    },
  };
  const [layoutOverrides, setLayoutOverrides] = useState(() => {
    try {
      const saved = localStorage.getItem("csgc_layout_overrides");
      return saved ? JSON.parse(saved) : defaultLayout;
    } catch {
      return defaultLayout;
    }
  });
  const [activeField, setActiveField] = useState("name");
  useEffect(() => {
    try {
      localStorage.setItem("csgc_layout_overrides", JSON.stringify(layoutOverrides));
    } catch {
      // ignore localStorage write errors
    }
  }, [layoutOverrides]);
  function updateField(field, key, value) {
    setLayoutOverrides((prev) => {
      const next = { ...prev };
      const tpl = { ...next[template] };
      tpl[field] = { ...tpl[field], [key]: value };
      next[template] = tpl;
      return next;
    });
  }
  function resetTemplateLayout() {
    setLayoutOverrides((prev) => ({ ...prev, [template]: defaultLayout[template] }));
  }

  // Auto-generate certificate number once when page loads
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!certNumber) {
          const id = await generateUniqueCertID();
          if (!cancelled) setCertNumber(id);
        }
      } catch (e) {
        console.warn("Auto ID generation failed", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [certNumber]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!firebaseReady) {
          if (!cancelled) {
            setFirebaseStatus("error");
            setFirebaseError("Missing or invalid Firebase config");
          }
          return;
        }
        await getDoc(doc(db, "certificates", "__ping__"));
        if (!cancelled) {
          setFirebaseStatus("ok");
          setFirebaseError("");
        }
      } catch (err) {
        if (!cancelled) {
          setFirebaseStatus("error");
          setFirebaseError(err && (err.code || err.message) ? String(err.code || err.message) : "Unknown error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firebaseReady]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (firebaseStatus !== "error") return;
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/certificates/__ping__?key=${firebaseConfig.apiKey}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!cancelled) {
          if (res.ok) {
            setFirebaseError("");
          } else {
            let msg = `${res.status} ${res.statusText}`;
            try {
              const j = await res.json();
              if (j && j.error && j.error.message) msg = j.error.message;
            } catch { /* ignore parse errors */ }
            setFirebaseError(msg);
          }
        }
      } catch (e) {
        if (!cancelled) setFirebaseError(e && e.message ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firebaseStatus]);

  

  /* -------------------- Save + Upload -------------------- */
  
  async function handleSaveMetadata() {
    if (!recipient.trim()) { toast.error("Please enter recipient name."); return; }
    if (!firebaseReady) {
      toast.error("Firebase is not configured. Please set .env values and restart.");
      return;
    }
    if (!dataKeyPresent) { toast.error("Missing data encryption key. Set VITE_DATA_KEY in .env"); return; }
    setLoading(true);
    try {
      await ensureSignedIn();
      const id = certNumber || (await generateUniqueCertID());
      const encrypted = await encryptJSON({ certificateNumber: id, recipient, issueDate, validityDate });
      await setDoc(doc(db, "certificates", id), { enc: encrypted.ciphertext, iv: encrypted.iv, v: encrypted.version });
      setCertNumber(id);
      setMetadataSaved(true);
      toast.success(`Saved metadata for certificate ${id}.`);
    } catch (err) {
      const code = err && err.code ? String(err.code) : "";
      if (code === "permission-denied") {
        toast.error("Permission denied. Enable writes to Firestore for authenticated users or adjust rules for 'certificates'.");
      } else {
        toast.error("Error: " + (err.message || err));
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadCerts() {
    setTableLoading(true);
    try {
      await ensureSignedIn();
      const qs = await getDocs(collection(db, "certificates"));
      const rows = [];
      for (const d of qs.docs) {
        const data = d.data();
        let rec = null;
        if (data && data.enc && data.iv) {
          try {
            rec = await decryptJSON({ ciphertext: data.enc, iv: data.iv });
          } catch (e) { console.warn(e); }
        }
        if (!rec) {
          rec = { certificateNumber: data.certificateNumber, recipient: data.recipient, issueDate: data.issueDate, validityDate: data.validityDate };
        }
        rows.push({ id: d.id, recipient: rec?.recipient || "", certificateNumber: rec?.certificateNumber || d.id, issueDate: rec?.issueDate || "", validityDate: rec?.validityDate || "", revoked: Boolean(data.revoked) });
      }
      setCerts(rows);
    } catch (e) {
      toast.error(e && e.message ? e.message : String(e));
    } finally {
      setTableLoading(false);
    }
  }

  useEffect(() => {
    if (firebaseStatus === "ok") loadCerts();
  }, [firebaseStatus]);

  async function revokeCert(id) {
    try {
      await ensureSignedIn();
      await updateDoc(doc(db, "certificates", id), { revoked: true, revokedAt: serverTimestamp() });
      setCerts((prev) => prev.map((r) => (r.id === id ? { ...r, revoked: true } : r)));
      toast.success(`Revoked ${id}`);
    } catch (e) {
      toast.error(e && e.message ? e.message : String(e));
    }
  }

  /* -------------------- Client download helpers -------------------- */
  async function handleGenerateCertNumber() {
    try {
      const id = await generateUniqueCertID();
      setCertNumber(id);
      setMetadataSaved(false);
    } catch (err) {
      toast.error("Error generating number: " + (err.message || err));
    }
  }
  
  async function _downloadPNGClient() {
    const html2canvas = (await import("html2canvas")).default;
    if (!previewRef.current) return;
    const canvas = await html2canvas(previewRef.current, { scale: 2, useCORS: true, backgroundColor: null });
    const dataUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${certNumber || "certificate"}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function downloadPDFClient() {
    const { jsPDF } = await import("jspdf");
    if (!previewRef.current) return;
    if (!metadataSaved) { toast.error("Please save metadata before downloading."); return; }
    const svg = previewRef.current.querySelector("svg");
    if (!svg) return;
    const w = Number(svg.getAttribute("width")) || 1920;
    const h = Number(svg.getAttribute("height")) || 1326;
    const cloned = svg.cloneNode(true);
    const imgEl = cloned.querySelector("image");
    if (imgEl && backgroundUrl) {
      try {
        const res = await fetch(backgroundUrl, { cache: "no-store" });
        const blob = await res.blob();
        const reader = new FileReader();
        const dataUrl = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        imgEl.setAttribute("href", String(dataUrl));
        imgEl.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", String(dataUrl));
      } catch (e) {
        console.warn("Could not embed template image into PDF:", e);
      }
    }
    const xml = new XMLSerializer().serializeToString(cloned);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({ orientation: "landscape", unit: "px", format: [w, h] });
    pdf.addImage(imgData, "PNG", 0, 0, w, h);
    pdf.save(`${certNumber || "certificate"}.pdf`);
  }

  
  async function _downloadTemplateImage() {
    try {
      const res = await fetch(backgroundUrl, { cache: "no-cache" });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = templateMap[template];
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 500);
    } catch (err) {
      toast.error("Failed to download template: " + (err.message || err));
    }
  }

  /* -------------------- Certificate Preview (pixel-perfect) -------------------- */
  function CertificatePreview() {
    const validityISO = validityDate;

    const CERT_WIDTH = 1920;
    const CERT_HEIGHT = 1326;

    const p = layoutOverrides[template];

    return (
      <svg width={CERT_WIDTH} height={CERT_HEIGHT} style={{ borderRadius: 8, background: "#fff" }}>
        <image href={backgroundUrl} x={0} y={0} width={CERT_WIDTH} height={CERT_HEIGHT} crossOrigin="anonymous" />

        <text x={p.certNo.x} y={p.certNo.y} fontSize={p.certNo.fontSize} fill={p.certNo.color} dominantBaseline="alphabetic" textAnchor={p.certNo.anchor || "start"}>
          
          <tspan fontWeight={600}>{certNumber || "CSG-XXXXXXX"}</tspan>
        </text>

        <text x={p.validity.x} y={p.validity.y} fontSize={p.validity.fontSize} fill={p.validity.color} dominantBaseline="alphabetic" textAnchor={p.validity.anchor || "start"}>
          
          <tspan fontWeight={600}>{formatDateHuman(validityISO)}</tspan>
        </text>

        <text x={p.name.x} y={p.name.y} fontSize={p.name.fontSize} fill={p.name.color} textAnchor={p.name.anchor || "start"} dominantBaseline="alphabetic" fontWeight={p.name.fontWeight || 400}>
          {recipient || "Recipient Name"}
        </text>

        

        <text x={p.issue.x} y={p.issue.y} fontSize={p.issue.fontSize} fill={p.issue.color} dominantBaseline="alphabetic" textAnchor={p.issue.anchor || "start"}>
          {formatDateHuman(issueDate)}
        </text>
      </svg>
    );
  }

  /* -------------------- Render UI -------------------- */
  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundImage: `linear-gradient(180deg, rgba(6,26,52,0.92), rgba(6,26,52,0.92)), url(${bgDesign})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      <div style={{ backdropFilter: "blur(6px)", background: "rgba(0,0,0,0.55)", minHeight: "100vh", padding: 24, color: "#e6eef6" }}>
        <div style={{ maxWidth: 1400, margin: "0 auto" }}>
          <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
            <h1 style={{ margin: 0 }}>Certificate Admin</h1>
            
          </header>
          <Toaster position="top-right" />

          <div style={{ display: "grid", gridTemplateColumns: "360px 1fr", gap: 20 }}>
            {/* Controls */}
            <div style={{ background: "rgba(17,24,39,0.6)", padding: 16, borderRadius: 8, border: "1px solid #2b2b2b" }}>
              <label style={{ display: "block", marginBottom: 8 }}>Template</label>
              <select value={template} onChange={(e) => setTemplate(e.target.value)} style={{ width: "100%", padding: 8, marginBottom: 12, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }}>
                <option value="campus">Campus</option>
                <option value="master">Master Trainer</option>
              </select>

              

              

              <label style={{ display: "block", marginBottom: 8 }}>Recipient Name</label>
              <input value={recipient} onChange={(e) => { setRecipient(e.target.value); setMetadataSaved(false); }} placeholder="Full name" style={{ width: "100%", padding: 8, marginBottom: 12, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }} />

              <label style={{ display: "block", marginBottom: 8 }}>Issue Date</label>
              <input type="date" value={issueDate} onChange={(e) => { const v = e.target.value; setIssueDate(v); setValidityDate(computeValidityISO(v)); setMetadataSaved(false); }} style={{ width: "100%", padding: 8, marginBottom: 12, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }} />

              <label style={{ display: "block", marginBottom: 8 }}>Validity Date</label>
              <input type="date" value={validityDate} onChange={(e) => { setValidityDate(e.target.value); setMetadataSaved(false); }} style={{ width: "100%", padding: 8, marginBottom: 12, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }} />

              <label style={{ display: "block", marginBottom: 8 }}>Certificate Number</label>
              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <input value={certNumber} readOnly placeholder="CSG-XXXXXXXXX" style={{ flex: 1, padding: 8, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }} />
                <button onClick={handleGenerateCertNumber} style={{ padding: "8px 12px", borderRadius: 6, background: "#334155", color: "#e6eef6" }}>
                  Generate
                </button>
           
              </div>

              <div style={{ fontSize: 13, color: "#b7c4d4", marginBottom: 12 }}>
                Validity: <strong>{formatDateHuman(validityDate)}</strong> (1 year + 1 day by default)
              </div>

              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <button onClick={downloadPDFClient} style={{ flex: 1, padding: 10, borderRadius: 6, background: "#ef4444" }}>
                  Download PDF
                </button>
                <button onClick={handleSaveMetadata} style={{ flex: 1, padding: 10, borderRadius: 6, background: "#10b981" }}>
                  Save Metadata
                </button>
              </div>

              <label style={{ display: "block", marginBottom: 6 }}>Preview scale</label>
              <input
                type="range"
                min="0.2"
                max="0.8"
                step="0.01"
                value={previewScale}
                onChange={(e) => setPreviewScale(Number(e.target.value))}
                style={{ width: "100%", marginBottom: 8 }}
              />
              <div style={{ fontSize: 12, color: "#9fb0c9", marginBottom: 12 }}>Scale: {(previewScale * 100).toFixed(0)}%</div>

              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #2b2b2b" }}>
                <label style={{ display: "block", marginBottom: 8 }}>Adjust field</label>
                <select value={activeField} onChange={(e) => setActiveField(e.target.value)} style={{ width: "100%", padding: 8, marginBottom: 12, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }}>
                  <option value="certNo">Certificate No</option>
                  <option value="validity">Validity</option>
                  <option value="name">Name</option>
                  <option value="issue">Date</option>
                </select>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: "block", marginBottom: 6 }}>X</label>
                    <input type="number" value={layoutOverrides[template][activeField].x} onChange={(e) => updateField(activeField, "x", Number(e.target.value))} style={{ width: "100%", padding: 8, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }} />
                  </div>
                  <div>
                    <label style={{ display: "block", marginBottom: 6 }}>Y</label>
                    <input type="number" value={layoutOverrides[template][activeField].y} onChange={(e) => updateField(activeField, "y", Number(e.target.value))} style={{ width: "100%", padding: 8, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }} />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: "block", marginBottom: 6 }}>Font size</label>
                    <input type="number" value={layoutOverrides[template][activeField].fontSize} onChange={(e) => updateField(activeField, "fontSize", Number(e.target.value))} style={{ width: "100%", padding: 8, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }} />
                  </div>
                  <div>
                    <label style={{ display: "block", marginBottom: 6 }}>Anchor</label>
                    <select value={layoutOverrides[template][activeField].anchor || "start"} onChange={(e) => updateField(activeField, "anchor", e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 6, background: "#0f1724", color: "#e6eef6" }}>
                      <option value="start">Start</option>
                      <option value="middle">Middle</option>
                      <option value="end">End</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => updateField(activeField, "x", layoutOverrides[template][activeField].x - 1)} style={{ padding: "8px 12px", borderRadius: 6, background: "#334155", color: "#e6eef6" }}>◀︎</button>
                  <button onClick={() => updateField(activeField, "x", layoutOverrides[template][activeField].x + 1)} style={{ padding: "8px 12px", borderRadius: 6, background: "#334155", color: "#e6eef6" }}>▶︎</button>
                  <button onClick={() => updateField(activeField, "y", layoutOverrides[template][activeField].y - 1)} style={{ padding: "8px 12px", borderRadius: 6, background: "#334155", color: "#e6eef6" }}>▲</button>
                  <button onClick={() => updateField(activeField, "y", layoutOverrides[template][activeField].y + 1)} style={{ padding: "8px 12px", borderRadius: 6, background: "#334155", color: "#e6eef6" }}>▼</button>
                  <button onClick={resetTemplateLayout} style={{ marginLeft: "auto", padding: "8px 12px", borderRadius: 6, background: "#ef4444", color: "#fff" }}>Reset template</button>
                </div>
              </div>


            
            </div>

            {/* Preview */}
            <div>
              <h3 style={{ marginTop: 0, color: "#cbd5e1" }}>Preview</h3>

              {/* scaled container: on-screen preview is scaled down while inner exact-size element is captured for export */}
              <div
                style={{
                  transform: `scale(${previewScale})`,
                  transformOrigin: "top left",
                  width: 1920 * previewScale,
                  height: 1326 * previewScale,
                  borderRadius: 8,
                  overflow: "visible",
                  background: "transparent",
                }}
              >
                {/* previewRef points to the unscaled inner element so html2canvas exports full resolution */}
                <div ref={previewRef}>
                  <CertificatePreview />
                </div>
              </div>

              <div style={{ marginTop: 24 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <h3 style={{ margin: 0, color: "#cbd5e1" }}>Certificates</h3>
                  <button onClick={loadCerts} style={{ padding: "6px 10px", borderRadius: 6, background: "#334155", color: "#e6eef6" }}>{tableLoading ? "Loading..." : "Refresh"}</button>
                </div>
                <div style={{ overflowX: "auto", background: "rgba(17,24,39,0.6)", border: "1px solid #2b2b2b", borderRadius: 8 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ background: "#0f1724", color: "#9fb0c9" }}>
                        <th style={{ textAlign: "left", padding: 10 }}>Certificate</th>
                        <th style={{ textAlign: "left", padding: 10 }}>Recipient</th>
                        <th style={{ textAlign: "left", padding: 10 }}>Issue</th>
                        <th style={{ textAlign: "left", padding: 10 }}>Valid Until</th>
                        <th style={{ textAlign: "left", padding: 10 }}>Status</th>
                        <th style={{ textAlign: "left", padding: 10 }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {certs.map((r) => {
                        const today = new Date().toISOString().slice(0, 10);
                        const expired = r.validityDate && r.validityDate < today;
                        const status = r.revoked ? "Revoked" : expired ? "Expired" : "Valid";
                        return (
                          <tr key={r.id} style={{ borderTop: "1px solid #2b2b2b" }}>
                            <td style={{ padding: 10, color: "#e6eef6" }}>{r.certificateNumber}</td>
                            <td style={{ padding: 10, color: "#e6eef6" }}>{r.recipient}</td>
                            <td style={{ padding: 10, color: "#cbd5e1" }}>{r.issueDate}</td>
                            <td style={{ padding: 10, color: "#cbd5e1" }}>{r.validityDate}</td>
                            <td style={{ padding: 10, color: r.revoked ? "#ef4444" : expired ? "#f59e0b" : "#10b981" }}>{status}</td>
                            <td style={{ padding: 10 }}>
                              <button disabled={r.revoked} onClick={() => revokeCert(r.id)} style={{ padding: "6px 10px", borderRadius: 6, background: r.revoked ? "#334155" : "#ef4444", color: "#fff" }}>{r.revoked ? "Revoked" : "Revoke"}</button>
                            </td>
                          </tr>
                        );
                      })}
                      {certs.length === 0 && !tableLoading && (
                        <tr>
                          <td colSpan={6} style={{ padding: 12, color: "#9fb0c9" }}>No certificates yet</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          
        </div>
      </div>
    </div>
  );
}
