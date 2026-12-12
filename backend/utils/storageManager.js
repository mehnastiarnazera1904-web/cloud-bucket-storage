const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');

const ROOT_DIR = path.resolve(__dirname, '../..');
const STORAGE_DIR = process.env.STORAGE_PATH
  ? path.resolve(ROOT_DIR, process.env.STORAGE_PATH)
  : process.env.VERCEL
    ? '/tmp/storage'
    : path.join(ROOT_DIR, 'storage');
const TMP_DIR = path.join(STORAGE_DIR, '.tmp');

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.xlsx', '.jpg'];
const MAX_INLINE_BASE64_BYTES = 700 * 1024; // 700 KB agar aman di bawah batas 1 MB dokumen Firestore

const MIME_TYPES = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.jpg': 'image/jpeg'
};

const DEFAULT_SEED = [
  {
    name: 'bucket-akademik',
    description: 'Penyimpanan data mahasiswa',
    folders: ['Data_Mahasiswa', 'Data_Nilai', 'Kartu_Rencana_Studi', 'Transkrip_Nilai']
  },
  {
    name: 'bucket-dosen',
    description: 'Penyimpanan data dosen',
    folders: ['Data_Dosen', 'RPS', 'Materi_Pengajaran']
  },
  {
    name: 'bucket-materi',
    description: 'Penyimpanan materi perkuliahan',
    folders: ['Modul_Perkuliahan', 'Slide_Presentasi', 'Bahan_Praktikum']
  },
  {
    name: 'bucket-administrasi',
    description: 'Dokumen administrasi',
    folders: ['Surat_Keputusan', 'Jadwal_Akademik', 'Administrasi_Umum']
  },
  {
    name: 'bucket-arsip',
    description: 'Penyimpanan arsip akademik',
    folders: ['Arsip_Skripsi', 'Berita_Acara', 'Dokumen_Akreditasi']
  }
];

let db = null;
let initPromise = null;

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function findServiceAccountFile() {
  const candidates = [];

  if (process.env.FIREBASE_KEY_PATH) {
    candidates.push(path.resolve(ROOT_DIR, process.env.FIREBASE_KEY_PATH));
  }
  candidates.push(path.join(ROOT_DIR, 'serviceAccountKey.json'));

  const scanDirs = [ROOT_DIR, path.join(ROOT_DIR, 'config')];
  for (const dir of scanDirs) {
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir);
    for (const file of files) {
      if (file.endsWith('.json') && !['package.json', 'package-lock.json', 'vercel.json'].includes(file)) {
        candidates.push(path.join(dir, file));
      }
    }
  }

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (parsed && parsed.type === 'service_account' && parsed.project_id && parsed.private_key) {
        return { filePath, serviceAccount: parsed };
      }
    } catch {
      // Abaikan file JSON yang tidak valid
    }
  }

  throw new Error(
    'File JSON Service Account Firebase tidak ditemukan. Pastikan file kunci ada di folder proyek/config atau atur ENV FIREBASE_SERVICE_ACCOUNT_JSON.'
  );
}

function getDb() {
  if (db) return db;
  if (!admin.apps.length) {
    let serviceAccount;

    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      try {
        serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
        if (serviceAccount.private_key) {
          serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
        }
        console.log(`Menggunakan Firebase Service Account dari ENV (Project: ${serviceAccount.project_id})`);
      } catch (err) {
        throw new Error('Format FIREBASE_SERVICE_ACCOUNT_JSON tidak valid: ' + err.message);
      }
    } else {
      const found = findServiceAccountFile();
      serviceAccount = found.serviceAccount;
      console.log(
        `Menggunakan Firebase Service Account: ${path.basename(found.filePath)} (Project: ${serviceAccount.project_id})`
      );
    }

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }
  db = admin.firestore();
  return db;
}

async function verifyIdToken(idToken) {
  getDb(); // Pastikan Firebase Admin sudah terinisialisasi
  return admin.auth().verifyIdToken(idToken);
}

