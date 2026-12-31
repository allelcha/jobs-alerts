const $ = s => document.querySelector(s);
const state = { spec: "all", cfg: null, user: null, offset: 0 };

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

async function api(path, opts) {
  const r = await fetch(path, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "error");
  return j;
}

async function boot() {
  state.cfg = await api("/api/config");
  const { specialties, wilayas, levels } = state.cfg;

  // specialty chips
  const chips = $("#spec-chips");
  specialties.forEach(s => {
    const b = el("button", "chip" + (s.id === state.spec ? " on" : ""), `${s.icon} ${s.ar}`);
    b.type = "button";
    b.onclick = () => {
      state.spec = s.id;
      [...chips.children].forEach(c => c.classList.remove("on"));
      b.classList.add("on");
      $("#free-text").classList.toggle("hidden", s.id !== "other");
    };
    chips.appendChild(b);
  });

  // wilaya selects
  const wSel = $("#wilaya"), fwSel = $("#f-wilaya");
  wSel.appendChild(el("option", null, "كل الولايات"));
  wSel.firstChild.value = "all";
  fwSel.appendChild(el("option", null, "كل الولايات"));
  fwSel.firstChild.value = "all";
  wilayas.forEach(w => {
    const o = el("option", null, `${w.code} — ${w.ar}`); o.value = w.code;
    const o2 = o.cloneNode(true);
    wSel.appendChild(o); fwSel.appendChild(o2);
  });

  // level select
  const lSel = $("#level");
  levels.forEach(l => { const o = el("option", null, l.ar); o.value = l.id; lSel.appendChild(o); });

  // filter specialty select
  const fsSel = $("#f-spec");
  fsSel.appendChild(el("option", null, "كل التخصصات")).value = "all";
  specialties.forEach(s => { const o = el("option", null, s.ar); o.value = s.id; fsSel.appendChild(o); });

  $("#sources-line").textContent = "نراقبو: " + state.cfg.sources.map(s => s.name).join(" · ");

  if (!state.cfg.bot_username) {
    $("#go").textContent = "التنبيهات على تلغرام تتفعّل قريباً";
  }

  $("#go").onclick = register;
  $("#more").onclick = () => loadJobs(true);
  let t;
  $("#q").oninput = () => { clearTimeout(t); t = setTimeout(() => loadJobs(), 300); };
  fwSel.onchange = () => loadJobs();
  fsSel.onchange = () => loadJobs();
  $("#restart").onclick = () => { localStorage.removeItem("wj_user"); location.reload(); };

  loadStats();
  loadJobs();

  const saved = localStorage.getItem("wj_user");
  if (saved) {
    state.user = JSON.parse(saved);
    showDone(state.user);
    // The profile itself is readable only through this browser's session cookie.
    api("/api/me").then(me => { state.user = { ...state.user, ...me }; showDone(state.user); pollStatus(); })
      .catch(() => { const s = $("#link-status"); if (s) { s.textContent = "حسابك محفوظ في البوت — تحكّم في إعداداتك من هناك بـ /me"; } });
  }
}

async function loadStats() {
  try {
    const h = await api("/api/stats");
    $("#stat-jobs").textContent = h.offers || 0;
  } catch {}
}

function jobCard(j) {
  const w = j.wilaya && j.wilaya !== "all" ? (state.cfg.wilayas.find(x => x.code === j.wilaya)?.ar || "") : "كل الولايات";
  const d = j.published_at ? String(j.published_at).slice(0, 10) : "";
  const a = el("a", "job");
  a.href = j.url; a.target = "_blank"; a.rel = "noopener";
  a.innerHTML = `<h3>${esc(j.title)}</h3>
    <div class="meta">
      ${j.employer ? `<span class="tag">${esc(j.employer)}</span>` : ""}
      <span class="tag">📍 ${esc(w)}</span>
      ${d ? `<span>🗓 ${d}</span>` : ""}
      <span class="tag src">${esc(j.source.replace("tg_", "تلغرام "))}</span>
    </div>
    ${j.excerpt ? `<div class="excerpt">${esc(j.excerpt)}</div>` : ""}`;
  return a;
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function loadJobs(append = false) {
  if (!append) state.offset = 0;
  const p = new URLSearchParams({ q: $("#q").value.trim(), wilaya: $("#f-wilaya").value, spec: $("#f-spec").value, limit: String(30 + state.offset) });
  const r = await api("/api/jobs?" + p);
  const list = $("#job-list");
  list.innerHTML = "";
  $("#jobs-count").textContent = r.total ? `${r.total} عرض` : "";
  if (!r.jobs.length) { list.appendChild(el("div", "empty", "ما لقيناش عروض بالفلتر هذا. جرّب كلمة أخرى ولا وسّع الولاية.")); return; }
  r.jobs.forEach(j => list.appendChild(jobCard(j)));
}

async function register() {
  const err = $("#err");
  err.classList.add("hidden");
  if (!state.cfg.bot_username) { err.textContent = "التنبيهات على تلغرام ما زال ما تفعّلتش. جرّب من بعد شوية."; err.classList.remove("hidden"); return; }
  const btn = $("#go");
  btn.disabled = true; btn.textContent = "نحضّرو حسابك…";
  try {
    const body = {
      specialty: state.spec,
      wilaya: $("#wilaya").value,
      level: $("#level").value,
      free_text: $("#free-text").value.trim()
    };
    const r = await api("/api/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    state.user = r;
    localStorage.setItem("wj_user", JSON.stringify(r));
    showDone(r);
    pollStatus();
  } catch (e) {
    err.textContent = "وقع مشكل، عاود جرّب.";
    err.classList.remove("hidden");
  } finally {
    btn.disabled = false; btn.textContent = "فعّل التنبيهات مجاناً ←";
  }
}

function showDone(r) {
  $("#done").classList.remove("hidden");
  if (r.deep_link) { $("#tg-link").href = r.deep_link; $("#tg-link").classList.remove("hidden"); }
  else $("#tg-link").classList.add("hidden");
  $("#go").classList.add("hidden");
}

let pollTimer = null;
function pollStatus() {
  if (!state.user?.id) return;
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const s = await api("/api/me");
      const el2 = $("#link-status");
      if (s.linked) {
        el2.textContent = "✅ تلغرام مربوط — أول ما تنزل وظيفة تخصك، توصلك هنا.";
        el2.classList.add("ok");
        clearInterval(pollTimer);
      }
    } catch {}
  }, 5000);
}

boot().catch(e => console.error(e));
