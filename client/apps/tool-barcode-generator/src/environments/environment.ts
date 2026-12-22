// apps/tool-barcode-generator/src/environments/environment.ts
export const environment = {
  production: false,
  apiBaseUrl: 'http://localhost:8080/api/v1',
  verifyBaseUrl: 'http://tools.localhost:4200/barcode-generator',
  baseDomain: 'localhost',
  protocol: 'http',
  port: 4200,
  features: {
    adsEnabled: false
  }
};

