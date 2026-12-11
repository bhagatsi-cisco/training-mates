# Knowledge Operations

## Purpose

This directory is the only content source indexed by Mate. Its articles explain user-facing Training-Mates workflows. They are curated documentation, not a mirror of application data or an automatic repository crawler.

## Sources and Access

`manifest.json` is the allowlist. Each entry has a stable article ID, Markdown filename, human-readable title, audience roles and last-updated date. Retrieval filters eligible articles using the authenticated server-side role before search/ranking. Article contents are split by headings and paragraphs and indexed in an in-memory SQLite FTS5 table with bounded edit-distance matching. Index contents are rebuilt at server startup and are not written to the application database.

Only `student`, `instructor` and `admin` audiences are valid. Keep an article's audience as narrow as its instructions require. Admin articles must never be copied into a public article merely to improve recall.

## Excluded Content

Never add environment files, secret material, credentials or seed exports, databases, user profiles, direct messages, room/table chat, tasks, polls, stand-up entries, audit logs, customer content, private operational runbooks, or unreviewed issue/ticket exports. Do not fetch or crawl an external URL during indexing. Do not add a vector database or user-generated documents without a new privacy, retention and authorization design.

## Update Workflow

1. Edit or add a concise Markdown article with a top-level title and task-oriented `##` headings.
2. Add it explicitly to `manifest.json`; use a unique lowercase kebab-case ID, a basename-only `.md` path, a least-privilege audience and an accurate ISO date.
3. Check every claim against the current UI/API and mark simulations and limitations clearly.
4. Run `npm run knowledge:check` and `npm test`.
5. Review test output, screenshots and role-specific retrieval before releasing the updated build.

The build check validates source presence, path shape, metadata, audience names, dates, title and a small set of obvious credential patterns. It is not a DLP or security scanner. Human review remains mandatory. Knowledge is not embedded into the frontend bundle; the server reads the checked source corpus on startup.

## Answer Policy

Local retrieval is the default. The API returns source article/section labels and the exact matched excerpts; if evidence is weak, it returns an explicit no-match answer. Optional generation is off unless `GROQ_API_KEY` and `GROQ_MODEL` are configured and the user checks the external-provider consent control. Only the current question and role-authorized excerpts are sent. There are no tools, database access, user records or arbitrary repository context.

The server rejects malformed/out-of-scope requests and several common injection, secret and abuse patterns. These checks are defense-in-depth, not comprehensive content moderation. A generated answer must cite returned source IDs or the system falls back to local excerpts. Citation presence does not prove that the model's paraphrase is correct; important answers must be checked against the source. Provider terms, data processing, retention and approved use must be reviewed before enabling external generation for employees.

## Service Boundary

The implementation lives in `server/src/modules/help/knowledge.js` and `routes.js`. It owns source loading, role filtering and retrieval behind the existing Fastify app. This boundary is designed to be extractable, but it is not currently an independent microservice: it shares process lifecycle and authenticated identity with the app, keeps its FTS index in memory, and makes no network calls for local search.