"use strict";

/* ---------- Konstanta (sumber: Google Form pendaftaran seminar PKL) ---------- */
const DOSEN = [
  "Ali Abrar, S.Si., M.T",
  "Arwin, S.Pd., M.T.",
  "Aryati Muhaimin Marali, S.Pd., M.T.",
  "Devina Shancia Samosir, S.Tr.T., M.Tr.T.",
  "Dr. H. Syahruddin, S.Pd., M.T.",
  "Dr. Ir. Randis, S.T., M.T.",
  "Drs. H. Syaeful Akbar., M.T.",
  "Herdian Dwimas, S.T., M.T.",
  "Ir. Ida Bagus Dharmawan, S.T., M.Si.",
  "Ir. Wahyu Anhar, S.T., M.Eng.",
  "Mohamad Amin, S.PdT., M.Pfis.",
  "Subur Mulyanto, S.Pd., M.T.",
  "Yasmin Zulfati Yusrina, S.T., M.T.",
  "Yudi Kurniawan, S.T., M.T.",
  "Zulkifli, S.T., M.T."
];
const TAHUN_AWAL = 2023, TAHUN_AKHIR = 2030; // menghasilkan 2023/2024 s.d. 2030/2031
const YEAR_OPTIONS = [];
for (let y = TAHUN_AWAL; y <= TAHUN_AKHIR; y++) YEAR_OPTIONS.push(y + "/" + (y + 1));

const DATA_KEY = "seminarPkl.data.v1";
const DRAFT_KEY = "seminarPkl.draft.v1";
const PREF_KEY = "seminarPkl.pref.v1";

/* ---------- Periode akademik aktif (untuk default pilihan) ---------- */
function autoPeriod(d) {
  d = d || new Date();
  const y = d.getFullYear(), m = d.getMonth() + 1;
  if (m >= 7) return { tahun: y + "/" + (y + 1), semester: "Ganjil" };   // Jul–Des: awal TA baru
  return { tahun: (y - 1) + "/" + y, semester: "Genap" };                 // Jan–Jun: semester genap
}

/* ---------- Util ---------- */
const $ = (s) => document.querySelector(s);
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
/* ---------- Penyimpanan ----------
   Mode Supabase aktif bila supabase-config.js sudah diisi URL + anon key:
   pendaftaran tersimpan terpusat di cloud (bisa diisi dari mana saja),
   data hanya bisa dibaca/dihapus admin yang login. Bila config kosong,
   aplikasi memakai localStorage seperti semula (data hanya di browser ini). */
