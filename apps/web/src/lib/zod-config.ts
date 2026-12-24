import { z } from 'zod'

// zod probes `new Function` to compile validators. The CSP (spec 022) forbids it, and the browser
// reports the probe even though zod catches the error. Must run before any schema is created.
z.config({ jitless: true })
