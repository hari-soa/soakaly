import { randomUUID } from 'node:crypto';
import type { FileStorage } from '../../src/shared/storage/file_storage.js';

export interface FakeStorage extends FileStorage {
  files: Map<string, Buffer>;
}

export const createFakeStorage = (): FakeStorage => {
  const files = new Map<string, Buffer>();

  return {
    files,
    save: async (folder, { buffer, extension }) => {
      const path = `${folder}/${randomUUID()}.${extension}`;
      files.set(path, buffer);
      return path;
    },
    copy: async (path, folder) => {
      const source = path ? files.get(path) : undefined;
      if (!path || !source) {
        return null;
      }
      const copiedPath = `${folder}/${randomUUID()}.${path.split('.').pop()}`;
      files.set(copiedPath, Buffer.from(source));
      return copiedPath;
    },
    remove: async (path) => {
      if (path) {
        files.delete(path);
      }
    },
    urlFor: (path) => (path ? `https://media.test/${path}` : null),
  };
};
