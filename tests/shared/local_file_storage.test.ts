import { existsSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createLocalFileStorage } from '../../src/shared/storage/file_storage.js';

const buildStorage = async () => {
  const directory = await mkdtemp(join(tmpdir(), 'soakaly-uploads-'));
  return { directory, storage: createLocalFileStorage(directory, 'http://localhost:3000') };
};

describe('local file storage', () => {
  it('saves a file in its folder and builds its public url', async () => {
    const { directory, storage } = await buildStorage();

    const path = await storage.save('avatars', { buffer: Buffer.from('image-bytes'), extension: 'png' });

    expect(path).toMatch(/^avatars\/[0-9a-f-]{36}\.png$/);
    expect((await readFile(join(directory, path))).toString()).toBe('image-bytes');
    expect(storage.urlFor(path)).toBe(`http://localhost:3000/uploads/${path}`);
  });

  it('returns no url for a missing path', async () => {
    const { storage } = await buildStorage();

    expect(storage.urlFor(null)).toBeNull();
  });

  it('removes a file and ignores files that do not exist', async () => {
    const { directory, storage } = await buildStorage();
    const path = await storage.save('recipes', { buffer: Buffer.from('x'), extension: 'jpg' });

    await storage.remove(path);
    await storage.remove(path);
    await storage.remove(null);

    expect(existsSync(join(directory, path))).toBe(false);
  });

  it('copies a file into another folder with its own name', async () => {
    const { directory, storage } = await buildStorage();
    const path = await storage.save('recipes', { buffer: Buffer.from('poster'), extension: 'jpg' });

    const copiedPath = await storage.copy(path, 'recipes');

    expect(copiedPath).not.toBe(path);
    expect(copiedPath).toMatch(/^recipes\/[0-9a-f-]{36}\.jpg$/);
    expect((await readFile(join(directory, copiedPath as string))).toString()).toBe('poster');
    expect(await storage.copy(null, 'recipes')).toBeNull();
  });

  it('refuses to leave the uploads folder', async () => {
    const { storage } = await buildStorage();

    await expect(storage.remove('../outside.txt')).rejects.toThrow('Path escapes the uploads folder');
  });
});
