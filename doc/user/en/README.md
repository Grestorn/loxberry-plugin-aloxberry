# Alexa Aloxberry — User Documentation

🇩🇪 **[Diese Dokumentation auf Deutsch →](../de/README.md)**

Control your **Loxone** home automation by voice through **Amazon Alexa** —
"Alexa, turn off the living-room lights", "Alexa, set the bedroom to 21 degrees",
"Alexa, close the blinds".

This plugin runs on your **LoxBerry** and connects your Loxone Miniserver to the
Alexa Smart Home skill **"Aloxberry"**. You decide exactly which Loxone components
Alexa can see and what it is allowed to do with them.

---

## What it does

```mermaid
flowchart LR
    A["🗣️ You speak<br/>to Alexa"] --> B["☁️ Amazon Alexa"]
    B --> C["🔁 Bridge<br/>(blind relay)"]
    C --> D["🏠 LoxBerry<br/>+ this plugin"]
    D --> E["⚙️ Loxone<br/>Miniserver"]
    E -->|"status back"| D --> C --> B --> A
```

- **Voice control** of lights, blinds, heating, music zones, scenes and more.
- **Status feedback**: Alexa can tell you the current temperature, whether a
  window is open, etc., and react to changes in **Routines**.
- **You pick the devices**: nothing from your Loxone is exposed automatically.
  You explicitly add each control in the plugin's *Devices* tab.
- **Multi-tenant by design**: one shared, free, open-source cloud backend
  serves many LoxBerry users — but the cloud never sees your Loxone data in
  the clear (see *Security*).

---

## Main features

| Area | What you get |
|------|--------------|
| Lighting | Switches, dimmers and RGB / tunable-white outputs: on/off, brightness, colour, colour temperature — plus the **light moods** of a Lighting Controller, by name |
| Shading & openings | Blinds, shutters, awnings, automatic windows and gates: "open", "close", "raise", "lower" — or an exact position |
| Climate | Intelligent Room Controller and AC Control: target temperature, heat / cool / auto, fan speed, plus the measured room temperature (and humidity where an input is wired) |
| Ventilation | On/off, speed and mode — applied as a timed manual override, so the block falls back to its own automatic logic afterwards |
| Audio | MusicServer zones: volume, mute, play/pause, next/previous, shuffle and **zone favorites by name**. Audioserver zones: the same, minus favorites — Loxone does not publish that list (see [audio.md](audio.md)) |
| Scenes & triggers | Pushbuttons, staircase / comfort timer switches and Sequencer programs as Alexa **Scenes** — stateless, so a Routine can re-fire them as often as you like |
| Modes & values | Radio buttons (named outputs), Sequencer programs, sliders and +/− value selectors: "set *name* to *option*", or to a number inside the control's own range |
| Sensors *(read-only)* | Presence / motion, door and window contacts, the Door and Window Monitor, temperature, humidity, and any digital or analog Loxone status — with your own wording if "open / closed" is not the right vocabulary |
| Status feedback | Changes are reported to Alexa on their own: the Alexa app shows the current state, and **Routines can trigger on it** |
| Presence → Loxone | Use an Echo's own person/occupancy detection as a Routine trigger to drive a Loxone state — anonymously, or per person via Visual ID |
| Safety controls | Master off switch, "pause while a Virtual Status is on" gate, garage doors that require a spoken code before opening, and one click to invalidate every pairing |
| Miniserver connection | A permanent live connection by default, or a **polling mode** for Miniservers that are unhappy with long-lived connections |
| Languages | Web UI, account-linking pages and the vocabulary Alexa learns: English, German, French, Italian, Spanish and Dutch |

Which Loxone function block becomes what on the Alexa side — and what each
choice costs you — is listed in full in [devices.md](devices.md).

---

## Documentation

| Topic | Read this |
|-------|-----------|
| 🔒 **Why it is safe to use** | [security.md](security.md) |
| 🛠️ **Requirements & setup** | [setup.md](setup.md) |
| 🔗 **Loxone ↔ Alexa device mapping** | [devices.md](devices.md) |
| 🚪 **Gates & garage doors** (voice code before opening) | [gates.md](gates.md) |
| 💡 **Tips & how-tos** (light moods, audio favorites …) | [tips.md](tips.md) |
| 🎵 **Audio players & music favorites** | [audio.md](audio.md) |
| 🚶 **Presence & person detection → Loxone** | [presence.md](presence.md) |

German versions: [Sicherheit](../de/security.md) ·
[Einrichtung](../de/setup.md) · [Geräte-Zuordnung](../de/devices.md) ·
[Tore](../de/gates.md) · [Tipps](../de/tips.md) · [Audio](../de/audio.md) ·
[Anwesenheit](../de/presence.md)

> Looking for the technical/architecture documentation? See
> [`doc/dev/`](../../dev/README.md) (English, for developers & self-hosters).

---

## In short — is anything required besides a LoxBerry?

**No.** You need a **LoxBerry 3.0 or newer** (which ships Node.js 18 by default,
as required by the plugin) with this plugin installed, and a Loxone Miniserver
it already talks to. Older LoxBerry versions are not supported. The cloud
parts (AWS Lambda + the dispatch *bridge*) are **provided by the project for
free** and shared by all users.

If you would rather not rely on the community infrastructure, you **can run your
own bridge and your own AWS Lambda backend** — everything is open source. See
[setup.md → Running your own infrastructure](setup.md#running-your-own-infrastructure).

---

## License

Apache License 2.0. Copyright © 2026 Martin Korndörfer.