const SUPA_CFG = window.SEMINAR_PKL_SUPABASE || {};
const SUPA_MODE = !!(SUPA_CFG.url && SUPA_CFG.anonKey);
const SUPA_TABLE = "pendaftaran_seminar_pkl";
const SESSION_KEY = "seminarPkl.supaSession.v1";
let cacheData = [];
let supaSession = null;
try { supaSession = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { supaSession = null; }
function loadData() {
  if (SUPA_MODE) return cacheData.slice();
  try { const v = JSON.parse(localStorage.getItem(DATA_KEY)); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}
function saveLocal(list) { localStorage.setItem(DATA_KEY, JSON.stringify(list)); cacheData = list.slice(); }
function supaBase() { return String(SUPA_CFG.url).replace(/\/+$/, ""); }
async function supaFetch(path, opts) {
  opts = opts || {};
  const headers = Object.assign(
    { "apikey": SUPA_CFG.anonKey, "Content-Type": "application/json" }, opts.headers || {});
  if (!headers.Authorization) headers.Authorization = "Bearer " + SUPA_CFG.anonKey;
  const res = await fetch(supaBase() + path, Object.assign({}, opts, { headers: headers }));
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((body && (body.message || body.error_description || body.error)) ||
      ("Server error " + res.status));
    err.status = res.status; err.body = body; throw err;
  }
  return body;
}
function saveSession(s) {
  supaSession = s;
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
}
function isLoggedIn() { return !!(supaSession && supaSession.access_token); }
async function supaToken() {
  if (!isLoggedIn()) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (supaSession.expires_at && supaSession.expires_at > nowSec + 60) return supaSession.access_token;
  if (!supaSession.refresh_token) return null;
  try {
    const b = await supaFetch("/auth/v1/token?grant_type=refresh_token", {
      method: "POST", body: JSON.stringify({ refresh_token: supaSession.refresh_token })
    });
    saveSession({
      access_token: b.access_token,
      refresh_token: b.refresh_token || supaSession.refresh_token,
      expires_at: nowSec + (b.expires_in || 3600), email: supaSession.email
    });
    return supaSession.access_token;
  } catch (e) { saveSession(null); return null; }
}
async function initData() {
  if (!SUPA_MODE) { cacheData = loadData(); return; }
  const token = await supaToken();
  if (!token) { cacheData = []; return; }
  const rows = await supaFetch("/rest/v1/" + SUPA_TABLE + "?select=*&order=waktu.asc",
    { headers: { Authorization: "Bearer " + token } });
  cacheData = Array.isArray(rows) ? rows : [];
}
async function apiAdd(rec) {
  if (!SUPA_MODE) { const d = loadData(); d.push(rec); saveLocal(d); return rec; }
  const token = await supaToken();
  const payload = {
    kode: rec.kode, waktu: rec.waktu, tahun: rec.tahun, semester: rec.semester,
    nim: rec.nim, nama: rec.nama, kelas: rec.kelas, hp: rec.hp, judul: rec.judul, dosen: rec.dosen
  };
  let saved;
  try {
    saved = await supaFetch("/rest/v1/" + SUPA_TABLE + "?select=*", {
      method: "POST",
      headers: Object.assign({ Prefer: "return=representation" },
        token ? { Authorization: "Bearer " + token } : {}),
      body: JSON.stringify(payload)
    });
  } catch (e) {
    if (e.status === 409) {
      const err = new Error("NIM ini sudah terdaftar pada periode yang sama.");
      err.status = 409; throw err;
    }
    throw e;
  }
  const row = Array.isArray(saved) ? saved[0] : saved;
  if (row) cacheData.push(row);
  return row || rec;
}
async function apiDelete(ids) {
  const idSet = new Set(ids);
  if (!SUPA_MODE) { saveLocal(loadData().filter((r) => !idSet.has(r.id))); return; }
  const token = await supaToken();
  if (!token) { const err = new Error("Sesi admin habis. Silakan login ulang."); err.status = 401; throw err; }
  const filter = ids.map((id) => encodeURIComponent(id)).join(",");
  await supaFetch("/rest/v1/" + SUPA_TABLE + "?id=in.(" + filter + ")",
    { method: "DELETE", headers: { Authorization: "Bearer " + token } });
  cacheData = cacheData.filter((r) => !idSet.has(r.id));
}
async function supaSignIn(email, password) {
  const b = await supaFetch("/auth/v1/token?grant_type=password",
    { method: "POST", body: JSON.stringify({ email: email, password: password }) });
  saveSession({
    access_token: b.access_token, refresh_token: b.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + (b.expires_in || 3600), email: email
  });
  return b;
}
async function supaSignOut() {
  const token = supaSession && supaSession.access_token;
  saveSession(null); cacheData = [];
  if (token && SUPA_MODE) {
    try { await supaFetch("/auth/v1/logout", { method: "POST", headers: { Authorization: "Bearer " + token } }); }
    catch (e) { /* abaikan */ }
  }
}
function updateAdminAuthUI() {
  const loginBox = $("#adminLoginBox"), userBox = $("#adminUserBox");
  if (!loginBox || !userBox) return;
  if (!SUPA_MODE) { loginBox.hidden = true; userBox.hidden = true; return; }
  loginBox.hidden = isLoggedIn();
  userBox.hidden = !isLoggedIn();
  if (isLoggedIn()) $("#adminEmailLabel").textContent = supaSession.email || "Admin";
}
let toastTimer = null;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}
function normalizeHp(v) { return String(v || "").replace(/[\s\-\.\(\)]/g, ""); }
function isValidHp(v) { return /^(\+62|62|0)8\d{7,12}$/.test(normalizeHp(v)); }
function fmtTanggal(iso) {
  const d = new Date(iso); if (isNaN(d)) return "-";
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) +
    " " + d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}
