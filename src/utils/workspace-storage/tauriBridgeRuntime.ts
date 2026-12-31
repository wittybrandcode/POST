import type { TauriFsBridge } from './tauriFileAdapter';

export type TauriInvokeFn = <T = unknown>(
  cmd: string,
  args?: Record<string, unknown>,
) => Promise<T>;

interface TauriInternalsWindow extends Window {
  __TAURI_INTERNALS__?: {
    invoke?: TauriInvokeFn;
  };
  __TAURI__?: {
    core?: {
      invoke?: TauriInvokeFn;
    };
  };
}

export function getTauriInvoke(): TauriInvokeFn | null {
  if (typeof window === 'undefined') return null;
  const win = window as TauriInternalsWindow;
  const invoke = win.__TAURI_INTERNALS__?.invoke ?? win.__TAURI__?.core?.invoke;
  return typeof invoke === 'function' ? invoke : null;
}

/**
 * Dependency-free runtime bridge backed by the custom hardened `post_fs_*` /
 * `post_pick_*` commands in `src-tauri/src/lib.rs`. Avoids importing
 * `@tauri-apps/*` in web/CI builds while keeping full native desktop I/O.
 */
export function createRuntimeTauriFsBridge(
  invokeFn?: TauriInvokeFn | null,
): TauriFsBridge | null {
  const invoke = invokeFn ?? getTauriInvoke();
  if (!invoke) return null;

  return {
    async pickSavePath(suggestedName: string): Promise<string | null> {
      const result = await invoke<string | null>('post_pick_save_path', {
        suggestedName,
      });
      return typeof result === 'string' && result.trim() ? result : null;
    },
    async pickOpenPath(): Promise<string | null> {
      const result = await invoke<string | null>('post_pick_open_path');
      return typeof result === 'string' && result.trim() ? result : null;
    },
    async exists(path: string): Promise<boolean> {
      return Boolean(await invoke<boolean>('post_fs_exists', { path }));
    },
    async stat(path: string): Promise<{ size: number; modifiedAt: number }> {
      return invoke<{ size: number; modifiedAt: number }>('post_fs_stat', {
        path,
      });
    },
    async readTextFile(path: string): Promise<string> {
      return invoke<string>('post_fs_read_text', { path });
    },
    async writeTextFile(path: string, content: string): Promise<void> {
      await invoke('post_fs_write_text', { path, content });
    },
    async rename(fromPath: string, toPath: string): Promise<void> {
      await invoke('post_fs_rename', { fromPath, toPath });
    },
    async mkdir(path: string): Promise<void> {
      await invoke('post_fs_mkdir', { path });
    },
    async readDir(path: string): Promise<string[]> {
      const entries = await invoke<string[]>('post_fs_read_dir', { path });
      return Array.isArray(entries) ? entries : [];
    },
    async remove(path: string): Promise<void> {
      await invoke('post_fs_remove', { path });
    },
  };
}
