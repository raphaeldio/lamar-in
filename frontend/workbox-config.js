// Hanya kerangka aplikasi yang disimpan. Tidak ada aturan untuk /api, jadi data pribadi tidak masuk cache.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{html,js,css,json,png,ico,ttf}'],
  globIgnores: ['sw.js', 'workbox-*.js', 'metadata.json'],
  swDest: 'dist/sw.js',
  importScripts: ['/push-handler.js'],
  ignoreURLParametersMatching: [/.*/],
  maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
};
