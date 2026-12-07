// POST /mcp — remote MCP (Streamable HTTP, stateless). Thin Pages Functions wrapper over answer.js.
import A from '../answer.js';
export function onRequest(ctx) { return A.handle('mcp', ctx.request, ctx.env); }
