import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

const moduleToBuild = process.env.BUILD_MODULE;

const commonOutputConfig = {
  manualChunks(id) {
    if (id.includes('node_modules')) {
      if (id.includes('exceljs') || id.includes('file-saver') || id.includes('luckyexcel') || id.includes('hot-formula-parser') || id.includes('@fortune-sheet')) {
        return 'vendor-sheets';
      }
      if (id.includes('jspdf') || id.includes('html2canvas')) {
        return 'vendor-pdf';
      }
      if (id.includes('antd') || id.includes('@ant-design')) {
        return 'vendor-antd';
      }
      if (id.includes('lucide-react')) {
        return 'vendor-icons';
      }
      if (id.includes('leaflet')) {
        return 'vendor-maps';
      }
      if (id.includes('@supabase')) {
        return 'vendor-supabase';
      }
      if (id.includes('dexie')) {
        return 'vendor-dexie';
      }
      if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
        return 'vendor-react';
      }
      if (id.includes('i18next') || id.includes('react-i18next')) {
        return 'vendor-i18n';
      }
      if (id.includes('react-router-dom') || id.includes('react-router')) {
        return 'vendor-router';
      }
      if (id.includes('react-barcode') || id.includes('qrcode.react') || id.includes('html5-qrcode')) {
        return 'vendor-barcode';
      }
    }
  }
};

let buildConfig = {
  chunkSizeWarningLimit: 1200,
  rollupOptions: {
    input: {
      main: resolve(__dirname, 'index.html'),
      warehouse: resolve(__dirname, 'warehouse.html'),
    },
    output: commonOutputConfig
  }
};

if (moduleToBuild) {
  buildConfig = {
    outDir: `dist/${moduleToBuild}`,
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        [moduleToBuild]: resolve(__dirname, `${moduleToBuild}.html`),
      },
      output: commonOutputConfig
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    host: true,
    allowedHosts: true,
  },
  build: buildConfig
})


