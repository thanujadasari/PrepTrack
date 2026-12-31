import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The browser sees one address for the app and the API, so login cookies just work.
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:8787' } },
})
