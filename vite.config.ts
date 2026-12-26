import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Preloads the two fonts that paint the hero. */
function preloadFonts(): Plugin {
  return {
    name: 'preload-fonts',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        return Object.keys(ctx.bundle ?? {})
          .filter((file) => /(playfair-display|manrope)-latin-wght-normal.*\.woff2$/.test(file))
          .map((file) => ({
            tag: 'link',
            attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${file}`, crossorigin: '' },
            injectTo: 'head' as const,
          }))
      },
    },
  }
}

/** In development, /admin is the admin page, as it is on the server. */
function adminAddress(): Plugin {
  return {
    name: 'admin-address',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (/^\/admin\/?(\?|$)/.test(req.url ?? '')) req.url = '/admin.html'
        next()
      })
    },
  }
}

// The origin is passed on unchanged, which the server checks on every change.
const toServer = { target: `http://127.0.0.1:${process.env.PORT || 4320}`, changeOrigin: false }

// The admin area is a build of its own (--mode admin), so that nothing in it reaches the public bundle.
export default defineConfig(({ mode }) => ({
  plugins: [react(), mode !== 'admin' && preloadFonts(), adminAddress()],
  server: { proxy: { '/api': toServer, '/media': toServer } },
  build: mode === 'admin' ? { emptyOutDir: false, copyPublicDir: false, rolldownOptions: { input: 'admin.html' } } : {},
}))
