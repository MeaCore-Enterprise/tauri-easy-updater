import type { UpdaterConfig } from '../types';
import { useUpdater } from './useUpdater';
import type { UseUpdaterReturn } from './useUpdater';

/**
 * Ergonomic alias for `useUpdater`, preserving familiar naming from v0.1
 * while adding full hybrid download, progress, and loop-free behavior.
 */
export function useUpdateChecker(config: UpdaterConfig = {}): UseUpdaterReturn {
  return useUpdater(config);
}
