<?php
/*
 * The cut a product is made in, set by the owner on the product (products.fit_cut).
 *
 * STORAGE. One short text column, NULL for "automatic": the shop keeps the cut it already derives from the garment
 * (src/lib/options.js FIT_BY_GARMENT and the name guess). A value is one of the six cuts below and nothing else; a value
 * the server does not know is read as automatic, so a bad row can never show a cut the shop does not sell.
 *
 * The list is the shop's own (src/lib/options.js FITS): every cut a shopper can pick on the product page.
 */

const STORE_FIT_CUTS = ['normal', 'slim', 'loose', 'oversize', 'boxy', 'tank'];

// The stored value, or null for automatic. Used on read (api.php) so an unknown value never leaves the server.
function store_fit_cut_decode($v): ?string {
    return is_string($v) && in_array($v, STORE_FIT_CUTS, true) ? $v : null;
}

// The value a product_save request may write: null (or "" / "auto") for automatic, one of the six cuts, anything else refused.
// Returns [value|null, error|null].
function store_fit_cut_input($v): array {
    if ($v === null || $v === '' || $v === 'auto') return [null, null];
    if (is_string($v) && in_array($v, STORE_FIT_CUTS, true)) return [$v, null];
    return [null, 'invalid_fit_cut'];
}
