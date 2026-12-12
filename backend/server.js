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

// Pastikan storage & Firebase Admin siap sebelum menangani request API
app.use('/api', async (req, res, next) => {
  try {
    await Promise.resolve(storageManager.initStorage());
    next();
  } catch (err) {
    res.status(500).json({ error: err.message || 'Gagal menginisialisasi storage.' });
  }
});

// API Routes
app.use('/api', storageRoutes);

// Guard agar endpoint /api yang tidak ada tetap mengembalikan JSON, bukan HTML
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Endpoint API ${req.originalUrl} tidak ditemukan.` });
});

// Sajikan file frontend statis
const frontendDir = path.resolve(__dirname, '../frontend');
app.use(express.static(frontendDir));

app.get('*', (req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

// Penanganan error upload Multer & error umum
app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      error: `Ukuran file melebihi batas maksimal (${process.env.MAX_FILE_SIZE_MB || 20} MB).`
    });
  }
  res.status(500).json({ error: err.message || 'Terjadi kesalahan pada server.' });
});

if (!process.env.VERCEL) {
  Promise.resolve(storageManager.initStorage())
    .then(() => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Cloud Bucket Storage berjalan pada http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Gagal inisialisasi awal:', err);
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Cloud Bucket Storage berjalan pada http://localhost:${PORT}`);
      });
    });
}

module.exports = app;