// ================= RBAC USER & ROLE (FIRESTORE KOLEKSI `users`) =================
function getAdminEmails() {
  return String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

async function ensureUserProfile(decodedToken) {
  const firestore = getDb();
  const uid = decodedToken.uid;
  const email = String(decodedToken.email || '').trim().toLowerCase();
  const name = decodedToken.name || (email ? email.split('@')[0] : 'Pengguna');
  const photoURL = decodedToken.picture || '';
  const isEnvAdmin = Boolean(email && getAdminEmails().includes(email));

  const userRef = firestore.collection('users').doc(uid);
  const snap = await userRef.get();
  const now = new Date().toISOString();

  if (!snap.exists) {
    const role = isEnvAdmin ? 'admin' : 'mahasiswa';
    const profile = {
      uid,
      email,
      name,
      photoURL,
      role,
      createdAt: now,
      lastLoginAt: now
    };
    await userRef.set(profile);
    return profile;
  }

  const existing = snap.data() || {};
  let role = existing.role === 'admin' ? 'admin' : 'mahasiswa';
  if (isEnvAdmin && role !== 'admin') {
    role = 'admin';
  }

  const updated = {
    uid,
    email: email || existing.email || '',
    name: name || existing.name || 'Pengguna',
    photoURL: photoURL || existing.photoURL || '',
    role,
    lastLoginAt: now
  };
  await userRef.set(updated, { merge: true });
  return { ...existing, ...updated };
}

async function listUsers() {
  const firestore = getDb();
  const snap = await firestore.collection('users').get();
  const users = snap.docs.map((doc) => {
    const d = doc.data() || {};
    return {
      uid: doc.id,
      email: d.email || '',
      name: d.name || '',
      role: d.role === 'admin' ? 'admin' : 'mahasiswa',
      lastLoginAt: d.lastLoginAt || d.createdAt || ''
    };
  });
  users.sort((a, b) => (a.email || a.uid).localeCompare(b.email || b.uid));
  return users;
}

async function updateUserRole(targetUid, newRole) {
  if (!['admin', 'mahasiswa'].includes(newRole)) {
    throw new Error('Role tidak valid. Gunakan "admin" atau "mahasiswa".');
  }
  const firestore = getDb();
  const userRef = firestore.collection('users').doc(String(targetUid));
  const snap = await userRef.get();
  if (!snap.exists) {
    throw new Error('Data pengguna tidak ditemukan di Firestore.');
  }
  await userRef.update({
    role: newRole,
    updatedAt: new Date().toISOString()
  });
  return { uid: targetUid, role: newRole };
}

function encodeId(raw) {
  return Buffer.from(raw, 'utf-8').toString('base64url');
}

function normalizeFolderDoc(doc) {
  const f = doc.data();
  const parentFolder = f.parentFolder || '';
  const computedPath = f.path || (parentFolder ? `${parentFolder}/${f.name}` : f.name);
  return {
    ref: doc.ref,
    bucket: f.bucket,
    name: f.name,
    path: computedPath,
    parentFolder,
    createdAt: f.createdAt || new Date().toISOString()
  };
}

async function findBucketDoc(firestore, safeBucket) {
  const byId = await firestore.collection('buckets').doc(safeBucket).get();
  if (byId.exists) return byId;

  const byName = await firestore.collection('buckets').where('name', '==', safeBucket).limit(1).get();
  if (!byName.empty) return byName.docs[0];
  return null;
}

async function deleteRefsInBatches(firestore, refs) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = firestore.batch();
    refs.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

function validateBucketName(name) {
  const cleaned = String(name || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(cleaned)) {
    throw new Error(
      'Nama bucket harus 3-50 karakter, hanya boleh huruf kecil, angka, dan tanda hubung (-), tanpa diawali/diakhiri tanda hubung.'
    );
  }
  return cleaned;
}

function sanitizeSegment(seg) {
  const cleaned = String(seg || '').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..' || /[\\/:*?"<>|]/.test(cleaned)) {
    throw new Error('Nama folder atau file mengandung karakter yang tidak diizinkan.');
  }
  return cleaned;
}

function sanitizeFolderPath(folderPath = '') {
  const trimmed = String(folderPath || '').trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) return '';
  const parts = trimmed.split('/').filter(Boolean).map(sanitizeSegment);
  return parts.join('/');
}

