const { createServer } = require('node:http');
const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');

const projects = {
  production: { page: 'https://websim.com/@Miiso/slime-rng', origin: 'https://jtxtqfou6ymctr7dxc8a.c.websim.com' },
  development: { page: 'https://websim.com/@api/slime-rng', origin: 'https://kept6zv2fhg8j01ro6po.c.websim.com' }
};

async function api(target, route, method = 'GET', payload, token) {
  const response = await fetch(projects[target].origin + '/api/slime-desktop/' + route, {
    method, redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: {
      ...(payload ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { 'x-slime-session': token } : {})
    },
    ...(payload ? { body: JSON.stringify(payload) } : {})
  });
  let data;
  try { data = await response.json(); } catch { data = {}; }
  return { status: response.status, data };
}

async function linkAccount(target, openBrowser, onWaiting) {
  const health = await api(target, 'health');
  if (health.status !== 200 || health.data.protocol !== 1) {
    throw new Error(target === 'production'
      ? 'Miiso’s project has not enabled desktop sync yet. The @api test fork is available.'
      : 'The test project’s desktop sync is unavailable.');
  }
  const verifier = randomBytes(32).toString('hex');
  const state = randomBytes(32);
  const challenge = createHash('sha256').update(verifier).digest('hex');
  const started = await api(target, 'start', 'POST', { challenge });
  if (started.status !== 200) throw new Error('Websim could not start account linking.');
  const server = createServer();
  server.requestTimeout = 5000;
  server.headersTimeout = 5000;
  const timeout = AbortSignal.timeout(290_000);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const host = '127.0.0.1:' + server.address().port;
    const browser = new URL(projects[target].page);
    browser.searchParams.set('slime_pair', [server.address().port, challenge, state.toString('hex')].join('-'));
    return await new Promise((resolve, reject) => {
      let redeeming = false;
      timeout.addEventListener('abort', () => reject(new Error('The connection expired. Please try again.')), { once: true });
      server.on('request', async (request, response) => {
        const reply = (status, text) => {
          response.writeHead(status, {
            'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer', 'Connection': 'close'
          });
          response.end(text);
        };
        if (request.method !== 'GET' || request.headers.host !== host || !request.url?.startsWith('/slime/oauth/callback?')) {
          reply(404, 'Page unavailable.');
          return;
        }
        const query = new URL('http://' + host + request.url).searchParams;
        const returned = query.get('state') || '';
        const code = query.get('code') || '';
        if (redeeming || !/^[a-f0-9]{64}$/.test(returned) || !/^[a-f0-9]{64}$/.test(code) ||
            !timingSafeEqual(state, Buffer.from(returned, 'hex'))) {
          reply(400, 'Invalid connection. Return to Slime RNG to try again.');
          return;
        }
        redeeming = true;
        try {
          const result = await api(target, 'exchange', 'POST', { code, verifier });
          if (result.status !== 200 || !/^[a-f0-9]{64}$/.test(result.data.token || '')) {
            throw new Error(result.data.error || 'Websim could not verify this connection.');
          }
          const token = result.data.token;
          const saved = await api(target, 'save', 'GET', undefined, token);
          if (saved.status !== 200 || !saved.data.account?.id || !saved.data.cloud) {
            throw new Error('Could not verify the connected Websim account.');
          }
          reply(200, 'Slime RNG is connected. You can close this tab.');
          await new Promise(done => response.writableFinished ? done() : response.once('finish', done));
          resolve({ target, token, account: saved.data.account });
        } catch (error) {
          reply(400, 'Could not connect. Return to Slime RNG to try again.');
          reject(error);
        }
      });
      server.once('error', reject);
      onWaiting(challenge.slice(0, 6).toUpperCase());
      Promise.resolve().then(() => openBrowser(browser.href)).catch(reject);
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

module.exports = { api, linkAccount, projects };
