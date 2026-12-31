// Arabic-aware text normalisation and the specialty / wilaya / level matcher.
import { SPECIALTIES, WILAYAS, WILAYA_ALIASES, LEVEL_HINTS, LEVEL_RANK } from "./data.js";

const AR_MAP = { "أ":"ا","إ":"ا","آ":"ا","ٱ":"ا","ى":"ي","ئ":"ي","ؤ":"و","ة":"ه","ﻻ":"لا" };

export function norm(s) {
  if (!s) return "";
  let t = String(s).toLowerCase();
  t = t.replace(/[\u064B-\u0652\u0670\u0640]/g, "");      // diacritics + tatweel
  t = t.replace(/[أإآٱىئةؤ]/g, c => AR_MAP[c] || c);
  t = t.replace(/[^\p{L}\p{N}]+/gu, " ");
  return " " + t.trim().replace(/\s+/g, " ") + " ";
}

export function specById(id) {
  return SPECIALTIES.find(s => s.id === id) || SPECIALTIES[0];
}

export function specKeys(id) {
  return specById(id).keys.map(norm);
}

// Try to read a wilaya out of free text. Returns a wilaya code, "all", or null.
export function detectWilaya(text) {
  const n = norm(text);
  if (/كل الولايات|جميع الولايات|وطنية|national/.test(n)) return "all";
  for (const w of WILAYAS) {
    if (n.includes(norm(w.ar))) return w.code;
  }
  for (const [code, aliases] of Object.entries(WILAYA_ALIASES)) {
    for (const a of aliases) {
      const na = norm(a);
      if (na.trim().length >= 4 && n.includes(na)) return code;
    }
  }
  return null;
}

export function detectLevel(text) {
  const n = norm(text);
  let best = null, rank = -1;
  for (const h of LEVEL_HINTS) {
    for (const w of h.words) {
      if (n.includes(norm(w)) && LEVEL_RANK[h.level] > rank) { best = h.level; rank = LEVEL_RANK[h.level]; }
    }
  }
  return best;
}

const JOB_HINTS = [
  "عرض عمل","عروض عمل","توظيف","مطلوب","نبحث عن","بحاجه الى","بحاجة الى","وظيفة","منصب",
  "مسابقة توظيف","اعلان توظيف","إعلان توظيف","recrute","recrutement","offre d emploi",
  "emploi","concours","recruiting","hiring","job"
];

export function looksLikeJob(text) {
  const n = norm(text);
  return JOB_HINTS.some(h => n.includes(norm(h)));
}

// Every wilaya mentioned in the text (offers often list several).
export function detectAllWilayas(text) {
  const n = norm(text);
  const out = new Set();
  for (const w of WILAYAS) if (n.includes(norm(w.ar))) out.add(w.code);
  for (const [code, aliases] of Object.entries(WILAYA_ALIASES)) {
    for (const a of aliases) {
      const na = norm(a);
      if (na.trim().length >= 4 && n.includes(na)) { out.add(code); break; }
    }
  }
  return out;
}

// Does this offer match this user's profile?
export function matchesUser(offer, user) {
  const text = norm([offer.title, offer.employer, offer.body].filter(Boolean).join(" \n "));

  // Specialty
  if (user.specialty && user.specialty !== "all") {
    const keys = user.spec_keys ? JSON.parse(user.spec_keys) : specKeys(user.specialty);
    if (keys.length && !keys.some(k => text.includes(k))) return false;
  }

  // Wilaya: national offers always pass; unknown wilaya passes (recall over precision).
  if (user.wilaya && user.wilaya !== "all" && offer.wilaya && offer.wilaya !== "all" && offer.wilaya !== user.wilaya) {
    // the offer's headline wilaya is elsewhere: keep it only if his wilaya is also named in the post
    const all = detectAllWilayas([offer.title, offer.body].filter(Boolean).join(" "));
    if (!all.has(user.wilaya)) return false;
  }

  // Level: only reject when the offer names a level clearly above the user's.
  if (user.level && user.level !== "none") {
    const need = detectLevel(text);
    if (need && LEVEL_RANK[need] > LEVEL_RANK[user.level] + 1) return false;
  }
  return true;
}
