import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: mode === 'pages' ? './' : '/',
  build: {
    ...(mode === 'pages' && { outDir: 'MyGame', cssCodeSplit: false }),
    rollupOptions: {
      output: {
        ...(mode === 'pages' && {
          entryFileNames: 'script.js',
          assetFileNames: ({ names }) => names.includes('style.css') ? 'style.css' : 'assets/[name]-[hash][extname]',
        }),
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          if (id.includes('/node_modules/three/')) return 'three-renderer'
          if (id.includes('/node_modules/cannon-es/')) return 'dice-physics'
        },
      },
    },
  },
}))
