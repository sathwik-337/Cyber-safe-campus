const enc = new TextEncoder();
const dec = new TextDecoder();

const PASSPHRASE = import.meta.env.VITE_DATA_KEY || "";

export const dataKeyPresent = Boolean(PASSPHRASE);

async function deriveKey() {
  const salt = enc.encode("csgc_salt_v1");
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(PASSPHRASE),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function encryptJSON(obj) {
  const key = await deriveKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = enc.encode(JSON.stringify(obj));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return { ciphertext: toBase64(cipher), iv: toBase64(iv), version: "v1" };
}

export async function decryptJSON(payload) {
  const key = await deriveKey();
  const iv = fromBase64(payload.iv);
  const cipher = fromBase64(payload.ciphertext);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return JSON.parse(dec.decode(plainBuf));
}