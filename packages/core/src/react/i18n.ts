export type UpdaterLocale = 'en' | 'es';

export interface UpdaterLabels {
  bannerTitle: string;
  bannerSubtitle: string;
  modalTitle: string;
  modalTitleWithApp: string;
  versionSummary: string;
  defaultReleaseNotes: string;
  mandatoryBadge: string;
  updateNow: string;
  downloadNow: string;
  installNow: string;
  openInBrowser: string;
  downloading: string;
  verifying: string;
  installing: string;
  cancel: string;
  retry: string;
  remindLater: string;
  closeAriaLabel: string;
}

export const EN_LABELS: UpdaterLabels = {
  bannerTitle: 'Version {latestVersion} is available',
  bannerSubtitle: 'You are using version {currentVersion}. Update to get the latest improvements.',
  modalTitle: 'New update available',
  modalTitleWithApp: '{appName} has a new version',
  versionSummary: 'Current version {currentVersion} · New version {latestVersion}',
  defaultReleaseNotes: 'This update includes performance improvements and bug fixes.',
  mandatoryBadge: 'Required update',
  updateNow: 'Update now',
  downloadNow: 'Download update',
  installNow: 'Install now',
  openInBrowser: 'Download in browser',
  downloading: 'Downloading update…',
  verifying: 'Verifying integrity…',
  installing: 'Launching installer…',
  cancel: 'Cancel',
  retry: 'Retry',
  remindLater: 'Remind me later',
  closeAriaLabel: 'Close',
};

export const ES_LABELS: UpdaterLabels = {
  bannerTitle: 'Nueva versión {latestVersion} disponible',
  bannerSubtitle: 'Estás usando la versión {currentVersion}. Actualiza para obtener las últimas mejoras.',
  modalTitle: 'Nueva actualización disponible',
  modalTitleWithApp: '{appName} tiene una nueva versión',
  versionSummary: 'Versión actual {currentVersion} · Nueva versión {latestVersion}',
  defaultReleaseNotes: 'Esta actualización incluye mejoras de rendimiento y correcciones de errores.',
  mandatoryBadge: 'Actualización obligatoria',
  updateNow: 'Actualizar ahora',
  downloadNow: 'Descargar actualización',
  installNow: 'Instalar ahora',
  openInBrowser: 'Descargar en navegador',
  downloading: 'Descargando actualización…',
  verifying: 'Verificando integridad…',
  installing: 'Abriendo instalador…',
  cancel: 'Cancelar',
  retry: 'Reintentar',
  remindLater: 'Recordarme después',
  closeAriaLabel: 'Cerrar',
};

export function resolveLabels(
  locale: UpdaterLocale = 'en',
  overrides?: Partial<UpdaterLabels>,
): UpdaterLabels {
  const base = locale === 'es' ? ES_LABELS : EN_LABELS;
  return overrides ? { ...base, ...overrides } : base;
}

export function formatTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? vars[key] : match,
  );
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
