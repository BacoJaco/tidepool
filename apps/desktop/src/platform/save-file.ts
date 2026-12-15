// Saving the data export on Windows: a native "Save as" dialog, then the file is written where the
// user chose (the dialog grants write access to exactly that path).
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';

export async function tauriSave(name: string, blob: Blob): Promise<boolean> {
  const path = await save({ defaultPath: name, filters: [{ name: 'ZIP', extensions: ['zip'] }] });
  if (!path) return false;
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  return true;
}
