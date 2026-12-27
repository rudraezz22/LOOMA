// Web video compression: plays the picked clip once, draws it to a smaller canvas,
// and records the result with the browser MediaRecorder (MP4 if supported, else WebM).
// This keeps a 10-second clip small before it goes to Supabase Storage.
import { MAX_MEDIA_BYTES, MAX_VIDEO_SECONDS, videoTooLongError, type CompressedVideo } from '@/lib/mediaRules';

function loadVideo(uri: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = uri;
    video.onloadeddata = () => resolve(video);
    video.onerror = () => reject(new Error('Could not read that video. Try another file.'));
  });
}

export async function videoDurationSeconds(uri: string): Promise<number> {
  const video = await loadVideo(uri);
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  video.src = '';
  return duration;
}

function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

async function originalAsResult(uri: string, durationSeconds: number): Promise<CompressedVideo> {
  const response = await fetch(uri);
  const blob = await response.blob();
  return {
    uri,
    mimeType: blob.type || 'video/mp4',
    bytes: blob.size,
    durationSeconds,
    compressed: false,
  };
}

export async function compressVideo(
  uri: string,
  onProgress?: (progress: number) => void,
): Promise<CompressedVideo> {
  const video = await loadVideo(uri);
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  if (duration > MAX_VIDEO_SECONDS + 0.5) {
    video.src = '';
    throw videoTooLongError();
  }

  const mimeType = pickRecorderMime();
  if (!mimeType || typeof MediaRecorder === 'undefined') {
    video.src = '';
    const result = await originalAsResult(uri, duration);
    if (result.bytes > MAX_MEDIA_BYTES) {
      throw new Error('This browser cannot compress video. Pick a clip smaller than 10 MB, or use the Android app.');
    }
    return result;
  }

  // Scale down to at most 720px on the long edge so the recorded frames are small.
  const sourceWidth = video.videoWidth || 720;
  const sourceHeight = video.videoHeight || 1280;
  const scale = Math.min(1, 720 / Math.max(sourceWidth, sourceHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round((sourceWidth * scale) / 2) * 2);
  canvas.height = Math.max(2, Math.round((sourceHeight * scale) / 2) * 2);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    video.src = '';
    return originalAsResult(uri, duration);
  }

  const capture = (video as HTMLVideoElement & { captureStream?: (fps?: number) => MediaStream }).captureStream;
  if (typeof capture !== 'function') {
    video.src = '';
    const result = await originalAsResult(uri, duration);
    if (result.bytes > MAX_MEDIA_BYTES) {
      throw new Error('This browser cannot compress video. Pick a clip smaller than 10 MB, or use the Android app.');
    }
    return result;
  }

  let stream: MediaStream;
  let drawTimer = 0;
  try {
    const sourceStream = capture.call(video, 30);
    const canvasStream = canvas.captureStream(30);
    stream = new MediaStream([...canvasStream.getVideoTracks(), ...sourceStream.getAudioTracks()]);
    const draw = () => ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    draw();
    drawTimer = window.setInterval(draw, 33);
  } catch {
    video.src = '';
    const result = await originalAsResult(uri, duration);
    if (result.bytes > MAX_MEDIA_BYTES) {
      throw new Error('This browser cannot compress video. Pick a clip smaller than 10 MB, or use the Android app.');
    }
    return result;
  }

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 1_000_000,
    audioBitsPerSecond: 96_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
  });

  const progressTimer = window.setInterval(() => {
    if (duration > 0) onProgress?.(Math.min(1, video.currentTime / duration));
  }, 200);

  recorder.start();
  try {
    await video.play();
  } catch {
    // If the browser blocks playback, stop early and fall back below.
  }

  await new Promise<void>((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      resolve();
    };
    video.onended = finish;
    window.setTimeout(finish, Math.max(2000, duration * 1000 + 2000));
  });

  if (recorder.state !== 'inactive') recorder.stop();
  window.clearInterval(drawTimer);
  window.clearInterval(progressTimer);
  video.pause();
  const blob = await stopped;
  stream.getTracks().forEach((track) => track.stop());
  video.src = '';
  onProgress?.(1);

  if (blob.size === 0) {
    return originalAsResult(uri, duration);
  }
  if (blob.size > MAX_MEDIA_BYTES) {
    throw new Error('That video is still larger than 10 MB after compression. Pick a shorter clip.');
  }
  const outputType = mimeType.split(';')[0];
  return {
    uri: URL.createObjectURL(blob),
    mimeType: outputType,
    bytes: blob.size,
    durationSeconds: duration,
    compressed: true,
  };
}
