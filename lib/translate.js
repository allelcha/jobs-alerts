// Free French/English → Arabic translation for offers that arrive in Latin script.
// Uses the public Google translate endpoint (no key, no account); any failure returns null
// and the offer simply keeps its original text.
import { glossaryTitle } from "./glossary.js";

const CACHE = new Map();
const MAX = 1600;

export function isLatinText(s) {
  const letters = String(s || "").match(/\p{L}/gu) || [];
  if (letters.length < 4) return false;
  const latin = String(s).match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || [];
  return latin.length / letters.length > 0.55;
}

async function one(text) {
  const q = encodeURIComponent(text.slice(0, MAX));
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t&q=${q}`;
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error("translate HTTP " + r.status);
  const j = await r.json();
  const parts = (j && j[0]) || [];
  return parts.map(p => p[0]).join("").trim();
}

// Job titles go through the hand-written glossary first: machine translation mangles them.
export async function toArabicTitle(title) {
  const g = glossaryTitle(title);
  if (g) return g;
  return toArabic(title);
}

export async function toArabic(text) {
  const t = String(text || "").trim();
  if (!t || !isLatinText(t)) return null;
  const key = t.slice(0, 120);
  if (CACHE.has(key)) return CACHE.get(key);
  try {
    const out = await one(t);
    const clean = out && /[\u0600-\u06FF]/.test(out) ? out : null;
    if (CACHE.size > 400) CACHE.clear();
    CACHE.set(key, clean);
    return clean;
  } catch (e) {
    return null;
  }
}
