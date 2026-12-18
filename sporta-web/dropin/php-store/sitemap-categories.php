<?php
// Sitemap of the six category landing pages (SEO brief, 2026-12-18): /shop/women, /shop/men, /shop/leggings, /shop/tops, /shop/jackets,
// /shop/accessories. A child of the sitemap index, beside the products file, so the products file keeps listing products only.
//
// Each page is listed at its Arabic address (the bare path) and at ?lang=en, with the same three alternates as every other page of the shop
// (ar, en, x-default). <lastmod> is the newest change to an active product, because the pages show those products. When the database cannot
// answer, the entries carry no date rather than a guessed one (the same rule the index follows).
//
// The six paths are SPORTA_SEO_CATEGORY_PATHS (seo-runtime.php): the list the page router answers, and the list src/lib/categoryPages.js names.
// `npm run test:category-pages` holds the three in step.
declare(strict_types=1);
require_once __DIR__ . '/seo-runtime.php';

const SPORTA_SITEMAP_CATEGORY_ORIGIN = 'https://www.sporta.com.kw';

/** The newest day an active product changed, or '' when the database cannot say. Never a day that has not happened yet. */
function sporta_sitemap_categories_lastmod(): string {
    $db = sporta_seo_db();
    if ($db === null) return '';
    try {
        if (!$db->query("show columns from products like 'updated_at'")->fetch()) return '';
        $max = $db->query('select max(updated_at) from products where active = 1')->fetchColumn();
        return sporta_seo_lastmod_day(is_string($max) ? $max : null);
    } catch (Throwable $e) {
        error_log('Sporta category sitemap database unavailable: ' . get_class($e));
        return '';
    }
}

/** One <url> per address: the Arabic address and the ?lang=en address of each page, each with the three alternates. */
function sporta_sitemap_categories_xml(string $lastmod): string {
    $esc = static fn (string $s): string => htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    $body = '';
    foreach (SPORTA_SEO_CATEGORY_PATHS as $path) {
        $ar = SPORTA_SITEMAP_CATEGORY_ORIGIN . $path;
        $en = $ar . '?lang=en';
        foreach ([$ar, $en] as $loc) {
            $body .= "  <url>\n";
            $body .= '    <loc>' . $esc($loc) . "</loc>\n";
            if ($lastmod !== '') $body .= '    <lastmod>' . $lastmod . "</lastmod>\n";
            $body .= '    <xhtml:link rel="alternate" hreflang="ar" href="' . $esc($ar) . "\"/>\n";
            $body .= '    <xhtml:link rel="alternate" hreflang="en" href="' . $esc($en) . "\"/>\n";
            $body .= '    <xhtml:link rel="alternate" hreflang="x-default" href="' . $esc($ar) . "\"/>\n";
            $body .= "  </url>\n";
        }
    }
    return '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
        . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' . "\n"
        . $body . "</urlset>\n";
}

function sporta_sitemap_categories_serve(): void {
    header('Content-Type: application/xml; charset=utf-8');
    header('Cache-Control: public, max-age=1800');
    sporta_seo_send_validated(sporta_sitemap_categories_xml(sporta_sitemap_categories_lastmod()));
}

if (!defined('SPORTA_SEO_TEST')) sporta_sitemap_categories_serve();
