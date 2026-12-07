<p align="center">
  <img src="public/start-menu/railway-town.webp" width="144" height="144" alt="The Railway Town wooden train icon" />
</p>

<h1 align="center">Railway Town</h1>

<p align="center">Build a wooden railway in your browser, drive the little red engine, and 3D print the pieces you play with.</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-20584B" alt="License: MIT" /></a>
  <a href=".nvmrc"><img src="https://img.shields.io/badge/Node.js-24-417449" alt="Development: Node.js 24" /></a>
  <a href="https://github.com/axeltaylor/railwaytown/actions/workflows/check.yml"><img src="https://github.com/axeltaylor/railwaytown/actions/workflows/check.yml/badge.svg?branch=main" alt="Check and deploy" /></a>
  <a href="docs/play-guide.md"><img src="https://img.shields.io/badge/3D%20print-STL-A34E32" alt="3D print format: STL" /></a>
</p>

<p align="center">
  <a href="#run-locally">Run locally</a> ·
  <a href="docs/play-guide.md">Play guide</a> ·
  <a href="#development-checks">Development checks</a>
</p>

![Railway Town running in a browser with a wooden railway, station, red engine, and toy tray](docs/playroom.jpg)

## Run locally

Use Node.js 24 and npm. From the repository root, run:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The playroom needs a browser with WebGL 2 enabled. Geometry, wood grain, thumbnails, simulation, saves, and STL generation all run on the device.

## Your first railway

1. Choose **New town** and a save slot.
2. Choose **Close the loop** to preview the missing track, then **Build loop** to place it.
3. Open the engine tray and choose **Play train**. Open **Scenery** to add trees, a station, or a pasture.

The playroom supports English, Spanish (Spain), and Catalan. Each of the three save slots keeps its town and up to 32 undo steps in this browser. For bridges, freight deliveries, keyboard controls, and STL downloads, see the [play guide](docs/play-guide.md).

## Development checks

```sh
npm run check
npx playwright install chromium
npm run test:browser
```

`check` verifies formatting, runs the unit and geometry tests, type-checks the code, and builds the static site into `dist/`. The Playwright suite serves a production build on port 4173 and exercises placement, themes, undo, local persistence, train controls, and STL downloads. Set `CHROMIUM_PATH` to an installed Chrome executable to use that browser. GitHub Actions runs both suites on pushes and pull requests.

Use `npm run format` to apply the shared formatter. The [development guide](docs/development.md) covers the TypeScript and Three.js codebase, save format, and printable geometry. Read [AGENTS.md](AGENTS.md) for the repository workflow.

## Deployment

GitHub Actions deploys the tested `dist/` build to `railwaytown.com` using Cloudflare Workers Static Assets. Pull requests run checks. A push to `main` deploys after the checks pass. To redeploy manually, open **Actions → Check and deploy → Run workflow** and select `main`.

The Cloudflare account must have an active zone for `railwaytown.com`. In GitHub, add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` under **Settings → Secrets and variables → Actions**. Use the **Edit Cloudflare Workers** token template and scope it to the deploying account and zone. The first deployment provisions the custom domain and its HTTPS certificate. [Cloudflare setup guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)

To check the deployment locally, run `npm run build` followed by `npm exec -- wrangler deploy --dry-run`.

## License

Railway Town uses the [MIT license](LICENSE). The build includes the Three.js and Manifold notices in `dist/third-party-licenses.md` and the [Nunito font license](public/licenses/nunito.txt) in `dist/licenses/`.
