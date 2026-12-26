import { z } from 'zod';

// Zod's compiled mode probes `eval`, which the Content-Security-Policy forbids.
// Schemas read this setting when they are defined, so it must load before them.
z.config({ jitless: true });
