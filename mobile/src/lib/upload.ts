import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { MAX_MEDIA_BYTES, MAX_VIDEO_SECONDS, videoTooLongError } from '@/lib/mediaRules';
import { supabase } from '@/lib/supabase';
import { videoDurationSeconds } from '@/lib/videoCompress';

export interface PickedImage {
  uri: string;
  mimeType: string;
  fileName?: string;
}

export interface PickedVideo {
  uri: string;
  mimeType: string;
  fileName?: string;
  durationSeconds: number;
  bytes?: number;
  /** true when the video was compressed on the device. */
  compressed?: boolean;
}

export async function pickImage(): Promise<PickedImage | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('Photo access is off. Allow photo access in system settings to continue.');

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 5],
    quality: 0.8,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  if (asset.fileSize && asset.fileSize > MAX_MEDIA_BYTES) throw new Error('That image is too large. Choose a file under 10 MB.');
  return {
    uri: asset.uri,
    mimeType: asset.mimeType ?? 'image/jpeg',
    fileName: asset.fileName ?? undefined,
  };
}

export async function pickVideo(): Promise<PickedVideo | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('Gallery access is off. Allow gallery access in system settings to continue.');

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    videoMaxDuration: MAX_VIDEO_SECONDS,
    quality: 1,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];

  // Native reports asset.duration in milliseconds; the web picker reports it in seconds,
  // so the web duration is always measured again from the video element.
  let durationSeconds = 0;
  if (Platform.OS === 'web') {
    durationSeconds = await videoDurationSeconds(asset.uri);
  } else if (asset.duration && asset.duration > 0) {
    durationSeconds = asset.duration / 1000;
  }
  if (durationSeconds > 0 && durationSeconds > MAX_VIDEO_SECONDS + 0.5) {
    throw videoTooLongError();
  }

  return {
    uri: asset.uri,
    mimeType: asset.mimeType ?? (Platform.OS === 'web' ? 'video/mp4' : 'video/mp4'),
    fileName: asset.fileName ?? undefined,
    durationSeconds: durationSeconds > 0 ? Math.min(durationSeconds, MAX_VIDEO_SECONDS) : MAX_VIDEO_SECONDS,
    bytes: asset.fileSize ?? undefined,
  };
}

function extensionFor(mimeType: string, fileName?: string): string {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('quicktime')) return 'mov';
  if (mimeType.includes('webm')) return 'webm';
  if (mimeType.includes('mp4')) return 'mp4';
  const match = fileName?.toLowerCase().match(/\.(jpe?g|png|webp|mp4|mov|m4v|webm)$/);
  return match ? match[1].replace('jpeg', 'jpg') : 'jpg';
}

export async function uploadMedia(
  userId: string,
  picked: PickedImage,
  folder: 'moments' | 'avatars',
): Promise<string> {
  const ext = extensionFor(picked.mimeType, picked.fileName);
  const path = `${userId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  let body: ArrayBuffer;
  if (Platform.OS === 'web') {
    const response = await fetch(picked.uri);
    body = await response.arrayBuffer();
  } else {
    const base64 = await FileSystem.readAsStringAsync(picked.uri, { encoding: FileSystem.EncodingType.Base64 });
    body = decode(base64);
  }

  if (body.byteLength > MAX_MEDIA_BYTES) {
    throw new Error(
      folder === 'avatars'
        ? 'That image is too large. Choose a file under 10 MB.'
        : 'That file is too large. The limit is 10 MB.',
    );
  }

  const { error } = await supabase.storage.from('media').upload(path, body, {
    contentType: picked.mimeType,
    upsert: false,
  });
  if (error) {
    if (error.message.toLowerCase().includes('bucket')) {
      throw new Error('Media storage is not ready. Run the LOOMA database migration first.');
    }
    throw new Error(error.message);
  }
  return path;
}

export async function uploadImage(
  userId: string,
  picked: PickedImage,
  folder: 'moments' | 'avatars',
): Promise<string> {
  return uploadMedia(userId, picked, folder);
}
