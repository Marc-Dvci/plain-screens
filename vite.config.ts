import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// The app lives in web/; shared/ holds the code the server and the browser both run.
export default defineConfig({
  root: 'web',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  server: { port: 5173 },
  preview: { port: 4173 },
  build: {
    outDir: 'dist',
    target: 'es2022',
    // Keep the framework cacheable across changes to screens and action checks.
    rollupOptions: {
      output: {
        manualChunks: { framework: ['react', 'react-dom/client', 'react-router-dom'] },
      },
    },
  },
})
