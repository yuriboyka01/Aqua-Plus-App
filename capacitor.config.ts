import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.aquaplus.service',
  appName: 'Aqua Plus RO Tech',
  webDir: 'dist',
  plugins: {
    CapacitorHttp: {
      enabled: false,
    },
    CapacitorUpdater: {
      autoUpdate: false,
      resetWhenUpdate: true,
      shakeMenu: false,
      stripShakeMenu: true,
    },
  },
};

export default config;
