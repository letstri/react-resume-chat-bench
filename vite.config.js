import path from 'node:path'
import { redact } from '@tanstack/redact/vite'
import react from '@vitejs/plugin-react'

// REACT_DIR is build/node_modules of a React checkout, or "redact". Without it, React comes from npm.
const useRedact = process.env.REACT_DIR === 'redact'
const dir = process.env.REACT_DIR && !useRedact && path.resolve(process.env.REACT_DIR)

export default {
  base: './',
  build: { outDir: process.env.OUT_DIR ?? 'dist', emptyOutDir: true, chunkSizeWarningLimit: 5000 },
  resolve: {
    alias: dir
      ? ['react-dom', 'react', 'scheduler'].flatMap((name) => [
          { find: new RegExp(`^${name}$`), replacement: path.join(dir, name) },
          { find: new RegExp(`^${name}/`), replacement: path.join(dir, name) + '/' },
        ])
      : [],
  },
  plugins: [react(), useRedact && redact()],
}
