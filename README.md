# OUTTHERE

Whatever you're looking for, find it through real people.

OUTTHERE turns a natural-language goal into a visual discovery journey and an editable outcome grounded in genuine social content. Travel, interior design, and lifestyle are the first demo journeys; the architecture is not travel-specific.

## Local development

Requirements: Node.js 22 and npm.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). Set `ORIANE_API_KEY` in the untracked `.env.local` or the server environment for authorized Oriane operations. Never expose it to client code.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

See [architecture and API boundaries](ARCHITECTURE.md), [workstream ownership and acceptance criteria](AGENTS.md) and [Oriane verification](ORIANE_INTEGRATION.md).

## Status

This is the foundation only. Discovery and outcome features are not connected yet, and there is no demo feed. The API returns explicit unimplemented errors without issuing live requests.