function makeKode(tahun) {
  const yy = tahun.replace(/\D/g, "").slice(2, 4) + tahun.replace(/\D/g, "").slice(-2);
  return "PKL-" + yy + "-" + Date.now().toString(36).toUpperCase().slice(-5);
}

/* ---------- Isi pilihan Tahun Akademik & Dosen ---------- */
function fillYears(sel, withAll) {
  sel.innerHTML = "";
  if (withAll) sel.innerHTML = '<option value="">Semua tahun</option>';
  YEAR_OPTIONS.forEach((y) => {
    const o = document.createElement("option"); o.value = y; o.textContent = y; sel.appendChild(o);
  });
}
function fillDosen(sel, withAll) {
  sel.innerHTML = withAll
    ? '<option value="">Semua dosen</option>'
    : '<option value="">Pilih dosen pembimbing…</option>';
  DOSEN.forEach((n) => {
    const o = document.createElement("option"); o.value = n; o.textContent = n; sel.appendChild(o);
  });
}

const el = {
  form: $("#regForm"), title: $("#formTitle"),
  tahun: $("#tahunAkademik"), semester: $("#semester"),
  nim: $("#nim"), nama: $("#nama"), kelas: $("#kelas"), hp: $("#hp"),
  judul: $("#judul"), dosen: $("#dosen"),
  fTahun: $("#filterTahun"), fSemester: $("#filterSemester"), fDosen: $("#filterDosen"), search: $("#search")
};

function updateTitle() {
  el.title.textContent =
    "Pendaftaran Seminar PKL Semester " + el.semester.value + " Tahun Akademik " + el.tahun.value;
}
function savePref() {
  localStorage.setItem(PREF_KEY, JSON.stringify({ tahun: el.tahun.value, semester: el.semester.value }));
}

/* ---------- Pilih periode awal: URL param > preferensi terakhir > otomatis ---------- */
function initPeriod() {
  fillYears(el.tahun, false); fillYears(el.fTahun, true); fillDosen(el.dosen, false); fillDosen(el.fDosen, true);
  const q = new URLSearchParams(location.search);
  let pref = null;
  try { pref = JSON.parse(localStorage.getItem(PREF_KEY)); } catch (e) { /* abaikan */ }
  const t = q.get("tahun") || (pref && pref.tahun) || autoPeriod().tahun;
  const s = q.get("semester") || (pref && pref.semester) || autoPeriod().semester;
  if (YEAR_OPTIONS.includes(t)) el.tahun.value = t;
  if (s === "Ganjil" || s === "Genap") el.semester.value = s;
  updateTitle();
}

/* ---------- Draft otomatis ---------- */
const DRAFT_FIELDS = ["nim", "nama", "kelas", "hp", "judul", "dosen"];
function saveDraft() {
  const d = {}; DRAFT_FIELDS.forEach((k) => { d[k] = el[k].value; });
  localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
}
function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY)); if (!d) return;
    DRAFT_FIELDS.forEach((k) => { if (d[k] && el[k]) el[k].value = d[k]; });
  } catch (e) { /* abaikan */ }
}
function clearDraft() { localStorage.removeItem(DRAFT_KEY); }

/* ---------- Validasi ---------- */
function setError(id, msg) {
  const input = document.getElementById(id);
  const box = document.querySelector('[data-error-for="' + id + '"]');
  if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
  if (box) { box.textContent = msg || ""; box.classList.toggle("show", !!msg); }
  return !msg;
}
function validate() {
  let ok = true, firstBad = null;
  const check = (id, msg) => { if (!setError(id, msg)) { ok = false; firstBad = firstBad || id; } };
  check("nim", /^[A-Za-z0-9.\-]{5,20}$/.test(el.nim.value.trim()) ? "" : "Isi NIM dengan benar (5–20 karakter, huruf/angka).");
  check("nama", el.nama.value.trim().length >= 3 ? "" : "Isi nama lengkap sesuai KTM.");
  check("kelas", el.kelas.value.trim().length >= 2 ? "" : "Isi kelas Anda, mis. 3 AB 1.");
  check("hp", isValidHp(el.hp.value) ? "" : "Nomor HP tidak valid. Gunakan nomor aktif, mis. 081234567890.");
  check("judul", el.judul.value.trim().length >= 10 ? "" : "Tulis judul laporan PKL lengkap (minimal 10 karakter) sesuai format penulisan.");
  check("dosen", el.dosen.value ? "" : "Pilih dosen pembimbing.");
  if (firstBad) document.getElementById(firstBad).focus();
  return ok;
}

