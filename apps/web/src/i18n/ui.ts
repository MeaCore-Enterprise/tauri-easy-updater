export type Locale = 'en' | 'es';
export type ThemeMode = 'dark' | 'light';

export interface DefenseLayer {
  code: string;
  title: string;
  body: string;
}

export interface CliStep {
  num: string;
  cmd: string;
  desc: string;
}

export interface PlatformRow {
  os: string;
  targets: string;
  formats: string;
  launchStrategy: string;
}

export interface UiDictionary {
  skipToContent: string;
  nav: {
    docs: string;
    playground: string;
    security: string;
    cli: string;
    searchPlaceholder: string;
    openMenu: string;
    closeMenu: string;
    toggleTheme: string;
    github: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
    metrics: Array<{ value: string; label: string }>;
    installNotes: {
      cargo: string;
      pnpm: string;
      npm: string;
      cli: string;
    };
    metaSecurityLabel: string;
    metaSecurityValue: string;
    metaSigningLabel: string;
    metaSigningValue: string;
  };
  security: {
    eyebrow: string;
    title: string;
    desc: string;
    keylessTitle: string;
    keylessBadge: string;
    keylessDesc: string;
    keylessPoints: string[];
    ed25519Title: string;
    ed25519Badge: string;
    ed25519Desc: string;
    ed25519Points: string[];
    layers: DefenseLayer[];
  };
  playground: {
    eyebrow: string;
    title: string;
    desc: string;
    componentLabel: string;
    bannerOption: string;
    modalOption: string;
    positionLabel: string;
    topOption: string;
    bottomOption: string;
    themeLabel: string;
    darkOption: string;
    lightOption: string;
    localeLabel: string;
    mandatoryLabel: string;
    mandatoryHint: string;
    actionsLabel: string;
    simulateDownload: string;
    simulateError: string;
    resetState: string;
    statusLabel: string;
    dismissedNotice: string;
    restoreComponent: string;
    windowTitle: string;
    workspaceHeading: string;
    sidebarItems: string[];
    installedToast: string;
  };
  frameworks: {
    eyebrow: string;
    title: string;
    desc: string;
  };
  cli: {
    eyebrow: string;
    title: string;
    desc: string;
    steps: CliStep[];
    matrixTitle: string;
    matrixHeaders: [string, string, string, string];
    platforms: PlatformRow[];
  };
  cta: {
    title: string;
    desc: string;
    getStarted: string;
    threatModel: string;
  };
  docs: {
    allDocs: string;
    menuButton: string;
    onThisPage: string;
    previous: string;
    next: string;
    editOnGithub: string;
    englishOnlyNotice: string;
    notFoundTitle: string;
    notFoundBody: string;
    backToDocs: string;
    copy: string;
    copied: string;
  };
  search: {
    placeholder: string;
    emptyPrompt: string;
    noResults: string;
    navigateHint: string;
    selectHint: string;
    closeHint: string;
  };
  footer: {
    tagline: string;
    documentation: string;
    packages: string;
    resources: string;
    privacyLink: string;
    privacyBadge: string;
    licenseNote: string;
  };
}

