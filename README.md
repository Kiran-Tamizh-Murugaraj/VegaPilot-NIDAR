# VEGAPilot

**Every mission has a contract. Every result has evidence.**

Ground control station and mission intelligence dashboard for the VEGAPilot proposal
(NIDAR 2026–27, Track 2, Team Quantix, Sri Manakula Vinayagar Engineering College).

All telemetry is simulated. The app connects to no aircraft and sends no commands.

## Run it

Needs Node.js 20.19 or newer. No API keys.

```bash
npm install
npm run dev
```

For a presentation, use the production build. It works without internet once installed:

```bash
npm run build && npm run preview
```

`npm test` runs the verification-engine tests.

## Five-minute demo

1. **Command centre**: the flight opens mid-mission. Point out confidence, map and contract.
2. **Demo mode, scenario 2**: jump to "Confidence drops". Open **Navigation health** to follow detection, request and observed response.
3. Set the autopilot to "never responds". The warning looks the same, but the contract now fails.
4. **Demo mode, scenario 3**: the live display looks perfect, but the log has gaps. Finish the flight and open **Mission contract**.
5. **Evidence reports**: download the PDF.

**Reset demo** in the header restarts from pre-flight.

## How it works

```
mission + scenario -> sim/simulate.ts -> live telemetry -> Command centre, Navigation, Safety
                                      -> engine/log.ts (recorded log, may have gaps)
                                         -> engine/verify.ts -> Contract, Replay, Reports
uploaded JSON or CSV log ----------------^
```

| Path | Purpose |
| --- | --- |
| `src/sim` | Deterministic kinematic flight simulator. Replace this with a telemetry source later. |
| `src/engine/confidence.ts` | Grades HIGH, DEGRADED, LOW, LOST from position uncertainty |
| `src/engine/verify.ts` | Mission Contract Engine. Pure functions over a log |
| `src/engine/log.ts` | Recorded-log model, gap detection, JSON and CSV import |
| `src/report` | Report data and PDF rendering |
| `src/store` | App state and simulation clock |
| `src/pages`, `src/components` | Interface |

### Verification rule

A requirement is **Passed** only when trusted records show it was met, **Failed** only when complete,
trusted records show it was not, and **Not verified** in every other case. Position recorded while
confidence was LOW or LOST is untrusted. The tests remove each data stream in turn and check that no verdict improves.

### Log format

CSV with a header, or JSON as `{ "samples": [ ... ] }`. Only `t` (seconds, increasing) is mandatory.
Other fields: `lat, lon, alt, speed, heading, roll, pitch, yaw, battery, voltage, signal, sats, hacc, fix, mode, armed`.
`hacc` is horizontal position uncertainty in metres. Position checks need it.
Modes: `STABILISE, ALT_HOLD, POS_HOLD, AUTO, RTL, LAND`. Download samples from Mission contract, Flight data.

## Before you present real results

- Check every tolerance against the official rulebook, then mark it as checked in the requirement editor.
- Replace the illustrative confidence thresholds in `src/engine/confidence.ts` with tested criteria.
- Fill the hardware trust map from verified supplier documents. It ships with blank placeholders.
- ArduPilot, PX4 and MAVLink compatibility with ARIES v3 / VEGA is not established, and the app says so.
- Section 6 of the brief does not accept simulation-only output for final evaluation.
