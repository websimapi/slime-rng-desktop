(() => {
  const api = '/api/slime-desktop/';
  const desktop = window.slimeDesktop;
  const saveKey = 'slime-merger-save-v2';
  const versionKey = 'slime-cloud-version';
  const backupKey = 'slime-cloud-local-backup';
  let profile;
  let connectedAccount;
  let version;
  let dirty = false;
  let busy = false;
  let conflict = false;
  let timer;
  let status = '';

  async function request(route, method = 'GET', payload) {
    if (desktop) return desktop.request(route, method, payload);
    const response = await fetch(api + route, {
      method, cache: 'no-store', signal: AbortSignal.timeout(7000),
      ...(payload ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {})
    });
    return { status: response.status, data: await response.json() };
  }

  function storeCloud(data) {
    const marker = data.account.id + ':' + data.cloud.version;
    if (localStorage.getItem(versionKey) !== marker) {
      if (data.cloud.save) {
        const local = localStorage.getItem(saveKey);
        if (local && local !== data.cloud.save) localStorage.setItem(backupKey, local);
        localStorage.setItem(saveKey, data.cloud.save);
      }
      localStorage.setItem(versionKey, marker);
    }
    profile = data.account;
    connectedAccount = profile;
    version = data.cloud.version;
  }

  // Runs before the game creates S, including on a freshly installed desktop.
  window.slimeCloudBoot = async () => {
    try {
      if (desktop) connectedAccount = await desktop.account();
      const result = await request('save');
      if (result.status === 200 && result.data.cloud) storeCloud(result.data);
      else if (connectedAccount) status = result.data.error || 'Could not reach the cloud save.';
    } catch {
      status = 'Cloud saves are temporarily unavailable.';
    }
  };

  function message(text) {
    status = text;
    const element = document.getElementById('slime-sync-status');
    if (element) element.textContent = text;
  }

  async function sync() {
    if (busy || !profile || conflict) return;
    busy = true;
    const writing = dirty;
    try {
      if (dirty && (!isFresh(S) || Number(S.rsAt) > 0)) {
        const snapshot = JSON.stringify(cloudState());
        dirty = false;
        const result = await request('save', 'PUT', { save: snapshot, version });
        if (result.status === 409) {
          conflict = true;
          dirty = true;
          message('Progress changed on another device. Open Settings and choose Load cloud save.');
          if (typeof view !== 'undefined' && view === 'settings') render();
        } else if (result.status === 200) {
          version = result.data.version;
          localStorage.setItem(versionKey, profile.id + ':' + version);
          message('Progress synced.');
        } else {
          dirty = true;
          message(result.data.error || 'Could not sync progress.');
        }
      } else if (!writing) {
        const result = await request('save');
        if (result.status === 200 && result.data.cloud?.version > version) {
          conflict = true;
          message('New progress is available. Open Settings and choose Load cloud save.');
          if (typeof view !== 'undefined' && view === 'settings') render();
        }
      }
    } catch {
      if (writing) dirty = true;
      message('Cloud saves are temporarily unavailable. Progress is still saved on this device.');
    } finally {
      busy = false;
    }
  }

  function queue() {
    if (!profile) return;
    dirty = true;
    if (!timer) timer = setTimeout(() => { timer = null; void sync(); }, 5000);
  }

  function installSettings() {
    const previous = vSettings;
    vSettings = function () {
      const content = previous.apply(this, arguments);
      const card = desktop
        ? `<section class="panel"><h3 class="sec">Websim account</h3>
          <p id="slime-sync-status" role="status">${esc(status || (connectedAccount ? 'Connected as @' + connectedAccount.username : 'Connect your Websim account to sync progress.'))}</p>
          ${connectedAccount
            ? '<button class="btn sm" type="button" id="slime-sync-now">Sync now</button> <button class="btn ghost sm" type="button" id="slime-unlink">Disconnect</button>'
            : '<button class="btn sm" type="button" id="slime-connect-main">Continue with Websim</button> <button class="btn ghost sm" type="button" id="slime-connect-dev">Connect to @api test fork</button>'}
          ${conflict ? ' <button class="btn sm" type="button" id="slime-load-cloud">Load cloud save</button>' : ''}
          </section>`
        : `<section class="panel"><h3 class="sec">Desktop app</h3>
          <button class="btn sm" id="desktop-download" type="button">Download Desktop</button>
          <button class="btn ghost sm" id="desktop-other-builds" type="button">Other versions</button>
          ${conflict ? ' <button class="btn sm" type="button" id="slime-load-cloud">Load cloud save</button>' : ''}
          <p id="slime-sync-status" role="status">${esc(status)}</p></section>`;
      return content + card;
    };
  }

  async function legacySave() {
    if (!WS?.collection) throw new Error('The Websim save collection is still loading. Try again in a moment.');
    const user = await window.websim?.getCurrentUser();
    if (!user?.id || !user.username) throw new Error('Sign in to Websim first.');
    const collection = WS.collection('slime_rng_save_v1').filter({ user_id: user.id });
    const rows = await collection.getList();
    if (!Array.isArray(rows)) throw new Error('Could not verify your existing Websim save.');
    const mine = rows.filter(row => row.user_id === user.id && typeof row.st === 'string');
    if (rows.length && !mine.length) throw new Error('Existing save ownership could not be verified.');
    mine.sort((a, b) => (Number(b.t) || 0) - (Number(a.t) || 0));
    return mine[0]?.st ?? null;
  }

  async function showApproval(link) {
    const match = /^(\d{4,5})-([a-f0-9]{64})-([a-f0-9]{64})$/.exec(link || '');
    if (!match || Number(match[1]) < 1024 || Number(match[1]) > 65535) return;
    const [, port, challenge, state] = match;
    const dialog = document.createElement('dialog');
    dialog.className = 'slime-connect-dialog';
    const title = document.createElement('h2');
    title.textContent = 'Connect Slime RNG Desktop';
    const label = document.createElement('p');
    label.setAttribute('role', 'status');
    const approve = document.createElement('button');
    approve.type = 'button';
    approve.textContent = 'Connect';
    approve.className = 'btn';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn ghost';
    close.textContent = 'Cancel';
    close.onclick = () => dialog.close();
    dialog.append(title, label, approve, close);
    document.body.append(dialog);
    dialog.showModal();
    approve.disabled = true;
    label.textContent = 'Checking your Websim account…';
    try {
      const result = await request('save');
      if (result.status !== 200) throw new Error('Sign in to Websim in this browser, then reopen the connection from the app.');
      label.textContent = 'Approve save access for @' + result.data.account.username +
        '. Continue only if you opened this page from your Slime RNG app. Code: ' + challenge.slice(0, 6).toUpperCase();
      approve.disabled = false;
      approve.onclick = async () => {
        approve.disabled = true;
        try {
          const save = result.data.cloud ? null : await legacySave();
          const grant = await request('approve', 'POST', { challenge, save });
          if (grant.status !== 200) throw new Error(grant.data.error);
          const callback = new URL('http://127.0.0.1:' + port + '/slime/oauth/callback');
          callback.search = new URLSearchParams({ code: grant.data.code, state });
          const back = document.createElement('a');
          back.href = callback.href;
          back.target = '_blank';
          back.rel = 'noreferrer noopener';
          back.className = 'btn';
          back.textContent = 'Return to the desktop app';
          label.textContent = 'Websim approved the connection.';
          approve.replaceWith(back);
          close.textContent = 'Back to game';
          close.onclick = () => {
            const clean = new URL(location.href);
            clean.searchParams.delete('slime_pair');
            history.replaceState(null, '', clean);
            location.reload();
          };
        } catch (error) {
          label.textContent = error.message || 'Could not approve this connection.';
          approve.disabled = false;
        }
      };
    } catch (error) {
      label.textContent = error.message;
    }
  }

  window.slimeCloudInstall = () => {
    installSettings();
    if (profile) {
      // Once paired, the versioned project save is authoritative on both clients.
      wsSave = queue;
      u4LateCloud = () => {};
      wsDecide = () => {};
      setInterval(() => void sync(), 20_000);
      document.addEventListener('visibilitychange', () => { if (document.hidden) void sync(); });
    }
    if (desktop) {
      desktop.onStatus(message);
      document.addEventListener('click', async event => {
        const id = event.target.closest('button')?.id;
        try {
          if (id === 'slime-connect-main' || id === 'slime-connect-dev') {
            const target = id === 'slime-connect-main' ? 'production' : 'development';
            const result = await desktop.connect(target);
            if (!result.ok) message(result.error);
          }
          if (id === 'slime-sync-now') {
            if (profile) await sync();
            else location.reload();
          }
          if (id === 'slime-unlink') await desktop.disconnect();
        } catch {
          message('The desktop connection failed. Please retry.');
        }
      });
    } else {
      const link = new URL(location.href).searchParams.get('slime_pair');
      if (link) void showApproval(link);
    }
    document.addEventListener('click', event => {
      if (event.target.closest('button')?.id !== 'slime-load-cloud') return;
      // Preserve a separate local backup and apply the cloud state on boot.
      localStorage.removeItem(versionKey);
      location.reload();
    });
    if (typeof render === 'function') render();
  };
})();
