import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.animix.mobile',
  appName: 'Animix',
  webDir: 'dist',
  backgroundColor: '#090909',
  android: {
    allowMixedContent: true,
    backgroundColor: '#090909',
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
