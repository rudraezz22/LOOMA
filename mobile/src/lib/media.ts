import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

const cache = new Map<string, { url: string; expires: number }>();
const TTL_MS = 50 * 60 * 1000;

export async function getSignedUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const hit = cache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from('media').createSignedUrl(path, 3600);
  if (error || !data) return null;
  cache.set(path, { url: data.signedUrl, expires: Date.now() + TTL_MS });
  return data.signedUrl;
}

export async function getSignedUrls(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths.filter((p): p is string => Boolean(p))));
  const missing = unique.filter((path) => {
    const hit = cache.get(path);
    return !hit || hit.expires <= Date.now();
  });
  if (missing.length > 0) {
    const { data } = await supabase.storage.from('media').createSignedUrls(missing, 3600);
    for (const row of data ?? []) {
      if (row.path && row.signedUrl) {
        cache.set(row.path, { url: row.signedUrl, expires: Date.now() + TTL_MS });
      }
    }
  }
  const result: Record<string, string> = {};
  for (const path of unique) {
    const hit = cache.get(path);
    if (hit) result[path] = hit.url;
  }
  return result;
}

export function useSignedUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => {
    if (!path) return null;
    const hit = cache.get(path);
    return hit && hit.expires > Date.now() ? hit.url : null;
  });

  useEffect(() => {
    let active = true;
    if (!path) {
      setUrl(null);
      return;
    }
    const hit = cache.get(path);
    if (hit && hit.expires > Date.now()) {
      setUrl(hit.url);
      return;
    }
    getSignedUrl(path).then((next) => {
      if (active) setUrl(next);
    });
    return () => {
      active = false;
    };
  }, [path]);

  return url;
}
