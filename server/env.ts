// Loads .env into process.env.
try {
  process.loadEnvFile()
} catch {
  // No .env file: use the defaults.
}
