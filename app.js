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

/* Jenis pendaftaran: PKL atau Seminar Proposal Tugas Akhir */
const JENIS_LABEL = { PKL: "Seminar PKL", PROPOSAL_TA: "Seminar Proposal Tugas Akhir", UJIAN_TA: "Ujian Tugas Akhir" };
let currentJenis = "PKL";
function jenisOf(r) {
  return r && (r.jenis === "PROPOSAL_TA" || r.jenis === "UJIAN_TA") ? r.jenis : "PKL";
}
function normalizeJenis(v) {
  const s = String(v || "").toUpperCase();
  if (s.includes("UJIAN")) return "UJIAN_TA";
  return s.includes("PROPOSAL") ? "PROPOSAL_TA" : "PKL";
}
function normalizeProdi(v) {
  const s = String(v || "").trim().toUpperCase();
  if (!s) return "";
  if (s.includes("ALAT BERAT RPL")) return "Alat Berat RPL";
  if (s.includes("MANUFAKTUR")) return "Teknologi Rekayasa Manufaktur";
  if (s.includes("RPL")) return "Alat Berat RPL";
  if (s.includes("ALAT BERAT")) return "Alat Berat";
  return null;
}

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
const USERNAME_DOMAIN = String(SUPA_CFG.usernameDomain || "poltekba.ac.id").replace(/^@/, "");
const SESSION_KEY = "seminarPkl.supaSession.v1";
let cacheData = [];
let supaSession = null;
let adminUnlocked = false; // mode lokal: panel admin terkunci sampai password benar
const LOCAL_HASH_KEY = "seminarPkl.adminHash.v1";
const LOCAL_HASH_CFG = String(SUPA_CFG.adminPasswordHash || "").trim().toLowerCase();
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
async function supaUpload(file, rec) {
  const token = await supaToken();
  const path = jenisOf(rec) + "/" + rec.tahun + "/" + rec.semester + "/" + rec.nim + "-" + Date.now() + ".pdf";
  const headers = { "apikey": SUPA_CFG.anonKey, "Content-Type": "application/pdf", "x-upsert": "false" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(supaBase() + "/storage/v1/object/proposal-ta/" +
    path.split("/").map(encodeURIComponent).join("/"),
    { method: "POST", headers: headers, body: file });
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    const err = new Error(b.message || ("Upload file gagal (" + res.status + ")"));
    err.status = res.status; throw err;
  }
  return path;
}
async function apiAdd(rec) {
  if (!SUPA_MODE) { const d = loadData(); d.push(rec); saveLocal(d); return rec; }
  const token = await supaToken();
  const payload = {
    kode: rec.kode, waktu: rec.waktu, jenis: jenisOf(rec), tahun: rec.tahun, semester: rec.semester, prodi: rec.prodi || "",
    nim: rec.nim, nama: rec.nama, kelas: rec.kelas, hp: rec.hp, judul: rec.judul, dosen: rec.dosen,
    dosen2: rec.dosen2 || "", file_path: rec.file_path || "", file_name: rec.file_name || ""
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
  if (!SUPA_MODE && !adminUnlocked) { const err = new Error("Login admin terlebih dahulu."); err.status = 401; throw err; }
  if (!SUPA_MODE) { saveLocal(loadData().filter((r) => !idSet.has(r.id))); return; }
  const token = await supaToken();
  if (!token) { const err = new Error("Sesi admin habis. Silakan login ulang."); err.status = 401; throw err; }
  const filter = ids.map((id) => encodeURIComponent(id)).join(",");
  await supaFetch("/rest/v1/" + SUPA_TABLE + "?id=in.(" + filter + ")",
    { method: "DELETE", headers: { Authorization: "Bearer " + token } });
  cacheData = cacheData.filter((r) => !idSet.has(r.id));
}
async function apiUpdate(rec) {
  if (!SUPA_MODE && !adminUnlocked) { const err = new Error("Login admin terlebih dahulu."); err.status = 401; throw err; }
  if (!SUPA_MODE) {
    const d = loadData(), i = d.findIndex((r) => r.id === rec.id);
    if (i >= 0) d[i] = rec;
    saveLocal(d); return rec;
  }
  const token = await supaToken();
  if (!token) { const err = new Error("Sesi admin habis. Silakan login ulang."); err.status = 401; throw err; }
  const payload = {
    tahun: rec.tahun, semester: rec.semester, prodi: rec.prodi || "", nim: rec.nim, nama: rec.nama,
    kelas: rec.kelas, hp: rec.hp, judul: rec.judul, dosen: rec.dosen, dosen2: rec.dosen2 || ""
  };
  let saved;
  try {
    saved = await supaFetch("/rest/v1/" + SUPA_TABLE + "?id=eq." + encodeURIComponent(rec.id) + "&select=*", {
      method: "PATCH",
      headers: { Authorization: "Bearer " + token, Prefer: "return=representation" },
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
  const i = cacheData.findIndex((r) => r.id === rec.id);
  if (i >= 0 && row) cacheData[i] = row;
  return row || rec;
}
function supaEmailFromUsername(v) {
  const s = String(v || "").trim().toLowerCase();
  if (!s || s.includes("@")) return s;
  return s + "@" + USERNAME_DOMAIN;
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
function canAccessAdmin() { return SUPA_MODE ? isLoggedIn() : adminUnlocked; }
function localAdminHash() {
  return LOCAL_HASH_CFG || localStorage.getItem(LOCAL_HASH_KEY) || "";
}
function localNeedSetup() { return !SUPA_MODE && !localAdminHash(); }
function sha256HexSync(str) {
  const rightRotate = (v, a) => (v >>> a) | (v << (32 - a));
  const maxWord = Math.pow(2, 32);
  const primes = [];
  const isComposite = {};
  for (let candidate = 2; primes.length < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      primes.push(candidate);
    }
  }
  const H = primes.slice(0, 8).map((p) => (Math.pow(p, 0.5) * maxWord) | 0);
  const K = primes.map((p) => (Math.pow(p, 1 / 3) * maxWord) | 0);
  const bytes = Array.from(new TextEncoder().encode(str));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  bytes.push(0, 0, 0, 0, (bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
  const words = [];
  for (let i = 0; i < bytes.length; i++) words[i >> 2] |= bytes[i] << ((3 - i) % 4) * 8;
  for (let j = 0; j < words.length;) {
    const w = words.slice(j, j += 16);
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      let wi;
      if (i < 16) wi = w[i];
      else {
        const w15 = w[i - 15], w2 = w[i - 2];
        wi = (w[i - 16] +
          (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
          w[i - 7] +
          (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0;
        w[i] = wi;
      }
      const sum1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + sum1 + ch + K[i] + wi) | 0;
      const sum2 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sum2 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0;
      d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
async function sha256Hex(str) {
  if (window.crypto && crypto.subtle && crypto.subtle.digest) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return sha256HexSync(str);
}
async function localAdminAuth(pw, pw2) {
  if (!pw) { toast("Isi password admin."); return false; }
  if (localNeedSetup()) {
    if (pw.length < 6) { toast("Password minimal 6 karakter."); return false; }
    if (pw !== pw2) { toast("Konfirmasi password tidak sama."); return false; }
    localStorage.setItem(LOCAL_HASH_KEY, await sha256Hex(pw));
    toast("Password admin dibuat untuk browser ini.");
  } else if ((await sha256Hex(pw)) !== localAdminHash()) {
    toast("Password admin salah."); return false;
  }
  adminUnlocked = true;
  ["gatePassword", "gateConfirm", "localPassword", "localPasswordConfirm"].forEach((id) => {
    const elx = document.getElementById(id); if (elx) elx.value = "";
  });
  updateAdminAuthUI();
  return true;
}
function updateAdminAuthUI() {
  const loginBox = $("#adminLoginBox"), userBox = $("#adminUserBox");
  const localLoginBox = $("#localLoginBox"), localAdminBox = $("#localAdminBox");
  if (SUPA_MODE) {
    if (localLoginBox) localLoginBox.hidden = true;
    if (localAdminBox) localAdminBox.hidden = true;
    if (!loginBox || !userBox) return;
    loginBox.hidden = isLoggedIn();
    userBox.hidden = !isLoggedIn();
    if (isLoggedIn()) $("#adminEmailLabel").textContent = (supaSession.email || "Admin").split("@")[0];
    return;
  }
  if (loginBox) loginBox.hidden = true;
  if (userBox) userBox.hidden = true;
  if (!localLoginBox || !localAdminBox) return;
  localLoginBox.hidden = adminUnlocked;
  localAdminBox.hidden = !adminUnlocked;
  if (!adminUnlocked) {
    const setup = localNeedSetup();
    $("#localLoginTitle").textContent = setup ? "Buat password admin" : "Login admin";
    $("#localLoginHint").textContent = setup
      ? "Pertama kali membuka panel admin: buat password admin untuk browser ini (minimal 6 karakter)."
      : "Panel data pendaftar hanya untuk admin. Masukkan password admin untuk membuka.";
    $("#localPasswordConfirm").hidden = !setup;
    $("#btnLocalLogin").textContent = setup ? "Buat & masuk" : "Masuk";
  }
}
let toastTimer = null;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}
function normalizeHp(v) { return String(v || "").replace(/\D/g, ""); }
function isValidHp(v) { return /^(62|0)8\d{7,12}$/.test(normalizeHp(v)); }
function fmtTanggal(iso) {
  const d = new Date(iso); if (isNaN(d)) return "-";
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) +
    " " + d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}
function makeKode(tahun, jenis) {
  const yy = tahun.replace(/\D/g, "").slice(2, 4) + tahun.replace(/\D/g, "").slice(-2);
  const prefix = jenis === "PROPOSAL_TA" ? "TA" : jenis === "UJIAN_TA" ? "UTA" : "PKL";
  return prefix + "-" + yy + "-" + Date.now().toString(36).toUpperCase().slice(-5);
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
  tahun: $("#tahunAkademik"), semester: $("#semester"), prodi: $("#prodi"),
  nim: $("#nim"), nama: $("#nama"), kelas: $("#kelas"), hp: $("#hp"),
  judul: $("#judul"), dosen: $("#dosen"), dosen2: $("#dosen2"), fileProposal: $("#fileProposal"),
  fTahun: $("#filterTahun"), fSemester: $("#filterSemester"), fProdi: $("#filterProdi"), fJenis: $("#filterJenis"),
  fDosen: $("#filterDosen"), search: $("#search")
};

function updateTitle() {
  el.title.textContent =
    "Pendaftaran " + JENIS_LABEL[currentJenis] + " Semester " + el.semester.value +
    " Tahun Akademik " + el.tahun.value;
}
function applyJenisUI() {
  const isTa = currentJenis !== "PKL";
  $("#judulLabel").textContent = currentJenis === "PROPOSAL_TA"
    ? "Judul Proposal Tugas Akhir"
    : currentJenis === "UJIAN_TA"
      ? "Judul Tugas Akhir"
      : "Judul Laporan Praktik Kerja Lapangan (PKL)";
  $("#judulDesc").innerHTML = currentJenis === "PROPOSAL_TA"
    ? "Diisi dengan lengkap dan sesuai dengan Format Penulisan.<br>" +
      "Judul proposal sesuai dokumen proposal yang telah disetujui dosen pembimbing."
    : currentJenis === "UJIAN_TA"
      ? "Diisi dengan lengkap dan sesuai dengan Format Penulisan.<br>" +
        "Judul tugas akhir sesuai dokumen yang telah disetujui dosen pembimbing."
      : "Diisi dengan lengkap dan sesuai dengan Format Penulisan.<br>" +
        "Contoh: <i>Troubleshooting Overheat Engine Unit PC 135F-19MO di PT. ITCI Hutani Manunggal Penajam Paser Utara</i>";
  el.judul.placeholder = currentJenis === "PROPOSAL_TA"
    ? "Tulis judul proposal tugas akhir Anda…"
    : currentJenis === "UJIAN_TA"
      ? "Tulis judul tugas akhir Anda…"
      : "Tulis judul laporan PKL Anda…";
  $("#dosen2Card").hidden = !isTa;
  syncUploadVisibility();
  $("#dosenLabel").textContent = isTa ? "Dosen Pembimbing 1" : "Dosen Pembimbing";
  const uploadLabel = $("#uploadLabel");
  if (uploadLabel) {
    uploadLabel.textContent = currentJenis === "UJIAN_TA"
      ? "Upload File Tugas Akhir"
      : "Upload File Proposal Tugas Akhir";
  }
  const uploadDesc = $("#uploadDesc");
  if (uploadDesc) {
    uploadDesc.textContent = currentJenis === "UJIAN_TA"
      ? "Unggah dokumen tugas akhir dalam format PDF, maksimal 10 MB. Khusus Program Studi Alat Berat RPL."
      : "Unggah dokumen proposal dalam format PDF, maksimal 10 MB.";
  }
  updateTitle();
}
function uploadVisible() {
  if (currentJenis === "UJIAN_TA") return !!el.prodi && el.prodi.value === "Alat Berat RPL";
  return currentJenis === "PROPOSAL_TA";
}
function syncUploadVisibility() {
  const show = uploadVisible();
  $("#uploadCard").hidden = !show;
  if (!show && el.fileProposal) el.fileProposal.value = "";
}
function savePref() {
  localStorage.setItem(PREF_KEY, JSON.stringify({ tahun: el.tahun.value, semester: el.semester.value }));
}

/* ---------- Pilih periode awal: URL param > preferensi terakhir > otomatis ---------- */
function initPeriod() {
  fillYears(el.tahun, false); fillYears(el.fTahun, true);
  fillDosen(el.dosen, false); fillDosen(el.dosen2, false); fillDosen(el.fDosen, true);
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
function loadAllDrafts() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if (!d || typeof d !== "object") return {};
    if (d.nim !== undefined || d.judul !== undefined) return { PKL: d }; // draft format lama
    return d;
  } catch (e) { return {}; }
}
function saveDraft() {
  const all = loadAllDrafts();
  const d = {}; DRAFT_FIELDS.forEach((k) => { d[k] = el[k].value; });
  all[currentJenis] = d;
  localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
}
function loadDraft() {
  DRAFT_FIELDS.forEach((k) => { if (el[k]) el[k].value = ""; });
  const d = loadAllDrafts()[currentJenis];
  if (!d) return;
  DRAFT_FIELDS.forEach((k) => { if (d[k] && el[k]) el[k].value = d[k]; });
}
function clearDraft() {
  const all = loadAllDrafts();
  delete all[currentJenis];
  localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
}

/* ---------- Validasi ---------- */
function setError(id, msg) {
  const input = document.getElementById(id);
  const box = document.querySelector('[data-error-for="' + id + '"]');
  if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
  if (box) { box.textContent = msg || ""; box.classList.toggle("show", !!msg); }
  return !msg;
}
function validateProposalFile() {
  const f = el.fileProposal.files && el.fileProposal.files[0];
  if (!f) return "Upload file tugas akhir (PDF) wajib dilampirkan.";
  if (!(f.type === "application/pdf" || /\.pdf$/i.test(f.name))) return "File harus berformat PDF.";
  if (f.size > 10 * 1024 * 1024) return "Ukuran file maksimal 10 MB.";
  return "";
}
function validate() {
  let ok = true, firstBad = null;
  const check = (id, msg) => { if (!setError(id, msg)) { ok = false; firstBad = firstBad || id; } };
  check("prodi", el.prodi.value ? "" : "Pilih program studi.");
  check("nim", /^\d{1,9}$/.test(el.nim.value.trim()) ? "" : "NIM harus berisi angka saja, maksimal 9 digit.");
  check("nama", el.nama.value.trim().length >= 3 ? "" : "Isi nama lengkap sesuai KTM.");
  check("kelas", el.kelas.value.trim().length >= 2 ? "" : "Isi kelas Anda, mis. 3 AB 1.");
  check("hp", isValidHp(el.hp.value) ? "" : "Nomor HP tidak valid. Gunakan nomor aktif, mis. 081234567890.");
  check("judul", el.judul.value.trim().length >= 10 ? "" : "Tulis judul laporan PKL lengkap (minimal 10 karakter) sesuai format penulisan.");
  check("dosen", el.dosen.value ? "" : "Pilih dosen pembimbing.");
  if (uploadVisible()) check("fileProposal", validateProposalFile());
  if (firstBad) document.getElementById(firstBad).focus();
  return ok;
}

/* ---------- Kirim pendaftaran ---------- */
let lastRecord = null;
function ringkasanText(r) {
  const isTa = jenisOf(r) !== "PKL";
  const lines = [
    "PENDAFTARAN " + JENIS_LABEL[jenisOf(r)].toUpperCase(),
    "Kode: " + r.kode,
    "Jenis Seminar: " + JENIS_LABEL[jenisOf(r)],
    "Tahun Akademik: " + r.tahun + " — Semester " + r.semester,
    "Program Studi: " + (r.prodi || "-"),
    "NIM: " + r.nim,
    "Nama: " + r.nama,
    "Kelas: " + r.kelas,
    "No. HP: " + r.hp,
    "Judul " + (jenisOf(r) === "PROPOSAL_TA" ? "Proposal TA" : jenisOf(r) === "UJIAN_TA" ? "Tugas Akhir" : "PKL") + ": " + r.judul,
    (isTa ? "Dosen Pembimbing 1: " : "Dosen Pembimbing: ") + r.dosen
  ];
  if (isTa && r.dosen2) lines.push("Dosen Pembimbing 2: " + r.dosen2);
  if (isTa && r.file_name) lines.push((jenisOf(r) === "UJIAN_TA" ? "File Tugas Akhir: " : "File Proposal: ") + r.file_name);
  return lines.join("\n");
}
function showSuccess(r) {
  $("#successMsg").textContent = "Terima kasih, " + r.nama + ". Pendaftaran " + JENIS_LABEL[jenisOf(r)] +
    " Anda untuk Tahun Akademik " + r.tahun + " Semester " + r.semester +
    " sudah tersimpan. Simpan kode pendaftaran di bawah ini.";
  const rows = [
    ["Kode pendaftaran", r.kode], ["Jenis Seminar", JENIS_LABEL[jenisOf(r)]],
    ["Tahun Akademik", r.tahun + " — Semester " + r.semester],
    ["Program Studi", r.prodi || "-"],
    ["NIM", r.nim], ["Nama Lengkap", r.nama], ["Kelas", r.kelas], ["No. HP", r.hp],
    [jenisOf(r) === "PROPOSAL_TA" ? "Judul Proposal Tugas Akhir" : jenisOf(r) === "UJIAN_TA" ? "Judul Tugas Akhir" : "Judul Laporan PKL", r.judul],
    [jenisOf(r) !== "PKL" ? "Dosen Pembimbing 1" : "Dosen Pembimbing", r.dosen],
    ...(jenisOf(r) !== "PKL" && r.dosen2 ? [["Dosen Pembimbing 2", r.dosen2]] : []),
    ...(jenisOf(r) !== "PKL" && r.file_name ? [[jenisOf(r) === "UJIAN_TA" ? "File Tugas Akhir" : "File Proposal", r.file_name]] : []),
    ["Waktu daftar", fmtTanggal(r.waktu)]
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
    jenisOf(r) === currentJenis &&
    r.tahun === el.tahun.value && r.semester === el.semester.value);
  if (dupe) {
    setError("nim", "NIM ini sudah terdaftar pada periode yang sama (kode " + dupe.kode + ").");
    toast("NIM sudah terdaftar untuk periode ini.");
    return;
  }
  const rec = {
    id: Date.now() + "-" + Math.random().toString(36).slice(2, 8),
    kode: makeKode(el.tahun.value, currentJenis),
    waktu: new Date().toISOString(),
    jenis: currentJenis,
    tahun: el.tahun.value, semester: el.semester.value, prodi: el.prodi.value,
    nim: nim, nama: el.nama.value.trim().toUpperCase(), kelas: el.kelas.value.trim().toUpperCase(),
    hp: normalizeHp(el.hp.value), judul: el.judul.value.trim().toUpperCase(), dosen: el.dosen.value,
    dosen2: currentJenis !== "PKL" ? el.dosen2.value : "",
    file_path: "", file_name: ""
  };
  const btn = $("#btnSubmit"); btn.disabled = true;
  try {
    if (uploadVisible()) {
      const file = el.fileProposal.files && el.fileProposal.files[0];
      rec.file_name = file.name;
      if (SUPA_MODE) rec.file_path = await supaUpload(file, rec);
    }
    const saved = await apiAdd(rec);
    lastRecord = saved; clearDraft();
    showSuccess(saved); renderAdmin(); 
    toast("Pendaftaran berhasil disimpan.");
  } catch (err) {
    if (err.status === 409) setError("nim", err.message);
    const uploadGagal = uploadVisible() && SUPA_MODE && !rec.file_path;
    toast(err.status === 409 ? err.message :
      uploadGagal ? "Upload file proposal gagal: " + err.message + ". Periksa koneksi, lalu coba lagi."
        : "Gagal menyimpan pendaftaran. Periksa koneksi internet Anda, lalu coba lagi.");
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

/* ---------- PWA: tombol install + service worker ---------- */
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e;
  const b = $("#btnInstall");
  if (b && !window.matchMedia("(display-mode: standalone)").matches) b.hidden = false;
});
$("#btnInstall").addEventListener("click", async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice.catch(() => null);
  deferredInstall = null;
  $("#btnInstall").hidden = true;
});
window.addEventListener("appinstalled", () => {
  deferredInstall = null;
  const b = $("#btnInstall");
  if (b) b.hidden = true;
});
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => { /* abaikan */ });
  });
}

/* ---------- Tampilan: menu utama -> formulir per jenis; admin lewat gerbang ---------- */
function setView(view) {
  if (view === "admin" && !canAccessAdmin()) { openGate(); return; }
  $("#tab-menu").hidden = view !== "menu";
  $("#tab-form").hidden = view !== "form";
  $("#tab-admin").hidden = view !== "admin";
  $("#btnBackToForm").hidden = view === "menu";
  window.scrollTo({ top: 0 });
  if (view === "admin") {
    initData().then(() => { renderAdmin(); updateAdminAuthUI(); })
      .catch(() => toast("Tidak bisa memuat data. Periksa koneksi internet Anda."));
  }
}
function chooseJenis(jenis) {
  currentJenis = (jenis === "PROPOSAL_TA" || jenis === "UJIAN_TA") ? jenis : "PKL";
  $("#successBox").hidden = true;
  el.form.hidden = false;
  applyJenisUI();
  loadDraft();
  setView("form");
  el.nim.focus();
}
$("#menuPkl").addEventListener("click", () => chooseJenis("PKL"));
$("#menuProposalTa").addEventListener("click", () => chooseJenis("PROPOSAL_TA"));
$("#menuUjianTa").addEventListener("click", () => chooseJenis("UJIAN_TA"));
$("#btnOpenAdmin").addEventListener("click", () => setView("admin"));
$("#btnBackToForm").addEventListener("click", () => setView("menu"));

/* ---------- Admin: filter, tabel, ekspor ---------- */
function filtered() {
  if (!canAccessAdmin()) return [];
  const t = el.fTahun.value, s = el.fSemester.value, p = el.fProdi.value, j = el.fJenis.value, d = el.fDosen.value;
  const q = el.search.value.trim().toLowerCase();
  return loadData().filter((r) =>
    (!t || r.tahun === t) && (!s || r.semester === s) && (!p || r.prodi === p) && (!j || jenisOf(r) === j) && (!d || r.dosen === d) &&
    (!q || [r.nim, r.nama, r.kelas, r.hp, r.judul, r.kode, r.dosen2].join(" ").toLowerCase().includes(q)));
}
function renderAdmin() {
  const rows = filtered();
  const tb = $("#tbody");
  tb.innerHTML = rows.map((r, i) =>
    "<tr>" +
    "<td>" + (i + 1) + "</td>" +
    '<td><span class="kode">' + esc(r.kode) + "</span><small>" + esc(fmtTanggal(r.waktu)) + "</small></td>" +
    "<td>" + esc(r.tahun) + "<small>Semester " + esc(r.semester) + "</small></td>" +
    "<td>" + esc(r.prodi || "-") + "</td>" +
    "<td>" + esc(jenisOf(r) === "PROPOSAL_TA" ? "Proposal TA" : jenisOf(r) === "UJIAN_TA" ? "Ujian TA" : "PKL") + "</td>" +
    "<td>" + esc(r.nim) + "</td><td>" + esc(r.nama) + "</td><td>" + esc(r.kelas) + "</td>" +
    "<td>" + esc(r.hp) + "</td><td>" + esc(r.judul) + "</td><td>" + esc(r.dosen) +
    (r.dosen2 ? "<small>Pembimbing 2: " + esc(r.dosen2) + "</small>" : "") + "</td>" +
    "<td>" + (r.file_path
      ? '<button type="button" class="row-edit" data-file="' + esc(r.id) + '">Unduh</button>' +
        (r.file_name ? "<small>" + esc(r.file_name) + "</small>" : "")
      : (r.file_name ? "<small>" + esc(r.file_name) + "</small>" : "—")) + "</td>" +
    '<td class="no-print"><span class="row-actions"><button type="button" class="row-edit" data-edit="' + esc(r.id) + '">Edit</button>' +
    '<button type="button" class="row-del" data-del="' + esc(r.id) + '">Hapus</button></span></td>' +
    "</tr>").join("");
  $("#emptyState").hidden = rows.length > 0;
  if (!rows.length) {
    $("#emptyState").textContent = (!canAccessAdmin())
      ? "Login sebagai admin untuk melihat data pendaftar."
      : "Belum ada pendaftar pada filter ini.";
  }
  $("#statTotal").textContent = rows.length;
  const parts = [];
  if (el.fTahun.value) parts.push("Tahun Akademik " + el.fTahun.value);
  if (el.fSemester.value) parts.push("Semester " + el.fSemester.value);
  if (el.fProdi.value) parts.push(el.fProdi.value);
  if (el.fJenis.value) parts.push(JENIS_LABEL[el.fJenis.value]);
  if (el.fDosen.value) parts.push(el.fDosen.value);
  if (el.search.value.trim()) parts.push('pencarian "' + el.search.value.trim() + '"');
  $("#adminSub").textContent = parts.length ? "Filter: " + parts.join(" · ") : "Semua tahun akademik";
  $("#printTitle").textContent = "Daftar Pendaftar Seminar PKL" + (parts.length ? " — " + parts.join(", ") : "") +
    " (" + rows.length + " pendaftar)";
}
async function downloadFile(rec) {
  if (!canAccessAdmin()) { toast("Login admin terlebih dahulu."); return; }
  if (!SUPA_MODE || !rec.file_path) {
    toast("File tidak tersimpan di server (mode lokal hanya mencatat nama file).");
    return;
  }
  try {
    const token = await supaToken();
    if (!token) { toast("Sesi admin habis. Silakan login ulang."); return; }
    const b = await supaFetch("/storage/v1/object/sign/proposal-ta/" +
      rec.file_path.split("/").map(encodeURIComponent).join("/"),
      { method: "POST", headers: { Authorization: "Bearer " + token }, body: JSON.stringify({ expiresIn: 3600 }) });
    if (!b.signedURL) throw new Error("signed URL kosong");
    window.open(b.signedURL.startsWith("http") ? b.signedURL : supaBase() + b.signedURL, "_blank");
  } catch (err) { toast("Gagal membuat link unduhan file."); }
}
$("#tbody").addEventListener("click", async (e) => {
  const fileBtn = e.target.closest("[data-file]");
  if (fileBtn) {
    const rec = loadData().find((r) => r.id === fileBtn.dataset.file);
    if (rec) downloadFile(rec);
    return;
  }
  const editBtn = e.target.closest("[data-edit]");
  if (editBtn) {
    const rec = loadData().find((r) => r.id === editBtn.dataset.edit);
    if (rec) openEdit(rec);
    return;
  }
  const btn = e.target.closest("[data-del]"); if (!btn) return;
  const target = loadData().find((r) => r.id === btn.dataset.del);
  if (!target || !confirm("Hapus pendaftaran " + target.nama + " (" + target.kode + ")?")) return;
  try { await apiDelete([target.id]); renderAdmin(); toast("Data dihapus."); }
  catch (err) { toast(err.message || "Gagal menghapus data."); }
});
[el.fTahun, el.fSemester, el.fProdi, el.fJenis, el.fDosen, el.search].forEach((n) =>
  n.addEventListener("input", renderAdmin));

$("#btnClearFiltered").addEventListener("click", async () => {
  const rows = filtered();
  if (!rows.length) { toast("Tidak ada data pada filter ini."); return; }
  if (!confirm("Hapus " + rows.length + " data sesuai filter saat ini? Tindakan ini tidak bisa dibatalkan.")) return;
  try {
    await apiDelete(rows.map((r) => r.id));
    renderAdmin(); toast(rows.length + " data dihapus.");
  } catch (err) { toast(err.message || "Gagal menghapus data."); }
});
$("#btnPrint").addEventListener("click", () => {
  if (!canAccessAdmin()) { toast("Login admin terlebih dahulu."); return; }
  window.print();
});

function csvCell(v) {
  const s = String(v == null ? "" : v);
  return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
$("#btnExport").addEventListener("click", () => {
  if (!canAccessAdmin()) { toast("Login admin terlebih dahulu."); return; }
  const rows = filtered();
  if (!rows.length) { toast("Tidak ada data untuk diekspor."); return; }
  const head = ["Kode", "Waktu Daftar", "Tahun Akademik", "Semester", "Program Studi", "Jenis", "NIM", "Nama Lengkap", "Kelas", "No. HP", "Judul Laporan PKL", "Dosen Pembimbing", "Dosen Pembimbing 2", "Nama File"];
  const lines = [head.join(";")].concat(rows.map((r) =>
    [r.kode, fmtTanggal(r.waktu), r.tahun, r.semester, r.prodi || "", JENIS_LABEL[jenisOf(r)], r.nim, r.nama, r.kelas, r.hp, r.judul, r.dosen, r.dosen2 || "", r.file_name || ""]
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
el.prodi.addEventListener("change", () => {
  syncUploadVisibility();
  if ($("#uploadCard").hidden) setError("fileProposal", "");
});
el.form.addEventListener("input", saveDraft);

/* Format isian: NIM & No. HP angka saja; nama/kelas/judul huruf kapital */
function forceDigits(id, maxLen) {
  const n = document.getElementById(id);
  n.addEventListener("input", () => {
    let v = n.value.replace(/\D/g, "");
    if (maxLen) v = v.slice(0, maxLen);
    if (v !== n.value) n.value = v;
  });
}
function forceUpper(id) {
  const n = document.getElementById(id);
  n.addEventListener("input", () => { n.value = n.value.toUpperCase(); });
}
forceDigits("nim", 9); forceDigits("editNim", 9);
forceDigits("hp"); forceDigits("editHp");
["nama", "kelas", "judul", "editNama", "editKelas", "editJudul"].forEach(forceUpper);

/* ---------- Edit pendaftaran (khusus admin) ---------- */
let editingId = null;
function openEdit(r) {
  editingId = r.id;
  const set = (id, v) => { document.getElementById(id).value = v == null ? "" : v; };
  set("editTahun", r.tahun); set("editSemester", r.semester); set("editProdi", r.prodi || "");
  set("editNim", r.nim); set("editNama", r.nama);
  set("editKelas", r.kelas); set("editHp", r.hp);
  set("editJudul", r.judul); set("editDosen", r.dosen); set("editDosen2", r.dosen2 || "");
  ["editTahun", "editSemester", "editProdi", "editNim", "editNama", "editKelas", "editHp", "editJudul", "editDosen", "editDosen2"]
    .forEach((id) => setError(id, ""));
  $("#editKode").textContent = r.kode || "";
  $("#editBox").hidden = false;
  $("#editBox").scrollIntoView({ behavior: "smooth", block: "start" });
  $("#editNama").focus();
}
function closeEdit() { editingId = null; $("#editBox").hidden = true; }
function validateEdit() {
  let ok = true, first = null;
  const v = (id) => document.getElementById(id).value;
  const check = (id, msg) => { if (!setError(id, msg)) { ok = false; first = first || id; } };
  check("editNim", /^\d{1,9}$/.test(v("editNim").trim()) ? "" : "NIM harus berisi angka saja, maksimal 9 digit.");
  check("editNama", v("editNama").trim().length >= 3 ? "" : "Isi nama lengkap.");
  check("editKelas", v("editKelas").trim().length >= 2 ? "" : "Isi kelas.");
  check("editHp", isValidHp(v("editHp")) ? "" : "Nomor HP tidak valid.");
  check("editJudul", v("editJudul").trim().length >= 10 ? "" : "Judul minimal 10 karakter.");
  check("editDosen", v("editDosen") ? "" : "Pilih dosen pembimbing.");
  check("editProdi", v("editProdi") ? "" : "Pilih program studi.");
  if (first) document.getElementById(first).focus();
  return ok;
}
$("#btnEditCancel").addEventListener("click", closeEdit);
$("#btnEditSave").addEventListener("click", async () => {
  if (!editingId) return;
  if (!canAccessAdmin()) { toast("Login admin terlebih dahulu."); return; }
  if (!validateEdit()) { toast("Periksa isian yang ditandai."); return; }
  const orig = loadData().find((r) => r.id === editingId);
  if (!orig) { closeEdit(); return; }
  const rec = Object.assign({}, orig, {
    tahun: $("#editTahun").value, semester: $("#editSemester").value, prodi: $("#editProdi").value,
    nim: $("#editNim").value.trim(), nama: $("#editNama").value.trim().toUpperCase(),
    kelas: $("#editKelas").value.trim().toUpperCase(), hp: normalizeHp($("#editHp").value),
    judul: $("#editJudul").value.trim().toUpperCase(), dosen: $("#editDosen").value,
    dosen2: $("#editDosen2").value
  });
  const dupe = loadData().find((r) => r.id !== rec.id &&
    jenisOf(r) === jenisOf(rec) &&
    r.nim.toLowerCase() === rec.nim.toLowerCase() &&
    r.tahun === rec.tahun && r.semester === rec.semester);
  if (dupe) { setError("editNim", "NIM ini sudah dipakai pendaftaran lain pada periode yang sama."); return; }
  const btn = $("#btnEditSave"); btn.disabled = true;
  try {
    await apiUpdate(rec);
    closeEdit(); renderAdmin();
    toast("Perubahan disimpan.");
  } catch (err) {
    if (err.status === 409) setError("editNim", err.message);
    toast(err.status === 409 ? err.message : (err.message || "Gagal menyimpan perubahan."));
  } finally { btn.disabled = false; }
});

/* ---------- Import CSV (khusus admin) ---------- */
function parseCsv(text) {
  text = String(text || "").replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/)[0] || "";
  const delim = firstLine.includes(";") ? ";" : ",";
  const rows = []; let row = [], cur = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === delim) { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c !== "\r") cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}
function parseWaktuId(s) {
  const bln = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
  const m = String(s || "").match(/(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})(?:\s+(\d{1,2})[.:](\d{2}))?/);
  if (m) {
    const mi = bln[m[2].toLowerCase().slice(0, 3)];
    if (mi !== undefined) return new Date(+m[3], mi, +m[1], +(m[4] || 0), +(m[5] || 0));
  }
  const t = Date.parse(s);
  return isNaN(t) ? null : new Date(t);
}
const HEADER_MAP = {
  tahunakademik: "tahun", tahun: "tahun", semester: "semester", prodi: "prodi", programstudi: "prodi", nim: "nim",
  namalengkap: "nama", nama: "nama", kelas: "kelas",
  nohp: "hp", hp: "hp", telepon: "hp",
  judullaporanpkl: "judul", judul: "judul", judulpkl: "judul",
  dosenpembimbing: "dosen", dosen: "dosen", kode: "kode",
  dosenpembimbing2: "dosen2", pembimbing2: "dosen2", dosen2: "dosen2",
  namafile: "file_name", file: "file_name", filepath: "file_path",
  jenis: "jenis", jenisseminar: "jenis", jenispendaftaran: "jenis",
  waktudaftar: "waktu", waktu: "waktu"
};
$("#importFile").addEventListener("change", async (e) => {
  const input = e.target, file = input.files && input.files[0];
  if (!file) return;
  try {
    if (!canAccessAdmin()) { toast("Login admin terlebih dahulu untuk import."); return; }
    const rows = parseCsv(await file.text());
    if (rows.length < 2) { toast("File CSV kosong atau tidak terbaca."); return; }
    const headers = rows[0].map((h) =>
      HEADER_MAP[String(h || "").toLowerCase().replace(/[^a-z0-9]/g, "")] || null);
    const required = ["tahun", "semester", "nim", "nama", "kelas", "hp", "judul", "dosen"];
    const missing = required.filter((f) => !headers.includes(f));
    if (missing.length) {
      toast("Kolom CSV tidak lengkap (hilang: " + missing.join(", ") + "). Gunakan file hasil Ekspor CSV.");
      return;
    }
    const pick = (row, f) => {
      const i = headers.indexOf(f);
      return i >= 0 ? String(row[i] || "").trim() : "";
    };
    const seen = new Set(loadData().map((r) =>
      jenisOf(r) + "|" + r.nim.toLowerCase() + "|" + r.tahun + "|" + r.semester));
    let ok = 0, skip = 0;
    for (const row of rows.slice(1)) {
      const d = {}; required.forEach((f) => { d[f] = pick(row, f); });
      const jns = normalizeJenis(pick(row, "jenis"));
      const key = jns + "|" + d.nim.toLowerCase() + "|" + d.tahun + "|" + d.semester;
      const prodiNorm = normalizeProdi(pick(row, "prodi"));
      const valid = required.every((f) => d[f]) && prodiNorm !== null &&
        /^\d{1,9}$/.test(d.nim) &&
        /^\d{4}\/\d{4}$/.test(d.tahun) &&
        (d.semester === "Ganjil" || d.semester === "Genap") &&
        isValidHp(d.hp) && d.judul.length >= 10 && d.nama.length >= 3;
      if (!valid || seen.has(key)) { skip++; continue; }
      const wt = parseWaktuId(pick(row, "waktu"));
      const rec = {
        id: Date.now() + "-" + Math.random().toString(36).slice(2, 8),
        kode: makeKode(d.tahun, jns),
        waktu: wt ? wt.toISOString() : new Date().toISOString(),
        jenis: jns,
        tahun: d.tahun, semester: d.semester, prodi: prodiNorm, nim: d.nim,
        nama: d.nama.toUpperCase(), kelas: d.kelas.toUpperCase(),
        hp: normalizeHp(d.hp), judul: d.judul.toUpperCase(), dosen: d.dosen,
        dosen2: pick(row, "dosen2"), file_name: pick(row, "file_name"), file_path: pick(row, "file_path")
      };
      try { await apiAdd(rec); seen.add(key); ok++; }
      catch (err) { skip++; }
    }
    renderAdmin();
    toast("Import selesai: " + ok + " berhasil, " + skip + " dilewati (duplikat / data tidak valid).");
  } finally { input.value = ""; }
});

/* ---------- Gerbang login admin (dialog, tampil sebelum panel dibuka) ---------- */
function openGate() {
  const d = $("#adminGate");
  if (!d || d.open) return;
  if (SUPA_MODE) {
    $("#gateTitle").textContent = "Login admin";
    $("#gateHint").textContent =
      "Panel data pendaftar hanya untuk admin. Formulir pendaftaran di halaman ini bisa diisi siapa saja tanpa login.";
    $("#gateEmailWrap").hidden = false;
    $("#gateConfirmWrap").hidden = true;
    $("#btnGateSubmit").textContent = "Masuk";
  } else {
    const setup = localNeedSetup();
    $("#gateTitle").textContent = setup ? "Buat password admin" : "Login admin";
    $("#gateHint").textContent = setup
      ? "Pertama kali membuka panel admin: buat password admin untuk browser ini (minimal 6 karakter)."
      : "Panel data pendaftar hanya untuk admin. Masukkan password admin untuk membuka.";
    $("#gateEmailWrap").hidden = true;
    $("#gateConfirmWrap").hidden = !setup;
    $("#btnGateSubmit").textContent = setup ? "Buat & masuk" : "Masuk";
  }
  $("#gatePassword").value = "";
  $("#gateConfirm").value = "";
  d.showModal();
  (SUPA_MODE ? $("#gateEmail") : $("#gatePassword")).focus();
}
$("#btnGateCancel").addEventListener("click", () => $("#adminGate").close());
$("#btnGateSubmit").addEventListener("click", async () => {
  const btn = $("#btnGateSubmit"); btn.disabled = true;
  try {
    if (SUPA_MODE) {
      const email = supaEmailFromUsername($("#gateEmail").value), pw = $("#gatePassword").value;
      if (!email || !pw) { toast("Isi username dan password admin."); return; }
      await supaSignIn(email, pw);
      $("#gatePassword").value = "";
      toast("Login admin berhasil.");
    } else {
      if (!(await localAdminAuth($("#gatePassword").value, $("#gateConfirm").value))) return;
      toast("Login admin berhasil.");
    }
    $("#adminGate").close();
    updateAdminAuthUI();
    setView("admin");
  } catch (err) {
    toast("Login gagal. Periksa kembali email/password admin.");
  } finally { btn.disabled = false; }
});
["gateEmail", "gatePassword", "gateConfirm"].forEach((id) => {
  document.getElementById(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); $("#btnGateSubmit").click(); }
  });
});
$("#btnLocalLogin").addEventListener("click", async () => {
  if (await localAdminAuth($("#localPassword").value, $("#localPasswordConfirm").value)) {
    renderAdmin();
    toast("Login admin berhasil.");
  }
});
$("#btnLocalLogout").addEventListener("click", () => {
  adminUnlocked = false;
  updateAdminAuthUI();
  renderAdmin();
  setView("menu");
  toast("Anda sudah keluar dari mode admin.");
});
["localPassword", "localPasswordConfirm"].forEach((id) => {
  document.getElementById(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); $("#btnLocalLogin").click(); }
  });
});

