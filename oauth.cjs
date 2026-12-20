const { createServer } = require('node:http');
const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');

const issuer = 'https://api.websim.com';
const resource = issuer + '/mcp';
const path = '/oauth/callback';
const deadline = 180_000;

async function post(endpoint, body, signal) {
  const response = await fetch(issuer + endpoint, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': body instanceof URLSearchParams
      ? 'application/x-www-form-urlencoded' : 'application/json' },
    body: body instanceof URLSearchParams ? body : JSON.stringify(body)
  });
  if (!response.ok) throw new Error('Websim returned HTTP ' + response.status + '.');
  return response.json();
}

async function connectWebsim(openBrowser) {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const server = createServer();
  server.requestTimeout = 10_000;
  server.headersTimeout = 5_000;
  const signal = AbortSignal.timeout(deadline);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const host = '127.0.0.1:' + server.address().port;
    const redirect = 'http://' + host + path;
    const client = await post('/oauth/register', {
      client_name: 'Slime RNG Desktop',
      redirect_uris: [redirect],
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: 'account:read'
    }, signal);
    if (typeof client.client_id !== 'string' || !client.client_id ||
        client.token_endpoint_auth_method !== 'none') {
      throw new Error('Websim did not register a public desktop client.');
    }
    const authorize = new URL('/oauth/authorize', issuer);
    authorize.search = new URLSearchParams({
      response_type: 'code', client_id: client.client_id, redirect_uri: redirect,
      scope: 'account:read', resource, state,
      code_challenge: challenge, code_challenge_method: 'S256'
    });
    const code = await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('Websim sign-in timed out.')), { once: true });
      let used = false;
      server.on('request', (request, response) => {
        const reply = (status, message) => {
          response.writeHead(status, {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
            'Connection': 'close'
          });
          response.end(message);
        };
        if (request.headers.host !== host || request.method !== 'GET' || used) {
          reply(404, 'Page unavailable.');
          return;
        }
        const url = new URL('http://' + host + request.url);
        if (url.pathname !== path) {
          reply(404, 'Page unavailable.');
          return;
        }
        const returned = Buffer.from(url.searchParams.get('state') || '');
        const expected = Buffer.from(state);
        if (returned.length !== expected.length || !timingSafeEqual(returned, expected) ||
            url.searchParams.get('iss') !== issuer) {
          reply(400, 'Invalid Websim sign-in response.');
          return;
        }
        used = true;
        const code = url.searchParams.get('code');
        if (!code || url.searchParams.has('error')) {
          reply(400, 'Websim sign-in did not complete. Return to Slime RNG to retry.');
          reject(new Error('Websim sign-in was declined or interrupted.'));
          return;
        }
        reply(200, 'Websim returned to Slime RNG. You can close this tab.');
        resolve(code);
      });
      server.once('error', reject);
      Promise.resolve().then(() => openBrowser(authorize.href)).catch(reject);
    });
    const token = await post('/oauth/token', new URLSearchParams({
      grant_type: 'authorization_code', client_id: client.client_id, code,
      redirect_uri: redirect, code_verifier: verifier, resource
    }), signal);
    if (typeof token.access_token !== 'string' || !token.access_token ||
        token.token_type?.toLowerCase() !== 'bearer') {
      throw new Error('Websim did not return an account token.');
    }
    if (token.scope && token.scope !== 'account:read') {
      throw new Error('Websim returned unexpected account permissions.');
    }
    // The MCP token grants no game-save access. Keep it out of the game renderer.
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

module.exports = { connectWebsim };
