const { mkdir, cp, writeFile } = require('node:fs/promises');
const { dirname, join } = require('node:path');
const { createHash } = require('node:crypto');
const { files } = require('./game-assets.json');

const base = 'https://jtxtqfou6ymctr7dxc8a.c.websim.com/';
const assets = files.filter(({ path }) => /^slime-(style|code-\d)\.txt$|^uploads\//.test(path));
async function download({ path, hash }) {
  const url = new URL(path, base);
  url.searchParams.set('v', '97');
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(45_000), redirect: 'error' });
      if (!response.ok) throw new Error(path + ' returned HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (createHash('sha256').update(bytes).digest('hex') !== hash) throw new Error(path + ' checksum mismatch');
      const file = join('game', path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, bytes);
      return;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

async function main() {
  await cp('game-shell', 'game', { recursive: true });
  await Promise.all(assets.map(download));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
