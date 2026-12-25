import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.ts';

const port = Number(process.env.PORT ?? 3000);
// phones on the same Wi-Fi reach this computer here
const local = Object.values(networkInterfaces()).flat().find(i => i?.family === 'IPv4' && !i.internal)?.address ?? 'localhost';
const publicUrl = process.env.PUBLIC_URL ?? `http://${local}:${port}`;
await startServer({ port, publicUrl, webDir: fileURLToPath(new URL('../web/dist', import.meta.url)), addressHeader: process.env.ADDRESS_HEADER, dailyBytes: Number(process.env.DAILY_GB ?? Infinity) * 1e9 });
console.log(`ButtonMania is running at ${publicUrl}`);
