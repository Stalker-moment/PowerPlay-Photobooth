// Offline preflight. Never calls DOKU or prints credential values.
import { dokuConfiguration } from '../apps/api/dist/services/doku.js';
const settings = dokuConfiguration('production');
const names = { clientId: 'DOKU_PROD_CLIENT_ID', secret: 'DOKU_PROD_SECRET_KEY', merchantId: 'DOKU_PROD_MERCHANT_ID', terminalId: 'DOKU_PROD_TERMINAL_ID', postalCode: 'DOKU_PROD_POSTAL_CODE', privateKey: 'DOKU_PROD_PRIVATE_KEY_PATH' };
console.log('DOKU production: offline configuration check');
console.log(settings.ready ? 'Required local fields are present. Live payments are NOT verified.' : 'Configuration is incomplete.');
for (const item of settings.missing) console.log(`Missing or invalid: ${names[item] || item}`);
console.log('Before activation: confirm the merchant public key, Terminal ID, HTTPS notification URL, sandbox evidence and settlement handling with DOKU.');
process.exitCode = settings.ready ? 0 : 1;
