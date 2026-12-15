// Saving a file the app made (the data export). Each app can pass its own; this is the browser's.

export type SaveFile = (name: string, blob: Blob) => Promise<boolean>;

/**
 * Phones: the share sheet when it takes files (iOS can't download from an installed web app),
 * otherwise a normal download.
 */
export const browserSave: SaveFile = async (name, blob) => {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file], title: name });
      return true;
    } catch (e) {
      // Closing the share sheet isn't an error.
      if (e instanceof DOMException && e.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
};
