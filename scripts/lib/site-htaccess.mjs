// The .htaccess for the website's own document root (public_html) on
// www.nightracergame.com — the Passenger Node app that serves the pages
// and /api/grn/v1/*. (nr-htaccess.mjs is the separate static asset host.)
//
// Only directives already proven on this hosting are used: mod_headers,
// mod_mime, mod_rewrite for one redirect block, Options. The Passenger
// block the hosting panel writes is not touched: this file is deployed
// as the first lines and the panel appends its own below.
//
// Cache policy mirrors next.config.ts publicHeaders, plus one fix: Next
// prerenders pages with `s-maxage=31536000`, which the CDN honours, so a
// redeploy stayed invisible for a year. HTML is capped at 5 minutes.

export const SITE_HTACCESS = `# www.nightracergame.com — Night Racers website (Passenger Node app).
# Written by scripts/lib/site-htaccess.mjs; the hosting panel's own
# Passenger block, if any, goes below this and is left alone.

Options -Indexes

# Dotfiles are never content — this file included.
<FilesMatch "^\\.">
  Require all denied
</FilesMatch>

# One host: the bare domain goes to https://www. HTTPS itself is left to
# Hostinger's Force-HTTPS toggle: the CDN terminates TLS, so the HTTPS variable
# can read "off" at the origin and a rule on it would loop.
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTP_HOST} ^nightracergame\\.com$ [NC]
  RewriteRule ^(.*)$ https://www.nightracergame.com/$1 [R=301,L]
</IfModule>

<IfModule mod_mime.c>
  AddType model/gltf-binary .glb
  AddType image/webp .webp
  AddType audio/mpeg .mp3
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"

  # Pages (no file extension, not /api, /_next or an asset folder): a
  # redeploy shows within five minutes instead of a year.
  SetEnvIf Request_URI "^/(?!api/|_next/|models/|sfx/|music/|textures/|radio/|voices/|cars/)[^.]*$" NR_PAGE
  Header always set Cache-Control "public, max-age=0, s-maxage=300, must-revalidate" env=NR_PAGE

  # The game's API and models are fetched cross-origin without credentials.
  SetEnvIf Request_URI "^/(api/grn/|models/)" NR_CORS
  Header always set Access-Control-Allow-Origin "*" env=NR_CORS
  Header always set Access-Control-Allow-Methods "GET, HEAD, OPTIONS" env=NR_CORS
  Header always set Access-Control-Allow-Headers "Range" env=NR_CORS
  Header always set Access-Control-Expose-Headers "Content-Length, Content-Range, Accept-Ranges" env=NR_CORS
  Header always set Access-Control-Max-Age "86400" env=NR_CORS

  # Mirrors next.config.ts publicHeaders.
  SetEnvIf Request_URI "\\.glb(\\?|$)" NR_GLB
  Header always set Cache-Control "public, max-age=31536000, immutable" env=NR_GLB
  SetEnvIf Request_URI "^/models/build\\.json(\\?|$)" NR_BUILD
  Header always set Cache-Control "public, no-cache" env=NR_BUILD
</IfModule>
`;
