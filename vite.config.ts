import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Der Browser selbst verbietet der fertigen App jede Verbindung nach außen.
const lockdown: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    injectTo: 'head-prepend',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self' data:; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'",
    },
  }],
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), lockdown],
})
