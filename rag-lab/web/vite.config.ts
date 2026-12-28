/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// GitHub Pages serves project sites from https://USER.github.io/REPO/... .
// A relative base ('./') makes every asset URL relative to index.html, so the
// same build works at /, /REPO/ or /REPO/rag-lab/. Override with VITE_BASE.
export default defineConfig({
  base: process.env.VITE_BASE ?? './',
  plugins: [react(), tailwindcss()],
  resolve: {
    // packages/web-core has no node_modules: its npm imports resolve from this lab.
    dedupe: ['@radix-ui/react-dialog', '@radix-ui/react-slot', '@radix-ui/react-tabs', '@radix-ui/react-tooltip', 'react', 'react-dom', 'class-variance-authority', 'clsx', 'tailwind-merge', 'lucide-react', 'js-tiktoken'],
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@shared': path.resolve(import.meta.dirname, '../shared'),
      '@web-core': path.resolve(import.meta.dirname, '../../packages/web-core'),
    },
  },
  server: { port: 5173, fs: { allow: ['.', '../shared', '../../packages/shared', '../../packages/web-core'] } },
  preview: { port: 4173 },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('plotly.js')) return 'plotly'
          if (id.includes('@xyflow')) return 'reactflow'
          if (id.includes('react-dom') || id.includes('/react/')) return 'react'
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Loading the tokenizer takes a few seconds on a busy machine; the default is 5 s.
    testTimeout: 20_000,
  },
})
