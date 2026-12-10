const express = require('express');
const multer = require('multer');
const storageManager = require('../utils/storageManager');

const router = express.Router();
const maxFileSizeMB = Number(process.env.MAX_FILE_SIZE_MB || 20);

// Gunakan memoryStorage agar aman berjalan di Vercel Serverless maupun lokal
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSizeMB * 1024 * 1024
  }
});

// Middleware verifikasi token Firebase Auth
async function verifyFirebaseAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Akses ditolak. Silakan masuk terlebih dahulu.'
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({
        error: 'Token autentikasi tidak ditemukan.'
      });
    }

    const decoded = await storageManager.verifyIdToken(token);
    req.user = decoded;
    next();
  } catch (err) {
    res.status(401).json({
      error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.'
    });
  }
}

router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Semua endpoint storage wajib login Firebase
router.use(verifyFirebaseAuth);

router.get('/buckets', async (req, res) => {
  try {
    const data = await storageManager.listBuckets();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/buckets', async (req, res) => {
  try {
    const { name, description } = req.body;
    const created = await storageManager.createBucket(name, description);
    res.status(201).json({ message: 'Bucket berhasil dibuat.', bucket: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/buckets/:bucket', async (req, res) => {
  try {
    await storageManager.deleteBucket(req.params.bucket);
    res.json({ message: `Bucket "${req.params.bucket}" berhasil dihapus.` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/buckets/:bucket/contents', async (req, res) => {
  try {
    const folder = req.query.folder || '';
    const data = await storageManager.listContents(req.params.bucket, folder);
    res.json(data);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

router.post('/buckets/:bucket/folders', async (req, res) => {
  try {
    const { name, parentFolder } = req.body;
    const created = await storageManager.createFolder(req.params.bucket, name, parentFolder || '');
    res.status(201).json({ message: 'Folder berhasil dibuat.', folder: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/buckets/:bucket/folders', async (req, res) => {
  try {
    const folder = req.query.folder || '';
    await storageManager.deleteFolder(req.params.bucket, folder);
    res.json({ message: 'Folder berhasil dihapus.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/buckets/:bucket/upload', upload.array('files', 20), async (req, res) => {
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
        const result = await storageManager.saveUploadedFile(file, req.params.bucket, folder);
        saved.push(result);
      } catch (fileErr) {
        errors.push(fileErr.message);
      }
    }

    if (saved.length === 0) {
      return res.status(400).json({ error: errors.join(' ') });
    }

    res.status(201).json({
      message: `${saved.length} file berhasil diunggah.`,
      files: saved,
      warnings: errors
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/buckets/:bucket/download', async (req, res) => {
  try {
    const folder = req.query.folder || '';
    const fileName = req.query.file || '';
    const fileData = await storageManager.getFileForDownload(req.params.bucket, folder, fileName);

    res.setHeader('Content-Type', fileData.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(fileData.name)}`
    );
    res.send(fileData.buffer);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

router.delete('/buckets/:bucket/files', async (req, res) => {
  try {
    const folder = req.query.folder || '';
    const fileName = req.query.file || '';
    await storageManager.deleteFile(req.params.bucket, folder, fileName);
    res.json({ message: `File "${fileName}" berhasil dihapus.` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/search', async (req, res) => {
  try {
    const q = req.query.q || '';
    const bucket = req.query.bucket || '';
    const results = await storageManager.searchFiles(q, bucket);
    res.json({ query: q, count: results.length, results });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;