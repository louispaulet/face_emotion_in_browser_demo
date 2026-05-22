import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/face_emotion_in_browser_demo/',
  plugins: [react()],
});
