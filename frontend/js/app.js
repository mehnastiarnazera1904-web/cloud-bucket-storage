import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const firebaseConfig = {
  apiKey: "AIzaSyBJgBTudHu7K9kDn6Vg2udM3mFPF0VL5Ow",
  authDomain: "cloud-bucket-akademik.firebaseapp.com",
  projectId: "cloud-bucket-akademik",
  storageBucket: "cloud-bucket-akademik.firebasestorage.app",
  messagingSenderId: "97132903135",
  appId: "1:97132903135:web:1d9300c51b318b7ee1c76a",
  measurementId: "G-SL8B2RP0BC"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const googleProvider = new GoogleAuthProvider();

const PRESET_ACCOUNTS = {
  admin: {
    email: 'admin.cloud@ac.id',
    password: 'admin123',
    label: 'Email Admin'
  },
  mahasiswa: {
    email: 'mahasiswa@akademik.ac.id',
    password: 'mahasiswa123',
    label: 'Email Mahasiswa'
  }
};

const state = {
  user: null,
  role: 'mahasiswa',
  buckets: [],
  activeBucket: null,
  currentFolder: '',
  folders: [],
  files: [],
  totalAllFiles: 0,
  searchQuery: '',
  searchResults: []
};

const els = {
  authLoading: document.getElementById('authLoading'),
  authPage: document.getElementById('authPage'),
  appContainer: document.getElementById('appContainer'),
  btnPresetAdmin: document.getElementById('btnPresetAdmin'),
  btnPresetMahasiswa: document.getElementById('btnPresetMahasiswa'),
  btnGoogleLogin: document.getElementById('btnGoogleLogin'),
  authForm: document.getElementById('authForm'),
  authEmailLabel: document.getElementById('authEmailLabel'),
  authEmail: document.getElementById('authEmail'),
  authPassword: document.getElementById('authPassword'),
  authPassHint: document.getElementById('authPassHint'),
  btnTogglePassword: document.getElementById('btnTogglePassword'),
  rememberMe: document.getElementById('rememberMe'),
  btnEmailSubmit: document.getElementById('btnEmailSubmit'),
  authErrorMsg: document.getElementById('authErrorMsg'),
  authInfoMsg: document.getElementById('authInfoMsg'),

  userProfileBox: document.getElementById('userProfileBox'),
  userAvatar: document.getElementById('userAvatar'),
  userName: document.getElementById('userName'),
  userEmail: document.getElementById('userEmail'),
  userRoleBadge: document.getElementById('userRoleBadge'),
  btnManageUsers: document.getElementById('btnManageUsers'),
  roleNotice: document.getElementById('roleNotice'),
  btnLogout: document.getElementById('btnLogout'),

  bucketList: document.getElementById('bucketList'),
  storageSummary: document.getElementById('storageSummary'),
  storageSummaryPercent: document.getElementById('storageSummaryPercent'),
  storageProgressBar: document.getElementById('storageProgressBar'),
  breadcrumb: document.getElementById('breadcrumb'),
  bucketDescription: document.getElementById('bucketDescription'),
  statActiveBucket: document.getElementById('statActiveBucket'),
  statFolders: document.getElementById('statFolders'),
  statFiles: document.getElementById('statFiles'),
  statTotalAllFiles: document.getElementById('statTotalAllFiles'),
  dropZone: document.getElementById('dropZone'),
  dropZoneText: document.getElementById('dropZoneText'),
  contentArea: document.getElementById('contentArea'),
  searchInput: document.getElementById('searchInput'),
  btnClearSearch: document.getElementById('btnClearSearch'),
  btnOpenCreateBucket: document.getElementById('btnOpenCreateBucket'),
  btnOpenCreateFolder: document.getElementById('btnOpenCreateFolder'),
  btnTriggerUpload: document.getElementById('btnTriggerUpload'),
  btnDeleteBucket: document.getElementById('btnDeleteBucket'),
  fileInput: document.getElementById('fileInput'),
  modalCreateBucket: document.getElementById('modalCreateBucket'),
  formCreateBucket: document.getElementById('formCreateBucket'),
  inputBucketName: document.getElementById('inputBucketName'),
  inputBucketDesc: document.getElementById('inputBucketDesc'),
  modalCreateFolder: document.getElementById('modalCreateFolder'),
  formCreateFolder: document.getElementById('formCreateFolder'),
  inputFolderName: document.getElementById('inputFolderName'),
  targetFolderHint: document.getElementById('targetFolderHint'),
  modalManageUsers: document.getElementById('modalManageUsers'),
  userRolesList: document.getElementById('userRolesList'),
  toastContainer: document.getElementById('toastContainer')
};

function isAdmin() {
  return state.role === 'admin';
}

// ================= UTILITAS =================
function escapeHtml(text = '') {
  const div = document.createElement('div');
  div.textContent = String(text);
  return div.innerHTML;
}

function formatBytes(bytes = 0) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const value = bytes / Math.pow(k, i);
  return `${value % 1 === 0 ? value : value.toFixed(1)} ${sizes[i]}`;
}

