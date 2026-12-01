/**
 * Browser-safe no-op shim for optional `@tauri-apps/api/*` dynamic imports inside
 * `@meacore/tauri-easy-updater` when bundled for static web deployment (Cloudflare Pages).
 * Never invoked in browser environments because `isTauriRuntime()` returns `false`.
 */
export async function invoke<T = unknown>(
  _cmd: string,
  _args?: Record<string, unknown>,
): Promise<T> {
  throw new Error('Tauri IPC is unavailable in browser preview mode.');
}

export async function listen<T = unknown>(
  _event: string,
  _handler: (event: { payload: T }) => void,
): Promise<() => void> {
  return () => {};
}
