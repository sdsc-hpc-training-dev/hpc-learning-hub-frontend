This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Umami tracking

The root layout loads Umami once when both `NEXT_PUBLIC_UMAMI_SCRIPT_URL` and
`NEXT_PUBLIC_UMAMI_WEBSITE_ID` are configured. No analytics package is needed.
Umami records page views and client-side navigation automatically. Material links
send `material-open` with `material-id`; resource links send `resource-open` with
`material-id`, `resource-id`, and `resource-type`.

For local testing, copy `.env.example` to `.env.local` if you do not already have
one. Set `GATEWAY_URL` to your local API, the script URL to
`http://localhost:3004/metric/script.js`, and the website ID to a separate
`localhost` website entry in Umami. Restart `npm run dev` after changing these
settings. Leave the two Umami variables blank to disable tracking.

For the server, use the production website's ID and
`https://learning-hub.sdsc.edu/metric/script.js`. The reverse proxy must forward
`/metric` and its subpaths to the Umami container, preserving the `/metric`
prefix; build Umami with `BASE_PATH=/metric`. Visitors must be able to reach
both `/metric/script.js` and `/metric/api/send` without logging in. Keep Umami's
database credentials and application secrets in the metrics deployment only.

Next.js embeds `NEXT_PUBLIC_*` settings at **build time**. When building the
frontend Docker image, pass both public values explicitly:

```bash
docker build -t learning-hub-frontend:umami \
  --build-arg NEXT_PUBLIC_UMAMI_SCRIPT_URL=https://learning-hub.sdsc.edu/metric/script.js \
  --build-arg NEXT_PUBLIC_UMAMI_WEBSITE_ID=YOUR_PRODUCTION_WEBSITE_ID .
```

Setting these only in the running frontend container will not enable tracking
in an image built without them. Keep `GATEWAY_URL` as a server runtime setting.

For GitHub production image builds, set repository Actions variables
`NEXT_PUBLIC_UMAMI_SCRIPT_URL` and `NEXT_PUBLIC_UMAMI_WEBSITE_ID` to those same
public production values.

To verify, open the site with browser developer tools: `script.js` should return
200, and page navigation and tracked clicks should produce successful POSTs to
`/metric/api/send`. Confirm those views and events in the matching Umami website.
Tracking blockers can prevent collection in individual browsers.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

### HPC Learning Hub Architecture

See the proposed [Next.js feature and route architecture](docs/architecture/nextjs-modules.md)
and its [rendered dependency diagram](docs/architecture/assets/nextjs-modules.svg).
Both use shared design revision `feature-boundaries-2026-09-04` and the
[canonical frontend/backend feature mapping](https://github.com/sdsc-hpc-training-dev/hpc-learning-hub-apigateway/blob/main/docs/architecture/feature-module-mapping.md).
Build Training Library and Material Detail first. This is proposed organization,
not an inventory of implemented features.

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
