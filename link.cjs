const { createHash, randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { api, projects } = require('./oauth.cjs');

async function linkProject(target, openBrowser, onWaiting, signal) {
  const check = await api(target, 'health');
  if (check.status !== 200 || !check.data.device) throw new Error('Desktop sync is unavailable for this project.');
  const verifier = randomBytes(32).toString('hex');
  const challenge = createHash('sha256').update(verifier).digest('hex');
  const created = await api(target, 'start', 'POST', { challenge });
  if (created.status !== 200) throw new Error('Could not start the Websim connection.');
  signal.throwIfAborted();
  const url = new URL(projects[target].page);
  url.searchParams.set('slime_device', challenge);
  onWaiting(challenge.slice(0, 6).toUpperCase());
  await openBrowser(url.href);
  const expiry = Date.now() + 285_000;
  while (Date.now() < expiry) {
    await delay(2000, undefined, { signal });
    const result = await api(target, 'device', 'POST', { verifier });
    signal.throwIfAborted();
    if (result.status === 202) continue;
    if (result.status !== 200 || !/^[a-f0-9]{64}$/.test(result.data.token || '')) {
      throw new Error(result.data.error || 'Websim could not complete the connection.');
    }
    const token = result.data.token;
    const saved = await api(target, 'save', 'GET', undefined, token);
    if (saved.status !== 200 || !saved.data.account?.id || !saved.data.cloud) {
      throw new Error('Could not load your Websim account save.');
    }
    return { target, token, account: saved.data.account };
  }
  throw new Error('The approval expired. Select Play to try again.');
}

module.exports = { linkProject };
