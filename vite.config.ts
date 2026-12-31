import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative paths let the same build run on GitHub Pages (/MashUpDJ/), in Docker or on S3.
  base: './',
  plugins: [react()],
})
