/** Writes an art pack's images to app storage. The pure checks are in packs.ts. */
import { Directory, File, Paths } from 'expo-file-system';

import { planPackZip, type PackFile, type PackManifest } from './packs';

/** Write files into the pack's folder. `replace` clears the folder first (a re-imported zip); adding a sheet keeps earlier files. */
export function writePackFiles(packId: string, files: PackFile[], replace: boolean): void {
  const dir = new Directory(Paths.document, 'packs', packId);
  if (replace && dir.exists) dir.delete();
  // Not `overwrite`: on a folder that has files in it, that fails.
  if (!dir.exists) dir.create({ intermediates: true });
  for (const f of files) {
    const file = new File(dir, ...f.path.split('/'));
    file.create({ intermediates: true, overwrite: true });
    file.write(f.bytes);
  }
}

export async function installPackFromZip(uri: string): Promise<PackManifest> {
  const bytes = await new File(uri).bytes();
  const plan = planPackZip(bytes);
  if (!plan.ok) throw new Error(plan.errors.slice(0, 6).join('\n'));
  writePackFiles(plan.manifest.id, plan.files, true);
  return plan.manifest;
}

export async function readPackFile(packId: string, path: string): Promise<Uint8Array> {
  return new File(new Directory(Paths.document, 'packs', packId), ...path.split('/')).bytes();
}

/** Remove single files, for example pictures that were replaced. Missing files are fine. */
export function deletePackPaths(packId: string, paths: string[]): void {
  const dir = new Directory(Paths.document, 'packs', packId);
  for (const path of paths) {
    const file = new File(dir, ...path.split('/'));
    if (file.exists) file.delete();
  }
}

export function deletePackFiles(packId: string): void {
  const dir = new Directory(Paths.document, 'packs', packId);
  if (dir.exists) dir.delete();
}
