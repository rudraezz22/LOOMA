// Android / iOS video compression with react-native-compressor.
// Target: at most 720p and about 1 Mbps, so a 10-second clip is roughly 1–2 MB.
// Expo Go does not include this native module; in that case a small original clip is used as-is.
import * as FileSystem from 'expo-file-system/legacy';

import { MAX_MEDIA_BYTES, type CompressedVideo } from '@/lib/mediaRules';

export async function videoDurationSeconds(): Promise<number> {
  return 0;
}

async function fileBytes(uri: string): Promise<number> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && !info.isDirectory) return info.size ?? 0;
  } catch {
    // ignore
  }
  return 0;
}

function mimeForUri(uri: string): string {
  const lower = uri.toLowerCase().split('?')[0];
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov') || lower.endsWith('.qt')) return 'video/quicktime';
  return 'video/mp4';
}

export async function compressVideo(
  uri: string,
  onProgress?: (progress: number) => void,
): Promise<CompressedVideo> {
  const originalBytes = await fileBytes(uri);

  try {
    const mod = await import('react-native-compressor');
    const Video = (mod as unknown as { Video?: { compress: (...args: unknown[]) => Promise<string> } }).Video;
    if (Video?.compress) {
      const output = await Video.compress(
        uri,
        {
          compressionMethod: 'manual',
          maxSize: 720,
          bitrate: 1_000_000,
          minimumFileSizeForCompress: 0,
          preserveMetadata: false,
        },
        (progress: number) => onProgress?.(progress),
      );
      if (output && output !== uri) {
        const bytes = await fileBytes(output);
        if (bytes > MAX_MEDIA_BYTES) {
          throw new Error('That video is still larger than 10 MB after compression. Pick a shorter clip.');
        }
        return {
          uri: output,
          mimeType: mimeForUri(output),
          bytes,
          durationSeconds: 0,
          compressed: true,
        };
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('larger than 10 MB')) throw err;
    // Native compressor is missing (Expo Go) or failed: fall through to the fallback.
  }

  if (originalBytes > 0 && originalBytes <= MAX_MEDIA_BYTES - 512 * 1024) {
    return {
      uri,
      mimeType: mimeForUri(uri),
      bytes: originalBytes,
      durationSeconds: 0,
      compressed: false,
    };
  }
  throw new Error(
    'Video compression is not available in this build. Open LOOMA in the installed app, or pick a smaller video.',
  );
}
