const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');

function getDb() {
  if (!admin.apps.length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const credObj = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      admin.initializeApp({
        credential: admin.credential.cert(credObj)
      });
    } else {
      const localKeyPath = path.resolve(__dirname, '../../config/firebase-service-account.json');
      if (fs.existsSync(localKeyPath)) {
        const credObj = JSON.parse(fs.readFileSync(localKeyPath, 'utf-8'));
        admin.initializeApp({
          credential: admin.credential.cert(credObj)
        });
      } else {
        admin.initializeApp();
      }
    }
  }
  return admin.firestore();
}

function getAdminEmails() {
  return String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

async function ensureUserProfile(decodedToken) {
  const db = getDb();
  const uid = decodedToken.uid;
  const email = String(decodedToken.email || '').trim().toLowerCase();
  const name = decodedToken.name || (email ? email.split('@')[0] : 'Pengguna');
  const photoURL = decodedToken.picture || '';
  const isEnvAdmin = Boolean(email && getAdminEmails().includes(email));

  const userRef = db.collection('users').doc(uid);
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

async function attachUserRole(req, res, next) {
  try {
    const decoded = req.user || req.firebaseUser;
    if (!decoded || !decoded.uid) {
      return res.status(401).json({ error: 'Token autentikasi tidak ditemukan.' });
    }
    const profile = await ensureUserProfile(decoded);
    req.user = { ...decoded, ...profile };
    next();
  } catch (err) {
    res.status(500).json({ error: `Gagal memuat role pengguna: ${err.message}` });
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

async function listUsers() {
  const db = getDb();
  const snap = await db.collection('users').get();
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
  const db = getDb();
  const userRef = db.collection('users').doc(String(targetUid));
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

module.exports = {
  ensureUserProfile,
  attachUserRole,
  requireAdmin,
  listUsers,
  updateUserRole
};