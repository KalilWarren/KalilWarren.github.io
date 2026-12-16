import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main:     resolve(__dirname, 'index.html'),
        cv:       resolve(__dirname, 'cv.html'),
        research: resolve(__dirname, 'research.html'),
        teaching: resolve(__dirname, 'teaching.html'),
        news:     resolve(__dirname, 'news.html'),
        reading:  resolve(__dirname, 'reading.html'),
        toolkit:  resolve(__dirname, 'toolkit.html'),
        student:  resolve(__dirname, 'student.html'),
        '404':    resolve(__dirname, '404.html'),
      },
    },
  },
});
