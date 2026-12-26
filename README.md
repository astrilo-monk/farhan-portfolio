# Farhan Portfolio (React)

Cyberpunk-themed portfolio rebuilt with React + Vite while preserving the original visual direction.

## Scripts

- npm install
- npm run dev
- npm run build
- npm run preview

## Environment Variables

Copy `.env.example` to `.env.local` for local development (never commit `.env.local`).

- `BLOG_PASSWORD`: passphrase for the blog writing endpoints.
- `UPSTASH_REDIS_REST_URL`: Upstash Redis REST URL (used by both the blog and chatbot rate limits).
- `UPSTASH_REDIS_REST_TOKEN`: Upstash Redis REST token.
- `LLM_API_KEY`: Groq API key used by `/api/chat`.
- `LLM_MODEL` *(optional)*: Groq model name. Defaults to `openai/gpt-oss-120b`.

Set `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LLM_API_KEY`, and optionally `LLM_MODEL` in Vercel for both **Preview** and **Production**. Redis rate limit keys are separated automatically by environment (`chat:dev`, `chat:preview`, `chat:prod`).

## Portfolio Chatbot Notes

The CLI assistant (`> ask astrilo` or `` ` `` key) reads profile and project data directly from `src/profile.js` and `src/projectsData.js` on the server.

To give the bot deeper details on featured projects without putting them on the main page, edit `server/botNotes.js`:

- Fill in any of `problem`, `myContribution`, `keyDecisions`, `hardestBug`, `result`, or `limitations` per featured project.
- Leave any field as `""` to omit it from the system prompt and save tokens.
- Keep notes concise and factual; the bot is instructed to use only the supplied data.
