(function () {
  const cfg = window.PENNY_CONFIG || {};
  const apkStatusPill = document.getElementById('apkStatusPill');
  const ipaStatusPill = document.getElementById('ipaStatusPill');
  const downloadBtnText = document.getElementById('downloadBtnText');
  const downloadIpaBtnText = document.getElementById('downloadIpaBtnText');
  const checksumBox = document.getElementById('checksumBox');
  const checksumVal = document.getElementById('checksumVal');
  const ipaChecksumBox = document.getElementById('ipaChecksumBox');
  const ipaChecksumVal = document.getElementById('ipaChecksumVal');
  const apkModal = document.getElementById('apkModal');
  const ipaModal = document.getElementById('ipaModal');
  const closeApkModalBtn = document.getElementById('closeApkModal');
  const closeIpaModalBtn = document.getElementById('closeIpaModal');
  const copyBuildBtn = document.getElementById('copyBuildCmd');
  const buildCmdText = document.getElementById('buildCmdText');

  if (cfg.APP_VERSION) {
    const vEl = document.getElementById('specVersion');
    if (vEl) vEl.textContent = cfg.APP_VERSION;
    if (downloadBtnText) {
      downloadBtnText.textContent = cfg.APK_SIZE_LABEL
        ? `Download APK (${cfg.APK_SIZE_LABEL})`
        : `Download Penny v${cfg.APP_VERSION} APK`;
    }
    if (downloadIpaBtnText) {
      downloadIpaBtnText.textContent = cfg.IPA_SIZE_LABEL
        ? `Download IPA (${cfg.IPA_SIZE_LABEL})`
        : 'Download IPA (iPhone)';
    }
    const metaEl = document.getElementById('versionMeta');
    if (metaEl) {
      const sizePart = cfg.APK_SIZE_LABEL ? ` · APK ${cfg.APK_SIZE_LABEL}` : '';
      metaEl.textContent = `v${cfg.APP_VERSION}${sizePart} · ${cfg.MIN_ANDROID || 'Android 8.0+'} & ${cfg.MIN_IOS || 'iOS 15.1+'}`;
    }
  }
  if (cfg.MIN_ANDROID || cfg.MIN_IOS) {
    const osEl = document.getElementById('specMinOs');
    if (osEl) osEl.textContent = `${cfg.MIN_ANDROID || 'Android 8.0+'} / ${cfg.MIN_IOS || 'iOS 15.1+'}`;
  }
  if (cfg.PACKAGE_ID) {
    const pkgEl = document.getElementById('specPkg');
    if (pkgEl) pkgEl.textContent = cfg.PACKAGE_ID;
  }
  if (cfg.APK_SHA256 && checksumBox && checksumVal) {
    checksumVal.textContent = cfg.APK_SHA256;
    checksumBox.hidden = false;
  }
  if (cfg.IPA_SHA256 && ipaChecksumBox && ipaChecksumVal) {
    ipaChecksumVal.textContent = cfg.IPA_SHA256;
    ipaChecksumBox.hidden = false;
  }
  if (buildCmdText && cfg.BUILD_APK_COMMAND) {
    buildCmdText.textContent = cfg.BUILD_APK_COMMAND;
  }

  let resolvedApkUrl = null;
  let resolvedIpaUrl = null;

  function setStatus(el, text, kind) {
    if (!el) return;
    el.textContent = text;
    el.classList.remove('ready', 'pending');
    if (kind) el.classList.add(kind);
  }

  async function detectFileAvailability(externalUrl, localPath, el, readyLabel, pendingLabel) {
    if (externalUrl && externalUrl.trim().length > 0) {
      setStatus(el, readyLabel, 'ready');
      return externalUrl.trim();
    }

    try {
      const res = await fetch(localPath, { method: 'HEAD', cache: 'no-store' });
      if (res.ok) {
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!contentType.includes('text/html')) {
          setStatus(el, readyLabel, 'ready');
          return localPath;
        }
      }
    } catch {
      // Not available yet or offline file:// preview
    }

    setStatus(el, pendingLabel, 'pending');
    return null;
  }

  function triggerDownload(url, fallbackName) {
    if (/^https?:\/\//i.test(url)) {
      window.location.assign(url);
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  document.querySelectorAll('.js-download-apk').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const url =
        resolvedApkUrl ||
        (await detectFileAvailability(
          cfg.APK_EXTERNAL_URL,
          cfg.APK_LOCAL_PATH || './downloads/penny-v1.2.0.apk',
          apkStatusPill,
          'Android APK ready',
          'Build APK to enable download'
        ));
      if (url) {
        resolvedApkUrl = url;
        triggerDownload(url, cfg.APK_FILENAME || 'penny-v1.2.0.apk');
      } else if (apkModal) {
        apkModal.hidden = false;
      }
    });
  });

  document.querySelectorAll('.js-download-ipa').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const url =
        resolvedIpaUrl ||
        (await detectFileAvailability(
          cfg.IPA_EXTERNAL_URL,
          cfg.IPA_LOCAL_PATH || './downloads/penny-v1.2.0.ipa',
          ipaStatusPill,
          'iPhone IPA ready',
          'iPhone IPA: Free GitHub Actions build'
        ));
      if (url) {
        resolvedIpaUrl = url;
        triggerDownload(url, cfg.IPA_FILENAME || 'penny-v1.2.0.ipa');
      } else if (ipaModal) {
        ipaModal.hidden = false;
      }
    });
  });

  function closeAllModals() {
    if (apkModal) apkModal.hidden = true;
    if (ipaModal) ipaModal.hidden = true;
  }

  if (closeApkModalBtn) closeApkModalBtn.addEventListener('click', closeAllModals);
  if (closeIpaModalBtn) closeIpaModalBtn.addEventListener('click', closeAllModals);
  [apkModal, ipaModal].forEach((m) => {
    if (!m) return;
    m.addEventListener('click', (e) => {
      if (e.target === m) closeAllModals();
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
  });

  if (copyBuildBtn && buildCmdText) {
    copyBuildBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(buildCmdText.textContent || '');
        copyBuildBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyBuildBtn.textContent = 'Copy';
        }, 1800);
      } catch {
        copyBuildBtn.textContent = 'Select & Copy';
      }
    });
  }

  // Interactive 3-phone showcase switcher
  const showcaseTabs = document.querySelectorAll('.showcase-tab');
  const phones = document.querySelectorAll('.phone');
  showcaseTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-screen');
      showcaseTabs.forEach((t) => t.classList.toggle('active', t === tab));
      phones.forEach((p) => p.classList.toggle('active', p.getAttribute('data-phone') === target));
    });
  });

  // Install guide tabs (Android APK / iPhone)
  const installTabs = document.querySelectorAll('.install-tab');
  const guidePanels = document.querySelectorAll('.guide-panel');
  installTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-guide');
      installTabs.forEach((t) => t.classList.toggle('active', t === tab));
      guidePanels.forEach((p) =>
        p.classList.toggle('active', p.getAttribute('data-guide-panel') === target)
      );
    });
  });

  // Check both binaries on load
  detectFileAvailability(
    cfg.APK_EXTERNAL_URL,
    cfg.APK_LOCAL_PATH || './downloads/penny-v1.2.0.apk',
    apkStatusPill,
    'Android APK ready',
    'Build APK to enable download'
  ).then((u) => {
    resolvedApkUrl = u;
  });

  detectFileAvailability(
    cfg.IPA_EXTERNAL_URL,
    cfg.IPA_LOCAL_PATH || './downloads/penny-v1.2.0.ipa',
    ipaStatusPill,
    'iPhone IPA ready',
    'iPhone IPA: Free GitHub Actions build'
  ).then((u) => {
    resolvedIpaUrl = u;
  });
})();
