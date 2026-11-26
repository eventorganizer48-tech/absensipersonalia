// Konfigurasi Supabase SANTRI ATTENDANCE
// Publishable key boleh digunakan di browser. Jangan pernah memasukkan service_role key.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://ebzxkrvoelfddewwzngg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_i6fZ-zcC1XymlznrR7pjLg_hNX-0jKm";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
