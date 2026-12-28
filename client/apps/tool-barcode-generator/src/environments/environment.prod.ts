// apps/tool-barcode-generator/src/environments/environment.prod.ts
export const environment = {
  production: true,
  apiBaseUrl: '/api/v1',
  verifyBaseUrl: 'https://tools.acklet.com/barcode-generator',
  baseDomain: 'acklet.com',
  protocol: 'https',
  port: 443,
  features: {
    adsEnabled: false
  }
};

