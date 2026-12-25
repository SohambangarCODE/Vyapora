// Edge Function: deletes selfies older than 90 days (spec §4) and workshop job photos 90 days after their
// job closed (Phase 4a). Called nightly by pg_cron (migration
// 20261224000015_cleanup.sql) through pg_net. Deployed with --no-verify-jwt: anyone may call it, but it
// only ever does this fixed cleanup and does nothing if a run started within the last hour.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { runCleanup } from './cleanup.ts';

const BUCKET = 'selfies';
const JOB_PHOTOS = 'job-photos';

Deno.serve(async () => {
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    {
      auth: { persistSession: false },
    },
  );
  const check = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
    if (error) throw new Error(error.message);
    return data;
  };
  try {
    const result = await runCleanup({
      claimRun: async () =>
        check(
          await supabase.rpc('claim_maintenance_run', {
            p_job: 'cleanup-selfies',
            p_min_gap: '1 hour',
          }),
        ) === true,
      expiredPaths: async (limit) =>
        check(await supabase.rpc('expired_selfie_paths', { p_limit: limit })) ?? [],
      removeFiles: async (paths) => {
        check(await supabase.storage.from(BUCKET).remove(paths));
      },
      markDeleted: async (paths) =>
        check(await supabase.rpc('mark_selfies_deleted', { p_paths: paths })) ?? 0,
      expiredJobPhotos: async (limit) =>
        check(await supabase.rpc('expired_job_photo_paths', { p_limit: limit })) ?? [],
      removeJobPhotos: async (paths) => {
        check(await supabase.storage.from(JOB_PHOTOS).remove(paths));
      },
      markJobPhotosDeleted: async (paths) =>
        check(await supabase.rpc('mark_job_photos_deleted', { p_paths: paths })) ?? 0,
      finishRun: async () => {
        check(await supabase.rpc('finish_maintenance_run', { p_job: 'cleanup-selfies' }));
      },
    });
    console.log('cleanup-selfies', JSON.stringify(result));
    return Response.json(result);
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('cleanup-selfies failed', error);
    return Response.json({ error }, { status: 500 });
  }
});