function formatDate(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3600);
}

function clearAuthMessages() {
  els.authErrorMsg.textContent = '';
  els.authErrorMsg.classList.add('hidden');
  els.authInfoMsg.textContent = '';
  els.authInfoMsg.classList.add('hidden');
}

function showAuthError(message) {
  els.authErrorMsg.textContent = message;
  els.authErrorMsg.classList.remove('hidden');
}

function translateFirebaseAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email atau password tidak sesuai. Pastikan password di Firebase Authentication adalah admin123 / mahasiswa123.';
    case 'auth/popup-closed-by-user':
      return 'Popup login Google ditutup sebelum selesai.';
    case 'auth/operation-not-allowed':
      return 'Login Email/Password belum diaktifkan di Firebase Console.';
    case 'auth/unauthorized-domain':
      return 'Domain ini belum didaftarkan di Authorized domains pada Firebase Console.';
    default:
      return err?.message || 'Terjadi kesalahan saat proses autentikasi.';
  }
}

async function authFetch(url, options = {}) {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sesi berakhir, silakan login ulang.');
  }
  const token = await currentUser.getIdToken();
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    throw new Error('Akses ditolak (401). Silakan masuk ulang.');
  }
  return response;
}

async function authJson(url, options = {}) {
  const res = await authFetch(url, options);
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Endpoint ${url} tidak mengembalikan JSON valid.`);
  }
  if (!res.ok) {
    throw new Error(data.error || 'Terjadi kesalahan pada permintaan server.');
  }
  return data;
}

// ================= RBAC UI =================
function applyRoleUI() {
  const adminRole = isAdmin();

  if (els.userRoleBadge) {
    els.userRoleBadge.textContent = adminRole ? 'Admin' : 'Mahasiswa';
    els.userRoleBadge.classList.toggle('role-admin', adminRole);
    els.userRoleBadge.classList.toggle('role-mahasiswa', !adminRole);
  }

  if (els.btnManageUsers) {
    els.btnManageUsers.classList.toggle('hidden', !adminRole);
  }
  if (els.btnOpenCreateBucket) {
    els.btnOpenCreateBucket.classList.toggle('hidden', !adminRole);
  }
  if (els.btnDeleteBucket) {
    els.btnDeleteBucket.classList.toggle('hidden', !adminRole);
  }
  if (els.btnOpenCreateFolder) {
    els.btnOpenCreateFolder.classList.toggle('hidden', !adminRole);
  }
  if (els.roleNotice) {
    els.roleNotice.classList.toggle('hidden', adminRole);
  }

  if (els.btnTriggerUpload) {
    els.btnTriggerUpload.classList.remove('hidden');
  }
  if (els.dropZone) {
    els.dropZone.classList.remove('hidden');
  }
}

async function loadUserRole() {
  try {
    const data = await authJson('/api/me');
    const serverRole = data?.user?.role === 'admin' ? 'admin' : 'mahasiswa';
    state.role = serverRole;
  } catch (err) {
    state.role = 'mahasiswa';
    showToast(err.message, 'error');
  }
  applyRoleUI();
}

// ================= INTERAKSI HALAMAN LOGIN =================
const FEATURE_PREVIEWS = {
  buckets: {
    title: 'Preview: 5 Bucket Akademik Siap Pakai',
    chips: ['bucket-akademik', 'bucket-dosen', 'bucket-materi', 'bucket-administrasi', 'bucket-arsip']
  },
  folders: {
    title: 'Preview: Struktur Folder Terorganisir',
    chips: ['Data_Mahasiswa', 'Data_Nilai', 'Kartu_Rencana_Studi', 'RPS', 'Modul_Perkuliahan']
  },
  upload: {
    title: 'Preview: Format Unggah Tervalidasi (Maks. 20 MB)',
    chips: ['PDF (.pdf)', 'Word (.docx)', 'Excel (.xlsx)', 'Gambar (.jpg)']
  },
  search: {
    title: 'Preview: Pencarian Instan Lintas Bucket',
    chips: ['Cari nama file...', 'Tampilkan lokasi bucket/folder', 'Tombol Buka Lokasi & Unduh']
  }
};

const bentoButtons = document.querySelectorAll('.auth-bento-item[data-feature]');
const previewTitleEl = document.getElementById('featurePreviewTitle');
const previewChipsEl = document.getElementById('featurePreviewChips');
const btnPreviewToLogin = document.getElementById('btnPreviewToLogin');

bentoButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.feature;
    const info = FEATURE_PREVIEWS[key];
    if (!info) return;

    bentoButtons.forEach((item) => item.classList.remove('active'));
    btn.classList.add('active');

    if (previewTitleEl) previewTitleEl.textContent = info.title;
    if (previewChipsEl) {
      previewChipsEl.innerHTML = info.chips
        .map((label) => `<span class="preview-chip">${escapeHtml(label)}</span>`)
        .join('');
    }
  });
});

if (btnPreviewToLogin) {
  btnPreviewToLogin.addEventListener('click', () => {
    els.authEmail.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => els.btnEmailSubmit?.focus(), 250);
  });
}

function selectPresetAccount(role, focusButton = true) {
  const preset = PRESET_ACCOUNTS[role];
  if (!preset) return;

  const isAdminPreset = role === 'admin';
  if (els.btnPresetAdmin) {
    els.btnPresetAdmin.classList.toggle('active', isAdminPreset);
    els.btnPresetAdmin.setAttribute('aria-selected', String(isAdminPreset));
  }
  if (els.btnPresetMahasiswa) {
    els.btnPresetMahasiswa.classList.toggle('active', !isAdminPreset);
    els.btnPresetMahasiswa.setAttribute('aria-selected', String(!isAdminPreset));
  }
  if (els.authEmailLabel) {
    els.authEmailLabel.textContent = preset.label;
  }
  if (els.authPassHint) {
    els.authPassHint.textContent = `Pass: ${preset.password}`;
  }

  els.authEmail.value = preset.email;
  els.authPassword.value = preset.password;
  els.authPassword.type = 'password';
  if (els.btnTogglePassword) {
    els.btnTogglePassword.textContent = 'Lihat';
  }

  clearAuthMessages();
  if (focusButton && els.btnEmailSubmit) {
    els.btnEmailSubmit.focus();
  }
}

if (els.btnPresetAdmin) {
  els.btnPresetAdmin.addEventListener('click', () => selectPresetAccount('admin', true));
}
if (els.btnPresetMahasiswa) {
  els.btnPresetMahasiswa.addEventListener('click', () => selectPresetAccount('mahasiswa', true));
}

if (els.btnTogglePassword && els.authPassword) {
  els.btnTogglePassword.addEventListener('click', () => {
    const isHidden = els.authPassword.type === 'password';
    els.authPassword.type = isHidden ? 'text' : 'password';
    els.btnTogglePassword.textContent = isHidden ? 'Sembunyikan' : 'Lihat';
  });
}

els.btnGoogleLogin.addEventListener('click', async () => {
  clearAuthMessages();
  els.btnGoogleLogin.disabled = true;
  try {
    const persistence = els.rememberMe?.checked
      ? browserLocalPersistence
      : browserSessionPersistence;
    await setPersistence(auth, persistence);
    await signInWithPopup(auth, googleProvider);
    showToast('Berhasil masuk dengan Google.', 'success');
  } catch (err) {
    showAuthError(translateFirebaseAuthError(err));
  } finally {
    els.btnGoogleLogin.disabled = false;
  }
});

els.authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAuthMessages();

  const email = els.authEmail.value.trim();
  const password = els.authPassword.value;

  if (!email || !password) {
    showAuthError('Email dan password wajib diisi.');
    return;
  }

  els.btnEmailSubmit.disabled = true;
  els.btnEmailSubmit.textContent = 'MEMPROSES...';

  try {
    const persistence = els.rememberMe?.checked
      ? browserLocalPersistence
      : browserSessionPersistence;
    await setPersistence(auth, persistence);
    await signInWithEmailAndPassword(auth, email, password);
    showToast('Berhasil masuk ke akun Anda.', 'success');
  } catch (err) {
    showAuthError(translateFirebaseAuthError(err));
  } finally {
    els.btnEmailSubmit.disabled = false;
    els.btnEmailSubmit.textContent = 'MASUK KE DASHBOARD';
  }
});

els.btnLogout.addEventListener('click', async () => {
  try {
    await signOut(auth);
    state.role = 'mahasiswa';
    state.buckets = [];
    state.activeBucket = null;
    state.currentFolder = '';
    state.folders = [];
    state.files = [];
    state.searchQuery = '';
    state.searchResults = [];
    els.searchInput.value = '';
    els.btnClearSearch.classList.add('hidden');
    selectPresetAccount('admin', false);
    showToast('Anda telah keluar dari akun.', 'info');
  } catch (err) {
    showToast(`Gagal keluar: ${err.message}`, 'error');
  }
});

// Sinkronkan preset default saat halaman pertama kali dibuka
selectPresetAccount('admin', false);

onAuthStateChanged(auth, async (user) => {
  els.authLoading.classList.add('hidden');
  state.user = user;

  if (user) {
    els.authPage.classList.add('hidden');
    els.appContainer.classList.remove('hidden');

    els.userProfileBox.classList.remove('hidden');
    els.userName.textContent = user.displayName || (user.email ? user.email.split('@')[0] : 'Pengguna');
    els.userEmail.textContent = user.email || '-';
    els.userAvatar.src = user.photoURL || '/assets/bucket-logo.jpg';

    await loadUserRole();
    await loadBuckets();
  } else {
    state.role = 'mahasiswa';
    els.appContainer.classList.add('hidden');
    els.authPage.classList.remove('hidden');
    els.userProfileBox.classList.add('hidden');
  }
});

// ================= MODAL =================
function openModal(id) {
  document.getElementById(id)?.classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.close));
});

document.querySelectorAll('.modal').forEach((modal) => {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal:not(.hidden)').forEach((m) => m.classList.add('hidden'));
  }
});

// ================= KELOLA ROLE PENGGUNA (KHUSUS ADMIN) =================
async function openManageUsersModal() {
  if (!isAdmin()) {
    showToast('Hanya Admin yang dapat mengelola role pengguna.', 'error');
    return;
  }
  els.userRolesList.innerHTML = `<div class="role-empty">Memuat daftar pengguna...</div>`;
  openModal('modalManageUsers');

  try {
    const data = await authJson('/api/users');
    const users = Array.isArray(data.users) ? data.users : [];
    if (!users.length) {
      els.userRolesList.innerHTML = `<div class="role-empty">Belum ada pengguna terdaftar.</div>`;
      return;
    }

    els.userRolesList.innerHTML = users
      .map((u) => {
        const isSelf = u.uid === state.user?.uid;
        return `
          <div class="user-role-row">
            <div class="user-role-meta">
              <strong>${escapeHtml(u.displayName || 'Pengguna')}${isSelf ? ' (Anda)' : ''}</strong>
              <span>${escapeHtml(u.email || u.uid)}</span>
            </div>
            <select class="role-select" data-uid="${escapeHtml(u.uid)}" ${isSelf ? 'disabled' : ''}>
              <option value="mahasiswa" ${u.role === 'mahasiswa' ? 'selected' : ''}>Mahasiswa</option>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
            </select>
          </div>
        `;
      })
      .join('');

    els.userRolesList.querySelectorAll('.role-select').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const uid = sel.dataset.uid;
        const newRole = sel.value;
        sel.disabled = true;
        try {
          const res = await authJson(`/api/users/${encodeURIComponent(uid)}/role`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: newRole })
          });
          showToast(res.message || 'Role diperbarui.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
          sel.value = newRole === 'admin' ? 'mahasiswa' : 'admin';
        } finally {
          sel.disabled = false;
        }
      });
    });
  } catch (err) {
    els.userRolesList.innerHTML = `<div class="role-empty">${escapeHtml(err.message)}</div>`;
  }
}

if (els.btnManageUsers) {
  els.btnManageUsers.addEventListener('click', openManageUsersModal);
}

// ================= LOAD BUCKETS & CONTENTS =================
async function loadBuckets(preferredBucket = null, keepFolder = false) {
  try {
    const data = await authJson('/api/buckets');
    const buckets = Array.isArray(data.buckets) ? data.buckets : [];
    state.buckets = buckets;
    state.totalAllFiles = data.totalFiles || 0;

    renderBuckets();
    updateStorageSummary(buckets, data.totalSize || 0);

    const target =
      preferredBucket && buckets.some((b) => b.name === preferredBucket)
        ? preferredBucket
        : state.activeBucket && buckets.some((b) => b.name === state.activeBucket)
          ? state.activeBucket
          : buckets[0]?.name || null;

    if (target) {
      const nextFolder = keepFolder && target === state.activeBucket ? state.currentFolder : '';
      await selectBucket(target, nextFolder);
    } else {
      state.activeBucket = null;
      state.currentFolder = '';
      state.folders = [];
      state.files = [];
      renderBreadcrumb();
      renderStats();
      els.contentArea.innerHTML = isAdmin()
        ? `<div class="empty-state">Belum ada bucket. Klik <strong>+ Buat Bucket Baru</strong> untuk memulai.</div>`
        : `<div class="empty-state">Belum ada bucket yang tersedia. Hubungi Admin untuk membuat bucket.</div>`;
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function updateStorageSummary(buckets, totalSize) {
  const maxQuotaBytes = 500 * 1024 * 1024;
  const percent = Math.min(100, Math.round((totalSize / maxQuotaBytes) * 100));
  els.storageSummaryPercent.textContent = `${percent}%`;
  els.storageProgressBar.style.width = `${Math.max(percent, totalSize > 0 ? 4 : 0)}%`;
  els.storageSummary.textContent = `${formatBytes(totalSize)} di ${buckets.length} bucket`;
}

function renderBuckets() {
  if (!state.buckets.length) {
    els.bucketList.innerHTML = `<div style="padding: 12px; font-size: 12px; color: var(--text-sub);">Belum ada bucket.</div>`;
    return;
  }

  els.bucketList.innerHTML = state.buckets
    .map((b) => {
      const isActive = b.name === state.activeBucket;
      return `
        <div class="bucket-item ${isActive ? 'active' : ''}" data-bucket="${escapeHtml(b.name)}" role="listitem">
          <div class="bucket-name-wrap">
            <span class="bucket-dot"></span>
            <span>${escapeHtml(b.name)}</span>
          </div>
          <span class="bucket-item-meta">${b.fileCount || 0} file</span>
        </div>
      `;
    })
    .join('');

  els.bucketList.querySelectorAll('.bucket-item').forEach((item) => {
    item.addEventListener('click', () => {
      const name = item.dataset.bucket;
      state.searchQuery = '';
      els.searchInput.value = '';
      els.btnClearSearch.classList.add('hidden');
      selectBucket(name, '');
    });
  });
}

async function selectBucket(bucketName, folderPath = '') {
  state.activeBucket = bucketName;
  state.currentFolder = folderPath;
  renderBuckets();
  await loadContents();
}

async function loadContents() {
  if (!state.activeBucket) return;
  try {
    const query = state.currentFolder ? `?folder=${encodeURIComponent(state.currentFolder)}` : '';
    const data = await authJson(
      `/api/buckets/${encodeURIComponent(state.activeBucket)}/contents${query}`
    );

    state.currentFolder = data.currentFolder || '';
    state.folders = Array.isArray(data.folders) ? data.folders : [];
    state.files = Array.isArray(data.files) ? data.files : [];

    const activeObj = state.buckets.find((b) => b.name === state.activeBucket);
    els.bucketDescription.textContent = data.description || activeObj?.description || '';
    const loc = state.currentFolder ? `${state.activeBucket}/${state.currentFolder}` : `${state.activeBucket}/`;
    els.dropZoneText.textContent = `Seret file ke sini untuk mengunggah ke ${loc}`;

    renderBreadcrumb();
    renderStats();
    renderContents();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderBreadcrumb() {
  if (!state.activeBucket) {
    els.breadcrumb.textContent = 'Tidak ada bucket aktif';
    return;
  }

  const parts = state.currentFolder ? state.currentFolder.split('/').filter(Boolean) : [];
  let html = `<span class="crumb-link" data-folder="">${escapeHtml(state.activeBucket)}</span>`;

  let acc = '';
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    html += `<span class="crumb-sep">/</span><span class="crumb-link" data-folder="${escapeHtml(acc)}">${escapeHtml(part)}</span>`;
  }

  els.breadcrumb.innerHTML = html;
  els.breadcrumb.querySelectorAll('.crumb-link').forEach((el) => {
    el.addEventListener('click', () => {
      state.searchQuery = '';
      els.searchInput.value = '';
      els.btnClearSearch.classList.add('hidden');
      selectBucket(state.activeBucket, el.dataset.folder || '');
    });
  });
}

function renderStats() {
  els.statActiveBucket.textContent = state.activeBucket || '-';
  els.statFolders.textContent = `${state.folders.length} folder`;
  els.statFiles.textContent = `${state.files.length} file`;
  els.statTotalAllFiles.textContent = `${state.totalAllFiles} file`;
}

function renderContents() {
  if (state.searchQuery) {
    renderSearchResults();
    return;
  }

  const adminRole = isAdmin();

  if (!state.folders.length && !state.files.length && !state.currentFolder) {
    els.contentArea.innerHTML = adminRole
      ? `<div class="empty-state">Lokasi ini masih kosong. Buat <strong>Folder Baru</strong> atau seret file ke kotak unggah di atas.</div>`
      : `<div class="empty-state">Lokasi ini masih kosong. Seret file ke kotak unggah di atas atau klik <strong>Unggah File</strong>.</div>`;
    return;
  }

  let backRow = '';
  if (state.currentFolder) {
    const parts = state.currentFolder.split('/').filter(Boolean);
    parts.pop();
    const parentPath = parts.join('/');
    backRow = `
      <tr>
        <td colspan="5">
          <button type="button" class="item-name-btn btn-open-folder" data-path="${escapeHtml(parentPath)}">
            ⬅️ .. (Kembali ke folder sebelumnya)
          </button>
        </td>
      </tr>
    `;
  }

  const folderRows = state.folders
    .map((f) => `
      <tr>
        <td>
          <button type="button" class="item-name-btn btn-open-folder" data-path="${escapeHtml(f.path)}">
            <span class="item-icon">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
              </svg>
            </span>
            <span>${escapeHtml(f.name)}</span>
          </button>
        </td>
        <td><span class="badge">FOLDER</span></td>
        <td>${f.fileCount || 0} file (${formatBytes(f.size || 0)})</td>
        <td>${formatDate(f.createdAt)}</td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn btn-secondary btn-sm btn-open-folder" data-path="${escapeHtml(f.path)}">Buka</button>
            ${adminRole ? `<button type="button" class="btn btn-danger-outline btn-sm btn-delete-folder" data-path="${escapeHtml(f.path)}">Hapus</button>` : ''}
          </div>
        </td>
      </tr>
    `)
    .join('');

  const fileRows = state.files
    .map((file) => `
      <tr>
        <td>
          <div class="item-cell">
            <span class="item-icon">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </span>
            <span>${escapeHtml(file.name)}</span>
          </div>
        </td>
        <td><span class="badge">${escapeHtml((file.ext || 'FILE').replace('.', '').toUpperCase())}</span></td>
        <td>${formatBytes(file.size)}</td>
        <td>${formatDate(file.uploadedAt)}</td>
        <td>
          <div class="row-actions">
            <button
              type="button"
              class="btn btn-secondary btn-sm btn-download-file"
              data-bucket="${escapeHtml(file.bucket || state.activeBucket)}"
              data-folder="${escapeHtml(file.folder ?? state.currentFolder)}"
              data-name="${escapeHtml(file.name)}"
            >Unduh</button>
            ${adminRole ? `
              <button
                type="button"
                class="btn btn-danger-outline btn-sm btn-delete-file"
                data-bucket="${escapeHtml(file.bucket || state.activeBucket)}"
                data-folder="${escapeHtml(file.folder ?? state.currentFolder)}"
                data-name="${escapeHtml(file.name)}"
              >Hapus</button>
            ` : ''}
          </div>
        </td>
      </tr>
    `)
    .join('');

  const emptyFolderNotice =
    !state.folders.length && !state.files.length
      ? `<tr><td colspan="5" style="text-align:center; color: var(--text-sub); padding: 26px;">Folder ini masih kosong. Unggah file di kotak di atas.</td></tr>`
      : '';

  els.contentArea.innerHTML = `
    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Nama</th>
            <th>Tipe</th>
            <th>Ukuran</th>
            <th>Diperbarui</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${backRow}
          ${folderRows}
          ${fileRows}
          ${emptyFolderNotice}
        </tbody>
      </table>
    </div>
  `;

  bindContentRowEvents();
}

function renderSearchResults() {
  const results = state.searchResults;
  const headerHtml = `
    <div class="search-header">
      <span>Ditemukan <strong>${results.length}</strong> file untuk kata kunci "<strong>${escapeHtml(state.searchQuery)}</strong>"</span>
      <button type="button" id="btnResetSearchInline" class="btn btn-secondary btn-sm">Kembali ke Bucket</button>
    </div>
  `;

  if (!results.length) {
    els.contentArea.innerHTML = `${headerHtml}<div class="empty-state">Tidak ada file yang cocok dengan pencarian Anda.</div>`;
    document.getElementById('btnResetSearchInline')?.addEventListener('click', () => clearSearch(true));
    return;
  }

  const rows = results
    .map((file) => `
      <tr>
        <td>${escapeHtml(file.name)}</td>
        <td>${escapeHtml(file.bucket)}${file.folder ? '/' + escapeHtml(file.folder) : ''}</td>
        <td><span class="badge">${escapeHtml((file.ext || 'FILE').replace('.', '').toUpperCase())}</span></td>
        <td>${formatBytes(file.size)}</td>
        <td>
          <div class="row-actions">
            <button
              type="button"
              class="btn btn-primary btn-sm btn-goto-location"
              data-bucket="${escapeHtml(file.bucket)}"
              data-folder="${escapeHtml(file.folder || '')}"
            >Buka Lokasi</button>
            <button
              type="button"
              class="btn btn-secondary btn-sm btn-download-file"
              data-bucket="${escapeHtml(file.bucket)}"
              data-folder="${escapeHtml(file.folder || '')}"
              data-name="${escapeHtml(file.name)}"
            >Unduh</button>
          </div>
        </td>
      </tr>
    `)
    .join('');

  els.contentArea.innerHTML = `
    ${headerHtml}
    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Nama File</th>
            <th>Lokasi Bucket / Folder</th>
            <th>Tipe</th>
            <th>Ukuran</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  document.getElementById('btnResetSearchInline')?.addEventListener('click', () => clearSearch(true));
  els.contentArea.querySelectorAll('.btn-goto-location').forEach((btn) => {
    btn.addEventListener('click', () => {
      const b = btn.dataset.bucket;
      const f = btn.dataset.folder || '';
      clearSearch(false);
      selectBucket(b, f);
    });
  });

  bindContentRowEvents();
}

