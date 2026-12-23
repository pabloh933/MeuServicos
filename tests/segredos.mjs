// Procura segredo em todas as versões de todos os arquivos do Git. Mostra só o tipo e o arquivo, nunca o valor (o log é público).
import { execFileSync } from 'node:child_process';
const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 28 });
const TIPOS = {
  'chave privada': /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*(?:\\n)?[A-Za-z0-9+/]{20}/, 'conta de serviço': /"private_key_id"\s*:\s*"[0-9a-f]{20}/,
  'token do GitHub': /(?:gh[pousr]_[0-9A-Za-z]{30}|github_pat_[0-9A-Za-z_]{40})/, 'chave de IA': /\bsk-[A-Za-z0-9_-]{32}/, 'AWS': /\bAKIA[0-9A-Z]{16}\b/,
  'Stripe': /\b[sr]k_live_[0-9A-Za-z]{20}/, 'bot do Telegram': /\b\d{8,10}:AA[0-9A-Za-z_-]{33}/, 'Slack': /\bxox[abpr]-[0-9A-Za-z-]{10}/, 'sessão (JWT)': /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\./,
};
let ruim = 0, n = 0;
for (const l of git('rev-list', '--all', '--objects').toString().split('\n')) {
  const i = l.indexOf(' '), h = l.slice(0, i), f = l.slice(i + 1);
  if (i < 0 || !f || /\.(png|woff2|jpg|ico)$/.test(f) || git('cat-file', '-t', h).toString().trim() !== 'blob') continue;
  const t = git('cat-file', 'blob', h).toString(); n++;
  if (/(^|\/)(\.env(\..+)?|.*firebase-adminsdk.*\.json|.*backup.*\.json|.*\.pem)$/.test(f)) { ruim++; console.log('ARQUIVO SENSÍVEL: ' + f); }
  for (const k in TIPOS) if (TIPOS[k].test(t)) { ruim++; console.log('SEGREDO (' + k + ') em ' + f + ', versão ' + h.slice(0, 8)); }
}
console.log(`${n} versões de arquivos lidas, ${ruim} problema(s).`);
process.exit(ruim || !n ? 1 : 0);
