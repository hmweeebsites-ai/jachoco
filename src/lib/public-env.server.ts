/**
 * The database's address and publishable key are public. A host that sets no variables for them gets the copies built
 * into the app, so the signed-in dashboard's requests work there too.
 */
export function fillPublicDatabaseSettings() {
  // Each one is spelled out: the build replaces these only where the full name is written.
  const url: string | undefined = import.meta.env["VITE_SUPABASE_URL"];
  const key: string | undefined = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!process.env["SUPABASE_URL"] && url) process.env["SUPABASE_URL"] = url;
  if (!process.env["SUPABASE_PUBLISHABLE_KEY"] && key) process.env["SUPABASE_PUBLISHABLE_KEY"] = key;
}