function bindContentRowEvents() {
  els.contentArea.querySelectorAll('.btn-open-folder').forEach((btn) => {
    btn.addEventListener('click', () => selectBucket(state.activeBucket, btn.dataset.path || ''));
  });

  els.contentArea.querySelectorAll('.btn-delete-folder').forEach((btn) => {
    btn.addEventListener('click', () => deleteFolder(btn.dataset.path));
  });

  els.contentArea.querySelectorAll('.btn-download-file').forEach((btn) => {
    btn.addEventListener('click', () => {
      downloadFile(btn.dataset.bucket, btn.dataset.folder, btn.dataset.name);
    });
  });

  els.contentArea.querySelectorAll('.btn-delete-file').forEach((btn) => {
    btn.addEventListener('click', () => {
      deleteFile(btn.dataset.bucket, btn.dataset.folder, btn.dataset.name);
    });
  });
}

// ================= AKSI BUCKET, FOLDER, FILE, SEARCH =================
els.btnOpenCreateBucket.addEventListener('click', () => {
  if (!isAdmin()) {
    showToast('Hanya Admin yang dapat membuat bucket baru.', 'error');
    return;
  }
  els.formCreateBucket.reset();
  openModal('modalCreateBucket');
  els.inputBucketName.focus();
});

els.formCreateBucket.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!isAdmin()) {
    showToast('Akses ditolak.', 'error');
    return;
  }
  const name = els.inputBucketName.value.trim();
  const description = els.inputBucketDesc.value.trim();
  try {
    const data = await authJson('/api/buckets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description })
    });

    closeModal('modalCreateBucket');
    showToast(data.message || 'Bucket berhasil dibuat.', 'success');
    await loadBuckets(data.bucket?.name || name, false);
  } catch (err) {
    showToast(err.message, 'error');
  }
});

