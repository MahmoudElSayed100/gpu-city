// Makes the QR code for the site (SVG and PNG), then scans the PNG to check it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import jsqr from 'jsqr';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';

export const SITE = 'https://elsayed.engineer/gpu-city/';
const options = { errorCorrectionLevel: 'M', margin: 4, color: { dark: '#07070d', light: '#ffffff' } };
mkdirSync('src/assets', { recursive: true });
mkdirSync('print', { recursive: true });
const svg = await QRCode.toString(SITE, { ...options, type: 'svg' });
writeFileSync('src/assets/qr.svg', svg);
writeFileSync('print/gpu-city-qr.svg', svg);
await QRCode.toFile('print/gpu-city-qr.png', SITE, { ...options, width: 2000 });
const png = PNG.sync.read(readFileSync('print/gpu-city-qr.png'));
const read = (jsqr.default ?? jsqr)(new Uint8ClampedArray(png.data), png.width, png.height)?.data;
if (read !== SITE) throw new Error(`QR scan gave ${read}`);
console.log(`QR code scans as ${read}`);
