# SS COLA Calc

Calculate your real 2026 & 2027 Social Security COLA take-home check after Medicare Part B, IRMAA surcharges, Hold Harmless protection, and federal taxability.

**Live Web App:** [https://sscolacalc.com/](https://sscolacalc.com/)

## Key Highlights
- **Free & Browser-First**: Runs directly in the browser with zero signup required.
- **Fast Edge Delivery**: Built with Astro static generation and Cloudflare Workers.
- **Read-Only MCP Server**: Exposes a public Streamable HTTP Model Context Protocol endpoint at `https://sscolacalc.com/mcp` (server card: `https://sscolacalc.com/mcp/server-card`).

## Local Development
```bash
npm install
npm run dev
npm run build
```

## Configuration
Copy `wrangler.toml` / `wrangler.jsonc` placeholders (`YOUR_CLOUDFLARE_ACCOUNT_ID`, `YOUR_D1_DATABASE_ID`) to your own Cloudflare account before deploying.

---
Website: https://sscolacalc.com/
