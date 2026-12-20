function isTerminalUrl(candidate, target) {
  try { const a = new URL(candidate); const b = new URL(target); return a.origin === b.origin && a.pathname === b.pathname; }
  catch { return false; }
}
async function authorizeExit(credentials, target, request = fetch) {
  if (!credentials || typeof credentials.email !== 'string' || typeof credentials.password !== 'string') return false;
  const url = new URL('/api/booth/terminal/authorize-exit', target);
  const response = await request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials), signal: AbortSignal.timeout(8000), redirect: 'error' });
  return response.ok && (await response.json()).authorized === true;
}
module.exports = { isTerminalUrl, authorizeExit };
