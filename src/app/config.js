// Both values are safe to ship: the database rules decide what each signed-in person can reach.
export const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL ?? 'https://uxpptkoerdttvpojkyzi.supabase.co';
export const SUPABASE_KEY = import.meta.env?.VITE_SUPABASE_KEY ?? 'sb_publishable_s5gYvjuL4jCc_SRwAAaneg_KmYqKQCF';
