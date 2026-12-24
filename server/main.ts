import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.ts';

const port = Number(process.env.PORT ?? 3000);
// phones on the same Wi-Fi reach this computer here
const local = Object.values(networkInterfaces()).flat().find(i => i?.family === 'IPv4' && !i.internal)?.address ?? 'localhost';
const publicUrl = process.env.PUBLIC_URL ?? `http://${local}:${port}`;
await startServer({ port, publicUrl, webDir: fileURLToPath(new URL('../web/dist', import.meta.url)), trustProxy: process.env.TRUST_PROXY === '1' });
console.log(`ButtonMania is running at ${publicUrl}`);
