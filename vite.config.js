import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resultsProxy } from './server/results-proxy.js';

const resultsPlugin = {
  name: 'official-results-proxy',
  configureServer(server) { server.middlewares.use(resultsProxy); },
  configurePreviewServer(server) { server.middlewares.use(resultsProxy); },
};

export default defineConfig({ plugins: [react(), resultsPlugin] });
