import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import type { MarketingPath, SiteConfig } from '../shared/site';
import { Marketing } from './Marketing';

export function renderMarketing(page: MarketingPath, site: SiteConfig) {
  return renderToString(<StaticRouter location={page}><Marketing page={page} site={site} /></StaticRouter>);
}
