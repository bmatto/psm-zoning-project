import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Served under portsmouth.byronmatto.com/analysis/zoning/ via a rewrite from
// the civic site, so every asset URL carries that prefix. vercel.json maps the
// prefix back to dist/ for this project's own domains.
export const BASE_PATH = '/analysis/zoning/'

export default defineConfig({
  base: BASE_PATH,
  plugins: [react()],
  // The parcel table (~4,800 rows) is bundled; ~130 kB gzipped.
  build: { chunkSizeWarningLimit: 1000 },
})
