import { fileURLToPath, URL } from 'node:url'

import { build, defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) }

// 控件样张页（controls.html，从设置的关于页打开）用的是新标签页的全部组件。和新标签页一起打包的话，
// 共用的代码会被拆成单独的小文件，打开新标签页就要多读几个。所以等正式的打完，再单独打一遍放进同一个目录
const controlsPage = (): Plugin => {
  let outDir = 'dist'
  let failed = false
  return {
    name: 'dotab-controls-page',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    buildEnd(error) {
      failed = !!error
    },
    async closeBundle() {
      if (failed) return
      await build({
        configFile: false,
        logLevel: 'warn',
        plugins: [vue()],
        base: './',
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          rollupOptions: { input: { controls: fileURLToPath(new URL('./controls.html', import.meta.url)) } },
        },
        resolve: { alias },
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueDevTools(),
    controlsPage(),
  ],
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      // 新标签页之外还有一个后台脚本（工具栏和右键菜单的“添加到 Micatab”），manifest 里按固定名字引用
      input: {
        home: fileURLToPath(new URL('./home.html', import.meta.url)),
        // 工具栏图标的小菜单（网站已经在 Micatab 里时）
        popup: fileURLToPath(new URL('./popup.html', import.meta.url)),
        background: fileURLToPath(new URL('./src/background.ts', import.meta.url)),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js'),
      },
    },
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
  },
  resolve: { alias },
})
