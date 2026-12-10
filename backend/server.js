require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const storageManager = require('./utils/storageManager');
const storageRoutes = require('./routes/storageRoutes');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Pastikan Firestore siap sebelum memproses request API (penting untuk Vercel)
app.use('/api', async (req, res, next) => {
  try {
    await storageManager.initStorage();
    next();
  } catch (err) {
    next(err);
  }
});

// API Routes
app.use('/api', storageRoutes);

// Sajikan file frontend statis (untuk dijalankan lokal)
const frontendDir = path.resolve(__dirname, '../frontend');
app.use(express.static(frontendDir));

app.get('*', (req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

// Penanganan error upload Multer
app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      error: `Ukuran file melebihi batas maksimal (${process.env.MAX_FILE_SIZE_MB || 20} MB).`
    });
  }
  res.status(500).json({ error: err.message || 'Terjadi kesalahan pada server.' });
});

async function startServer() {
  try {
    await storageManager.initStorage();
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Cloud Bucket Storage (Firestore) berjalan pada http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Gagal menginisialisasi Firestore:', err.message);
    process.exit(1);
  }
}

// Jalankan app.listen hanya jika dijalankan langsung di lokal (npm start)
if (require.main === module) {
  startServer();
}

// Export app untuk Vercel Serverless
module.exports = app;