els.btnDeleteBucket.addEventListener('click', async () => {
  if (!isAdmin()) {
    showToast('Hanya Admin yang dapat menghapus bucket.', 'error');
    return;
  }
  if (!state.activeBucket) return;
  if (!confirm(`Hapus bucket "${state.activeBucket}" beserta seluruh folder dan file di dalamnya?`)) return;

  try {
    const data = await authJson(`/api/buckets/${encodeURIComponent(state.activeBucket)}`, {
      method: 'DELETE'
    });

    showToast(data.message || 'Bucket dihapus.', 'success');
    state.activeBucket = null;
    state.currentFolder = '';
    await loadBuckets();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

els.btnOpenCreateFolder.addEventListener('click', () => {
  if (!isAdmin()) {
    showToast('Hanya Admin yang dapat membuat folder baru.', 'error');
    return;
  }
  if (!state.activeBucket) {
    showToast('Pilih atau buat bucket terlebih dahulu.', 'error');
    return;
  }
  els.formCreateFolder.reset();
  const loc = state.currentFolder ? `${state.activeBucket}/${state.currentFolder}` : `${state.activeBucket}/`;
  els.targetFolderHint.textContent = `Akan dibuat di dalam: ${loc}`;
  openModal('modalCreateFolder');
  els.inputFolderName.focus();
});

els.formCreateFolder.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!isAdmin()) {
    showToast('Akses ditolak.', 'error');
    return;
  }
  const folderName = els.inputFolderName.value.trim();
  try {
    const data = await authJson(
      `/api/buckets/${encodeURIComponent(state.activeBucket)}/folders`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: folderName,
          parentFolder: state.currentFolder
        })
      }
    );

    closeModal('modalCreateFolder');
    showToast(data.message || 'Folder berhasil dibuat.', 'success');
    await loadContents();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