export const UI_COPY: Record<Locale, UiDictionary> = {
  en: {
    skipToContent: 'Skip to main content',
    nav: {
      docs: 'Docs',
      playground: 'Playground',
      security: 'Security',
      cli: 'CLI',
      searchPlaceholder: 'Search docs...',
      openMenu: 'Open navigation menu',
      closeMenu: 'Close navigation menu',
      toggleTheme: 'Toggle color theme',
      github: 'GitHub',
    },
    hero: {
      eyebrow: 'TAURI V2 · RUST PLUGIN · CORE SDK · CLI',
      title: 'Zero-shell auto-updates for Tauri v2, hardened by default.',
      subtitle:
        'Ship desktop releases without managing signing keys on day one—backed by strict HTTPS, host allowlists, anti-SSRF/TOCTOU, and streaming SHA-256. Upgrade to RFC 8032 Ed25519 signatures in one CLI command whenever you are ready.',
      primaryCta: 'Read Getting Started',
      secondaryCta: 'Try Live Playground',
      metrics: [
        { value: 'Tauri v2', label: 'Granular ACL capabilities' },
        { value: '0 shells', label: 'Direct OS API invocation' },
        { value: 'SHA-256 + Ed25519', label: 'Keyless or cryptographic' },
        { value: 'Win · macOS · Linux', label: '7 native bundle formats' },
      ],
      installNotes: {
        cargo: 'Add the Rust plugin to src-tauri/Cargo.toml and lock your provider in lib.rs.',
        pnpm: 'Framework-agnostic TypeScript core + optional React hooks & accessible UI.',
        npm: 'Install the frontend SDK in React, Vue, Svelte, Solid, or Vanilla TS projects.',
        cli: 'Generate, sign, validate, and publish v2 update manifests from CI or locally.',
      },
      metaSecurityLabel: 'Default Posture',
      metaSecurityValue: 'Hardened Keyless (HTTPS + SHA-256)',
      metaSigningLabel: 'Enterprise Upgrade',
      metaSigningValue: 'RFC 8032 Ed25519 + JCS',
    },
    security: {
      eyebrow: 'DEFENSE-IN-DEPTH ARCHITECTURE',
      title: 'Two security tiers. Zero compromises in the Rust boundary.',
      desc: 'Every security control is enforced inside the native Rust plugin, never trusted to JavaScript in the WebView.',
      keylessTitle: 'Hardened Keyless Mode',
      keylessBadge: 'Default',
      keylessDesc:
        'Start shipping immediately without managing offline signing keys while still blocking RCE, SSRF, downgrades, and corrupted downloads.',
      keylessPoints: [
        'Immutable Rust SecurityPolicy via lock_config(true)',
        'TLS 1.2+ HTTPS-only with strict host allowlists and per-hop redirect checks',
        'Streaming SHA-256 digest and exact byte-size enforcement',
        'Anti-TOCTOU & anti-symlink re-verification immediately before launch',
      ],
      ed25519Title: 'Enterprise Ed25519 Mode',
      ed25519Badge: 'Optional · 1 Command',
      ed25519Desc:
        'Eliminate trust in CDNs, GitHub accounts, or TLS CAs by pinning a single Ed25519 public key in your Rust binary.',
      ed25519Points: [
        'RFC 8032 strict signature verification (ed25519-dalek verify_strict)',
        'RFC 8785 deterministic canonical JSON signing over the entire manifest',
        'Independent per-artifact binary signature verification supported',
        'Offline private key generation via tauri-eu keygen (mode 0600)',
      ],
      layers: [
        {
          code: '01 · ZERO SHELLS',
          title: 'Eliminates Command Injection',
          body: 'Never spawns cmd.exe, powershell.exe, or /bin/sh. Launches validated URLs and verified installers directly via OS APIs and argv arrays.',
        },
        {
          code: '02 · LOCK_CONFIG',
          title: 'XSS-Resilient Trust Boundary',
          body: 'With lock_config(true) in Rust, frontend IPC cannot override manifest URLs, GitHub repositories, S3 buckets, or allowed download hosts.',
        },
        {
          code: '03 · ANTI-SSRF',
          title: 'Per-Hop Redirect & IP Filtering',
          body: 'Blocks loopback, RFC 1918 private networks, link-local 169.254.169.254 cloud metadata, IPv4-mapped IPv6, and redirects to disallowed hosts.',
        },
        {
          code: '04 · ANTI-TOCTOU',
          title: 'Registry-Tracked Installers',
          body: 'JavaScript never sends filesystem paths to Rust. Installers are referenced by opaque downloadId and re-hashed with symlink checks right before execution.',
        },
        {
          code: '05 · ANTI-DOWNGRADE',
          title: 'SemVer & Minimum Version Floor',
          body: 'Rejects older or non-SemVer releases automatically and enforces mandatory security updates when the running version falls below min_version.',
        },
        {
          code: '06 · TAURI V2 ACL',
          title: 'Granular Capabilities',
          body: 'Ships least-privilege Tauri v2 permissions: easy-updater:default for hybrid mode, plus read-only check-only and browser-only presets.',
        },
      ],
    },
    playground: {
      eyebrow: 'LIVE INTERACTIVE PLAYGROUND',
      title: 'Test the real React components before installing.',
      desc: 'This preview renders the actual UpdateBanner and UpdateModal exported by @meacore/tauri-easy-updater/react inside a contained desktop viewport.',
      componentLabel: 'Component',
      bannerOption: 'UpdateBanner',
      modalOption: 'UpdateModal',
      positionLabel: 'Banner Position',
      topOption: 'Top',
      bottomOption: 'Bottom',
      themeLabel: 'Component Theme',
      darkOption: 'Dark',
      lightOption: 'Light',
      localeLabel: 'Component Locale',
      mandatoryLabel: 'Mandatory security release',
      mandatoryHint: 'Locks dismiss buttons & Escape key',
      actionsLabel: 'Simulate Lifecycle',
      simulateDownload: 'Start Streaming Download',
      simulateError: 'Trigger SHA-256 Mismatch',
      resetState: 'Reset to Available',
      statusLabel: 'UpdaterState Telemetry',
      dismissedNotice: 'Update notification dismissed for v1.4.0 (stored in sessionStorage).',
      restoreComponent: 'Restore Preview',
      windowTitle: 'Acme Studio — Tauri v2 Desktop (v1.3.2)',
      workspaceHeading: 'Application Workspace',
      sidebarItems: ['Overview', 'Projects', 'Diagnostics', 'Settings'],
      installedToast: 'Verified installer handed off to native OS launcher (demo simulation).',
    },
    frameworks: {
      eyebrow: 'FRAMEWORK-AGNOSTIC ARCHITECTURE',
      title: 'One Rust plugin. Any frontend stack.',
      desc: 'Use the zero-dependency TypeScript core in Vue, Svelte, Solid, Angular, or Vanilla TS—or drop in the accessible React hook and UI components.',
    },
    cli: {
      eyebrow: 'RELEASE PIPELINE & PLATFORM MATRIX',
      title: 'From build artifacts to signed manifests in 5 commands.',
      desc: 'Automate multi-OS release manifests locally or inside GitHub Actions with @meacore/tauri-easy-updater-cli (tauri-eu).',
      steps: [
        {
          num: 'STEP 01',
          cmd: 'tauri-eu init',
          desc: 'Scaffolds updater config, GitHub Actions release template, and key paths.',
        },
        {
          num: 'STEP 02',
          cmd: 'tauri-eu keygen',
          desc: 'Optional: generates an offline RFC 8032 Ed25519 keypair (0600 permissions).',
        },
        {
          num: 'STEP 03',
          cmd: 'generate-manifest',
          desc: 'Scans Tauri bundle outputs, computes SHA-256 digests, and signs Manifest v2.',
        },
        {
          num: 'STEP 04',
          cmd: 'tauri-eu validate',
          desc: 'Verifies schema, local artifact hashes, HTTPS URLs, and Ed25519 signatures.',
        },
        {
          num: 'STEP 05',
          cmd: 'tauri-eu publish',
          desc: 'Uploads update-manifest.json to GitHub Releases or S3 / Cloudflare R2.',
        },
      ],
      matrixTitle: 'Supported Platforms & Native Installers',
      matrixHeaders: [
        'Operating System',
        'Target Keys',
        'Installer Formats',
        'Native Launch Strategy',
      ],
      platforms: [
        {
          os: 'Windows',
          targets: 'windows-x86_64, windows-aarch64',
          formats: '.exe (NSIS), .msi',
          launchStrategy: 'Direct Win32 CreateProcess / msiexec /i (zero cmd.exe)',
        },
        {
          os: 'macOS',
          targets: 'darwin-aarch64, darwin-x86_64, darwin-universal',
          formats: '.dmg, .pkg',
          launchStrategy: 'Direct /usr/bin/open argv invocation (zero shell)',
        },
        {
          os: 'Linux',
          targets: 'linux-x86_64, linux-aarch64',
          formats: '.AppImage, .deb, .rpm',
          launchStrategy: 'Executable AppImage or desktop package handler via xdg-open',
        },
      ],
    },
    cta: {
      title: 'Ready to ship secure Tauri v2 updates?',
      desc: 'Follow the step-by-step setup guide or audit the full threat model before integrating into production.',
      getStarted: 'Getting Started Guide',
      threatModel: 'Architecture & Threat Model',
    },
    docs: {
      allDocs: 'Documentation',
      menuButton: 'Docs Menu',
      onThisPage: 'On this page',
      previous: 'Previous',
      next: 'Next',
      editOnGithub: 'Edit this page on GitHub',
      englishOnlyNotice:
        'This reference document is maintained canonically in English (source of truth in the repository).',
      notFoundTitle: 'Document not found',
      notFoundBody: 'The requested documentation page does not exist or has moved.',
      backToDocs: 'Go to Getting Started',
      copy: 'Copy',
      copied: 'Copied',
    },
    search: {
      placeholder: 'Search guides, API commands, security controls...',
      emptyPrompt: 'Type to search across all documentation guides in real time.',
      noResults: 'No matching documentation sections found.',
      navigateHint: '↑↓ Navigate',
      selectHint: '↵ Open',
      closeHint: 'Esc Close',
    },
    footer: {
      tagline:
        'Secure, zero-shell auto-updates for Tauri v2 desktop apps. Hardened keyless mode by default with optional Ed25519 signatures.',
      documentation: 'Documentation',
      packages: 'Packages',
      resources: 'Resources',
      privacyLink: 'Privacy & Zero Cookies',
      privacyBadge: '0 cookies · Privacy first',
      licenseNote: 'MIT Licensed · Built by MeaCore Enterprise.',
    },
  },
  es: {
    skipToContent: 'Saltar al contenido principal',
    nav: {
      docs: 'Documentación',
      playground: 'Playground',
      security: 'Seguridad',
      cli: 'CLI',
      searchPlaceholder: 'Buscar docs...',
      openMenu: 'Abrir menú de navegación',
      closeMenu: 'Cerrar menú de navegación',
      toggleTheme: 'Cambiar tema claro/oscuro',
      github: 'GitHub',
    },
    hero: {
      eyebrow: 'TAURI V2 · PLUGIN RUST · SDK CORE · CLI',
      title: 'Actualizaciones sin shells para Tauri v2, blindadas por defecto.',
      subtitle:
        'Distribuye versiones de escritorio desde el primer día sin gestionar llaves privadas—con HTTPS estricto, allowlist de hosts, anti-SSRF/TOCTOU y SHA-256 en streaming. Activa firmas criptográficas Ed25519 (RFC 8032) con un solo comando cuando lo necesites.',
      primaryCta: 'Leer Primeros Pasos',
      secondaryCta: 'Probar Playground en Vivo',
      metrics: [
        { value: 'Tauri v2', label: 'Capacidades ACL granulares' },
        { value: '0 shells', label: 'Invocación directa al SO' },
        { value: 'SHA-256 + Ed25519', label: 'Sin llaves o criptográfico' },
        { value: 'Win · macOS · Linux', label: '7 formatos nativos' },
      ],
      installNotes: {
        cargo: 'Agrega el plugin Rust en src-tauri/Cargo.toml y bloquea tu proveedor en lib.rs.',
        pnpm: 'Núcleo TypeScript agnóstico de framework + hooks y componentes React accesibles.',
        npm: 'Instala el SDK frontend en proyectos React, Vue, Svelte, Solid o Vanilla TS.',
        cli: 'Genera, firma, valida y publica manifiestos v2 localmente o desde CI.',
      },
      metaSecurityLabel: 'Modo por Defecto',
      metaSecurityValue: 'Keyless Blindado (HTTPS + SHA-256)',
      metaSigningLabel: 'Nivel Enterprise',
      metaSigningValue: 'RFC 8032 Ed25519 + JCS',
    },
    security: {
      eyebrow: 'ARQUITECTURA DE DEFENSA EN PROFUNDIDAD',
      title: 'Dos niveles de seguridad. Cero concesiones en la frontera Rust.',
      desc: 'Cada control de seguridad se aplica dentro del plugin nativo en Rust; jamás se confía en el JavaScript del WebView.',
      keylessTitle: 'Modo Sin Llaves Blindado',
      keylessBadge: 'Por defecto',
      keylessDesc:
        'Publica actualizaciones de inmediato sin administrar llaves offline, bloqueando RCE, SSRF, downgrades y descargas corruptas.',
      keylessPoints: [
        'SecurityPolicy inmutable en Rust mediante lock_config(true)',
        'Solo HTTPS (TLS 1.2+) con allowlist de hosts y validación en cada redirección',
        'Cálculo SHA-256 en streaming y verificación exacta de tamaño en bytes',
        'Re-verificación anti-TOCTOU y anti-symlink justo antes de abrir el instalador',
      ],
      ed25519Title: 'Modo Enterprise Ed25519',
      ed25519Badge: 'Opcional · 1 Comando',
      ed25519Desc:
        'Elimina la confianza implícita en CDNs, cuentas de GitHub o CAs TLS fijando una única clave pública Ed25519 en el binario Rust.',
      ed25519Points: [
        'Verificación estricta RFC 8032 (ed25519-dalek verify_strict)',
        'Firma sobre JSON canónico determinista RFC 8785 del manifiesto completo',
        'Soporte para firmas criptográficas independientes por cada instalador',
        'Generación offline de llaves con tauri-eu keygen (permisos 0600)',
      ],
      layers: [
        {
          code: '01 · CERO SHELLS',
          title: 'Elimina Inyección de Comandos',
          body: 'Jamás ejecuta cmd.exe, powershell.exe ni /bin/sh. Lanza URLs validadas e instaladores verificados directo por APIs nativas y arreglos argv.',
        },
        {
          code: '02 · LOCK_CONFIG',
          title: 'Frontera Resistente a XSS',
          body: 'Con lock_config(true) en Rust, un XSS en el WebView no puede alterar la URL del manifiesto, repositorio GitHub, bucket S3 ni hosts permitidos.',
        },
        {
          code: '03 · ANTI-SSRF',
          title: 'Filtrado de IP y Redirecciones',
          body: 'Bloquea loopback, redes privadas RFC 1918, metadatos cloud 169.254.169.254, IPv6 mapeadas a IPv4 y redirecciones HTTP a hosts no autorizados.',
        },
        {
          code: '04 · ANTI-TOCTOU',
          title: 'Instaladores por Registro Opaco',
          body: 'JavaScript nunca envía rutas de disco a Rust. Los instaladores se referencian por downloadId y se re-hashean contra symlinks justo antes de ejecutar.',
        },
        {
          code: '05 · ANTI-DOWNGRADE',
          title: 'SemVer y Versión Mínima',
          body: 'Rechaza versiones inferiores o SemVer inválidos automáticamente y fuerza actualizaciones críticas cuando la app queda debajo de min_version.',
        },
        {
          code: '06 · ACL TAURI V2',
          title: 'Permisos Granulares',
          body: 'Incluye permisos de mínimo privilegio para Tauri v2: easy-updater:default para modo híbrido, además de perfiles check-only y browser-only.',
        },
      ],
    },
    playground: {
      eyebrow: 'PLAYGROUND INTERACTIVO EN VIVO',
      title: 'Prueba los componentes React reales antes de instalar.',
      desc: 'Esta vista previa renderiza los componentes reales UpdateBanner y UpdateModal exportados por @meacore/tauri-easy-updater/react dentro de una ventana simulada.',
      componentLabel: 'Componente',
      bannerOption: 'UpdateBanner',
      modalOption: 'UpdateModal',
      positionLabel: 'Posición del Banner',
      topOption: 'Superior',
      bottomOption: 'Inferior',
      themeLabel: 'Tema del Componente',
      darkOption: 'Oscuro',
      lightOption: 'Claro',
      localeLabel: 'Idioma del Componente',
      mandatoryLabel: 'Actualización obligatoria',
      mandatoryHint: 'Bloquea el cierre y la tecla Escape',
      actionsLabel: 'Simular Ciclo de Vida',
      simulateDownload: 'Iniciar Descarga en Streaming',
      simulateError: 'Simular Error SHA-256',
      resetState: 'Reiniciar a Disponible',
      statusLabel: 'Telemetría UpdaterState',
      dismissedNotice: 'Aviso descartado para v1.4.0 (guardado en sessionStorage).',
      restoreComponent: 'Restaurar Vista Previa',
      windowTitle: 'Acme Studio — App de Escritorio Tauri v2 (v1.3.2)',
      workspaceHeading: 'Espacio de Trabajo',
      sidebarItems: ['Resumen', 'Proyectos', 'Diagnóstico', 'Ajustes'],
      installedToast: 'Instalador verificado entregado al lanzador nativo del SO (simulación).',
    },
    frameworks: {
      eyebrow: 'ARQUITECTURA AGNÓSTICA DE FRAMEWORK',
      title: 'Un plugin Rust. Cualquier stack frontend.',
      desc: 'Usa el núcleo TypeScript sin dependencias en Vue, Svelte, Solid, Angular o Vanilla TS—o integra directamente el hook y componentes accesibles para React.',
    },
    cli: {
      eyebrow: 'FLUJO DE RELEASES Y MATRIZ MULTI-OS',
      title: 'De artefactos compilados a manifiestos firmados en 5 pasos.',
      desc: 'Automatiza manifiestos multi-sistema en local o en GitHub Actions con @meacore/tauri-easy-updater-cli (tauri-eu).',
      steps: [
        {
          num: 'PASO 01',
          cmd: 'tauri-eu init',
          desc: 'Genera la configuración del updater, plantilla de GitHub Actions y rutas de llaves.',
        },
        {
          num: 'PASO 02',
          cmd: 'tauri-eu keygen',
          desc: 'Opcional: crea un par de llaves Ed25519 offline (permisos 0600).',
        },
        {
          num: 'PASO 03',
          cmd: 'generate-manifest',
          desc: 'Escanea los bundles de Tauri, calcula hashes SHA-256 y firma el Manifiesto v2.',
        },
        {
          num: 'PASO 04',
          cmd: 'tauri-eu validate',
          desc: 'Comprueba esquema, hashes locales, URLs HTTPS y firmas Ed25519 antes de subir.',
        },
        {
          num: 'PASO 05',
          cmd: 'tauri-eu publish',
          desc: 'Publica update-manifest.json en GitHub Releases o en S3 / Cloudflare R2.',
        },
      ],
      matrixTitle: 'Plataformas e Instaladores Nativos Soportados',
      matrixHeaders: [
        'Sistema Operativo',
        'Claves de Plataforma',
        'Formatos de Instalador',
        'Estrategia de Lanzamiento',
      ],
      platforms: [
        {
          os: 'Windows',
          targets: 'windows-x86_64, windows-aarch64',
          formats: '.exe (NSIS), .msi',
          launchStrategy: 'CreateProcess Win32 directo / msiexec /i (cero cmd.exe)',
        },
        {
          os: 'macOS',
          targets: 'darwin-aarch64, darwin-x86_64, darwin-universal',
          formats: '.dmg, .pkg',
          launchStrategy: 'Invocación directa a /usr/bin/open con argv (cero shell)',
        },
        {
          os: 'Linux',
          targets: 'linux-x86_64, linux-aarch64',
          formats: '.AppImage, .deb, .rpm',
          launchStrategy: 'Ejecución directa de AppImage o gestor nativo vía xdg-open',
        },
      ],
    },
    cta: {
      title: '¿Listo para blindar tus actualizaciones en Tauri v2?',
      desc: 'Sigue la guía paso a paso o revisa el modelo de amenazas completo antes de pasar a producción.',
      getStarted: 'Guía de Primeros Pasos',
      threatModel: 'Arquitectura y Modelo de Amenazas',
    },
    docs: {
      allDocs: 'Documentación',
      menuButton: 'Menú de Docs',
      onThisPage: 'En esta página',
      previous: 'Anterior',
      next: 'Siguiente',
      editOnGithub: 'Editar esta página en GitHub',
      englishOnlyNotice:
        'Este documento de referencia se mantiene canónicamente en inglés (fuente única oficial del repositorio).',
      notFoundTitle: 'Documento no encontrado',
      notFoundBody: 'La página de documentación solicitada no existe o fue movida.',
      backToDocs: 'Ir a Primeros Pasos',
      copy: 'Copiar',
      copied: 'Copiado',
    },
    search: {
      placeholder: 'Buscar guías, comandos API, controles de seguridad...',
      emptyPrompt: 'Escribe para buscar al instante en toda la documentación.',
      noResults: 'No se encontraron secciones que coincidan con tu búsqueda.',
      navigateHint: '↑↓ Navegar',
      selectHint: '↵ Abrir',
      closeHint: 'Esc Cerrar',
    },
    footer: {
      tagline:
        'Actualizaciones automáticas seguras y sin shells para Tauri v2. Modo keyless blindado por defecto con firmas Ed25519 opcionales.',
      documentation: 'Documentación',
      packages: 'Paquetes',
      resources: 'Recursos',
      privacyLink: 'Privacidad y Cero Cookies',
      privacyBadge: '0 cookies · Privacidad primero',
      licenseNote: 'Licencia MIT · Desarrollado por MeaCore Enterprise.',
    },
  },
};
