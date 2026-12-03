# Portfolio

Source for [johannehesse.dev](https://johannehesse.dev), Johanne Hesse's personal site. Includes experience, education, project evidence, a resume viewer, and contact links. Browser-only Metadata Privacy Scanner demo lives at `/metadata-scanner`.

## Stack

React 18, TypeScript, Tailwind CSS, Framer Motion, Radix UI, and lucide-react. esbuild bundles the app; Express serves local development. Requires Node.js 18 or later.

## Local development

```bash
npm ci
npm run build
npm start
```

Open http://localhost:4000. `npm run dev` runs the server under nodemon.

## Checks

No additional test dependencies required:

```bash
node scripts/check-projects.cjs
node scripts/check-education.cjs
node scripts/check-telemetry.cjs
node scripts/check-timezone.cjs
npx tsc --noEmit
npm run build
```

The checks cover project links and paired evidence cards, education and Active Directory lab qualifiers, and telemetry success/failure/timeout/abort/retry behavior. Browser layout and interactions still need manual verification.

## Content and assets

- Project content: `src/data/projects.ts`.
- Albany Minerva mark: [official University at Albany asset](https://www.albany.edu/sites/default/files/minerva-mark.png).
- AWS chart: [AWS Cloud Threat Detection Lab](https://github.com/Jhesse00/AWS-Cloud-Threat-Detection-Lab/blob/main/visualizations/top_ssh_source_ips.png). Findings can be recomputed with that repository's `python analyze.py --json`.
- Endpoint screenshot: [Endpoint Triage Pro](https://github.com/Jhesse00/endpoint-triage-pro/blob/main/screenshots/dashboard-empty.png). Shows the empty dashboard before its first scan, not diagnostic results.
- Resume: `public/assets/resume.pdf` and matching `resume-preview.png`. Keep the selected PDF unchanged; regenerate its preview and update the asset version in `ResumeViewer.tsx` together.
- Website connection widget measures a same-origin HTTP request including its response body. It is not ICMP ping or server-health monitoring and cannot report TLS version or cipher. Checks report observed HTTP, response, request, or timeout outcomes. Missing fields stay hidden; no placeholder values. Completion time and age mark historical samples, stale checks lose their success indicator, and network/resume events refresh both probe and IP timezone. Browser type, RTT, and downlink are optional live estimates, not measured line speed.
- IP timezone uses a same-origin Vercel function and its `x-vercel-ip-timezone` geolocation header. This estimates the public IP location (VPN/proxy exit), not device location. No third-party lookup, IP storage, or browser-timezone fallback. Responses are private/no-store. Plain local development has no platform geolocation, so connection details omit the timezone field.

## Build and deployment

Vercel serves `public/` using `@vercel/static-build` from `vercel.json`. `npm run build` writes tracked `public/main.js`, `public/main.js.map`, and `public/styles.css`; commit regenerated output with source changes. Update bundle/style query versions in `public/index.html` to avoid stale browser assets.
