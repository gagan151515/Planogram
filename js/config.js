// Shared saving. Fill these in from Supabase: Project Settings → API (or "Connect").
// Use the Project URL and the publishable key (sb_publishable_…) or the legacy "anon public" key.
// Both are made to be public in web pages; the database rules in supabase/setup.sql keep the data
// readable and writable only by signed-in staff. Never put the secret / service_role key here.
// Leave them empty to save in this browser only (local mode).
export const SUPABASE_URL = 'https://hojyzutsmhscztuwxmdv.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_yAdkkiCHlY-DygdejxDh_g_CKmoKbXZ';

// "Connect Google Drive" on the endcap import: a Google Cloud OAuth client ID (Web application) for this site.
// Client IDs are made to be public. Leave empty to hide the button.
export const GOOGLE_CLIENT_ID = '';
// The Weekly Specials Form and the LBoss file (only readable by Google accounts that already have access).
export const FORM_SHEET_ID = '1edhDGglowsz83plLrri0PX0fz1_TH8xi2e3YbJv8pTM';
export const LBOSS_SHEET_ID = '1Ev9UrX-igWVchps5Fym-ktry5azs3pLYKjTwh_VB4f8';
