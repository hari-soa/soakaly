import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { extname, join, resolve, sep } from 'node:path';

export type StorageFolder = 'avatars' | 'recipes';

export interface StoredImage {
  buffer: Buffer;
  extension: string;
}

export interface FileStorage {
  save: (folder: StorageFolder, image: StoredImage) => Promise<string>;
  copy: (path: string | null, folder: StorageFolder) => Promise<string | null>;
  remove: (path: string | null) => Promise<void>;
  urlFor: (path: string | null) => string | null;
}

export const createLocalFileStorage = (uploadsDirectory: string, publicApiUrl: string): FileStorage => {
  const root = resolve(uploadsDirectory);

  const resolveInsideRoot = (relativePath: string): string => {
    const target = resolve(root, relativePath);
    if (!target.startsWith(root + sep)) {
      throw new Error('Path escapes the uploads folder');
    }
    return target;
  };

  const save = async (folder: StorageFolder, { buffer, extension }: StoredImage) => {
    await mkdir(join(root, folder), { recursive: true });
    const relativePath = `${folder}/${randomUUID()}.${extension}`;
    await writeFile(resolveInsideRoot(relativePath), buffer);
    return relativePath;
  };

  const copy = async (path: string | null, folder: StorageFolder) => {
    if (!path) {
      return null;
    }
    await mkdir(join(root, folder), { recursive: true });
    const copiedPath = `${folder}/${randomUUID()}${extname(path)}`;
    await copyFile(resolveInsideRoot(path), resolveInsideRoot(copiedPath));
    return copiedPath;
  };

  const remove = async (path: string | null) => {
    if (path) {
      await rm(resolveInsideRoot(path), { force: true });
    }
  };

  const urlFor = (path: string | null) => (path ? `${publicApiUrl}/uploads/${path}` : null);

  return { save, copy, remove, urlFor };
};
