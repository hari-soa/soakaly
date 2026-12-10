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
    remove: async (path) => {
      if (path) {
        files.delete(path);
      }
    },
    urlFor: (path) => (path ? `https://media.test/${path}` : null),
  };
};