/* ---------- Kirim pendaftaran ---------- */
let lastRecord = null;
function ringkasanText(r) {
  return [
    "PENDAFTARAN SEMINAR PKL",
    "Kode: " + r.kode,
    "Tahun Akademik: " + r.tahun + " — Semester " + r.semester,
    "NIM: " + r.nim,
    "Nama: " + r.nama,
    "Kelas: " + r.kelas,
    "No. HP: " + r.hp,
    "Judul PKL: " + r.judul,
    "Dosen Pembimbing: " + r.dosen
  ].join("\n");
}
function showSuccess(r) {
  $("#successMsg").textContent = "Terima kasih, " + r.nama + ". Pendaftaran Anda untuk Tahun Akademik " +
    r.tahun + " Semester " + r.semester + " sudah tersimpan. Simpan kode pendaftaran di bawah ini.";
  const rows = [
    ["Kode pendaftaran", r.kode], ["Tahun Akademik", r.tahun + " — Semester " + r.semester],
    ["NIM", r.nim], ["Nama Lengkap", r.nama], ["Kelas", r.kelas], ["No. HP", r.hp],
    ["Judul Laporan PKL", r.judul], ["Dosen Pembimbing", r.dosen], ["Waktu daftar", fmtTanggal(r.waktu)]
  ];
  $("#successSummary").innerHTML = rows.map(([k, v]) =>
    "<div><dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd></div>").join("");
  el.form.hidden = true; $("#successBox").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
el.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!validate()) { toast("Mohon lengkapi isian yang ditandai."); return; }
  const nim = el.nim.value.trim();
  const data = loadData();
  const dupe = data.find((r) => r.nim.toLowerCase() === nim.toLowerCase() &&
    r.tahun === el.tahun.value && r.semester === el.semester.value);
  if (dupe) {
    setError("nim", "NIM ini sudah terdaftar pada periode yang sama (kode " + dupe.kode + ").");
    toast("NIM sudah terdaftar untuk periode ini.");
    return;
  }
  const rec = {
    id: Date.now() + "-" + Math.random().toString(36).slice(2, 8),
    kode: makeKode(el.tahun.value),
    waktu: new Date().toISOString(),
    tahun: el.tahun.value, semester: el.semester.value,
    nim: nim, nama: el.nama.value.trim(), kelas: el.kelas.value.trim(),
    hp: normalizeHp(el.hp.value), judul: el.judul.value.trim(), dosen: el.dosen.value
  };
  const btn = $("#btnSubmit"); btn.disabled = true;
  try {
    const saved = await apiAdd(rec);
    lastRecord = saved; clearDraft();
    showSuccess(saved); renderAdmin(); updateBadge();
    toast("Pendaftaran berhasil disimpan.");
  } catch (err) {
    if (err.status === 409) setError("nim", err.message);
    toast(err.status === 409 ? err.message :
      "Gagal menyimpan pendaftaran. Periksa koneksi internet Anda, lalu coba lagi.");
  } finally { btn.disabled = false; }
});
$("#btnAgain").addEventListener("click", () => {
  $("#successBox").hidden = true; el.form.hidden = false; el.form.reset();
  initPeriod(); clearDraft(); el.nim.focus();
});
$("#btnCopySummary").addEventListener("click", async () => {
  if (!lastRecord) return;
  try { await navigator.clipboard.writeText(ringkasanText(lastRecord)); toast("Ringkasan disalin."); }
  catch (e) { toast("Tidak dapat menyalin otomatis — salin manual dari layar."); }
});
$("#btnWa").addEventListener("click", () => {
  if (!lastRecord) return;
  window.open("https://api.whatsapp.com/send?text=" + encodeURIComponent(ringkasanText(lastRecord)), "_blank");
});
$("#btnReset").addEventListener("click", () => {
  if (!confirm("Kosongkan seluruh isian formulir?")) return;
  el.form.reset(); initPeriod(); clearDraft();
  ["nim", "nama", "kelas", "hp", "judul", "dosen"].forEach((id) => setError(id, ""));
  el.nim.focus();
});

