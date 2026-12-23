import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://fpliysgeaikcxtzslpxj.supabase.co';
const key = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_WVIJu5T_c2UTta9XV1TGHQ_UZfiMChR';

export const db = createClient(url, key, { auth: { flowType: 'pkce' } });

/** Returns the data, or throws an Error with a message fit to show. */
export async function run<T>(q: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await q;
  if (error) throw new Error(/fetch|network/i.test(error.message) ? 'No connection. Check your internet and try again.' : error.message);
  return data as NonNullable<T>;
}
