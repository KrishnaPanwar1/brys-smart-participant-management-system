import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env.js';

let supabaseClient = null;

function isSupabaseConfigured() {
  return Boolean(env.supabaseUrl && env.supabaseServiceRoleKey);
}

function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseClient) {
    supabaseClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseClient;
}

function resolveSafeLocalPath(objectPath) {
  const baseDir = path.resolve(env.localPrivateStorageDir);
  fs.mkdirSync(baseDir, { recursive: true });
  const target = path.resolve(baseDir, objectPath);
  if (!target.startsWith(baseDir + path.sep) && target !== baseDir) {
    throw new Error('Invalid storage path');
  }
  return target;
}

export async function uploadPrivateDocument({ objectPath, buffer, mimeType }) {
  const supabase = getSupabase();
  if (supabase) {
    const { error } = await supabase.storage
      .from(env.supabaseStorageBucket)
      .upload(objectPath, buffer, {
        contentType: mimeType,
        upsert: true,
      });
    if (error) {
      throw new Error(`Supabase storage upload failed: ${error.message}`);
    }
    return {
      provider: 'supabase',
      bucket: env.supabaseStorageBucket,
      objectPath,
    };
  }

  // Private local disk fallback (outside public/static directories)
  const target = resolveSafeLocalPath(objectPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);
  return {
    provider: 'local-private',
    bucket: 'local-private',
    objectPath,
  };
}

export async function getPrivateDocumentStreamOrUrl({
  provider,
  bucket,
  objectPath,
}) {
  if (provider === 'supabase') {
    const supabase = getSupabase();
    if (!supabase) {
      throw new Error('Supabase client is not configured');
    }
    const { data, error } = await supabase.storage
      .from(bucket || env.supabaseStorageBucket)
      .createSignedUrl(objectPath, env.signedUrlTtlSeconds);
    if (error || !data?.signedUrl) {
      throw new Error(`Failed to generate signed URL: ${error?.message || 'unknown'}`);
    }
    return { mode: 'redirect', url: data.signedUrl };
  }

  const target = resolveSafeLocalPath(objectPath);
  if (!fs.existsSync(target)) {
    return null;
  }
  return { mode: 'buffer', buffer: fs.readFileSync(target) };
}

export async function deletePrivateDocument({ provider, bucket, objectPath }) {
  if (provider === 'supabase') {
    const supabase = getSupabase();
    if (!supabase) return;
    await supabase.storage
      .from(bucket || env.supabaseStorageBucket)
      .remove([objectPath]);
    return;
  }

  const target = resolveSafeLocalPath(objectPath);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}
