import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.devminor3.aeurcampus',
  appName: 'AEUR Campus Nacala',
  webDir: 'dist',
  server: {
    url: 'https://aeur-campus-nacala.onrender.com/',
    cleartext: true
  }
};

export default config;