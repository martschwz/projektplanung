# Gebetsbuch

Privates Gebetsbuch für Handy und PC:

- **Heute beten:** täglich eine überschaubare Auswahl an Anliegen zum Abhaken, dazu ein Vers aus deiner Sammlung, ein Lieblingsgebet und „Heute vor einem Jahr“
- **Gebetsanliegen** mit Kategorie, Personen, Schlagwörtern und **Verlauf** (Neuigkeiten mit Datum)
- **Beantwortet:** erhört, anders beantwortet oder abgegeben, jeweils mit Datum und dem, was geschehen ist
- **Erhört-Chronik** mit Rückblick: wie viele Gebete beantwortet wurden und wie lange du dafür gebetet hast
- **Personen:** alles, wofür du für einen Menschen betest, auf einen Blick
- **Bibelverse** (gezogen am, was er dir sagt), **Gebete** (Favoriten), **Gedanken** (Tagebuch)
- **Verknüpfungen:** Verse und Gedanken lassen sich Anliegen zuordnen
- **Suche** über alles, `#Schlagwort` filtert nach Schlagwort
- Dunkelmodus und große Schrift, Export und Import

## Technik

Gleicher Aufbau wie der Projektplan: eine Webseite ohne Build-Schritt, die Daten liegen im **selben Supabase-Projekt** und in derselben Tabelle `docs`, nur unter eigenen Sammlungen (`gebet_anliegen`, `gebet_verse`, `gebet_gebete`, `gebet_gedanken`, `gebet_config`). Deshalb ist in Supabase **nichts einzurichten**, und du meldest dich mit demselben Konto an.

Die Daten schützen der Login und die Zugriffsregeln aus `../supabase/setup.sql`: Nur du siehst deine Einträge. Wer Zugriff auf dein Supabase-Konto hat, könnte sie im Dashboard lesen. Schütze das Supabase-Konto deshalb gut (starkes Passwort, Zwei-Faktor-Anmeldung).

## Aufrufen und installieren

Nach dem Hochladen läuft die App unter
`https://<dein-github-name>.github.io/projektplanung/gebet/`

- **Android (Chrome):** Seite öffnen → Menü ⋮ → **App installieren**. Ein langer Druck auf das Icon bietet direkt „Neues Gebetsanliegen“, „Bibelvers“ und „Gedanke“ an.
- **iPhone (Safari):** Teilen-Symbol → **Zum Home-Bildschirm**.

Die Gebets-App erscheint als eigene App mit eigenem Icon (Kerze) neben dem Projektplan.

## Gut zu wissen

- **Heute beten:** Unter Einstellungen wählst du zwischen *Rotation* (jeden Tag die Anliegen, für die du am längsten nicht gebetet hast) und *Wochenplan* (z. B. Montag Familie, Dienstag Gemeinde). Anliegen mit „täglich“ sind immer dabei.
- **Sicherung:** Einstellungen → Daten → Export herunterladen. Der Export des Projektplans enthält die Gebetsdaten **nicht**, und umgekehrt.
- **Änderungen veröffentlichen:** In `gebet/sw.js` die Versionsnummer (`gebetsbuch-v1` → `v2`) erhöhen, damit die Handys die neue Version sicher laden.
- **Ausprobieren:** In `config.js` `demo: true` setzen, dann startet die App mit Beispieldaten, ohne etwas zu speichern.
- **Eigenes Repository später:** Den Inhalt dieses Ordners in ein neues Repository kopieren und GitHub Pages dort einschalten. Die Daten bleiben in Supabase und sind sofort wieder da.
