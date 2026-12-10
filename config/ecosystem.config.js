module.exports = {
  apps: [
    {
      name: 'cloud-bucket-storage',
      script: './backend/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        STORAGE_PATH: './storage',
        MAX_FILE_SIZE_MB: 20
      }
    }
  ]
};