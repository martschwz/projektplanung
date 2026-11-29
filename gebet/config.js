// Zugangsdaten zu Supabase – dasselbe Projekt wie der Projektplan.
// Die Gebetsdaten liegen in derselben Tabelle unter eigenen Sammlungen (gebet_…).
// Der "publishable"/"anon" Schlüssel darf öffentlich sein – geschützt sind die Daten
// durch Login und die Zugriffsregeln aus ../supabase/setup.sql.
window.GEBET_CONFIG = {
  supabaseUrl: "https://teshvpcfhezzukstgwoc.supabase.co",
  supabaseAnonKey: "sb_publishable_OsE-sd7wtZjgSGzm_EJ3qA_83pmFPJQ",

  // true = Ausprobieren ohne Supabase, mit Beispieldaten. Nichts wird gespeichert.
  demo: false
};
