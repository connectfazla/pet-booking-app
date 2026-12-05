import { existsSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import type { Express } from 'express';
import { initialSite, marketingPages } from '../shared/site.ts';
import type { MarketingPath, SiteConfig } from '../shared/site.ts';
import { demoEnabled, operator, publicOrigin, recoveryEnabled } from './config.ts';
import { siteConfig, siteSnapshot } from './billing.ts';

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

export async function serveWeb(app: Express, port: number) {
  const dist = resolve('dist');
  if (!existsSync(resolve(dist, 'index.html'))) return;
  const template = readFileSync(resolve(dist, 'index.html'), 'utf8');
  const renderer = resolve(dist, '.ssr', 'marketing-entry.js');
  const render: { renderMarketing(page: MarketingPath, site: SiteConfig): string } | undefined = existsSync(renderer)
    ? await import(pathToFileURL(renderer).href) : undefined;
  const origin = publicOrigin ?? `http://localhost:${port}`;
  const fallbackSite = { ...initialSite, operator, demoEnabled, recoveryEnabled };
  void siteConfig().catch(() => undefined);

  app.get('/robots.txt', (_req, res) => res.type('text').send(
    `User-agent: *\nDisallow: /app\nDisallow: /api/\nDisallow: /admin\nDisallow: /join\nDisallow: /book/\nDisallow: /login\nDisallow: /signup\nDisallow: /demo\nDisallow: /forgot-password\nDisallow: /reset-password\nSitemap: ${origin}/sitemap.xml\n`,
  ));
  app.get('/sitemap.xml', (_req, res) => res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Object.keys(marketingPages)
      .map(path => `<url><loc>${escape(origin + path)}</loc></url>`).join('')}</urlset>`,
  ));
  app.get(['/pawdesk.svg', '/pawdesk-192.png', '/pawdesk-512.png', '/pawdesk-maskable.png'], (req, res) => {
    res.redirect(308, req.path.replace('/pawdesk', '/open-paw'));
  });
  app.use(express.static(dist, {
    index: false,
    setHeaders(res, filepath) {
      res.setHeader('Cache-Control', filepath.startsWith(resolve(dist, 'assets') + sep) ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));

  let cachedSite: SiteConfig | undefined;
  const pages = new Map<string, string>();
  app.get('/{*path}', (req, res) => {
    const path = req.path.replace(/\/+$/, '') || '/';
    res.set('Cache-Control', 'no-cache');
    if (Object.hasOwn(marketingPages, path)) {
      const page = path as MarketingPath;
      if (req.path !== page) return res.redirect(308, page + req.url.slice(req.path.length));
      const metadata = marketingPages[page];
      const config = siteSnapshot() ?? fallbackSite;
      if (cachedSite !== config) {
        cachedSite = config;
        pages.clear();
      }
      const existing = pages.get(page);
      if (existing) return res.type('html').send(existing);
      const title = escape(metadata.title);
      const description = escape(metadata.description);
      const url = escape(origin + page);
      const head = `
        <link rel="canonical" href="${url}" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Open Paw" />
        <meta property="og:title" content="${title}" />
        <meta property="og:description" content="${description}" />
        <meta property="og:url" content="${url}" />
        <meta property="og:image" content="${escape(origin)}/images/care-beagle.webp" />
        <meta name="twitter:card" content="summary_large_image" />
      `;
      const boot = JSON.stringify(config).replace(/</g, '\\u003c');
      const body = render?.renderMarketing(page, config) ?? '';
      const html = template
        .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
        .replace(/(<meta name="description" content=")[^"]*/, (_match, prefix: string) => prefix + description)
        .replace('</head>', () => `${head}</head>`)
        .replace('<div id="root"></div>', () => `<div id="root">${body}</div><script type="application/json" id="open-paw-site">${boot}</script>`);
      pages.set(page, html);
      return res.type('html').send(html);
    }
    const isAppPath = /^\/(?:app(?:\/|$)|book\/[^/]+\/?$|(?:admin|join|login|signup|demo|forgot-password|reset-password|bookings|calendar|clients|services|settings)\/?$)/.test(path);
    res.set('X-Robots-Tag', 'noindex').status(isAppPath ? 200 : 404).type('html').send(template);
  });
}
