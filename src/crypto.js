const secret = import.meta.env.VITE_DATA_KEY || "";
export const dataKeyPresent = Boolean(secret);

let keyPromise = null;
function getKey() {
  if (!dataKeyPresent) throw new Error("Missing data key");
  if (!keyPromise) {
    const enc = new TextEncoder();
    const data = enc.encode(secret);
    keyPromise = crypto.subtle.digest("SHA-256", data).then((hash) =>
      crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"])
    );
  }
  return keyPromise;
}

function bytesToBase64(bytes) {
  let binary = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const len = arr.byteLength;
  for (let i = 0; i < len; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(String(b64));
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function encryptJSON(obj) {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(obj));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return { version: 1, iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ct)) };
}

export async function decryptJSON({ ciphertext, iv }) {
  const key = await getKey();
  const ct = base64ToBytes(ciphertext);
  const ivb = base64ToBytes(iv);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ivb }, key, ct);
  const text = new TextDecoder().decode(pt);
  return JSON.parse(text);
}