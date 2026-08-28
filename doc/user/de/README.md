# Alexa Aloxberry — Benutzerdokumentation

🇬🇧 **[This documentation in English →](../en/README.md)**

Steuere deine **Loxone**-Hausautomation per Sprache über **Amazon Alexa** —
„Alexa, mach das Wohnzimmerlicht aus", „Alexa, stelle das Schlafzimmer auf
21 Grad", „Alexa, fahre die Jalousien runter".

Dieses Plugin läuft auf deinem **LoxBerry** und verbindet deinen Loxone
Miniserver mit dem Alexa-Smart-Home-Skill **„Aloxberry"**. Du entscheidest
genau, welche Loxone-Komponenten Alexa sehen darf und was Alexa damit tun darf.

---

## Was es macht

```mermaid
flowchart LR
    A["🗣️ Du sprichst<br/>mit Alexa"] --> B["☁️ Amazon Alexa"]
    B --> C["🔁 Bridge<br/>(blinder Vermittler)"]
    C --> D["🏠 LoxBerry<br/>+ dieses Plugin"]
    D --> E["⚙️ Loxone<br/>Miniserver"]
    E -->|"Status zurück"| D --> C --> B --> A
```

- **Sprachsteuerung** von Licht, Jalousien, Heizung, Musikzonen, Szenen u. v. m.
- **Statusrückmeldung**: Alexa kann die aktuelle Temperatur nennen, ob ein
  Fenster offen ist usw., und in **Routinen** auf Änderungen reagieren.
- **Du wählst die Geräte**: Aus deiner Loxone wird nichts automatisch
  freigegeben. Du fügst jedes Control ausdrücklich im Tab *Geräte* hinzu.
- **Mehrbenutzerfähig**: Ein gemeinsames, kostenloses, quelloffenes
  Cloud-Backend bedient viele LoxBerry-Nutzer — die Cloud sieht deine
  Loxone-Daten aber niemals im Klartext (siehe *Sicherheit*).

---

## Hauptfunktionen

| Bereich | Was du bekommst |
|---------|-----------------|
| Beleuchtung | Schalter, Dimmer und RGB-/Tunable-White-Ausgänge: Ein/Aus, Helligkeit, Farbe, Farbtemperatur — dazu die **Lichtstimmungen** eines Lichtsteuerbausteins per Namen |
| Beschattung & Öffnungen | Jalousien, Rollläden, Markisen, automatische Fenster und Tore: „öffnen", „schließen", „auf", „zu" — oder eine genaue Position |
| Klima | Intelligenter Raumregler und AC-Steuerung: Zieltemperatur, Heizen/Kühlen/Automatik, Lüfterstufe, dazu die gemessene Raumtemperatur (und Feuchte, sofern ein Eingang verdrahtet ist) |
| Lüftung | Ein/Aus, Stufe und Modus — als zeitlich begrenzte manuelle Übersteuerung; danach übernimmt wieder die Automatik des Bausteins |
| Audio | MusicServer-Zonen: Lautstärke, Stumm, Play/Pause, Vor/Zurück, Zufallswiedergabe und **Zonen-Favoriten per Namen**. Audioserver-Zonen: dasselbe ohne Favoriten — Loxone veröffentlicht diese Liste nicht (siehe [audio.md](audio.md)) |
| Szenen & Auslöser | Taster, Treppenhaus-/Komfortschalter und Sequenzer-Programme als Alexa-**Szenen** — zustandslos, eine Routine kann sie also beliebig oft erneut auslösen |
| Modi & Werte | Radiobuttons (benannte Ausgänge), Sequenzer-Programme, Schieberegler und +/−-Wertgeber: „stelle *Name* auf *Option*" oder auf eine Zahl im Wertebereich des Controls |
| Sensoren *(nur lesend)* | Präsenz/Bewegung, Tür- und Fensterkontakte, der Tür- und Fenstermelder, Temperatur, Feuchte und jeder digitale oder analoge Loxone-Status — mit eigenen Bezeichnungen, falls „offen/geschlossen" nicht das passende Vokabular ist |
| Statusrückmeldung | Änderungen werden von selbst an Alexa gemeldet: Die Alexa-App zeigt den aktuellen Zustand, und **Routinen können darauf reagieren** |
| Anwesenheit → Loxone | Die geräteeigene Personen-/Belegungserkennung eines Echo als Routinen-Auslöser nutzen, um einen Loxone-Zustand zu setzen — anonym oder pro Person via Visual ID |
| Sicherheitsschalter | Haupt-Aus-Schalter, „Pause wenn Virtual Status aktiv", Garagentore mit Sprachcode-Abfrage vor dem Öffnen und das Verwerfen aller Kopplungen per Klick |
| Miniserver-Verbindung | Standardmäßig eine permanente Live-Verbindung — alternativ ein **Polling-Modus** für Miniserver, die mit dauerhaften Verbindungen nicht zurechtkommen |
| Sprachen | Web-UI, Kontoverknüpfungs-Seiten und das Vokabular, das Alexa lernt: Englisch, Deutsch, Französisch, Italienisch, Spanisch und Niederländisch |

Welcher Loxone-Baustein auf der Alexa-Seite was wird — und was dich die
jeweilige Wahl kostet — steht vollständig in [devices.md](devices.md).

---

## Dokumentation

| Thema | Hier nachlesen |
|-------|----------------|
| 🔒 **Warum es sicher ist** | [security.md](security.md) |
| 🛠️ **Voraussetzungen & Einrichtung** | [setup.md](setup.md) |
| 🔗 **Loxone-↔-Alexa-Zuordnung** | [devices.md](devices.md) |
| 🚪 **Tore & Garagentore** (Sprachcode vor dem Öffnen) | [gates.md](gates.md) |
| 💡 **Tipps & How-Tos** (Lichtstimmungen, Audio-Favoriten …) | [tips.md](tips.md) |
| 🎵 **Audio-Player & Musikfavoriten** | [audio.md](audio.md) |
| 🚶 **Anwesenheits- & Personenerkennung → Loxone** | [presence.md](presence.md) |

Englische Fassungen: [Security](../en/security.md) ·
[Setup](../en/setup.md) · [Devices](../en/devices.md) ·
[Gates](../en/gates.md) · [Tips](../en/tips.md) · [Audio](../en/audio.md) ·
[Presence](../en/presence.md)

> Technische/Architektur-Dokumentation: siehe
> [`doc/dev/`](../../dev/README.md) (nur Englisch, für Entwickler & Selbst-Hoster).

---

## Kurz gesagt — wird außer einem LoxBerry etwas benötigt?

**Nein.** Du brauchst einen **LoxBerry 3.0 oder neuer** (der Node.js 18
standardmäßig mitliefert, wie vom Plugin benötigt) mit installiertem Plugin
und einen Loxone Miniserver, mit dem er ohnehin schon kommuniziert. Ältere
LoxBerry-Versionen werden nicht unterstützt. Die Cloud-Teile (AWS Lambda + die Vermittlungs-
*Bridge*) werden **vom Projekt kostenlos bereitgestellt** und von allen
Nutzern gemeinsam verwendet.

Wenn du dich nicht auf die Community-Infrastruktur verlassen möchtest, kannst
du **deine eigene Bridge und dein eigenes AWS-Lambda-Backend betreiben** —
alles ist Open Source. Siehe
[setup.md → Eigene Infrastruktur betreiben](setup.md#eigene-infrastruktur-betreiben).

---

## Lizenz

Apache-Lizenz 2.0. Copyright © 2026 Martin Korndörfer.
