(() => {
  const release = 'https://github.com/websimapi/slime-rng-desktop/releases/download/v0.3.0/';
  const builds = [
    ['Windows (64-bit)', 'Slime-RNG-win-x64.exe'],
    ['Windows (ARM64)', 'Slime-RNG-win-arm64.exe'],
    ['macOS (Apple silicon)', 'Slime-RNG-mac-arm64.dmg'],
    ['macOS (Intel)', 'Slime-RNG-mac-x64.dmg'],
    ['Linux (64-bit)', 'Slime-RNG-linux-x86_64.AppImage']
  ];
  const picker = document.getElementById('desktop-builds');
  const options = picker.querySelector('ul');

  for (const [label, filename] of builds) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = release + filename;
    link.textContent = label;
    item.append(link);
    options.append(item);
  }

  async function selectBuild() {
    const ua = navigator.userAgent;
    const clientHints = navigator.userAgentData;
    const platform = clientHints?.platform || navigator.platform;
    if (clientHints?.mobile || /Android|iPhone|iPad|iPod/i.test(ua) ||
        (/Mac/i.test(platform) && navigator.maxTouchPoints > 1)) return;
    let hints;
    try {
      hints = await clientHints?.getHighEntropyValues(['architecture', 'bitness']);
    } catch {}
    const arm = hints?.architecture === 'arm' || /arm64|aarch64/i.test(platform + ' ' + ua);
    if (/win/i.test(platform)) return builds[arm ? 1 : 0][1];
    if (/mac/i.test(platform)) {
      if (arm) return builds[2][1];
      if (hints?.architecture === 'x86') return builds[3][1];
      return;
    }
    if (/linux/i.test(platform) && !arm &&
        (hints?.bitness === '64' || /x86_64|amd64/i.test(platform + ' ' + ua))) return builds[4][1];
  }

  let preferred;
  selectBuild().then(build => { preferred = build; });
  document.addEventListener('click', event => {
    const id = event.target.closest('button')?.id;
    if (id === 'desktop-other-builds' || (id === 'desktop-download' && !preferred)) {
      picker.showModal();
    } else if (id === 'desktop-download') {
      const link = document.createElement('a');
      link.href = release + preferred;
      link.click();
    }
  });
  document.getElementById('desktop-close-builds').addEventListener('click', () => picker.close());
})();
