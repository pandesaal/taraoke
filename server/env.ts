// Loads .env into process.env. Imported first in index.ts so other modules see
// the values when they load.
try {
  process.loadEnvFile()
} catch {
  // No .env file: use the defaults.
}
