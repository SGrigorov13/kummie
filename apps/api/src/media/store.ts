import { randomUUID } from "node:crypto";
import type { StorageAdapter } from "../adapters/storage";
import { IMAGE_FORMATS, processProductImage, variantKey } from "./images";
import { storedWidths } from "./urls";

export type StoredPhoto = { path: string; width: number; height: number };

/** Processes an upload (sizes, AVIF + WebP, no EXIF/GPS, D-061) and stores it under `<folder>/<new id>`. */
export async function storePhoto(
  storage: StorageAdapter,
  folder: string,
  bytes: Uint8Array,
): Promise<StoredPhoto> {
  const processed = await processProductImage(bytes);
  const path = `${folder}/${randomUUID()}`;
  const written: string[] = [];
  try {
    for (const v of processed.variants) {
      const key = variantKey(path, v.width, v.format);
      await storage.put(key, v.body, `image/${v.format}`);
      written.push(key);
    }
  } catch (error) {
    await Promise.all(written.map((key) => storage.delete(key).catch(() => undefined)));
    throw error;
  }
  return { path, width: processed.width, height: processed.height };
}

/** Removes every size of a stored photo; a file that cannot be removed is only an orphan. */
export async function deletePhoto(storage: StorageAdapter, photo: StoredPhoto): Promise<void> {
  const keys = storedWidths(photo.width).flatMap((w) =>
    IMAGE_FORMATS.map((f) => variantKey(photo.path, w, f)),
  );
  await Promise.all(keys.map((key) => storage.delete(key).catch(() => undefined)));
}