async function deleteFolder(folderPath) {
  if (!isAdmin()) {
    showToast('Hanya Admin yang dapat menghapus folder.', 'error');
    return;
  }
  if (!confirm(`Hapus folder "${folderPath}" beserta isinya?`)) return;
  try {
    const data = await authJson(
      `/api/buckets/${encodeURIComponent(state.activeBucket)}/folders?folder=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    );

    showToast(data.message || 'Folder dihapus.', 'success');
    await loadBuckets(state.activeBucket, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function compressJpgIfNeeded(file, maxBytes = 650 * 1024) {
  const isJpg = /\.jpe?g$/i.test(file.name) || file.type === 'image/jpeg';
  if (!isJpg) return file;

  const normalizedName = file.name.replace(/\.jpeg$/i, '.jpg');
  if (file.size <= maxBytes) {
    return normalizedName === file.name
      ? file
      : new File([file], normalizedName, { type: 'image/jpeg', lastModified: file.lastModified });
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = async () => {
      URL.revokeObjectURL(objectUrl);
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        const maxDim = 1600;

        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(file);

        const toBlobWithQuality = (w, h, q) =>
          new Promise((res) => {
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(img, 0, 0, w, h);
            canvas.toBlob((blob) => res(blob), 'image/jpeg', q);
          });

        let blob = null;
        let quality = 0.82;
        while (quality >= 0.35) {
          blob = await toBlobWithQuality(width, height, quality);
          if (blob && blob.size <= maxBytes) break;
          quality -= 0.12;
        }

        while (blob && blob.size > maxBytes && width > 600) {
          width = Math.round(width * 0.78);
          height = Math.round(height * 0.78);
          blob = await toBlobWithQuality(width, height, 0.65);
        }

        if (blob && blob.size < file.size) {
          resolve(new File([blob], normalizedName, { type: 'image/jpeg', lastModified: Date.now() }));
        } else {
          resolve(file);
        }
      } catch {
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

async function uploadFiles(fileList) {
  if (!state.activeBucket) {
    showToast('Pilih bucket terlebih dahulu sebelum mengunggah.', 'error');
    return;
  }
  const files = Array.from(fileList || []);
  if (!files.length) return;

  const allowed = ['.pdf', '.docx', '.xlsx', '.jpg', '.jpeg'];
  const invalid = files.filter((f) => {
    const dotIdx = f.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? f.name.slice(dotIdx).toLowerCase() : '';
    return !allowed.includes(ext);
  });

  if (invalid.length === files.length) {
    showToast('Format tidak didukung. Hanya PDF, DOCX, XLSX, dan JPG.', 'error');
    els.fileInput.value = '';
    return;
  }

  try {
    showToast(`Memproses & mengunggah ${files.length} file...`, 'info');
    const formData = new FormData();
    formData.append('folder', state.currentFolder);

    for (const file of files) {
      const readyFile = await compressJpgIfNeeded(file);
      formData.append('files', readyFile);
    }

    const query = state.currentFolder ? `?folder=${encodeURIComponent(state.currentFolder)}` : '';
    const data = await authJson(
      `/api/buckets/${encodeURIComponent(state.activeBucket)}/upload${query}`,
      {
        method: 'POST',
        body: formData
      }
    );

    showToast(data.message || 'File berhasil diunggah.', 'success');
    if (data.warnings && data.warnings.length > 0) {
      showToast(data.warnings.join(' '), 'error');
    }
    await loadBuckets(state.activeBucket, true);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    els.fileInput.value = '';
  }
}

els.btnTriggerUpload.addEventListener('click', () => els.fileInput.click());
els.fileInput.addEventListener('change', (e) => uploadFiles(e.target.files));

els.dropZone.addEventListener('click', () => els.fileInput.click());
els.dropZone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    els.fileInput.click();
  }
});
els.dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropZone.classList.add('drag-over');
});
els.dropZone.addEventListener('dragleave', () => {
  els.dropZone.classList.remove('drag-over');
});
els.dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropZone.classList.remove('drag-over');
  if (e.dataTransfer?.files?.length) {
    uploadFiles(e.dataTransfer.files);
  }
});

async function downloadFile(bucket, folder, fileName) {
  try {
    const params = new URLSearchParams({
      folder: folder || '',
      file: fileName
    });
    const res = await authFetch(
      `/api/buckets/${encodeURIComponent(bucket)}/download?${params.toString()}`
    );
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Gagal mengunduh file');
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteFile(bucket, folder, fileName) {
  if (!isAdmin()) {
    showToast('Hanya Admin yang dapat menghapus file.', 'error');
    return;
  }
  if (!confirm(`Hapus file "${fileName}"?`)) return;
  try {
    const params = new URLSearchParams({
      folder: folder || '',
      file: fileName
    });
    const data = await authJson(
      `/api/buckets/${encodeURIComponent(bucket)}/files?${params.toString()}`,
      { method: 'DELETE' }
    );

    showToast(data.message || 'File dihapus.', 'success');
    await loadBuckets(state.activeBucket, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

let searchTimer = null;
async function performSearch(query) {
  state.searchQuery = query.trim();
  if (!state.searchQuery) {
    els.btnClearSearch.classList.add('hidden');
    renderContents();
    return;
  }

  els.btnClearSearch.classList.remove('hidden');
  try {
    const params = new URLSearchParams({ q: state.searchQuery });
    const data = await authJson(`/api/search?${params.toString()}`);

    state.searchResults = Array.isArray(data.results) ? data.results : [];
    renderSearchResults();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function clearSearch(rerender = true) {
  state.searchQuery = '';
  state.searchResults = [];
  els.searchInput.value = '';
  els.btnClearSearch.classList.add('hidden');
  if (rerender) renderContents();
}

els.searchInput.addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => performSearch(e.target.value), 250);
});

els.btnClearSearch.addEventListener('click', () => clearSearch(true));