/* ---------- Tab ---------- */
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => {
      b.classList.toggle("active", b === btn); b.setAttribute("aria-selected", b === btn ? "true" : "false");
    });
    $("#tab-form").hidden = btn.dataset.tab !== "form";
    $("#tab-admin").hidden = btn.dataset.tab !== "admin";
    if (btn.dataset.tab === "admin") {
      initData().then(() => { renderAdmin(); updateBadge(); updateAdminAuthUI(); })
        .catch(() => toast("Tidak bisa memuat data. Periksa koneksi internet Anda."));
    }
    window.scrollTo({ top: 0 });
  });
});
function updateBadge() { $("#badgeTotal").textContent = loadData().length; }

/* ---------- Admin: filter, tabel, ekspor ---------- */
function filtered() {
  const t = el.fTahun.value, s = el.fSemester.value, d = el.fDosen.value;
  const q = el.search.value.trim().toLowerCase();
  return loadData().filter((r) =>
    (!t || r.tahun === t) && (!s || r.semester === s) && (!d || r.dosen === d) &&
    (!q || [r.nim, r.nama, r.kelas, r.hp, r.judul, r.kode].join(" ").toLowerCase().includes(q)));
}
function renderAdmin() {
  const rows = filtered();
  const tb = $("#tbody");
  tb.innerHTML = rows.map((r, i) =>
    "<tr>" +
    "<td>" + (i + 1) + "</td>" +
    '<td><span class="kode">' + esc(r.kode) + "</span><small>" + esc(fmtTanggal(r.waktu)) + "</small></td>" +
    "<td>" + esc(r.tahun) + "<small>Semester " + esc(r.semester) + "</small></td>" +
    "<td>" + esc(r.nim) + "</td><td>" + esc(r.nama) + "</td><td>" + esc(r.kelas) + "</td>" +
    "<td>" + esc(r.hp) + "</td><td>" + esc(r.judul) + "</td><td>" + esc(r.dosen) + "</td>" +
    '<td class="no-print"><button type="button" class="row-del" data-del="' + esc(r.id) + '">Hapus</button></td>' +
    "</tr>").join("");
  $("#emptyState").hidden = rows.length > 0;
  if (!rows.length) {
    $("#emptyState").textContent = (SUPA_MODE && !isLoggedIn())
      ? "Login sebagai admin untuk melihat data pendaftar."
      : "Belum ada pendaftar pada filter ini.";
  }
  $("#statTotal").textContent = rows.length;
  const parts = [];
  if (el.fTahun.value) parts.push("Tahun Akademik " + el.fTahun.value);
  if (el.fSemester.value) parts.push("Semester " + el.fSemester.value);
  if (el.fDosen.value) parts.push(el.fDosen.value);
  if (el.search.value.trim()) parts.push('pencarian "' + el.search.value.trim() + '"');
  $("#adminSub").textContent = parts.length ? "Filter: " + parts.join(" · ") : "Semua tahun akademik";
  $("#printTitle").textContent = "Daftar Pendaftar Seminar PKL" + (parts.length ? " — " + parts.join(", ") : "") +
    " (" + rows.length + " pendaftar)";
}
$("#tbody").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-del]"); if (!btn) return;
  const target = loadData().find((r) => r.id === btn.dataset.del);
  if (!target || !confirm("Hapus pendaftaran " + target.nama + " (" + target.kode + ")?")) return;
  try { await apiDelete([target.id]); renderAdmin(); updateBadge(); toast("Data dihapus."); }
  catch (err) { toast(err.message || "Gagal menghapus data."); }
});
[el.fTahun, el.fSemester, el.fDosen, el.search].forEach((n) =>
  n.addEventListener("input", renderAdmin));

