// Checks the website .htaccess text: no secrets, one redirect block,
// dotfiles denied, CORS only on the API and models, the cache fix.
import { SITE_HTACCESS as t } from "../scripts/lib/site-htaccess.mjs";
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error("FAIL", m); } else console.log("ok  ", m); };
ok(!/password|token|NR_UPLOAD|secret/i.test(t), "no secrets");
ok(!/%\{HTTPS\}/.test(t), "no origin HTTPS test (CDN loop)");
ok((t.match(/RewriteEngine/g) || []).length === 1, "one rewrite block");
ok(/RewriteRule \^\(\.\*\)\$ https:\/\/www\.nightracergame\.com\/\$1 \[R=301,L\]/.test(t), "bare domain redirects to https www");
ok(/FilesMatch "\^\\\.">\s+Require all denied/.test(t), "dotfiles denied");
ok(/Access-Control-Allow-Origin "\*" env=NR_CORS/.test(t), "CORS is scoped by env");
ok(!/Header always set Access-Control-Allow-Origin "\*"\n/.test(t), "no global CORS");
ok(/s-maxage=300/.test(t) && !/31536000, s-maxage/.test(t), "pages capped at 5 minutes");
ok(/immutable" env=NR_GLB/.test(t) && /no-cache" env=NR_BUILD/.test(t), "glb and build.json rules");
const opens = (t.match(/<IfModule/g) || []).length, closes = (t.match(/<\/IfModule>/g) || []).length;
ok(opens === closes, "IfModule blocks balanced");
// The game asks for car-gtr.glb?v=<hash>: the immutable rule must match the query too.
{
  const m = t.match(/SetEnvIf Request_URI "([^"]+)" NR_GLB/);
  const re = new RegExp(m[1].replace(/\\\\/g, "\\"));
  const ok = re.test("/models/car-gtr.glb?v=abc123") && re.test("/models/car-gtr.glb") && !re.test("/models/car-gtr.glbx");
  console.log((ok ? "ok  " : "FAIL") + " glb rule matches with and without ?v=");
  if (!ok) process.exitCode = 1;
}
process.exit(bad ? 1 : 0);
