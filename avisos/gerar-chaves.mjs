// Gera um par de chaves VAPID (identificam o seu servidor de avisos). Uso: node avisos/gerar-chaves.mjs
import { generateKeyPairSync } from 'node:crypto';
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const j = privateKey.export({ format: 'jwk' });
const b = s => s;
const pub = Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')]).toString('base64url');
console.log('Chave pública (vai no app/config.js, campo vapid):\n' + pub + '\n');
console.log('Chave privada (vai só no segredo VAPID_PRIVATE_KEY do GitHub, nunca no código):\n' + j.d);
