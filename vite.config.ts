import { defineConfig, type Plugin, type Connect } from 'vite';
import { sealOrderContact } from './server/order-contact.mjs';
import { customerLookup } from './server/customer-api.mjs';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

function customerApi(): Plugin {
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const path = req.url?.split('?')[0];
    if (path === '/api/order-contact/seal') {
      void sealOrderContact(req, res);
      return;
    }
    if (path === '/api/customers/lookup') {
      void customerLookup(req, res);
      return;
    }
    next();
  };
  return {
    name: 'show-customer-api',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}

export default defineConfig(() => ({
  plugins: [react(), customerApi()],
  build: { rollupOptions: { input: { app: 'index.html', customerApi: 'api/index.html' } } },
  server: {
    watch: { usePolling: true, interval: 800 /* 300~1500 */ },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
}));