function resolveSafePath(bucketName, folderPath = '', fileName = '') {
  const safeBucket = validateBucketName(bucketName);
  const safeFolder = sanitizeFolderPath(folderPath);
  const parts = [STORAGE_DIR, safeBucket];

  if (safeFolder) {
    parts.push(...safeFolder.split('/'));
  }
  if (fileName) {
    parts.push(sanitizeSegment(fileName));
  }

  const resolved = path.resolve(...parts);
  if (!resolved.startsWith(STORAGE_DIR + path.sep)) {
    throw new Error('Akses path tidak valid.');
  }
  return resolved;
}

async function initStorage() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      ensureDir(STORAGE_DIR);
      ensureDir(TMP_DIR);
    } catch {
      // Abaikan jika direktori lokal gagal dibuat di environment serverless tertentu
    }

    const firestore = getDb();
    const existingBuckets = await firestore.collection('buckets').limit(1).get();

    if (existingBuckets.empty) {
      const batch = firestore.batch();
      const now = new Date().toISOString();

      for (const item of DEFAULT_SEED) {
        const bucketRef = firestore.collection('buckets').doc(item.name);
        batch.set(bucketRef, {
          name: item.name,
          description: item.description,
          createdAt: now
        });

        for (const folderName of item.folders) {
          const folderId = encodeId(`${item.name}::${folderName}`);
          const folderRef = firestore.collection('folders').doc(folderId);
          batch.set(folderRef, {
            bucket: item.name,
            name: folderName,
            path: folderName,
            parentFolder: '',
            createdAt: now
          });
        }
      }

      await batch.commit();
    }
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

