import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    watch: {
      ignored: ['**/.qa-*/**'],
    },
  },
  build: {
    target: 'es2020',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: 'index.html',
        about: 'about.html',
        approach: 'approach.html',
        missionControl: 'mission-control.html',
        projects: 'projects.html',
        team: 'team.html',
        waitlist: 'waitlist.html',
        privacy: 'privacy.html',
        terms: 'terms.html',
      },
    },
  },
});
