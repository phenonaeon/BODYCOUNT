# M0 pile-gate spike (D-014 evidence)

Patch series against `github.com/jure/webphysics` @ `96b043c` (2026-04-16, upstream HEAD
as of 2026-09-23, dormant since). Adds `gate.html` + `src/gateMain.ts`: 500 ten-part
ragdolls rained onto a plane, instrumented settle metrics, poke test, +100 compression
wave, `?auto=1` unattended protocol via MessageChannel pump, `window.__gate` driver
(step / sample / poke / drop / detail / tune).

Reproduce:

    git clone https://github.com/jure/webphysics && cd webphysics
    git checkout -b bodycount-gate 96b043c
    git am /path/to/BODYCOUNT/tools/perf/m0-gate-spike/*.patch
    npm install && npm run dev   # then open /gate.html in a visible Chrome tab

Findings are recorded in `tasks/decisions.md` D-014.
