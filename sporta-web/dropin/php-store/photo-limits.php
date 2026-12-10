<?php
/*
 * The size limits for an uploaded product photo, in one place (admin.php product_image_upload, and the tests).
 *
 * Owner decision 2026-12-04: an original is accepted at FULL size, whatever its pixel count. The FILE SIZE is the only cap:
 * 25 MiB, checked in admin.php before anything is decoded. There is no pixel cap and no side cap, so a camera or phone original
 * (8000 x 6000 = 48 megapixels, or larger) is written unchanged, the way the owner asked.
 *
 * Still refused: a zero or missing side (the header is unusable). Nothing is ever resized or re-encoded here.
 *
 * Known cost, accepted by the owner: a PNG of a few hundred kilobytes can declare a canvas of very many megapixels, and whatever
 * decodes it later (a browser, the variants job) must hold the whole picture in memory. Keep the variants job on a machine with
 * memory to spare.
 */

const STORE_PHOTO_MIN_SIDE = 1;

/**
 * True when a picture of this size may be stored. The header gives the size; a zero or missing side is never acceptable.
 */
function store_photo_size_ok(int $width, int $height): bool {
    return $width >= STORE_PHOTO_MIN_SIDE && $height >= STORE_PHOTO_MIN_SIDE;
}