/* ---------- Login admin (mode Supabase) ---------- */
$("#btnAdminLogin").addEventListener("click", async () => {
  const email = supaEmailFromUsername($("#adminEmail").value), pw = $("#adminPassword").value;
  if (!email || !pw) { toast("Isi username dan password admin."); return; }
  const btn = $("#btnAdminLogin"); btn.disabled = true;
  try {
    await supaSignIn(email, pw);
    $("#adminPassword").value = "";
    await initData();
    updateAdminAuthUI(); renderAdmin(); 
    toast("Login admin berhasil.");
  } catch (err) { toast("Login gagal. Periksa kembali email/password admin."); }
  finally { btn.disabled = false; }
});
$("#btnAdminLogout").addEventListener("click", async () => {
  await supaSignOut();
  updateAdminAuthUI(); renderAdmin();
  setView("menu");
  toast("Anda sudah keluar dari akun admin.");
});
["adminEmail", "adminPassword"].forEach((id) => {
  document.getElementById(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); $("#btnAdminLogin").click(); }
  });
});

/* ---------- Mulai ---------- */
initPeriod();
const jenisParam = (new URLSearchParams(location.search).get("jenis") || "").toUpperCase();
if (jenisParam.includes("UJIAN")) currentJenis = "UJIAN_TA";
else if (jenisParam.includes("PROPOSAL") || jenisParam === "TA") currentJenis = "PROPOSAL_TA";
applyJenisUI();
loadDraft();
if (jenisParam) setView("form");
fillYears($("#editTahun"), false);
fillDosen($("#editDosen"), false);
fillDosen($("#editDosen2"), false);
const storageNote = $("#storageNote");
if (storageNote) {
  storageNote.textContent = SUPA_MODE
    ? "Mode Supabase: pendaftaran tersimpan terpusat di cloud dan bisa diisi dari mana saja. Draft isian tetap tersimpan otomatis di perangkat ini."
    : "Mode lokal: data hanya tersimpan di browser ini dan panel admin terkunci password admin. Isi supabase-config.js agar data terpusat di Supabase.";
}
updateAdminAuthUI();
initData().then(() => { renderAdmin(); updateAdminAuthUI(); })
  .catch(() => {
    renderAdmin();
    if (SUPA_MODE) toast("Tidak bisa terhubung ke Supabase. Periksa koneksi/config Anda.");
  });
