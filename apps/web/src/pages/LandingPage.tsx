import { useCallback, useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { CodeBlock } from '../components/CodeBlock';
import { LivePlayground } from '../components/LivePlayground';
import { useApp } from '../context/AppContext';

type InstallTab = 'cargo' | 'pnpm' | 'npm' | 'cli';
type FrameworkTab = 'rust' | 'react' | 'vue' | 'svelte' | 'vanilla';

const INSTALL_COMMANDS: Record<InstallTab, string> = {
  cargo: 'cargo add tauri-easy-updater',
  pnpm: 'pnpm add @meacore/tauri-easy-updater',
  npm: 'npm install @meacore/tauri-easy-updater',
  cli: 'npx @meacore/tauri-easy-updater-cli init',
};

const FRAMEWORK_SNIPPETS: Record<
  FrameworkTab,
  { label: string; lang: string; filename: string; code: string }
> = {
  rust: {
    label: 'Rust (Tauri v2)',
    lang: 'rust',
    filename: 'src-tauri/src/lib.rs',
    code: `#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_easy_updater::Builder::new()
                .github("MeaCore-Enterprise", "my-app")
                .lock_config(true) // blocks WebView XSS from overriding update origin
                // Optional enterprise RFC 8032 Ed25519 signature verification:
                // .public_key("teu-pub-v1:YOUR_BASE64_PUBLIC_KEY")
                .build()
                .expect("failed to initialize tauri-easy-updater"),
        )
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}`,
  },
  react: {
    label: 'React',
    lang: 'tsx',
    filename: 'src/App.tsx',
    code: `import { useUpdater, UpdateBanner } from '@meacore/tauri-easy-updater/react';

export function App() {
  const {
    updateInfo,
    status,
    progress,
    error,
    isDismissed,
    applyUpdate,
    cancelDownload,
    dismiss,
  } = useUpdater({ mode: 'hybrid' });

  return (
    <>
      {updateInfo?.hasUpdate && !isDismissed && (
        <UpdateBanner
          updateInfo={updateInfo}
          status={status}
          progress={progress}
          error={error}
          onUpdate={() => applyUpdate()}
          onCancel={cancelDownload}
          onDismiss={dismiss}
          locale="en"
        />
      )}
      <main>{/* Your desktop app */}</main>
    </>
  );
}`,
  },
  vue: {
    label: 'Vue 3',
    lang: 'ts',
    filename: 'src/composables/useAppUpdater.ts',
    code: `import { onMounted, onUnmounted, ref } from 'vue';
import { createUpdaterClient } from '@meacore/tauri-easy-updater';
import type { UpdaterState } from '@meacore/tauri-easy-updater';

export function useAppUpdater() {
  const client = createUpdaterClient({ mode: 'hybrid' });
  const state = ref<UpdaterState>(client.getState());
  let unsubscribe: (() => void) | null = null;

  onMounted(() => {
    unsubscribe = client.subscribe((next) => {
      state.value = next;
    });
    void client.check();
  });

  onUnmounted(() => {
    unsubscribe?.();
    client.dispose();
  });

  return { state, applyUpdate: () => client.applyUpdate(), cancel: () => client.cancelDownload() };
}`,
  },
  svelte: {
    label: 'Svelte',
    lang: 'ts',
    filename: 'src/lib/updaterStore.ts',
    code: `import { readable } from 'svelte/store';
import { createUpdaterClient } from '@meacore/tauri-easy-updater';
import type { UpdaterState } from '@meacore/tauri-easy-updater';

export const updaterClient = createUpdaterClient({
  mode: 'hybrid',
  channel: 'stable',
});

export const updaterState = readable<UpdaterState>(updaterClient.getState(), (set) => {
  const unsub = updaterClient.subscribe(set);
  void updaterClient.check();
  return () => {
    unsub();
    updaterClient.dispose();
  };
});`,
  },
  vanilla: {
    label: 'Vanilla TS',
    lang: 'ts',
    filename: 'src/updater.ts',
    code: `import { createUpdaterClient } from '@meacore/tauri-easy-updater';

const updater = createUpdaterClient({
  mode: 'hybrid', // in-app verified download when sha256 exists, else safe HTTPS browser open
  checkIntervalMs: 60 * 60 * 1000,
});

updater.subscribe((state) => {
  if (state.status === 'downloading') {
    console.log(\`Downloading: \${state.progress?.percent ?? 0}%\`);
  }
  if (state.status === 'ready') {
    console.log('Verified SHA-256 & Ed25519 — ready to install');
  }
});

const info = await updater.check();
if (info?.hasUpdate) {
  await updater.applyUpdate();
}`,
  },
};

export function LandingPage() {
  const { locale, t, navigate } = useApp();
  const [installTab, setInstallTab] = useState<InstallTab>('cargo');
  const [installCopied, setInstallCopied] = useState(false);
  const [frameworkTab, setFrameworkTab] = useState<FrameworkTab>('rust');

  useEffect(() => {
    document.title =
      locale === 'es'
        ? 'tauri-easy-updater — Actualizaciones Seguras y Sin Shells para Tauri v2'
        : 'tauri-easy-updater — Secure, Zero-Shell Auto-Updates for Tauri v2';
  }, [locale]);

  const handleNav = (path: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(path);
  };

  const handleCopyInstall = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_COMMANDS[installTab]);
      setInstallCopied(true);
      window.setTimeout(() => setInstallCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }, [installTab]);

  const activeSnippet = FRAMEWORK_SNIPPETS[frameworkTab];

  return (
    <>
      {/* 1. Editorial Hero */}
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <p className="eyebrow">{t.hero.eyebrow}</p>
            <h1 className="hero-title">{t.hero.title}</h1>
            <p className="hero-subtitle">{t.hero.subtitle}</p>

            <div className="hero-actions">
              <a
                href="/docs/getting-started"
                className="btn btn-primary"
                onClick={handleNav('/docs/getting-started')}
              >
                {t.hero.primaryCta}
              </a>
              <a
                href="/#playground"
                className="btn btn-secondary"
                onClick={handleNav('/#playground')}
              >
                {t.hero.secondaryCta}
              </a>
            </div>

            <div className="hero-metrics">
              {t.hero.metrics.map((metric) => (
                <div key={metric.value} className="metric-item">
                  <span className="metric-value">{metric.value}</span>
                  <span className="metric-label">{metric.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="install-card">
            <div className="install-tabs" role="tablist" aria-label="Install methods">
              {(['cargo', 'pnpm', 'npm', 'cli'] as InstallTab[]).map((tab) => (
                <button
                  key={tab}
                  id={`install-tab-${tab}`}
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={installTab === tab}
                  onClick={() => {
                    setInstallTab(tab);
                    setInstallCopied(false);
                  }}
                >
                  {tab === 'cli' ? 'CLI (tauri-eu)' : tab}
                </button>
              ))}
            </div>

            <div className="install-body">
              <div className="install-cmd-row">
                <code className="install-cmd">{INSTALL_COMMANDS[installTab]}</code>
                <button
                  type="button"
                  className={`copy-btn${installCopied ? ' copied' : ''}`}
                  onClick={() => void handleCopyInstall()}
                >
                  {installCopied ? t.docs.copied : t.docs.copy}
                </button>
              </div>
              <p className="install-note">{t.hero.installNotes[installTab]}</p>
            </div>

            <div className="install-meta-strip">
              <div className="install-meta-cell">
                <span className="meta-k">{t.hero.metaSecurityLabel}</span>
                <span className="meta-v">
                  <span className="dot-verified" aria-hidden="true" />
                  {t.hero.metaSecurityValue}
                </span>
              </div>
              <div className="install-meta-cell">
                <span className="meta-k">{t.hero.metaSigningLabel}</span>
                <span className="meta-v">
                  <span className="dot-accent" aria-hidden="true" />
                  {t.hero.metaSigningValue}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Defense-in-Depth Security Architecture */}
      <section className="section" id="security">
        <div className="container">
          <div className="section-header">
            <p className="eyebrow">{t.security.eyebrow}</p>
            <h2 className="section-title">{t.security.title}</h2>
            <p className="section-desc">{t.security.desc}</p>
          </div>

          <div className="security-split">
            <div className="mode-panel">
              <div className="mode-header">
                <h3 className="mode-title">{t.security.keylessTitle}</h3>
                <span className="tag tag-verified">{t.security.keylessBadge}</span>
              </div>
              <p className="mode-desc">{t.security.keylessDesc}</p>
              <ul className="check-list">
                {t.security.keylessPoints.map((point) => (
                  <li key={point}>
                    <span className="check-mark" aria-hidden="true">
                      ✓
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mode-panel">
              <div className="mode-header">
                <h3 className="mode-title">{t.security.ed25519Title}</h3>
                <span className="tag tag-accent">{t.security.ed25519Badge}</span>
              </div>
              <p className="mode-desc">{t.security.ed25519Desc}</p>
              <ul className="check-list">
                {t.security.ed25519Points.map((point) => (
                  <li key={point}>
                    <span className="check-mark" aria-hidden="true">
                      ✓
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="defense-ledger">
            {t.security.layers.map((layer) => (
              <div key={layer.code} className="defense-cell">
                <div className="defense-code">{layer.code}</div>
                <h3 className="defense-title">{layer.title}</h3>
                <p className="defense-body">{layer.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Live Interactive Playground */}
      <section className="section section-alt" id="playground">
        <div className="container">
          <div className="section-header">
            <p className="eyebrow">{t.playground.eyebrow}</p>
            <h2 className="section-title">{t.playground.title}</h2>
            <p className="section-desc">{t.playground.desc}</p>
          </div>

          <LivePlayground />
        </div>
      </section>

      {/* 4. Multi-Framework Integration */}
      <section className="section" id="frameworks">
        <div className="container">
          <div className="section-header">
            <p className="eyebrow">{t.frameworks.eyebrow}</p>
            <h2 className="section-title">{t.frameworks.title}</h2>
            <p className="section-desc">{t.frameworks.desc}</p>
          </div>

          <div className="install-card">
            <div className="install-tabs" role="tablist" aria-label="Framework integration">
              {(Object.keys(FRAMEWORK_SNIPPETS) as FrameworkTab[]).map((key) => (
                <button
                  key={key}
                  id={`fw-tab-${key}`}
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={frameworkTab === key}
                  onClick={() => setFrameworkTab(key)}
                >
                  {FRAMEWORK_SNIPPETS[key].label}
                </button>
              ))}
            </div>
            <div style={{ padding: '16px' }}>
              <CodeBlock
                code={activeSnippet.code}
                language={activeSnippet.lang}
                filename={activeSnippet.filename}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 5. CLI Pipeline & Multi-OS Matrix */}
      <section className="section section-alt" id="cli">
        <div className="container">
          <div className="section-header">
            <p className="eyebrow">{t.cli.eyebrow}</p>
            <h2 className="section-title">{t.cli.title}</h2>
            <p className="section-desc">{t.cli.desc}</p>
          </div>

          <div className="cli-pipeline">
            {t.cli.steps.map((step) => (
              <div key={step.num} className="cli-step">
                <span className="cli-step-num">{step.num}</span>
                <code className="cli-step-cmd">{step.cmd}</code>
                <p className="cli-step-desc">{step.desc}</p>
              </div>
            ))}
          </div>

          <h3 className="defense-title" style={{ marginBottom: '14px', fontSize: '1.1rem' }}>
            {t.cli.matrixTitle}
          </h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {t.cli.matrixHeaders.map((header) => (
                    <th key={header}>{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.cli.platforms.map((row) => (
                  <tr key={row.os}>
                    <td>
                      <strong>{row.os}</strong>
                    </td>
                    <td>
                      <code>{row.targets}</code>
                    </td>
                    <td>{row.formats}</td>
                    <td>{row.launchStrategy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 6. Final CTA Band */}
      <section className="cta-band">
        <div className="container">
          <div className="cta-box">
            <div>
              <h2>{t.cta.title}</h2>
              <p>{t.cta.desc}</p>
            </div>
            <div className="cta-links">
              <a
                href="/docs/getting-started"
                className="btn btn-primary"
                onClick={handleNav('/docs/getting-started')}
              >
                {t.cta.getStarted}
              </a>
              <a
                href="/docs/architecture-and-security"
                className="btn btn-secondary"
                onClick={handleNav('/docs/architecture-and-security')}
              >
                {t.cta.threatModel}
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
