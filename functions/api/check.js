// GET /api/check — thin Pages Functions wrapper; the logic is answer.js (shared with /mcp and the tests).
import A from '../../answer.js';
export function onRequest(ctx) { return A.handle('check', ctx.request, ctx.env); }
