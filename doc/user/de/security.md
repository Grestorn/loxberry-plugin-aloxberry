# Warum Aloxberry sicher zu nutzen ist

[← Zurück zur Übersicht](README.md) · 🇬🇧 [English](../en/security.md)

Eine Hausautomation mit einem Cloud-Sprachassistenten zu verbinden, macht
zu Recht nervös. Aloxberry ist von Grund auf so gebaut, dass **Misstrauen
gegenüber der Cloud die Standardannahme ist**. Diese Seite erklärt die
konkreten Gründe, warum es sicher ist.

---

## 1. Alles ist Open Source

Es gibt keine geschlossenen Programmdateien und keine versteckten Dienste. Der
komplette Code — das LoxBerry-Plugin, die Vermittlungs-*Bridge* und das
AWS-Lambda-Backend — ist öffentlich und überprüfbar. Du kannst genau nachlesen,
was läuft, und bei Bedarf jede Cloud-Komponente selbst betreiben (siehe
[setup.md → Eigene Infrastruktur betreiben](setup.md#eigene-infrastruktur-betreiben)).

## 2. Die Bridge leitet Befehle weiter, sie erzeugt keine

Zwischen Amazon und deinem LoxBerry sitzt ein kleiner Vermittler, die
**Bridge**. Sie existiert nur, damit Alexa deinen LoxBerry erreichen kann, ohne
dass du Ports öffnest oder dein Zuhause ins Internet stellst.

```mermaid
flowchart LR
    L["☁️ AWS Lambda<br/>(signiert Befehle)"] -->|"signiert, TLS"| B["🔁 Bridge<br/>(leitet nur weiter)"]
    B -->|"signiert, TLS"| P["🏠 Dein LoxBerry<br/>(prüft Signatur)"]
    style B fill:#ffe9c7,stroke:#d08a00
```

Jeder Befehl wird von der AWS-Lambda **kryptografisch signiert (HMAC-SHA256)**
und von deinem Plugin geprüft. Alles mit falscher Signatur lehnt das Plugin ab,
und jeden signierten Befehl führt es nur einmal aus.

Was das **nicht** leistet, damit du es selbst einschätzen kannst:

- **Signiert heißt nicht verschlüsselt.** Alle Verbindungen laufen über TLS,
  aber die Bridge selbst könnte mitlesen, was durch sie hindurchläuft:
  Gerätenamen, Befehle und Zustände. Sie speichert und protokolliert das nicht.
- **Beim Verknüpfen läuft der Signaturschlüssel einmal über die Bridge.** Sie
  hält ihn im Arbeitsspeicher, bis der Code eingelöst wird oder abläuft
  (10 Minuten). Wäre die Bridge genau dann übernommen, könnte der Angreifer den
  Schlüssel behalten und selbst Befehle signieren.
- **Antworten deines Plugins sind noch nicht signiert.** Eine manipulierte
  Bridge könnte Alexa also einen falschen Zustand melden.
- **Die AWS-Lambda muss deine Befehle verstehen**, denn Amazon liefert sie dort
  ab. Wer die Lambda betreibt, könnte deshalb technisch gesehen Befehle mitlesen
  und die von dir freigegebenen Geräte schalten.

Kurz gesagt: Wer den gemeinsamen Dienst nutzt, vertraut dessen Betreiber. Wenn
du das nicht möchtest, kannst du
[beide Teile selbst betreiben](setup.md#eigene-infrastruktur-betreiben). Gib so
oder so **nichts Sicherheitskritisches** frei, etwa Türöffner, Schlösser oder
Alarmanlagen.

Die Bridge hat **keine Datenbank**. Sie hält Verbindungen nur im Arbeitsspeicher.

> **Behandle deine Plugin-ID vertraulich.** Das Plugin zeigt nur ihren Anfang an,
> und mehr braucht auch der Support nie. Veröffentliche die vollständige ID nicht
> (etwa aus einer alten Logdatei oder einem Screenshot).

## 3. Dein LoxBerry ist nie aus dem Internet erreichbar

Das Plugin **wählt sich nach außen** zur Bridge über eine verschlüsselte
WebSocket-Verbindung. Du öffnest **keinen** Port, brauchst **keine** öffentliche
IP, und dein LoxBerry ist durch dieses Plugin **nicht** aus dem Internet
erreichbar. Die Verbindung wird immer von innen aus deinem Netzwerk
aufgebaut.

## 4. Deine Loxone-Zugangsdaten verlassen den LoxBerry nie

Das Plugin nutzt die Miniserver-Verbindung, die LoxBerry ohnehin verwaltet.
Dein Loxone-Benutzername und -Passwort bleiben auf dem LoxBerry. Sie werden
**niemals** an die Bridge, an AWS oder an Amazon gesendet.

## 5. Nichts wird ohne deine ausdrückliche Zustimmung freigegeben

Die Geräteerkennung ist **pro Gerät und Opt-in**. Standardmäßig sieht Alexa
**nichts**. Ein Loxone-Control wird für Alexa erst sichtbar, nachdem **du** es
im Tab *Geräte* hinzugefügt und gespeichert hast. Alles, was du nicht
hinzufügst, bleibt unsichtbar — keine Befehle, kein Status, nichts.

## 6. Du hast gut sichtbare Not-Aus-Schalter

Der Tab *Geräte* bietet harte Stopps, keine vergrabenen Einstellungen:

| Schalter | Wirkung |
|----------|---------|
| **Alexa-Integration aktiv** (Hauptschalter) | Wenn aus, **kappt das Plugin jegliche Bridge-Kommunikation**. Alexa erreicht diesen LoxBerry gar nicht mehr, bis du ihn wieder einschaltest. |
| **Alexa-Befehle pausieren, wenn ein Virtual Status aktiv ist** | Solange der von dir gewählte Loxone **Virtual Status** EIN ist, werden **Alexa-Befehle an den Miniserver blockiert**, während der Status weiterhin fließt. Ein sicherer Einbahn-Modus. Siehe Abschnitt 6a zur Einrichtung. |
| **„Aktiv"-Häkchen pro Gerät** | Verbirgt ein einzelnes Gerät vor Alexa, ohne dessen Konfiguration zu verlieren. |
| **„Alle Alexa-Verknüpfungen löschen"** (Gefahrenbereich) | Erzeugt eine neue Plugin-Identität. **Jede bestehende Alexa-Verknüpfung wird sofort ungültig** und muss in der Alexa-App neu eingerichtet werden — dein Notfall-„Alles trennen"-Knopf. Er ist **kein** Schritt zur Fehlerbehebung: Er hilft nicht, wenn Alexa keine Geräte findet oder Befehle nicht ankommen, und er ändert deine Plugin-ID, sodass der Support deine Logs nicht mehr zuordnen kann. |

## 6a. Empfehlung: der Virtual Status „Alexa-Steuerung deaktivieren"

Loxone bietet **keine** Möglichkeit, von außen auszulesen, ob ein
benutzerdefinierter Betriebszustand (*Betriebsart*, z. B. „Silentio",
„Abwesend") aktiv ist — `globalStates.operatingMode` meldet immer nur den
Kalender-Wochentag/die Saison, nie deine eigenen Modi. Deshalb versucht
das Plugin **bewusst nicht**, Betriebszustände auszulesen. Stattdessen
beobachtet es **einen Virtual Status**, den *du* in Loxone Config
steuerst. Empfohlene Einrichtung:

1. In **Loxone Config** ein **Virtual Status**-Objekt anlegen.
2. Eindeutig benennen, z. B. **„Alexa-Steuerung deaktivieren"**.
3. Seinen Eingang mit dem verdrahten, was Alexa pausieren soll:
   - einem **manuellen Schalter** (virtuell oder physisch, den du selbst
     umlegst), und/oder
   - direkt mit einem **Betriebszustand**, z. B. dem Ausgang des
     Betriebsmodus **„Abwesend"** — so pausiert das Verlassen des Hauses
     Alexa automatisch.
   (Mehrere Quellen lassen sich per ODER kombinieren — Schalter *oder*
   Abwesend.)
4. Auf den Miniserver speichern, damit der neue Virtual Status im Katalog
   des Plugins erscheint.
5. Im Plugin auf der **Geräte**-Seite **„Alexa-Befehle pausieren, wenn ein
   Virtual Status aktiv ist"** aktivieren und deinen Virtual Status
   „Alexa-Steuerung deaktivieren" aus der Liste wählen. Speichern.

Es werden ausschließlich Virtual-Status-Objekte gelistet und akzeptiert —
nichts anderes. Solange dieser Virtual Status **EIN** ist, kann Alexa
nichts mehr am Miniserver ändern (Status fließt weiterhin zurück). Kennt
das Plugin den Wert noch nicht, entscheidet es **offen** (Befehle erlaubt)
statt fälschlich zu blockieren.

## 7. Die Verknüpfung erteilst und widerrufst du

Die Verknüpfung erfolgt über einen **einmalig nutzbaren, 10-stelligen
Pair-Code**, den du im Plugin erzeugst und in die Alexa-App einfügst. Er läuft
nach 10 Minuten ab. Es werden keine Passwörter mit Amazon geteilt. Den Skill in
der Alexa-App zu entkoppeln oder „Alle Alexa-Verknüpfungen löschen" zu drücken,
widerruft den Zugriff.

## 8. Ein Tor kann vor dem Öffnen einen gesprochenen Code verlangen

Alles bisher Genannte hält *andere Leute* aus deinem System heraus. Dieser
Punkt ist anders: Er schützt vor jemandem, der ganz legitim in Hörweite deines
Echos steht — Besuch, ein Paketbote, ein Kind, eine Stimme durchs offene
Fenster.

Ein Loxone-Tor in der Kategorie **Garagentor** behandelt Amazon als
Garagentor, und das heißt:

> *„Alexa, öffne das Garagentor."* → *„Wie lautet dein Sprachcode?"*

Der Befehl erreicht deinen LoxBerry erst, wenn der Code stimmt. Drei
Eigenschaften machen das wertvoll:

- **Der Code wird in Amazons Cloud geprüft, bevor überhaupt etwas gesendet
  wird.** Eine falsche Antwort erzeugt gar keinen Datenverkehr — dein
  Miniserver erfährt von dem Versuch nichts.
- **Nichts in diesem Projekt hält den Code jemals.** Weder das Plugin noch die
  Bridge noch die AWS-Lambda. Er kann hier nicht abfließen, weil er hier nicht
  liegt.
- **Nur das Öffnen wird abgefragt.** Schließen geht immer sofort durch — das
  eigene Tor nicht zubekommen ist der schlimmere Fehlerfall.

Es ist **je Tor optional**, denn es kostet dich die Zwischenpositionen und ist
auf Niederländisch nicht verfügbar. Einrichtung, Abwägungen und
Fehlersuche stehen in **[gates.md](gates.md)**.

---

## Zusammenfassung

| Bedenken | Wie Aloxberry damit umgeht |
|----------|--------------------------|
| „Kann die Cloud mein Zuhause ausspähen?" | Befehle laufen über Bridge und Lambda des Projekts, die sie technisch gesehen mitlesen könnten (siehe §2). Gerätezustände speichern beide nicht. Ausschließen kannst du es, indem du beides selbst hostest. |
| „Öffnet das meinen LoxBerry für Angreifer?" | Keine eingehenden Ports; das Plugin wählt sich nur nach außen. |
| „Gehen meine Loxone-Passwörter zu Amazon?" | Nein — sie verlassen den LoxBerry nie. |
| „Was wird freigegeben?" | Nur, was du ausdrücklich hinzufügst, Gerät für Gerät. |
| „Kann ich es sofort stoppen?" | Hauptschalter, Betriebszustand-Pause und Ein-Klick-Verknüpfungslöschung. |
| „Kann jemand im Raum mein Tor einfach aufrufen?" | Nicht, wenn du es als Garagentor freigibst — Alexa verlangt vorher einen gesprochenen Code, geprüft in Amazons Cloud. |
| „Muss ich den Servern des Projekts vertrauen?" | Beim gemeinsamen Dienst ja. Die Alternative: Bridge und Lambda selbst hosten, beide sind Open Source. |