$("#btnClearFiltered").addEventListener("click", async () => {
  const rows = filtered();
  if (!rows.length) { toast("Tidak ada data pada filter ini."); return; }
  if (!confirm("Hapus " + rows.length + " data sesuai filter saat ini? Tindakan ini tidak bisa dibatalkan.")) return;
  try {
    await apiDelete(rows.map((r) => r.id));
    renderAdmin(); updateBadge(); toast(rows.length + " data dihapus.");
  } catch (err) { toast(err.message || "Gagal menghapus data."); }
});
$("#btnPrint").addEventListener("click", () => {
  if (SUPA_MODE && !isLoggedIn()) { toast("Login admin terlebih dahulu."); return; }
  window.print();
});

function csvCell(v) {
  const s = String(v == null ? "" : v);
  return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
$("#btnExport").addEventListener("click", () => {
  if (SUPA_MODE && !isLoggedIn()) { toast("Login admin terlebih dahulu."); return; }
  const rows = filtered();
  if (!rows.length) { toast("Tidak ada data untuk diekspor."); return; }
  const head = ["Kode", "Waktu Daftar", "Tahun Akademik", "Semester", "NIM", "Nama Lengkap", "Kelas", "No. HP", "Judul Laporan PKL", "Dosen Pembimbing"];
  const lines = [head.join(";")].concat(rows.map((r) =>
    [r.kode, fmtTanggal(r.waktu), r.tahun, r.semester, r.nim, r.nama, r.kelas, r.hp, r.judul, r.dosen]
      .map(csvCell).join(";")));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const name = "pendaftar-seminar-pkl" +
    (el.fTahun.value ? "-" + el.fTahun.value.replace("/", "-") : "") +
    (el.fSemester.value ? "-" + el.fSemester.value.toLowerCase() : "") + ".csv";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(rows.length + " data diekspor ke CSV.");
});

/* ---------- Event perubahan periode & draft ---------- */
[el.tahun, el.semester].forEach((n) => n.addEventListener("change", () => { updateTitle(); savePref(); }));
el.form.addEventListener("input", saveDraft);

/* ---------- Login admin (mode Supabase) ---------- */
$("#btnAdminLogin").addEventListener("click", async () => {
  const email = $("#adminEmail").value.trim(), pw = $("#adminPassword").value;
  if (!email || !pw) { toast("Isi email dan password admin."); return; }
  const btn = $("#btnAdminLogin"); btn.disabled = true;
  try {
    await supaSignIn(email, pw);
    $("#adminPassword").value = "";
    await initData();
    updateAdminAuthUI(); renderAdmin(); updateBadge();
    toast("Login admin berhasil.");
  } catch (err) { toast("Login gagal. Periksa kembali email/password admin."); }
  finally { btn.disabled = false; }
});
$("#btnAdminLogout").addEventListener("click", async () => {
  await supaSignOut();
  updateAdminAuthUI(); renderAdmin(); updateBadge();
  toast("Anda sudah keluar dari akun admin.");
});
["adminEmail", "adminPassword"].forEach((id) => {
  document.getElementById(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); $("#btnAdminLogin").click(); }
  });
});

/* ---------- Mulai ---------- */
initPeriod();
loadDraft();
const storageNote = $("#storageNote");
if (storageNote) {
  storageNote.textContent = SUPA_MODE
    ? "Mode Supabase: pendaftaran tersimpan terpusat di cloud dan bisa diisi dari mana saja. Draft isian tetap tersimpan otomatis di perangkat ini."
    : "Mode lokal: data hanya tersimpan di browser ini. Isi supabase-config.js agar data terpusat di Supabase.";
}
updateAdminAuthUI();
initData().then(() => { updateBadge(); renderAdmin(); updateAdminAuthUI(); })
  .catch(() => {
    renderAdmin();
    if (SUPA_MODE) toast("Tidak bisa terhubung ke Supabase. Periksa koneksi/config Anda.");
  });
