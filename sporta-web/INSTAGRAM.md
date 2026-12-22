# Instagram auto-post

Posts prepared in **/backends → Instagram** go out by themselves at the shop's posting times, after the owner approves each one.

## How it works

1. A post is added on the screen (or loaded, see below). It **waits**. Nothing goes out unapproved.
2. **Approve** gives it the next free posting time (Sunday, Tuesday, Thursday at 20:00 Kuwait unless changed on the screen). Another
   time, or "post now", is one press away. Changing an approved post takes the approval back.
3. The host runs `cron-instagram.php --run` every five minutes. It sends the post that is due, one per run.
4. Just before sending, what the pictures say (price, sizes) is compared with the shop. If something is no longer true, the post is
   **held**, nothing is sent, and the owner gets an e-mail that names what changed.
5. A post is never sent twice. Meta's id for the prepared post is saved before it is published, and a run that was cut off asks Meta
   what became of it. If Meta cannot say, the post stops and the owner is asked to look at the account first.

It is **off until the account is connected**. The key is stored in the `settings` row `instagram`, never shown again, and renews
itself every week (Meta's keys last 60 days). If Meta stops accepting it, posting stops and the owner gets one e-mail.

## Connecting the account (the owner, once)

The steps are on the screen. In short:

1. The shop's Instagram must be a business account, and public.
2. developers.facebook.com → My Apps → Create app → use case "Manage messaging & content on Instagram".
3. App roles → Roles → add the shop's Instagram as an **Instagram Tester**; accept on instagram.com under Settings → Apps and
   websites → Tester invites.
4. The use case → "API setup with Instagram login" → "Generate access tokens" → Add account → allow publishing → Generate token.
5. Paste the key in /backends → Instagram → Connect.

No App Review: the app only posts to the account that owns it (Meta calls this Standard Access). Meta changes the names on these
pages from time to time. "Insufficient developer role" means step 3 is not finished.

## Limits that come from Instagram

Pictures only (no video here): JPEG, between 4:5 and 1.91:1, at most 10 in one post and all of one shape; a story is 9:16. The screen
converts and cuts what is chosen. Text up to 2,200 characters, 30 hashtags, 20 mentions. A story carries no text or link through this route.

## Files

| | |
|---|---|
| `dropin/php-store/instagram.php` | everything: settings, posts, the checks, talking to Meta, one run |
| `dropin/php-store/cron-instagram.php` | what the host runs |
| `dropin/php-store/instagram.mysql.sql` | tables `instagram_posts`, `instagram_images` (pictures are rows, as slides and logos are) |
| `admin.php` `instagram*`, `api.php?r=instagram_image` | the screen's routes; the address Meta fetches a picture from |
| `src/admin/Instagram.jsx`, `src/admin/lib/instagramPicture.js` | the screen |
| `scripts/instagram-load-posts.php`, `ops/instagram-posts/` | prepared posts, added as *waiting* |

Tests: `npm run test:instagram` (a stand-in for Meta), `npm run test:admin-instagram` (the screen in a browser).

## Going live

In this order, each on the owner's yes:

1. Database: `node scripts/db-apply-migrations.mjs --config … --set instagram` (plan, then `--apply --backup-dir …`). Two new tables only.
2. The API files, then the storefront build (the screen is in it).
3. The host timer, a file of its own, `/etc/cron.d/sporta-instagram`:
   `*/5 * * * * root docker exec -u www-data apache-sporta-1 php /var/www/html/api/cron-instagram.php --run >> /var/log/sporta-cron.log 2>&1`
   (check the path and the format against the live `/etc/cron.d/sporta-cron` first). Without it approved posts wait, and the screen
   says so after twenty minutes.
4. `scripts/instagram-load-posts.php` for the prepared posts.
5. The owner connects the account and approves.

To stop everything at once: switch off "Send approved posts by themselves" on the screen, or disconnect the account.