async function listBuckets() {
  const firestore = getDb();
  const [bucketSnap, fileSnap] = await Promise.all([
    firestore.collection('buckets').get(),
    firestore.collection('files').get()
  ]);

  const statsMap = new Map();
  fileSnap.forEach((doc) => {
    const f = doc.data();
    const bName = f.bucket;
    if (!bName) return;
    const prev = statsMap.get(bName) || { fileCount: 0, size: 0 };
    prev.fileCount += 1;
    prev.size += Number(f.size || 0);
    statsMap.set(bName, prev);
  });

  const buckets = [];
  let grandTotalSize = 0;
  let grandTotalFiles = 0;

  bucketSnap.forEach((doc) => {
    const data = doc.data();
    const bucketName = data.name || doc.id;
    const stat = statsMap.get(bucketName) || { fileCount: 0, size: 0 };

    grandTotalSize += stat.size;
    grandTotalFiles += stat.fileCount;

    buckets.push({
      name: bucketName,
      description: data.description || 'Penyimpanan dokumen cloud',
      createdAt: data.createdAt || new Date().toISOString(),
      fileCount: stat.fileCount,
      size: stat.size
    });
  });

  const seedOrder = DEFAULT_SEED.map((b) => b.name);
  buckets.sort((a, b) => {
    const idxA = seedOrder.indexOf(a.name);
    const idxB = seedOrder.indexOf(b.name);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

  return {
    buckets,
    totalBuckets: buckets.length,
    totalFiles: grandTotalFiles,
    totalSize: grandTotalSize
  };
}

async function createBucket(name, description = '') {
  const safeName = validateBucketName(name);
  const firestore = getDb();

  const existing = await findBucketDoc(firestore, safeName);
  if (existing) {
    throw new Error(`Bucket "${safeName}" sudah ada.`);
  }

  const desc = String(description || '').trim() || 'Penyimpanan dokumen cloud';
  await firestore.collection('buckets').doc(safeName).set({
    name: safeName,
    description: desc,
    createdAt: new Date().toISOString()
  });

  return { name: safeName, description: desc };
}

async function deleteBucket(name) {
  const safeName = validateBucketName(name);
  const firestore = getDb();

  const bucketDoc = await findBucketDoc(firestore, safeName);
  if (!bucketDoc) {
    throw new Error(`Bucket "${safeName}" tidak ditemukan.`);
  }

  const [folderSnap, fileSnap] = await Promise.all([
    firestore.collection('folders').where('bucket', '==', safeName).get(),
    firestore.collection('files').where('bucket', '==', safeName).get()
  ]);

  const refsToDelete = [
    bucketDoc.ref,
    ...folderSnap.docs.map((d) => d.ref),
    ...fileSnap.docs.map((d) => d.ref)
  ];

  await deleteRefsInBatches(firestore, refsToDelete);

  try {
    const localBucketDir = resolveSafePath(safeName);
    if (fs.existsSync(localBucketDir)) {
      fs.rmSync(localBucketDir, { recursive: true, force: true });
    }
  } catch {
    // Abaikan di environment serverless
  }
}

async function listContents(bucketName, folderPath = '') {
  const safeBucket = validateBucketName(bucketName);
  const safeFolder = sanitizeFolderPath(folderPath);
  const firestore = getDb();

  const bucketDoc = await findBucketDoc(firestore, safeBucket);
  if (!bucketDoc) {
    throw new Error(`Bucket "${safeBucket}" tidak ditemukan.`);
  }

  const [folderSnap, fileSnap] = await Promise.all([
    firestore.collection('folders').where('bucket', '==', safeBucket).get(),
    firestore.collection('files').where('bucket', '==', safeBucket).get()
  ]);

  const allFolders = folderSnap.docs.map(normalizeFolderDoc);
  const allFiles = fileSnap.docs.map((doc) => ({ ref: doc.ref, ...doc.data() }));

  if (safeFolder) {
    const folderExists =
      allFolders.some((f) => f.path === safeFolder || f.path.startsWith(`${safeFolder}/`)) ||
      allFiles.some((f) => (f.folder || '') === safeFolder || (f.folder || '').startsWith(`${safeFolder}/`));

    if (!folderExists) {
      throw new Error('Folder tidak ditemukan.');
    }
  }

  const folderMap = new Map();
  for (const f of allFolders) {
    if (f.parentFolder === safeFolder && !folderMap.has(f.path)) {
      const subFiles = allFiles.filter((file) => {
        const fileFolder = file.folder || '';
        return fileFolder === f.path || fileFolder.startsWith(`${f.path}/`);
      });
      const totalSize = subFiles.reduce((acc, item) => acc + Number(item.size || 0), 0);

      folderMap.set(f.path, {
        name: f.name,
        path: f.path,
        fileCount: subFiles.length,
        size: totalSize,
        createdAt: f.createdAt
      });
    }
  }

  const folders = Array.from(folderMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  const files = allFiles
    .filter((f) => (f.folder || '') === safeFolder)
    .map((f) => ({
      name: f.name,
      ext: f.ext || path.extname(f.name).toLowerCase().replace('.', '').toUpperCase(),
      size: Number(f.size || 0),
      uploadedAt: f.uploadedAt || new Date().toISOString(),
      bucket: safeBucket,
      folder: safeFolder
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const bucketData = bucketDoc.data();
  return {
    bucket: safeBucket,
    description: bucketData.description || '',
    currentFolder: safeFolder,
    folders,
    files
  };
}

async function createFolder(bucketName, folderName, parentFolder = '') {
  const safeBucket = validateBucketName(bucketName);
  const safeParent = sanitizeFolderPath(parentFolder);
  const safeFolderName = sanitizeSegment(folderName);
  const combinedFolder = safeParent ? `${safeParent}/${safeFolderName}` : safeFolderName;

  const firestore = getDb();
  const bucketDoc = await findBucketDoc(firestore, safeBucket);
  if (!bucketDoc) {
    throw new Error(`Bucket "${safeBucket}" tidak ditemukan.`);
  }

  const folderSnap = await firestore.collection('folders').where('bucket', '==', safeBucket).get();
  const allFolders = folderSnap.docs.map(normalizeFolderDoc);

  if (safeParent && !allFolders.some((f) => f.path === safeParent)) {
    throw new Error('Folder induk tidak ditemukan.');
  }

  if (allFolders.some((f) => f.path === combinedFolder)) {
    throw new Error(`Folder "${safeFolderName}" sudah ada.`);
  }

  const folderId = encodeId(`${safeBucket}::${combinedFolder}`);
  await firestore.collection('folders').doc(folderId).set({
    bucket: safeBucket,
    name: safeFolderName,
    path: combinedFolder,
    parentFolder: safeParent,
    createdAt: new Date().toISOString()
  });

  return { name: safeFolderName, path: combinedFolder };
}

async function deleteFolder(bucketName, folderPath) {
  const safeBucket = validateBucketName(bucketName);
  const safeFolder = sanitizeFolderPath(folderPath);
  if (!safeFolder) {
    throw new Error('Nama folder tidak boleh kosong.');
  }

  const firestore = getDb();
  const [folderSnap, fileSnap] = await Promise.all([
    firestore.collection('folders').where('bucket', '==', safeBucket).get(),
    firestore.collection('files').where('bucket', '==', safeBucket).get()
  ]);

  const matchingFolders = folderSnap.docs
    .map(normalizeFolderDoc)
    .filter((f) => f.path === safeFolder || f.path.startsWith(`${safeFolder}/`));

  const matchingFiles = fileSnap.docs.filter((doc) => {
    const fFolder = doc.data().folder || '';
    return fFolder === safeFolder || fFolder.startsWith(`${safeFolder}/`);
  });

  if (matchingFolders.length === 0 && matchingFiles.length === 0) {
    throw new Error('Folder tidak ditemukan.');
  }

  const refsToDelete = [
    ...matchingFolders.map((f) => f.ref),
    ...matchingFiles.map((d) => d.ref)
  ];

  await deleteRefsInBatches(firestore, refsToDelete);

  try {
    const localFolderDir = resolveSafePath(safeBucket, safeFolder);
    if (fs.existsSync(localFolderDir)) {
      fs.rmSync(localFolderDir, { recursive: true, force: true });
    }
  } catch {
    // Abaikan di environment serverless
  }
}

async function saveUploadedFile(tempFile, bucketName, folderPath = '') {
  const safeBucket = validateBucketName(bucketName);
  const safeFolder = sanitizeFolderPath(folderPath);
  const firestore = getDb();

  const bucketDoc = await findBucketDoc(firestore, safeBucket);
  if (!bucketDoc) {
    throw new Error(`Bucket "${safeBucket}" tidak ditemukan.`);
  }

  if (safeFolder) {
    const folderSnap = await firestore.collection('folders').where('bucket', '==', safeBucket).get();
    const exists = folderSnap.docs.map(normalizeFolderDoc).some((f) => f.path === safeFolder);
    if (!exists) {
      throw new Error('Folder tujuan tidak ditemukan.');
    }
  }

  const originalName = path.basename(tempFile.originalname);
  const ext = path.extname(originalName).toLowerCase();

  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    throw new Error(
      `Format file "${originalName}" tidak didukung. Hanya diizinkan: PDF, DOCX, XLSX, atau JPG.`
    );
  }

  const fileBuffer = tempFile.buffer
    ? tempFile.buffer
    : fs.readFileSync(tempFile.path);

  const fileSize = fileBuffer.length;
  const isServerless = Boolean(process.env.VERCEL);

  if (fileSize > MAX_INLINE_BASE64_BYTES && isServerless) {
    throw new Error(
      `Ukuran file "${originalName}" melebihi batas penyimpanan permanen Firestore (maks. 700 KB per file). Kompres atau pilih file di bawah 700 KB.`
    );
  }

  const safeName = sanitizeSegment(originalName);
  const baseName = path.basename(safeName, ext);

  const existingFilesSnap = await firestore.collection('files').where('bucket', '==', safeBucket).get();
  const existingNames = new Set(
    existingFilesSnap.docs
      .map((d) => d.data())
      .filter((f) => (f.folder || '') === safeFolder)
      .map((f) => f.name)
  );

  let finalName = safeName;
  let counter = 1;
  while (existingNames.has(finalName)) {
    finalName = `${baseName}_(${counter})${ext}`;
    counter += 1;
  }

  const uploadedAt = new Date().toISOString();
  const mimeType = tempFile.mimetype || MIME_TYPES[ext] || 'application/octet-stream';
  const docId = encodeId(`${safeBucket}::${safeFolder}::${finalName}`);

  const filePayload = {
    bucket: safeBucket,
    folder: safeFolder,
    name: finalName,
    ext: ext.replace('.', '').toUpperCase(),
    size: fileSize,
    mimeType,
    uploadedAt
  };

  if (fileSize <= MAX_INLINE_BASE64_BYTES) {
    filePayload.storageMode = 'firestore';
    filePayload.contentBase64 = fileBuffer.toString('base64');
  } else {
    // Fallback penyimpanan disk lokal untuk file > 700 KB saat dijalankan di localhost
    const targetDir = resolveSafePath(safeBucket, safeFolder);
    ensureDir(targetDir);
    fs.writeFileSync(path.join(targetDir, finalName), fileBuffer);
    filePayload.storageMode = 'disk';
  }

  await firestore.collection('files').doc(docId).set(filePayload);

  return {
    name: finalName,
    ext: filePayload.ext,
    size: fileSize,
    uploadedAt,
    bucket: safeBucket,
    folder: safeFolder
  };
}

async function findFileDocs(firestore, safeBucket, safeFolder, safeFileName) {
  const byIdRef = firestore.collection('files').doc(encodeId(`${safeBucket}::${safeFolder}::${safeFileName}`));
  const byIdSnap = await byIdRef.get();
  if (byIdSnap.exists) {
    return [byIdSnap];
  }

  const allBucketFiles = await firestore.collection('files').where('bucket', '==', safeBucket).get();
  return allBucketFiles.docs.filter((doc) => {
    const d = doc.data();
    return d.name === safeFileName && (d.folder || '') === safeFolder;
  });
}

async function getFileForDownload(bucketName, folderPath = '', fileName) {
  const safeBucket = validateBucketName(bucketName);
  const safeFolder = sanitizeFolderPath(folderPath);
  const safeFileName = sanitizeSegment(fileName);
  const firestore = getDb();

  const matches = await findFileDocs(firestore, safeBucket, safeFolder, safeFileName);
  if (matches.length > 0) {
    const data = matches[0].data();
    const ext = path.extname(safeFileName).toLowerCase();
    const mimeType = data.mimeType || MIME_TYPES[ext] || 'application/octet-stream';

    if (data.contentBase64) {
      return {
        name: data.name || safeFileName,
        mimeType,
        buffer: Buffer.from(data.contentBase64, 'base64')
      };
    }
  }

  // Fallback jika file tersimpan di disk lokal
  const localPath = resolveSafePath(safeBucket, safeFolder, safeFileName);
  if (fs.existsSync(localPath)) {
    const ext = path.extname(safeFileName).toLowerCase();
    return {
      name: safeFileName,
      mimeType: MIME_TYPES[ext] || 'application/octet-stream',
      buffer: fs.readFileSync(localPath)
    };
  }

  throw new Error('File tidak ditemukan.');
}

async function deleteFile(bucketName, folderPath = '', fileName) {
  const safeBucket = validateBucketName(bucketName);
  const safeFolder = sanitizeFolderPath(folderPath);
  const safeFileName = sanitizeSegment(fileName);
  const firestore = getDb();

  const matches = await findFileDocs(firestore, safeBucket, safeFolder, safeFileName);
  let deletedAny = false;

  if (matches.length > 0) {
    await deleteRefsInBatches(
      firestore,
      matches.map((d) => d.ref)
    );
    deletedAny = true;
  }

  try {
    const localPath = resolveSafePath(safeBucket, safeFolder, safeFileName);
    if (fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
      deletedAny = true;
    }
  } catch {
    // Abaikan di environment serverless
  }

  if (!deletedAny) {
    throw new Error('File tidak ditemukan.');
  }
}

async function searchFiles(query, bucketFilter = '') {
  const keyword = String(query || '').trim().toLowerCase();
  if (!keyword) return [];

  const firestore = getDb();
  let snap;
  if (bucketFilter) {
    const safeBucket = validateBucketName(bucketFilter);
    snap = await firestore.collection('files').where('bucket', '==', safeBucket).get();
  } else {
    snap = await firestore.collection('files').get();
  }

  const results = [];
  snap.forEach((doc) => {
    const f = doc.data();
    if (String(f.name || '').toLowerCase().includes(keyword)) {
      results.push({
        name: f.name,
        ext: f.ext || path.extname(f.name).toLowerCase().replace('.', '').toUpperCase(),
        size: Number(f.size || 0),
        uploadedAt: f.uploadedAt || new Date().toISOString(),
        bucket: f.bucket,
        folder: f.folder || ''
      });
    }
  });

  results.sort((a, b) => a.name.localeCompare(b.name));
  return results;
}

module.exports = {
  TMP_DIR,
  ALLOWED_EXTENSIONS,
  initStorage,
  verifyIdToken,
  ensureUserProfile,
  listUsers,
  updateUserRole,
  listBuckets,
  createBucket,
  deleteBucket,
  listContents,
  createFolder,
  deleteFolder,
  saveUploadedFile,
  deleteFile,
  getFileForDownload,
  searchFiles
};