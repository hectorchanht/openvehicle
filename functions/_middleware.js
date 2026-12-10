// Rate limit for every Pages Function on this site (/api/check, /api/ref, /mcp): 60 requests per minute
// per client IP, the 61st answers 429 with a JSON body + Retry-After. Logic in ratelimit.js (tested by test.js).
import RL from '../ratelimit.js';
export const onRequest = RL.middleware();
