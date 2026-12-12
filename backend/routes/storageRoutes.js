const express = require('express');
const fs = require('fs');
const multer = require('multer');
const admin = require('firebase-admin');
const storageManager = require('../utils/storageManager');

const router = express.Router();
const maxFileSizeMB = Number(process.env.MAX_FILE_SIZE_MB || 20);

const upload = process.env.VERCEL
  ? multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: maxFileSizeMB * 1024 * 1024 }
    })
  : multer({
      dest: storageManager.TMP_DIR,
      limits: { fileSize: maxFileSizeMB * 1024 * 1024 }
    });

function cleanupTempFiles(files = []) {
  for (const f of files) {
    if (f && f.path && fs.existsSync(f.path)) {
      try {
        fs.unlinkSync(f.path);
      } catch {
        // Abaikan jika file sementara sudah dipindahkan
      }
    }
  }
}

function sendDownloadedFile(res, result, fallbackName) {
  if (!result) {
    throw new Error('Data file kosong atau tidak ditemukan.');
  }

  if (typeof result === 'string') {
    return res.download(result, fallbackName);
  }

  if (Buffer.isBuffer(result)) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${fallbackName.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(fallbackName)}`
    );
    return res.send(result);
  }

  const downloadName = result.name || result.fileName || fallbackName;

  if (result.path && fs.existsSync(result.path)) {
    return res.download(result.path, downloadName);
  }

  let buffer = null;
  if (Buffer.isBuffer(result.buffer)) {
    buffer = result.buffer;
  } else if (Buffer.isBuffer(result.data)) {
    buffer = result.data;
  } else if (result.contentBase64) {
    buffer = Buffer.from(result.contentBase64, 'base64');
  } else if (result.base64) {
    buffer = Buffer.from(result.base64, 'base64');
  }

  if (buffer) {
    res.setHeader('Content-Type', result.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${downloadName.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`
    );
    return res.send(buffer);
  }

  throw new Error('Format data unduhan file tidak dikenali.');
}

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token autentikasi tidak ditemukan.' });
    }

    const token = authHeader.slice(7).trim();
    const decoded = storageManager.verifyIdToken
      ? await storageManager.verifyIdToken(token)
      : await admin.auth().verifyIdToken(token);

    const profile = await storageManager.ensureUserProfile(decoded);
    req.user = {
      uid: profile.uid,
      email: profile.email,
      displayName: profile.displayName || profile.name,
      role: profile.role === 'admin' ? 'admin' : 'mahasiswa'
    };
    next();
  } catch (err) {
    res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir. Silakan login ulang.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      error: 'Akses ditolak. Fitur ini hanya tersedia untuk Admin.'
    });
  }
  next();
}

router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Info profil & role user yang sedang login
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Manajemen role pengguna (khusus Admin)
router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const users = await storageManager.listUsers();
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/users/:uid/role', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { uid } = req.params;
    const { role } = req.body;
    if (uid === req.user.uid && role !== 'admin') {
      return res.status(400).json({ error: 'Anda tidak dapat menurunkan role akun Anda sendiri.' });
    }
    const updated = await storageManager.updateUserRole(uid, role);
    res.json({ message: `Role berhasil diubah menjadi ${role}.`, user: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Bucket & Folder (Read: semua login; Create/Delete: Admin)
router.get('/buckets', requireAuth, async (req, res) => {
  try {
    const data = await Promise.resolve(storageManager.listBuckets());
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/buckets', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, description } = req.body;
    const created = await Promise.resolve(storageManager.createBucket(name, description));
    res.status(201).json({ message: 'Bucket berhasil dibuat.', bucket: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/buckets/:bucket', requireAuth, requireAdmin, async (req, res) => {
  try {
    await Promise.resolve(storageManager.deleteBucket(req.params.bucket));
    res.json({ message: `Bucket "${req.params.bucket}" berhasil dihapus.` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/buckets/:bucket/contents', requireAuth, async (req, res) => {
  try {
    const folder = req.query.folder || '';
    const data = await Promise.resolve(storageManager.listContents(req.params.bucket, folder));
    res.json(data);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

router.post('/buckets/:bucket/folders', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, parentFolder } = req.body;
    const created = await Promise.resolve(
      storageManager.createFolder(req.params.bucket, name, parentFolder || '')
    );
    res.status(201).json({ message: 'Folder berhasil dibuat.', folder: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/buckets/:bucket/folders', requireAuth, requireAdmin, async (req, res) => {
  try {
    const folder = req.query.folder || '';
    await Promise.resolve(storageManager.deleteFolder(req.params.bucket, folder));
    res.json({ message: 'Folder berhasil dihapus.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Upload & Download (Admin & Mahasiswa boleh upload dan download)
router.post('/buckets/:bucket/upload', requireAuth, upload.array('files', 20), async (req, res) => {
  const uploadedFiles = req.files || [];
  try {
    if (uploadedFiles.length === 0) {
      return res.status(400).json({ error: 'Tidak ada file yang dipilih.' });
    }

    const folder = req.query.folder || req.body.folder || '';
    const saved = [];
    const errors = [];

    for (const file of uploadedFiles) {
      try {
        const result = await Promise.resolve(
          storageManager.saveUploadedFile(file, req.params.bucket, folder)
        );
        saved.push(result);
      } catch (fileErr) {
        errors.push(fileErr.message);
      }
    }

    cleanupTempFiles(uploadedFiles);

    if (saved.length === 0) {
      return res.status(400).json({ error: errors.join(' ') });
    }

    res.status(201).json({
      message: `${saved.length} file berhasil diunggah.`,
      files: saved,
      warnings: errors
    });
  } catch (err) {
    cleanupTempFiles(uploadedFiles);
    res.status(400).json({ error: err.message });
  }
});

router.get('/buckets/:bucket/download', requireAuth, async (req, res) => {
  try {
    const folder = req.query.folder || '';
    const fileName = req.query.file || '';
    const bucket = req.params.bucket;

    const downloadMethod = [
      'getFileForDownload',
      'getFileData',
      'getFile',
      'getFileBuffer',
      'getFileContent',
      'getDownloadFile',
      'downloadFile',
      'getFilePath'
    ].find((fn) => typeof storageManager[fn] === 'function');

    if (!downloadMethod) {
      throw new Error(
        'Fungsi unduh file belum ada/ter-export di backend/utils/storageManager.js.'
      );
    }

    const result = await Promise.resolve(storageManager[downloadMethod](bucket, folder, fileName));
    return sendDownloadedFile(res, result, fileName);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

// Hapus file (khusus Admin)
router.delete('/buckets/:bucket/files', requireAuth, requireAdmin, async (req, res) => {
  try {
    const folder = req.query.folder || '';
    const fileName = req.query.file || '';
    await Promise.resolve(storageManager.deleteFile(req.params.bucket, folder, fileName));
    res.json({ message: `File "${fileName}" berhasil dihapus.` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Pencarian lintas bucket (Admin & Mahasiswa)
router.get('/search', requireAuth, async (req, res) => {
  try {
    const q = req.query.q || '';
    const bucket = req.query.bucket || '';
    const results = await Promise.resolve(storageManager.searchFiles(q, bucket));
    res.json({ query: q, count: results.length, results });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;