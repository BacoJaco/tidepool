// Platform services each app implements and injects. Core never calls Tauri or browser-only
// APIs for these directly.

/** Secret storage. Desktop: Windows Credential Manager. Phone: not used (origin storage). */
export interface SecureStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Notifier {
  notify(kind: string, title: string, body: string): Promise<void>;
}

export interface FileSaver {
  save(suggestedName: string, data: Blob): Promise<boolean>;
}
