<?php
/**
 * Plugin Name: Indonesia Epic Headless Bridge
 * Description: Custom Post Types (Destinations, Tour Packages & Promotions), operator-friendly ACF field groups, visual Day-by-Day Itinerary & Photo Gallery builders, WPGraphQL schema extensions (EN/ID locale filtering), Gemini AI auto-translation, Media Library placeholder importer, HMAC-signed Next.js ISR revalidation webhooks, and hardening for Indonesia Epic.
 * Version: 1.4.0
 * Author: Indonesia Epic
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) {
    exit;
}

if (file_exists(__DIR__ . '/config.php')) {
    require_once __DIR__ . '/config.php';
}

if (!defined('IE_DEFAULT_WEBHOOK_URL')) {
    define('IE_DEFAULT_WEBHOOK_URL', 'https://indonesiaepic.com/api/revalidate');
}
if (!defined('IE_DEFAULT_REVALIDATE_SECRET')) {
    define('IE_DEFAULT_REVALIDATE_SECRET', '');
}
if (!defined('IE_DEFAULT_GEMINI_MODEL')) {
    define('IE_DEFAULT_GEMINI_MODEL', 'gemini-2.5-flash');
}
if (!defined('DISALLOW_FILE_EDIT')) {
    define('DISALLOW_FILE_EDIT', true);
}

/**
 * 0. Point Hostinger Headless "Visit Site" & View/Preview links to the exact Next.js storefront URLs.
 */
add_filter('hostinger_headless_frontend_url', function () {
    return 'https://indonesiaepic.com';
});

function ie_storefront_url_for_post($post) {
    $post = get_post($post);
    if (!$post instanceof WP_Post) {
        return null;
    }
    if (!in_array($post->post_type, ['destination', 'tour_package', 'post', 'promotion'], true)) {
        return null;
    }
    $locale = strtolower(trim((string) get_post_meta($post->ID, 'ie_locale', true)));
    if (!in_array($locale, ['en', 'id'], true)) {
        $locale = 'en';
    }
    $slug = ie_canonical_slug($post->ID, $post->post_name);
    $base = 'https://indonesiaepic.com/' . $locale;

    if ($post->post_type === 'destination') {
        return $slug !== '' ? $base . '/destinations/' . rawurlencode($slug) : $base . '/destinations';
    }
    if ($post->post_type === 'tour_package') {
        return $slug !== '' ? $base . '/packages/' . rawurlencode($slug) : $base . '/packages';
    }
    if ($post->post_type === 'post') {
        return $slug !== '' ? $base . '/blog/' . rawurlencode($slug) : $base . '/blog';
    }
    if ($post->post_type === 'promotion') {
        return $base;
    }
    return null;
}

add_filter('post_link', function ($url, $post = 0, $leavename = false) {
    if ($leavename) {
        return $url;
    }
    $post_obj = get_post($post);
    if (!$post_obj || $post_obj->post_status !== 'publish') {
        return $url;
    }
    $mapped = ie_storefront_url_for_post($post_obj);
    return $mapped !== null ? $mapped : $url;
}, 20, 3);

add_filter('post_type_link', function ($url, $post = 0, $leavename = false, $sample = false) {
    if ($leavename || $sample) {
        return $url;
    }
    $post_obj = get_post($post);
    if (!$post_obj || $post_obj->post_status !== 'publish') {
        return $url;
    }
    $mapped = ie_storefront_url_for_post($post_obj);
    return $mapped !== null ? $mapped : $url;
}, 20, 4);

add_filter('preview_post_link', function ($url, $post = null) {
    $post_obj = get_post($post);
    if (!$post_obj || $post_obj->post_status !== 'publish') {
        return $url;
    }
    $mapped = ie_storefront_url_for_post($post_obj);
    return $mapped !== null ? $mapped : $url;
}, 20, 2);

/**
 * 1. Security hardening (LAUNCH_CERTIFICATION_AND_RUNBOOK.md §2).
 */
add_filter('xmlrpc_enabled', '__return_false');
add_filter('rest_endpoints', function ($endpoints) {
    if (!is_user_logged_in()) {
        unset($endpoints['/wp/v2/users']);
        unset($endpoints['/wp/v2/users/(?P<id>[\d]+)']);
    }
    return $endpoints;
});

/**
 * 2. Register Custom Post Types: Destinations, Tour Packages & Promotions.
 */
add_action('init', function () {
    register_post_type('destination', [
        'labels' => [
            'name' => 'Destinations',
            'singular_name' => 'Destination',
            'add_new_item' => 'Add New Destination',
            'edit_item' => 'Edit Destination',
            'menu_name' => 'Destinations',
        ],
        'public' => true,
        'show_ui' => true,
        'show_in_rest' => true,
        'show_in_graphql' => true,
        'graphql_single_name' => 'destination',
        'graphql_plural_name' => 'destinations',
        'menu_icon' => 'dashicons-location-alt',
        'supports' => ['title', 'editor', 'thumbnail', 'excerpt', 'revisions'],
        'has_archive' => false,
        'rewrite' => ['slug' => 'destinations', 'with_front' => false],
    ]);

    register_post_type('tour_package', [
        'labels' => [
            'name' => 'Tour Packages',
            'singular_name' => 'Tour Package',
            'add_new_item' => 'Add New Tour Package',
            'edit_item' => 'Edit Tour Package',
            'menu_name' => 'Tour Packages',
        ],
        'public' => true,
        'show_ui' => true,
        'show_in_rest' => true,
        'show_in_graphql' => true,
        'graphql_single_name' => 'tourPackage',
        'graphql_plural_name' => 'tourPackages',
        'menu_icon' => 'dashicons-palmtree',
        'supports' => ['title', 'editor', 'thumbnail', 'excerpt', 'revisions'],
        'has_archive' => false,
        'rewrite' => ['slug' => 'packages', 'with_front' => false],
    ]);

    register_post_type('promotion', [
        'labels' => [
            'name' => 'Promotions',
            'singular_name' => 'Promotion',
            'add_new_item' => 'Add New Promotion',
            'edit_item' => 'Edit Promotion',
            'menu_name' => 'Promotions',
        ],
        'public' => true,
        'show_ui' => true,
        'show_in_rest' => true,
        'show_in_graphql' => true,
        'graphql_single_name' => 'promotion',
        'graphql_plural_name' => 'promotions',
        'menu_icon' => 'dashicons-tickets-alt',
        'supports' => ['title', 'revisions'],
        'has_archive' => false,
        'rewrite' => ['slug' => 'promotions', 'with_front' => false],
    ]);
}, 5);

/**
 * 3. Safe metadata helpers (preserve slashes & ACF field key references).
 */
function ie_set_acf_meta($post_id, $meta_key, $field_key, $value) {
    if (is_string($value)) {
        update_post_meta($post_id, $meta_key, wp_slash($value));
    } else {
        update_post_meta($post_id, $meta_key, $value);
    }
    if (is_string($field_key) && $field_key !== '') {
        update_post_meta($post_id, '_' . $meta_key, $field_key);
    }
}

function ie_save_json_meta($post_id, $meta_key, $data) {
    $json = wp_json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($json)) {
        $json = '[]';
    }
    update_post_meta($post_id, $meta_key, wp_slash($json));
}

function ie_read_itinerary($post_id) {
    $raw = get_post_meta($post_id, 'ie_itinerary_json', true);
    $decoded = is_string($raw) && trim($raw) !== '' ? json_decode($raw, true) : null;
    if (!is_array($decoded)) {
        return [];
    }
    $out = [];
    foreach ($decoded as $i => $row) {
        if (!is_array($row)) {
            continue;
        }
        $out[] = [
            'dayNumber' => max(1, (int) ($row['dayNumber'] ?? ($i + 1))),
            'title' => trim((string) ($row['title'] ?? '')),
            'summary' => trim((string) ($row['summary'] ?? '')),
            'meals' => isset($row['meals']) && trim((string) $row['meals']) !== '' ? trim((string) $row['meals']) : '-',
            'accommodation' => isset($row['accommodation']) && $row['accommodation'] !== null && trim((string) $row['accommodation']) !== ''
                ? trim((string) $row['accommodation'])
                : null,
        ];
    }
    return $out;
}

function ie_read_gallery($post_id) {
    $raw = get_post_meta($post_id, 'ie_gallery_json', true);
    $decoded = is_string($raw) && trim($raw) !== '' ? json_decode($raw, true) : null;
    if (!is_array($decoded)) {
        return [];
    }
    $out = [];
    foreach ($decoded as $row) {
        if (!is_array($row) || empty($row['url'])) {
            continue;
        }
        $out[] = [
            'url' => set_url_scheme(trim((string) $row['url']), 'https'),
            'alt' => trim((string) ($row['alt'] ?? '')),
            'width' => max(1, (int) ($row['width'] ?? 1200)),
            'height' => max(1, (int) ($row['height'] ?? 750)),
        ];
    }
    return $out;
}

/**
 * 4. Register ACF Field Groups (works on ACF Free; zero ACF Pro dependency).
 *    Itinerary & Photo Gallery use dedicated visual meta boxes below instead of raw JSON textareas.
 */
add_action('acf/init', function () {
    if (!function_exists('acf_add_local_field_group')) {
        return;
    }

    acf_add_local_field_group([
        'key' => 'group_ie_destination',
        'title' => 'Destination Details (Indonesia Epic)',
        'fields' => [
            ['key' => 'field_ie_dest_locale', 'label' => 'Language', 'name' => 'ie_locale', 'type' => 'select', 'choices' => ['en' => 'English (en)', 'id' => 'Bahasa Indonesia (id)'], 'default_value' => 'en', 'instructions' => 'Select the language for this entry. Every destination should have both an EN and an ID version.'],
            ['key' => 'field_ie_dest_slug', 'label' => 'Canonical Storefront Slug', 'name' => 'ie_slug', 'type' => 'text', 'instructions' => 'Shared lowercase slug across EN and ID (letters, numbers, hyphens only), e.g. east-java-volcanoes. Do not rename after publishing.'],
            ['key' => 'field_ie_dest_region', 'label' => 'Region', 'name' => 'ie_region', 'type' => 'text', 'instructions' => 'Island or province name, e.g. Java, Bali, East Nusa Tenggara.'],
            ['key' => 'field_ie_dest_tagline', 'label' => 'Tagline', 'name' => 'ie_tagline', 'type' => 'text', 'instructions' => 'One short sentence shown on destination cards and under the page title.'],
            ['key' => 'field_ie_dest_description', 'label' => 'Full Description', 'name' => 'ie_description', 'type' => 'textarea', 'rows' => 4, 'instructions' => 'Main destination overview shown on the storefront (overrides the top editor block if filled).'],
            ['key' => 'field_ie_dest_highlights', 'label' => 'Highlights (one per line)', 'name' => 'ie_highlights', 'type' => 'textarea', 'rows' => 4, 'instructions' => 'Enter 3–5 destination highlights, one bullet per line.'],
            ['key' => 'field_ie_dest_hero_image', 'label' => 'Hero Image', 'name' => 'ie_hero_image', 'type' => 'image', 'return_format' => 'array', 'instructions' => 'Upload a landscape photo (1200×750+ recommended) directly to the WordPress Media Library.'],
            ['key' => 'field_ie_dest_hero_alt', 'label' => 'Hero Image Alt Text (Localized)', 'name' => 'ie_hero_image_url_alt', 'type' => 'text', 'instructions' => 'Short description of the hero photo in this entry’s language (used for accessibility & SEO).'],
            ['key' => 'field_ie_dest_hero_url', 'label' => 'Hero Image URL (optional fallback)', 'name' => 'ie_hero_image_url', 'type' => 'url', 'instructions' => 'Auto-filled when using Media Library. Only edit if serving from an approved CDN (cms.indonesiaepic.com, res.cloudinary.com, images.unsplash.com).'],
        ],
        'location' => [[['param' => 'post_type', 'operator' => '==', 'value' => 'destination']]],
        'position' => 'normal',
        'show_in_graphql' => 0,
    ]);

    acf_add_local_field_group([
        'key' => 'group_ie_tour_package',
        'title' => 'Tour Package Details (Indonesia Epic)',
        'fields' => [
            ['key' => 'field_ie_pkg_locale', 'label' => 'Language', 'name' => 'ie_locale', 'type' => 'select', 'choices' => ['en' => 'English (en)', 'id' => 'Bahasa Indonesia (id)'], 'default_value' => 'en', 'instructions' => 'Select the language for this entry. Publish both EN and ID versions using the same Canonical Storefront Slug.'],
            ['key' => 'field_ie_pkg_slug', 'label' => 'Canonical Storefront Slug', 'name' => 'ie_slug', 'type' => 'text', 'instructions' => 'Shared lowercase slug across EN and ID, e.g. bromo-sunrise. Do not change after schedules are created in Admin.'],
            ['key' => 'field_ie_pkg_dest_slug', 'label' => 'Destination', 'name' => 'ie_destination_slug', 'type' => 'select', 'choices' => [], 'allow_null' => 1, 'ui' => 1, 'instructions' => 'Pick the published Destination this package belongs to (connects breadcrumbs and "Related packages").'],
            ['key' => 'field_ie_pkg_dest_name', 'label' => 'Destination Display Name', 'name' => 'ie_destination_name', 'type' => 'text', 'instructions' => 'Localized destination label shown on cards (e.g. East Java Highlands / Dataran Tinggi Jawa Timur). Auto-filled if left blank.'],
            ['key' => 'field_ie_pkg_days', 'label' => 'Duration (Days)', 'name' => 'ie_duration_days', 'type' => 'number', 'default_value' => 1, 'min' => 1, 'instructions' => 'Should match the number of days in the Day-by-Day Itinerary box below.'],
            ['key' => 'field_ie_pkg_nights', 'label' => 'Duration (Nights)', 'name' => 'ie_duration_nights', 'type' => 'number', 'default_value' => 0, 'min' => 0],
            ['key' => 'field_ie_pkg_summary', 'label' => 'Summary', 'name' => 'ie_summary', 'type' => 'textarea', 'rows' => 2, 'instructions' => '1–2 crisp sentences shown on tour catalog cards and under the package title.'],
            ['key' => 'field_ie_pkg_description', 'label' => 'Full Description (Overview)', 'name' => 'ie_description', 'type' => 'textarea', 'rows' => 4, 'instructions' => 'Detailed trip overview shown in the Overview section. Never enter prices or departure dates here (managed in Admin Portal).'],
            ['key' => 'field_ie_pkg_meeting_point', 'label' => 'Meeting Point', 'name' => 'ie_meeting_point', 'type' => 'text', 'instructions' => 'Include airport/harbor name, code, and local timezone, e.g. Juanda International Airport (SUB), Surabaya — 09:00 WIB.'],
            ['key' => 'field_ie_pkg_inclusions', 'label' => 'Included (one per line)', 'name' => 'ie_inclusions', 'type' => 'textarea', 'rows' => 4, 'instructions' => 'One item per line.'],
            ['key' => 'field_ie_pkg_exclusions', 'label' => 'Not Included (one per line)', 'name' => 'ie_exclusions', 'type' => 'textarea', 'rows' => 3, 'instructions' => 'One item per line.'],
            ['key' => 'field_ie_pkg_hero_image', 'label' => 'Hero Image', 'name' => 'ie_hero_image', 'type' => 'image', 'return_format' => 'array', 'instructions' => 'Main landscape cover photo (1200×750+ recommended) uploaded to the WordPress Media Library.'],
            ['key' => 'field_ie_pkg_hero_alt', 'label' => 'Hero Image Alt Text (Localized)', 'name' => 'ie_hero_image_url_alt', 'type' => 'text', 'instructions' => 'Short description of the hero photo in this entry’s language.'],
            ['key' => 'field_ie_pkg_hero_url', 'label' => 'Hero Image URL (optional fallback)', 'name' => 'ie_hero_image_url', 'type' => 'url', 'instructions' => 'Auto-filled when using Media Library. Only edit if serving from an approved CDN.'],
        ],
        'location' => [[['param' => 'post_type', 'operator' => '==', 'value' => 'tour_package']]],
        'position' => 'normal',
        'show_in_graphql' => 0,
    ]);

    acf_add_local_field_group([
        'key' => 'group_ie_blog_post',
        'title' => 'Journal Post Details (Indonesia Epic)',
        'fields' => [
            ['key' => 'field_ie_post_locale', 'label' => 'Language', 'name' => 'ie_locale', 'type' => 'select', 'choices' => ['en' => 'English (en)', 'id' => 'Bahasa Indonesia (id)'], 'default_value' => 'en'],
            ['key' => 'field_ie_post_slug', 'label' => 'Canonical Storefront Slug', 'name' => 'ie_slug', 'type' => 'text', 'instructions' => 'Shared lowercase slug across EN and ID, e.g. packing-for-volcanic-sunrise-treks.'],
            ['key' => 'field_ie_post_category', 'label' => 'Category Label', 'name' => 'ie_category_label', 'type' => 'text', 'instructions' => 'Short label shown on blog cards, e.g. Seasonal Planning / Panduan Musim.'],
            ['key' => 'field_ie_post_author', 'label' => 'Author Display Name', 'name' => 'ie_author_name', 'type' => 'text', 'instructions' => 'Public author byline shown on the article header.'],
            ['key' => 'field_ie_post_reading', 'label' => 'Reading Time (Minutes)', 'name' => 'ie_reading_minutes', 'type' => 'number', 'default_value' => 4, 'min' => 1],
            ['key' => 'field_ie_post_cover_image', 'label' => 'Cover Image', 'name' => 'ie_cover_image', 'type' => 'image', 'return_format' => 'array', 'instructions' => 'Landscape photo (1200×750+ recommended) uploaded to the WordPress Media Library.'],
            ['key' => 'field_ie_post_cover_alt', 'label' => 'Cover Image Alt Text (Localized)', 'name' => 'ie_cover_image_url_alt', 'type' => 'text', 'instructions' => 'Short description of the cover photo in this entry’s language.'],
            ['key' => 'field_ie_post_cover_url', 'label' => 'Cover Image URL (optional fallback)', 'name' => 'ie_cover_image_url', 'type' => 'url'],
        ],
        'location' => [[['param' => 'post_type', 'operator' => '==', 'value' => 'post']]],
        'position' => 'normal',
        'show_in_graphql' => 0,
    ]);

    acf_add_local_field_group([
        'key' => 'group_ie_promotion',
        'title' => 'Promotion Details (Indonesia Epic)',
        'fields' => [
            ['key' => 'field_ie_promo_locale', 'label' => 'Language', 'name' => 'ie_locale', 'type' => 'select', 'choices' => ['en' => 'English (en)', 'id' => 'Bahasa Indonesia (id)'], 'default_value' => 'en'],
            ['key' => 'field_ie_promo_slug', 'label' => 'Canonical Storefront Slug', 'name' => 'ie_slug', 'type' => 'text', 'instructions' => 'Shared lowercase slug across EN and ID, e.g. dry-season-early-bird.'],
            ['key' => 'field_ie_promo_eyebrow', 'label' => 'Eyebrow Label', 'name' => 'ie_eyebrow', 'type' => 'text', 'default_value' => 'Offer', 'instructions' => 'Small pill tag at the top of the offer card.'],
            ['key' => 'field_ie_promo_highlight', 'label' => 'Highlight Badge', 'name' => 'ie_highlight_label', 'type' => 'text', 'instructions' => 'Standout perk text at the bottom of the card, e.g. Up to 15% off.'],
            ['key' => 'field_ie_promo_summary', 'label' => 'Summary', 'name' => 'ie_summary', 'type' => 'textarea', 'rows' => 2, 'instructions' => 'Short one-line description shown under the offer title.'],
            ['key' => 'field_ie_promo_valid_until', 'label' => 'Validity Label', 'name' => 'ie_valid_until_label', 'type' => 'text', 'instructions' => 'e.g. Book by 30 May 2027'],
            ['key' => 'field_ie_promo_cta', 'label' => 'CTA Button Label', 'name' => 'ie_cta_label', 'type' => 'text', 'default_value' => 'Explore'],
            ['key' => 'field_ie_promo_href', 'label' => 'Target Storefront Path', 'name' => 'ie_href', 'type' => 'text', 'default_value' => '/packages', 'instructions' => 'MUST be an internal path starting with /, e.g. /packages/bromo-sunrise. External URLs are reset to /packages.'],
            ['key' => 'field_ie_promo_tone', 'label' => 'Card Color Style', 'name' => 'ie_tone', 'type' => 'select', 'choices' => ['brand' => 'Brand Blue (% icon)', 'warm' => 'Warm Lavender (→ icon)', 'mint' => 'Fresh Mint (✦ icon)'], 'default_value' => 'brand'],
            ['key' => 'field_ie_promo_starts_at', 'label' => 'Starts At (optional schedule)', 'name' => 'ie_starts_at', 'type' => 'text', 'instructions' => 'Optional ISO-8601 UTC timestamp, e.g. 2026-12-01T00:00:00Z. Leave blank to show immediately.'],
            ['key' => 'field_ie_promo_ends_at', 'label' => 'Ends At (optional schedule)', 'name' => 'ie_ends_at', 'type' => 'text', 'instructions' => 'Optional ISO-8601 UTC timestamp, e.g. 2027-05-30T23:59:59Z. Leave blank for ongoing offer.'],
        ],
        'location' => [[['param' => 'post_type', 'operator' => '==', 'value' => 'promotion']]],
        'position' => 'normal',
        'show_in_graphql' => 0,
    ]);
});

/**
 * Dynamically populate Tour Package Destination dropdown from existing Destinations.
 */
add_filter('acf/load_field/key=field_ie_pkg_dest_slug', function ($field) {
    $destinations = get_posts([
        'post_type' => 'destination',
        'post_status' => ['publish', 'draft', 'pending', 'private'],
        'posts_per_page' => 100,
        'orderby' => 'title',
        'order' => 'ASC',
    ]);

    $choices = [];
    $by_slug = [];
    foreach ($destinations as $dest) {
        $slug = ie_canonical_slug($dest->ID, $dest->post_name);
        if ($slug === '') {
            continue;
        }
        $locale = ie_get_post_locale($dest->ID);
        if (!isset($by_slug[$slug]) || $locale === 'en') {
            $by_slug[$slug] = $dest->post_title;
        }
    }
    ksort($by_slug);
    foreach ($by_slug as $slug => $label) {
        $choices[$slug] = $label . ' (' . $slug . ')';
    }

    // Preserve any existing custom value on the post being edited.
    global $post;
    if ($post instanceof WP_Post) {
        $current = trim((string) get_post_meta($post->ID, 'ie_destination_slug', true));
        if ($current !== '' && !isset($choices[$current])) {
            $choices[$current] = $current;
        }
    }

    $field['choices'] = $choices;
    return $field;
});

/**
 * Auto-fill Destination Display Name from the matched Destination if left blank,
 * and keep Featured Image synced when an operator selects Hero/Cover Image in ACF.
 */
add_action('acf/save_post', function ($post_id) {
    if (!is_numeric($post_id) || wp_is_post_revision($post_id) || wp_is_post_autosave($post_id)) {
        return;
    }
    $post = get_post((int) $post_id);
    if (!$post instanceof WP_Post) {
        return;
    }

    if ($post->post_type === 'tour_package') {
        $dest_slug = trim((string) get_post_meta($post->ID, 'ie_destination_slug', true));
        $dest_name = trim((string) get_post_meta($post->ID, 'ie_destination_name', true));
        if ($dest_slug !== '' && $dest_name === '') {
            $locale = ie_get_post_locale($post->ID);
            $matched = get_posts([
                'post_type' => 'destination',
                'post_status' => ['publish', 'draft'],
                'posts_per_page' => 1,
                'meta_query' => [
                    'relation' => 'AND',
                    ['key' => 'ie_slug', 'value' => $dest_slug, 'compare' => '='],
                    $locale === 'en'
                        ? [
                            'relation' => 'OR',
                            ['key' => 'ie_locale', 'value' => 'en', 'compare' => '='],
                            ['key' => 'ie_locale', 'compare' => 'NOT EXISTS'],
                        ]
                        : ['key' => 'ie_locale', 'value' => $locale, 'compare' => '='],
                ],
            ]);
            if (!empty($matched)) {
                ie_set_acf_meta($post->ID, 'ie_destination_name', 'field_ie_pkg_dest_name', $matched[0]->post_title);
            }
        }
    }

    // Sync ACF Hero/Cover image -> Featured Image + fallback URL for consistent previews.
    $img_map = [
        'destination' => ['acf' => 'ie_hero_image', 'url' => 'ie_hero_image_url', 'url_key' => 'field_ie_dest_hero_url'],
        'tour_package' => ['acf' => 'ie_hero_image', 'url' => 'ie_hero_image_url', 'url_key' => 'field_ie_pkg_hero_url'],
        'post' => ['acf' => 'ie_cover_image', 'url' => 'ie_cover_image_url', 'url_key' => 'field_ie_post_cover_url'],
    ];
    if (isset($img_map[$post->post_type])) {
        $cfg = $img_map[$post->post_type];
        $att_id = (int) get_post_meta($post->ID, $cfg['acf'], true);
        if ($att_id > 0) {
            set_post_thumbnail($post->ID, $att_id);
            $att_url = wp_get_attachment_url($att_id);
            if ($att_url) {
                ie_set_acf_meta($post->ID, $cfg['url'], $cfg['url_key'], set_url_scheme($att_url, 'https'));
            }
        }
    }

    if ($post->post_status === 'publish') {
        ie_queue_post_revalidation($post);
    }
}, 20);

/**
 * 4b. Visual Day-by-Day Itinerary & Photo Gallery Meta Boxes for Tour Packages (zero JSON editing).
 */
add_action('admin_enqueue_scripts', function ($hook) {
    if (!in_array($hook, ['post.php', 'post-new.php'], true)) {
        return;
    }
    $screen = function_exists('get_current_screen') ? get_current_screen() : null;
    if ($screen && $screen->post_type === 'tour_package') {
        wp_enqueue_media();
    }
});

add_action('add_meta_boxes', function () {
    add_meta_box(
        'ie_itinerary_builder',
        'Day-by-Day Itinerary (Indonesia Epic)',
        'ie_render_itinerary_metabox',
        'tour_package',
        'normal',
        'high'
    );

    add_meta_box(
        'ie_gallery_builder',
        'Tour Photo Gallery (Indonesia Epic)',
        'ie_render_gallery_metabox',
        'tour_package',
        'normal',
        'default'
    );

    foreach (['destination', 'tour_package', 'post', 'promotion'] as $screen) {
        add_meta_box(
            'ie_translation_box',
            'Indonesia Epic Translation',
            'ie_render_translation_metabox',
            $screen,
            'side',
            'high'
        );
    }
});

function ie_render_itinerary_metabox($post) {
    wp_nonce_field('ie_save_itinerary_' . $post->ID, 'ie_itinerary_nonce');
    $days = ie_read_itinerary($post->ID);
    ?>
    <style>
        .ie-builder-intro { margin: 0 0 12px; color: #50575e; font-size: 13px; }
        .ie-day-card { background: #f8f9fa; border: 1px solid #dcdcde; border-radius: 6px; padding: 14px; margin-bottom: 12px; }
        .ie-day-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; padding-bottom: 8px; border-bottom: 1px solid #e2e4e7; }
        .ie-day-badge { font-weight: 700; font-size: 14px; color: #1d2327; }
        .ie-day-actions { display: flex; gap: 6px; }
        .ie-day-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; }
        .ie-day-field-full { grid-column: 1 / -1; }
        .ie-day-field label { display: block; font-weight: 600; font-size: 12px; margin-bottom: 4px; color: #1d2327; }
        .ie-day-field input[type="text"], .ie-day-field textarea { width: 100%; box-sizing: border-box; }
        .ie-builder-footer { display: flex; align-items: center; justify-content: space-between; margin-top: 12px; }
        .ie-builder-count { color: #50575e; font-size: 12px; font-weight: 600; }
        .ie-empty-state { padding: 16px; background: #fff8e5; border-left: 3px solid #dba617; margin-bottom: 12px; font-size: 13px; }
    </style>
    <p class="ie-builder-intro">
        Build the daily schedule shown on the Tour Package page. Days are numbered automatically in order (Day 1, Day 2, …) and saved cleanly without needing JSON.
    </p>

    <div id="ie-itinerary-empty" class="ie-empty-state" <?php echo empty($days) ? '' : 'style="display:none;"'; ?>>
        No itinerary days added yet. Click <strong>+ Add Day</strong> below to add Day 1.
    </div>

    <div id="ie-itinerary-list">
        <?php foreach ($days as $idx => $day): ?>
            <div class="ie-day-card" data-ie-day>
                <div class="ie-day-header">
                    <span class="ie-day-badge">Day <?php echo (int) ($idx + 1); ?></span>
                    <div class="ie-day-actions">
                        <button type="button" class="button button-small" data-ie-move="up" title="Move up">&uarr;</button>
                        <button type="button" class="button button-small" data-ie-move="down" title="Move down">&darr;</button>
                        <button type="button" class="button button-small button-link-delete" data-ie-remove>Remove</button>
                    </div>
                </div>
                <div class="ie-day-grid">
                    <div class="ie-day-field ie-day-field-full">
                        <label>Day Title</label>
                        <input type="text" name="ie_itinerary_days[<?php echo (int) $idx; ?>][title]" value="<?php echo esc_attr($day['title']); ?>" placeholder="e.g. Surabaya Arrival &amp; Tengger Highlands" />
                    </div>
                    <div class="ie-day-field ie-day-field-full">
                        <label>Activities &amp; Summary</label>
                        <textarea rows="3" name="ie_itinerary_days[<?php echo (int) $idx; ?>][summary]" placeholder="Describe key highlights, transfers, and activities for this day..."><?php echo esc_textarea($day['summary']); ?></textarea>
                    </div>
                    <div class="ie-day-field">
                        <label>Meals</label>
                        <input type="text" name="ie_itinerary_days[<?php echo (int) $idx; ?>][meals]" value="<?php echo esc_attr($day['meals']); ?>" placeholder="e.g. Breakfast, Lunch (or - if none)" />
                    </div>
                    <div class="ie-day-field">
                        <label>Accommodation / Stay</label>
                        <input type="text" name="ie_itinerary_days[<?php echo (int) $idx; ?>][accommodation]" value="<?php echo esc_attr((string) ($day['accommodation'] ?? '')); ?>" placeholder="Hotel or liveaboard name (leave blank on final day)" />
                    </div>
                </div>
            </div>
        <?php endforeach; ?>
    </div>

    <div class="ie-builder-footer">
        <button type="button" class="button button-primary" id="ie-add-day-btn">+ Add Day</button>
        <span class="ie-builder-count" id="ie-day-count-label"></span>
    </div>

    <template id="ie-day-card-tpl">
        <div class="ie-day-card" data-ie-day>
            <div class="ie-day-header">
                <span class="ie-day-badge">Day __NUM__</span>
                <div class="ie-day-actions">
                    <button type="button" class="button button-small" data-ie-move="up" title="Move up">&uarr;</button>
                    <button type="button" class="button button-small" data-ie-move="down" title="Move down">&darr;</button>
                    <button type="button" class="button button-small button-link-delete" data-ie-remove>Remove</button>
                </div>
            </div>
            <div class="ie-day-grid">
                <div class="ie-day-field ie-day-field-full">
                    <label>Day Title</label>
                    <input type="text" name="ie_itinerary_days[__IDX__][title]" value="" placeholder="e.g. Surabaya Arrival &amp; Tengger Highlands" />
                </div>
                <div class="ie-day-field ie-day-field-full">
                    <label>Activities &amp; Summary</label>
                    <textarea rows="3" name="ie_itinerary_days[__IDX__][summary]" placeholder="Describe key highlights, transfers, and activities for this day..."></textarea>
                </div>
                <div class="ie-day-field">
                    <label>Meals</label>
                    <input type="text" name="ie_itinerary_days[__IDX__][meals]" value="" placeholder="e.g. Breakfast, Lunch (or - if none)" />
                </div>
                <div class="ie-day-field">
                    <label>Accommodation / Stay</label>
                    <input type="text" name="ie_itinerary_days[__IDX__][accommodation]" value="" placeholder="Hotel or liveaboard name (leave blank on final day)" />
                </div>
            </div>
        </div>
    </template>

    <script>
    (function() {
        var list = document.getElementById('ie-itinerary-list');
        var addBtn = document.getElementById('ie-add-day-btn');
        var tpl = document.getElementById('ie-day-card-tpl');
        var emptyEl = document.getElementById('ie-itinerary-empty');
        var countEl = document.getElementById('ie-day-count-label');
        if (!list || !addBtn || !tpl || list.dataset.ieBound) return;
        list.dataset.ieBound = '1';

        function reindexDays() {
            var cards = list.querySelectorAll('[data-ie-day]');
            cards.forEach(function(card, idx) {
                var badge = card.querySelector('.ie-day-badge');
                if (badge) badge.textContent = 'Day ' + (idx + 1);
                card.querySelectorAll('input, textarea').forEach(function(el) {
                    if (el.name) {
                        el.name = el.name.replace(/ie_itinerary_days\[\d+\]/, 'ie_itinerary_days[' + idx + ']');
                    }
                });
            });
            if (emptyEl) emptyEl.style.display = cards.length === 0 ? '' : 'none';
            if (countEl) countEl.textContent = cards.length + (cards.length === 1 ? ' day configured' : ' days configured');
        }

        addBtn.addEventListener('click', function() {
            var idx = list.querySelectorAll('[data-ie-day]').length;
            var html = tpl.innerHTML.replace(/__IDX__/g, String(idx)).replace(/__NUM__/g, String(idx + 1));
            var wrapper = document.createElement('div');
            wrapper.innerHTML = html.trim();
            list.appendChild(wrapper.firstElementChild);
            reindexDays();
        });

        list.addEventListener('click', function(e) {
            var removeBtn = e.target.closest('[data-ie-remove]');
            if (removeBtn) {
                var card = removeBtn.closest('[data-ie-day]');
                if (card) {
                    card.remove();
                    reindexDays();
                }
                return;
            }
            var moveBtn = e.target.closest('[data-ie-move]');
            if (moveBtn) {
                var card = moveBtn.closest('[data-ie-day]');
                if (!card) return;
                if (moveBtn.dataset.ieMove === 'up' && card.previousElementSibling) {
                    list.insertBefore(card, card.previousElementSibling);
                    reindexDays();
                } else if (moveBtn.dataset.ieMove === 'down' && card.nextElementSibling) {
                    list.insertBefore(card.nextElementSibling, card);
                    reindexDays();
                }
            }
        });

        reindexDays();
    })();
    </script>
    <?php
}

function ie_render_gallery_metabox($post) {
    wp_nonce_field('ie_save_gallery_' . $post->ID, 'ie_gallery_nonce');
    $gallery = ie_read_gallery($post->ID);
    ?>
    <style>
        .ie-gallery-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; margin-bottom: 12px; }
        .ie-gallery-card { background: #f8f9fa; border: 1px solid #dcdcde; border-radius: 6px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
        .ie-gallery-thumb { width: 100%; height: 130px; object-fit: cover; border-radius: 4px; background: #e2e4e7; display: block; }
        .ie-gallery-card label { font-weight: 600; font-size: 11px; color: #1d2327; display: block; margin-bottom: 2px; }
        .ie-gallery-card input[type="text"] { width: 100%; box-sizing: border-box; }
        .ie-gallery-actions { display: flex; justify-content: space-between; gap: 6px; margin-top: auto; }
    </style>
    <p class="ie-builder-intro">
        Add supplementary photos from the WordPress Media Library and enter descriptive Alt Text in this package’s language.
    </p>

    <div id="ie-gallery-empty" class="ie-empty-state" <?php echo empty($gallery) ? '' : 'style="display:none;"'; ?>>
        No gallery photos added yet. Click <strong>+ Add Photo from Media Library</strong> below.
    </div>

    <div id="ie-gallery-list" class="ie-gallery-grid">
        <?php foreach ($gallery as $idx => $item): ?>
            <div class="ie-gallery-card" data-ie-gallery-item>
                <img src="<?php echo esc_url($item['url']); ?>" alt="<?php echo esc_attr($item['alt']); ?>" class="ie-gallery-thumb" />
                <input type="hidden" name="ie_gallery_items[<?php echo (int) $idx; ?>][url]" value="<?php echo esc_attr($item['url']); ?>" data-ie-g-url />
                <input type="hidden" name="ie_gallery_items[<?php echo (int) $idx; ?>][width]" value="<?php echo (int) $item['width']; ?>" data-ie-g-width />
                <input type="hidden" name="ie_gallery_items[<?php echo (int) $idx; ?>][height]" value="<?php echo (int) $item['height']; ?>" data-ie-g-height />
                <div>
                    <label>Alt Text (Localized)</label>
                    <input type="text" name="ie_gallery_items[<?php echo (int) $idx; ?>][alt]" value="<?php echo esc_attr($item['alt']); ?>" placeholder="Describe what is in this photo" data-ie-g-alt />
                </div>
                <div class="ie-gallery-actions">
                    <div>
                        <button type="button" class="button button-small" data-ie-g-move="left" title="Move earlier">&larr;</button>
                        <button type="button" class="button button-small" data-ie-g-move="right" title="Move later">&rarr;</button>
                    </div>
                    <button type="button" class="button button-small button-link-delete" data-ie-g-remove>Remove</button>
                </div>
            </div>
        <?php endforeach; ?>
    </div>

    <button type="button" class="button button-secondary" id="ie-add-gallery-btn">+ Add Photo from Media Library</button>

    <template id="ie-gallery-card-tpl">
        <div class="ie-gallery-card" data-ie-gallery-item>
            <img src="" alt="" class="ie-gallery-thumb" />
            <input type="hidden" name="ie_gallery_items[__IDX__][url]" value="" data-ie-g-url />
            <input type="hidden" name="ie_gallery_items[__IDX__][width]" value="1200" data-ie-g-width />
            <input type="hidden" name="ie_gallery_items[__IDX__][height]" value="750" data-ie-g-height />
            <div>
                <label>Alt Text (Localized)</label>
                <input type="text" name="ie_gallery_items[__IDX__][alt]" value="" placeholder="Describe what is in this photo" data-ie-g-alt />
            </div>
            <div class="ie-gallery-actions">
                <div>
                    <button type="button" class="button button-small" data-ie-g-move="left" title="Move earlier">&larr;</button>
                    <button type="button" class="button button-small" data-ie-g-move="right" title="Move later">&rarr;</button>
                </div>
                <button type="button" class="button button-small button-link-delete" data-ie-g-remove>Remove</button>
            </div>
        </div>
    </template>

    <script>
    (function() {
        var list = document.getElementById('ie-gallery-list');
        var addBtn = document.getElementById('ie-add-gallery-btn');
        var tpl = document.getElementById('ie-gallery-card-tpl');
        var emptyEl = document.getElementById('ie-gallery-empty');
        if (!list || !addBtn || !tpl || list.dataset.ieBound) return;
        list.dataset.ieBound = '1';

        function reindexGallery() {
            var cards = list.querySelectorAll('[data-ie-gallery-item]');
            cards.forEach(function(card, idx) {
                card.querySelectorAll('input').forEach(function(el) {
                    if (el.name) {
                        el.name = el.name.replace(/ie_gallery_items\[\d+\]/, 'ie_gallery_items[' + idx + ']');
                    }
                });
            });
            if (emptyEl) emptyEl.style.display = cards.length === 0 ? '' : 'none';
        }

        function appendPhoto(att) {
            var idx = list.querySelectorAll('[data-ie-gallery-item]').length;
            var html = tpl.innerHTML.replace(/__IDX__/g, String(idx));
            var wrapper = document.createElement('div');
            wrapper.innerHTML = html.trim();
            var card = wrapper.firstElementChild;
            var url = (att.url || '').replace(/^http:\/\//i, 'https://');
            var alt = att.alt || att.title || '';
            var width = att.width || 1200;
            var height = att.height || 750;
            card.querySelector('img').src = url;
            card.querySelector('img').alt = alt;
            card.querySelector('[data-ie-g-url]').value = url;
            card.querySelector('[data-ie-g-width]').value = String(width);
            card.querySelector('[data-ie-g-height]').value = String(height);
            card.querySelector('[data-ie-g-alt]').value = alt;
            list.appendChild(card);
            reindexGallery();
        }

        addBtn.addEventListener('click', function() {
            if (!window.wp || !window.wp.media) {
                window.alert('WordPress Media Library is not available on this screen.');
                return;
            }
            var frame = window.wp.media({
                title: 'Select Tour Gallery Photos',
                button: { text: 'Add to Gallery' },
                library: { type: 'image' },
                multiple: true
            });
            frame.on('select', function() {
                var selection = frame.state().get('selection');
                selection.each(function(model) {
                    appendPhoto(model.toJSON());
                });
            });
            frame.open();
        });

        list.addEventListener('click', function(e) {
            var removeBtn = e.target.closest('[data-ie-g-remove]');
            if (removeBtn) {
                var card = removeBtn.closest('[data-ie-gallery-item]');
                if (card) {
                    card.remove();
                    reindexGallery();
                }
                return;
            }
            var moveBtn = e.target.closest('[data-ie-g-move]');
            if (moveBtn) {
                var card = moveBtn.closest('[data-ie-gallery-item]');
                if (!card) return;
                if (moveBtn.dataset.ieGMove === 'left' && card.previousElementSibling) {
                    list.insertBefore(card, card.previousElementSibling);
                    reindexGallery();
                } else if (moveBtn.dataset.ieGMove === 'right' && card.nextElementSibling) {
                    list.insertBefore(card.nextElementSibling, card);
                    reindexGallery();
                }
            }
        });

        reindexGallery();
    })();
    </script>
    <?php
}

add_action('save_post_tour_package', function ($post_id, $post) {
    if (wp_is_post_revision($post_id) || wp_is_post_autosave($post_id)) {
        return;
    }
    if (!current_user_can('edit_post', $post_id)) {
        return;
    }

    $saved_any = false;

    if (
        isset($_POST['ie_itinerary_nonce'])
        && wp_verify_nonce(sanitize_text_field((string) wp_unslash($_POST['ie_itinerary_nonce'])), 'ie_save_itinerary_' . $post_id)
    ) {
        $raw_days = isset($_POST['ie_itinerary_days']) && is_array($_POST['ie_itinerary_days'])
            ? wp_unslash($_POST['ie_itinerary_days'])
            : [];
        $clean_days = [];
        $day_num = 1;
        foreach ($raw_days as $row) {
            if (!is_array($row)) {
                continue;
            }
            $title = sanitize_text_field((string) ($row['title'] ?? ''));
            $summary = sanitize_textarea_field((string) ($row['summary'] ?? ''));
            $meals = sanitize_text_field((string) ($row['meals'] ?? ''));
            $accommodation = sanitize_text_field((string) ($row['accommodation'] ?? ''));
            if ($title === '' && $summary === '' && $meals === '' && $accommodation === '') {
                continue;
            }
            $clean_days[] = [
                'dayNumber' => $day_num++,
                'title' => $title,
                'summary' => $summary,
                'meals' => $meals !== '' ? $meals : '-',
                'accommodation' => $accommodation !== '' ? $accommodation : null,
            ];
        }
        ie_save_json_meta($post_id, 'ie_itinerary_json', $clean_days);
        $saved_any = true;
    }

    if (
        isset($_POST['ie_gallery_nonce'])
        && wp_verify_nonce(sanitize_text_field((string) wp_unslash($_POST['ie_gallery_nonce'])), 'ie_save_gallery_' . $post_id)
    ) {
        $raw_items = isset($_POST['ie_gallery_items']) && is_array($_POST['ie_gallery_items'])
            ? wp_unslash($_POST['ie_gallery_items'])
            : [];
        $clean_gallery = [];
        foreach ($raw_items as $item) {
            if (!is_array($item)) {
                continue;
            }
            $url = esc_url_raw(trim((string) ($item['url'] ?? '')));
            if ($url === '') {
                continue;
            }
            $clean_gallery[] = [
                'url' => set_url_scheme($url, 'https'),
                'alt' => sanitize_text_field((string) ($item['alt'] ?? '')),
                'width' => max(1, (int) ($item['width'] ?? 1200)),
                'height' => max(1, (int) ($item['height'] ?? 750)),
            ];
        }
        ie_save_json_meta($post_id, 'ie_gallery_json', $clean_gallery);
        $saved_any = true;
    }

    if ($saved_any && $post instanceof WP_Post && $post->post_status === 'publish') {
        ie_queue_post_revalidation($post);
    }
}, 20, 2);

/**
 * 4c. Operator-friendly WP Admin List Table Columns (Language, Slug, Itinerary Days).
 */
foreach (['destination', 'tour_package', 'post', 'promotion'] as $ie_pt) {
    add_filter("manage_{$ie_pt}_posts_columns", function ($columns) use ($ie_pt) {
        $new = [];
        foreach ($columns as $key => $label) {
            $new[$key] = $label;
            if ($key === 'title') {
                $new['ie_lang'] = 'Language';
                $new['ie_slug_col'] = 'Storefront Slug';
                if ($ie_pt === 'tour_package') {
                    $new['ie_dest_col'] = 'Destination';
                    $new['ie_itinerary_col'] = 'Itinerary';
                } elseif ($ie_pt === 'promotion') {
                    $new['ie_promo_target'] = 'Link & Tone';
                }
            }
        }
        return $new;
    });

    add_action("manage_{$ie_pt}_posts_custom_column", function ($column, $post_id) {
        if ($column === 'ie_lang') {
            $loc = strtoupper(ie_get_post_locale($post_id));
            $bg = $loc === 'ID' ? '#047857' : '#1e3a8a';
            echo '<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;color:#fff;background:' . esc_attr($bg) . ';">' . esc_html($loc) . '</span>';
        } elseif ($column === 'ie_slug_col') {
            $slug = ie_canonical_slug($post_id, '');
            echo '<code>' . esc_html($slug) . '</code>';
        } elseif ($column === 'ie_dest_col') {
            $dname = trim((string) get_post_meta($post_id, 'ie_destination_name', true));
            $dslug = trim((string) get_post_meta($post_id, 'ie_destination_slug', true));
            echo esc_html($dname !== '' ? $dname : $dslug);
        } elseif ($column === 'ie_itinerary_col') {
            $days = ie_read_itinerary($post_id);
            $count = count($days);
            $expected = max(1, (int) get_post_meta($post_id, 'ie_duration_days', true));
            if ($count === 0) {
                echo '<span style="color:#b32d2e;font-weight:600;">0 days (missing)</span>';
            } elseif ($count !== $expected) {
                echo '<span style="color:#996800;font-weight:600;">' . (int) $count . ' / ' . (int) $expected . ' days</span>';
            } else {
                echo '<span style="color:#007017;font-weight:600;">' . (int) $count . ' days</span>';
            }
        } elseif ($column === 'ie_promo_target') {
            $href = trim((string) get_post_meta($post_id, 'ie_href', true));
            $tone = trim((string) get_post_meta($post_id, 'ie_tone', true));
            echo '<code>' . esc_html($href !== '' ? $href : '/packages') . '</code> (' . esc_html($tone !== '' ? $tone : 'brand') . ')';
        }
    }, 10, 2);
}

/**
 * Helper functions for GraphQL resolvers.
 */
function ie_lines_to_array($value) {
    if (is_array($value)) {
        return array_values(array_filter(array_map('trim', $value), function ($s) { return $s !== ''; }));
    }
    if (!is_string($value) || trim($value) === '') {
        return [];
    }
    $lines = preg_split('/\r\n|\r|\n/', $value);
    return array_values(array_filter(array_map('trim', $lines), function ($s) { return $s !== ''; }));
}

function ie_resolve_image($post_id, $acf_key, $url_key, $fallback_file = 'dest-east-java.svg') {
    $alt_fallback = (string) get_the_title($post_id);
    $localized_alt = trim((string) get_post_meta($post_id, $url_key . '_alt', true));

    if (has_post_thumbnail($post_id)) {
        $thumb_id = get_post_thumbnail_id($post_id);
        $src = wp_get_attachment_image_src($thumb_id, 'full');
        if (is_array($src) && !empty($src[0])) {
            $att_alt = trim((string) get_post_meta($thumb_id, '_wp_attachment_image_alt', true));
            $alt = $localized_alt !== '' ? $localized_alt : ($att_alt !== '' ? $att_alt : $alt_fallback);
            return [
                'url' => set_url_scheme((string) $src[0], 'https'),
                'alt' => $alt,
                'width' => max(1, (int) $src[1]),
                'height' => max(1, (int) $src[2]),
            ];
        }
    }

    $acf_val = get_post_meta($post_id, $acf_key, true);
    if (is_numeric($acf_val) && (int) $acf_val > 0) {
        $src = wp_get_attachment_image_src((int) $acf_val, 'full');
        if (is_array($src) && !empty($src[0])) {
            $att_alt = trim((string) get_post_meta((int) $acf_val, '_wp_attachment_image_alt', true));
            $alt = $localized_alt !== '' ? $localized_alt : ($att_alt !== '' ? $att_alt : $alt_fallback);
            return [
                'url' => set_url_scheme((string) $src[0], 'https'),
                'alt' => $alt,
                'width' => max(1, (int) $src[1]),
                'height' => max(1, (int) $src[2]),
            ];
        }
    }

    $meta_url = get_post_meta($post_id, $url_key, true);
    if (is_string($meta_url) && trim($meta_url) !== '') {
        return [
            'url' => set_url_scheme(trim($meta_url), 'https'),
            'alt' => $localized_alt !== '' ? $localized_alt : $alt_fallback,
            'width' => 1200,
            'height' => 750,
        ];
    }

    return [
        'url' => set_url_scheme(plugins_url('assets/seed/' . $fallback_file, __FILE__), 'https'),
        'alt' => $localized_alt !== '' ? $localized_alt : $alt_fallback,
        'width' => 1200,
        'height' => 750,
    ];
}

function ie_canonical_slug($post_id, $fallback_slug = '') {
    $custom = get_post_meta($post_id, 'ie_slug', true);
    if (is_string($custom) && trim($custom) !== '') {
        return trim($custom);
    }
    if ($fallback_slug !== '') {
        return $fallback_slug;
    }
    $post = get_post($post_id);
    return $post ? $post->post_name : '';
}

/**
 * 5. Register WPGraphQL types, fields, and where(language) filter.
 */
add_action('graphql_register_types', function () {
    register_graphql_object_type('IeCmsImage', [
        'description' => 'Normalized image asset for the Indonesia Epic storefront.',
        'fields' => [
            'url' => ['type' => ['non_null' => 'String']],
            'alt' => ['type' => ['non_null' => 'String']],
            'width' => ['type' => ['non_null' => 'Int']],
            'height' => ['type' => ['non_null' => 'Int']],
        ],
    ]);

    register_graphql_object_type('IeItineraryDay', [
        'description' => 'Single itinerary day within a tour package.',
        'fields' => [
            'dayNumber' => ['type' => ['non_null' => 'Int']],
            'title' => ['type' => ['non_null' => 'String']],
            'summary' => ['type' => ['non_null' => 'String']],
            'meals' => ['type' => ['non_null' => 'String']],
            'accommodation' => ['type' => 'String'],
        ],
    ]);

    foreach ([
        'RootQueryToDestinationConnectionWhereArgs',
        'RootQueryToTourPackageConnectionWhereArgs',
        'RootQueryToPostConnectionWhereArgs',
        'RootQueryToPromotionConnectionWhereArgs',
    ] as $where_type) {
        register_graphql_field($where_type, 'language', [
            'type' => 'String',
            'description' => 'Filter editorial content by storefront locale (en or id).',
        ]);
    }

    register_graphql_fields('Destination', [
        'region' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $val = get_post_meta($source->databaseId, 'ie_region', true);
                return $val !== '' ? (string) $val : 'Indonesia';
            },
        ],
        'tagline' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                return (string) get_post_meta($source->databaseId, 'ie_tagline', true);
            },
        ],
        'description' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $val = get_post_meta($source->databaseId, 'ie_description', true);
                if ($val !== '') return (string) $val;
                return wp_strip_all_tags((string) get_post_field('post_content', $source->databaseId));
            },
        ],
        'highlights' => [
            'type' => ['non_null' => ['list_of' => ['non_null' => 'String']]],
            'resolve' => function ($source) {
                return ie_lines_to_array(get_post_meta($source->databaseId, 'ie_highlights', true));
            },
        ],
        'heroImage' => [
            'type' => ['non_null' => 'IeCmsImage'],
            'resolve' => function ($source) {
                return ie_resolve_image($source->databaseId, 'ie_hero_image', 'ie_hero_image_url', 'dest-east-java.svg');
            },
        ],
    ]);

    register_graphql_fields('TourPackage', [
        'destinationSlug' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                return (string) get_post_meta($source->databaseId, 'ie_destination_slug', true);
            },
        ],
        'destinationName' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                return (string) get_post_meta($source->databaseId, 'ie_destination_name', true);
            },
        ],
        'durationDays' => [
            'type' => ['non_null' => 'Int'],
            'resolve' => function ($source) {
                $val = (int) get_post_meta($source->databaseId, 'ie_duration_days', true);
                return $val > 0 ? $val : 1;
            },
        ],
        'durationNights' => [
            'type' => ['non_null' => 'Int'],
            'resolve' => function ($source) {
                $val = (int) get_post_meta($source->databaseId, 'ie_duration_nights', true);
                return $val >= 0 ? $val : 0;
            },
        ],
        'summary' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                return (string) get_post_meta($source->databaseId, 'ie_summary', true);
            },
        ],
        'description' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $val = get_post_meta($source->databaseId, 'ie_description', true);
                if ($val !== '') return (string) $val;
                return wp_strip_all_tags((string) get_post_field('post_content', $source->databaseId));
            },
        ],
        'meetingPoint' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                return (string) get_post_meta($source->databaseId, 'ie_meeting_point', true);
            },
        ],
        'inclusions' => [
            'type' => ['non_null' => ['list_of' => ['non_null' => 'String']]],
            'resolve' => function ($source) {
                return ie_lines_to_array(get_post_meta($source->databaseId, 'ie_inclusions', true));
            },
        ],
        'exclusions' => [
            'type' => ['non_null' => ['list_of' => ['non_null' => 'String']]],
            'resolve' => function ($source) {
                return ie_lines_to_array(get_post_meta($source->databaseId, 'ie_exclusions', true));
            },
        ],
        'itinerary' => [
            'type' => ['non_null' => ['list_of' => ['non_null' => 'IeItineraryDay']]],
            'resolve' => function ($source) {
                return ie_read_itinerary($source->databaseId);
            },
        ],
        'heroImage' => [
            'type' => ['non_null' => 'IeCmsImage'],
            'resolve' => function ($source) {
                return ie_resolve_image($source->databaseId, 'ie_hero_image', 'ie_hero_image_url', 'pkg-bromo.svg');
            },
        ],
        'gallery' => [
            'type' => ['non_null' => ['list_of' => ['non_null' => 'IeCmsImage']]],
            'resolve' => function ($source) {
                return ie_read_gallery($source->databaseId);
            },
        ],
    ]);

    register_graphql_fields('Post', [
        'category' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $override = get_post_meta($source->databaseId, 'ie_category_label', true);
                if (is_string($override) && trim($override) !== '') return trim($override);
                $cats = get_the_category($source->databaseId);
                if (!empty($cats) && isset($cats[0]->name)) return (string) $cats[0]->name;
                return 'Journal';
            },
        ],
        'authorName' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $override = get_post_meta($source->databaseId, 'ie_author_name', true);
                if (is_string($override) && trim($override) !== '') return trim($override);
                $author_id = (int) get_post_field('post_author', $source->databaseId);
                $display = get_the_author_meta('display_name', $author_id);
                return $display ? (string) $display : 'Editorial Team';
            },
        ],
        'readingMinutes' => [
            'type' => ['non_null' => 'Int'],
            'resolve' => function ($source) {
                $val = (int) get_post_meta($source->databaseId, 'ie_reading_minutes', true);
                if ($val > 0) return $val;
                $words = str_word_count(wp_strip_all_tags((string) get_post_field('post_content', $source->databaseId)));
                return max(1, (int) ceil($words / 200));
            },
        ],
        'coverImage' => [
            'type' => ['non_null' => 'IeCmsImage'],
            'resolve' => function ($source) {
                return ie_resolve_image($source->databaseId, 'ie_cover_image', 'ie_cover_image_url', 'post-seasonal.svg');
            },
        ],
    ]);

    register_graphql_fields('Promotion', [
        'eyebrow' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $val = trim((string) get_post_meta($source->databaseId, 'ie_eyebrow', true));
                return $val !== '' ? $val : 'Offer';
            },
        ],
        'highlightLabel' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                return (string) get_post_meta($source->databaseId, 'ie_highlight_label', true);
            },
        ],
        'summary' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                return (string) get_post_meta($source->databaseId, 'ie_summary', true);
            },
        ],
        'validUntilLabel' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                return (string) get_post_meta($source->databaseId, 'ie_valid_until_label', true);
            },
        ],
        'ctaLabel' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $val = trim((string) get_post_meta($source->databaseId, 'ie_cta_label', true));
                return $val !== '' ? $val : 'Explore';
            },
        ],
        'href' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $val = trim((string) get_post_meta($source->databaseId, 'ie_href', true));
                return ($val !== '' && strpos($val, '/') === 0 && strpos($val, '//') !== 0) ? $val : '/packages';
            },
        ],
        'tone' => [
            'type' => ['non_null' => 'String'],
            'resolve' => function ($source) {
                $val = strtolower(trim((string) get_post_meta($source->databaseId, 'ie_tone', true)));
                return in_array($val, ['brand', 'mint', 'warm'], true) ? $val : 'brand';
            },
        ],
        'startsAt' => [
            'type' => 'String',
            'resolve' => function ($source) {
                $val = trim((string) get_post_meta($source->databaseId, 'ie_starts_at', true));
                return $val !== '' ? $val : null;
            },
        ],
        'endsAt' => [
            'type' => 'String',
            'resolve' => function ($source) {
                $val = trim((string) get_post_meta($source->databaseId, 'ie_ends_at', true));
                return $val !== '' ? $val : null;
            },
        ],
    ]);
});

add_filter('graphql_post_object_connection_query_args', function ($query_args, $source, $args) {
    if (!isset($args['where']['language']) || empty($args['where']['language'])) {
        return $query_args;
    }
    $lang = strtolower(sanitize_text_field((string) $args['where']['language']));
    if (!in_array($lang, ['en', 'id'], true)) {
        return $query_args;
    }

    if (!isset($query_args['meta_query']) || !is_array($query_args['meta_query'])) {
        $query_args['meta_query'] = [];
    }
    if ($lang === 'en') {
        $query_args['meta_query'][] = [
            'relation' => 'OR',
            ['key' => 'ie_locale', 'value' => 'en', 'compare' => '='],
            ['key' => 'ie_locale', 'compare' => 'NOT EXISTS'],
        ];
    } else {
        $query_args['meta_query'][] = [
            'key' => 'ie_locale',
            'value' => $lang,
            'compare' => '=',
        ];
    }
    $query_args['posts_per_page'] = isset($query_args['posts_per_page']) ? max((int) $query_args['posts_per_page'], 50) : 50;
    return $query_args;
}, 10, 3);

add_filter('graphql_resolve_field', function ($result, $source, $args, $context, $info, $type_name, $field_key) {
    if ($field_key === 'slug' && in_array($type_name, ['Destination', 'TourPackage', 'Post', 'Promotion'], true) && isset($source->databaseId)) {
        return ie_canonical_slug($source->databaseId, is_string($result) ? $result : '');
    }
    if ($field_key === 'excerpt' && $type_name === 'Post' && is_string($result)) {
        return trim(html_entity_decode(wp_strip_all_tags($result), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    }
    return $result;
}, 10, 7);

/**
 * 6. HMAC-signed Next.js ISR Revalidation Webhook (deduplicated per request on shutdown).
 */
function ie_send_revalidate_webhook($content_type, $slug = null, $wp_id = null) {
    $url = trim((string) get_option('ie_webhook_url', IE_DEFAULT_WEBHOOK_URL));
    $secret = (string) get_option('ie_revalidate_secret', IE_DEFAULT_REVALIDATE_SECRET);
    if ($url === '' || $secret === '') {
        return ['ok' => false, 'error' => 'Webhook URL or secret not configured'];
    }

    $payload = ['contentType' => $content_type];
    if ($slug !== null && $slug !== '') {
        $clean_slug = preg_replace('/[^a-zA-Z0-9-]/', '', (string) $slug);
        if ($clean_slug !== '') $payload['slug'] = $clean_slug;
    }
    if ($wp_id !== null && $wp_id !== '') {
        $payload['wpId'] = (string) $wp_id;
    }

    $raw_body = wp_json_encode($payload);
    $ts = (string) time();
    $sig = 'sha256=' . hash_hmac('sha256', $ts . '.' . $raw_body, $secret);

    $response = wp_remote_post($url, [
        'timeout' => 8,
        'headers' => [
            'Content-Type' => 'application/json',
            'X-WP-Webhook-Timestamp' => $ts,
            'X-WP-Webhook-Signature' => $sig,
        ],
        'body' => $raw_body,
    ]);

    if (is_wp_error($response)) {
        return ['ok' => false, 'error' => $response->get_error_message()];
    }
    $code = (int) wp_remote_retrieve_response_code($response);
    $body = wp_remote_retrieve_body($response);
    return ['ok' => ($code >= 200 && $code < 300), 'status' => $code, 'body' => $body];
}

function ie_map_post_type_to_content_type($post_type) {
    if ($post_type === 'tour_package') return 'package';
    if ($post_type === 'destination') return 'destination';
    if ($post_type === 'promotion') return 'promotion';
    if ($post_type === 'post') return 'post';
    return null;
}

function ie_queue_post_revalidation($post) {
    if (get_option('ie_suppress_webhook', '0') === '1') {
        return;
    }
    $post = get_post($post);
    if (!$post instanceof WP_Post) {
        return;
    }
    $content_type = ie_map_post_type_to_content_type($post->post_type);
    if (!$content_type) {
        return;
    }
    $slug = ie_canonical_slug($post->ID, $post->post_name);
    if (!isset($GLOBALS['ie_revalidate_queue']) || !is_array($GLOBALS['ie_revalidate_queue'])) {
        $GLOBALS['ie_revalidate_queue'] = [];
    }
    $key = $content_type . ':' . $slug . ':' . $post->ID;
    $GLOBALS['ie_revalidate_queue'][$key] = [
        'content_type' => $content_type,
        'slug' => $slug,
        'wp_id' => $post->ID,
    ];
}

add_action('shutdown', function () {
    if (empty($GLOBALS['ie_revalidate_queue']) || !is_array($GLOBALS['ie_revalidate_queue'])) {
        return;
    }
    if (get_option('ie_suppress_webhook', '0') === '1') {
        return;
    }
    $queue = $GLOBALS['ie_revalidate_queue'];
    $GLOBALS['ie_revalidate_queue'] = [];
    foreach ($queue as $item) {
        ie_send_revalidate_webhook($item['content_type'], $item['slug'], $item['wp_id']);
    }
});

add_action('transition_post_status', function ($new_status, $old_status, $post) {
    if (!$post || wp_is_post_revision($post->ID) || wp_is_post_autosave($post->ID)) {
        return;
    }
    if (!in_array($new_status, ['publish', 'draft', 'trash', 'private'], true) && $old_status !== 'publish') {
        return;
    }
    if ($new_status !== 'publish' && $old_status !== 'publish') {
        return;
    }
    if (get_option('ie_suppress_webhook', '0') === '1') {
        return;
    }
    ie_queue_post_revalidation($post);

    // Optional automatic draft translation when publishing a post without a paired translation.
    if (
        $new_status === 'publish'
        && get_option('ie_auto_translate_on_publish', '0') === '1'
        && trim((string) get_option('ie_gemini_api_key', '')) !== ''
        && empty($GLOBALS['ie_auto_translating'])
    ) {
        $src_locale = ie_get_post_locale($post->ID);
        $target_locale = $src_locale === 'id' ? 'en' : 'id';
        if (!ie_find_paired_translation($post->ID, $target_locale)) {
            $GLOBALS['ie_auto_translating'] = true;
            try {
                ie_translate_post_with_gemini($post->ID, $target_locale, false);
            } finally {
                $GLOBALS['ie_auto_translating'] = false;
            }
        }
    }
}, 20, 3);

add_action('before_delete_post', function ($post_id) {
    $post = get_post($post_id);
    if (!$post || get_option('ie_suppress_webhook', '0') === '1') return;
    $content_type = ie_map_post_type_to_content_type($post->post_type);
    if (!$content_type) return;
    $slug = ie_canonical_slug($post->ID, $post->post_name);
    ie_send_revalidate_webhook($content_type, $slug, $post->ID);
});

/**
 * 7. Media Library Importer for Seed Placeholder JPGs.
 */
function ie_placeholder_labels() {
    return [
        'dest-east-java.jpg' => 'East Java Highlands Volcanoes',
        'dest-komodo.jpg' => 'Komodo National Park & Flores',
        'dest-bali.jpg' => 'Bali & Nusa Penida Coast',
        'dest-raja-ampat.jpg' => 'Raja Ampat Karst Lagoons',
        'pkg-bromo.jpg' => 'Mount Bromo Sunrise Caldera',
        'pkg-ijen.jpg' => 'Kawah Ijen Turquoise Crater Lake',
        'pkg-komodo.jpg' => 'Komodo Phinisi Liveaboard',
        'pkg-bali.jpg' => 'Ubud & Nusa Penida Coastal Escape',
        'pkg-raja.jpg' => 'Raja Ampat Piaynemo Lagoon',
        'post-packing.jpg' => 'Volcanic Sunrise Trek Packing Guide',
        'post-seasonal.jpg' => 'Komodo & East Java Dry Season Guide',
    ];
}

function ie_get_or_create_placeholder_attachment($filename, $alt_text = '') {
    $jpg_filename = strtolower(basename(preg_replace('/\.svg$/i', '.jpg', (string) $filename)));
    $existing = get_posts([
        'post_type' => 'attachment',
        'post_status' => 'inherit',
        'meta_key' => '_ie_placeholder_key',
        'meta_value' => $jpg_filename,
        'posts_per_page' => 1,
        'fields' => 'ids',
    ]);
    if (!empty($existing)) {
        $att_id = (int) $existing[0];
        $file = get_attached_file($att_id);
        if ($file && file_exists($file)) {
            return $att_id;
        }
    }

    $source_path = __DIR__ . '/assets/placeholders/' . $jpg_filename;
    if (!file_exists($source_path)) {
        return 0;
    }
    if (!function_exists('wp_generate_attachment_metadata')) {
        require_once ABSPATH . 'wp-admin/includes/image.php';
    }
    if (!function_exists('wp_handle_sideload')) {
        require_once ABSPATH . 'wp-admin/includes/file.php';
    }
    if (!function_exists('media_handle_sideload')) {
        require_once ABSPATH . 'wp-admin/includes/media.php';
    }

    $bytes = file_get_contents($source_path);
    if ($bytes === false) {
        return 0;
    }

    $upload = wp_upload_bits($jpg_filename, null, $bytes);
    if (!empty($upload['error']) || empty($upload['file'])) {
        return 0;
    }

    $labels = ie_placeholder_labels();
    $title = $labels[$jpg_filename] ?? pathinfo($jpg_filename, PATHINFO_FILENAME);
    $att_id = wp_insert_attachment([
        'guid' => $upload['url'],
        'post_mime_type' => 'image/jpeg',
        'post_title' => $title,
        'post_content' => '',
        'post_status' => 'inherit',
    ], $upload['file']);

    if (is_wp_error($att_id) || !$att_id) {
        return 0;
    }

    $meta = wp_generate_attachment_metadata($att_id, $upload['file']);
    if (is_array($meta)) {
        wp_update_attachment_metadata($att_id, $meta);
    }
    update_post_meta($att_id, '_ie_placeholder_key', $jpg_filename);
    update_post_meta($att_id, '_wp_attachment_image_alt', $alt_text !== '' ? $alt_text : $title);

    return (int) $att_id;
}

function ie_import_placeholder_media() {
    $prev_suppress = get_option('ie_suppress_webhook', '0');
    update_option('ie_suppress_webhook', '1', false);

    $summary = ['attachments' => 0, 'posts_updated' => 0, 'galleries_updated' => 0];
    $labels = ie_placeholder_labels();

    try {
        foreach ($labels as $jpg => $label) {
            $att_id = ie_get_or_create_placeholder_attachment($jpg, $label);
            if ($att_id > 0) {
                $summary['attachments']++;
            }
        }

        $targets = [
            'destination' => ['acf' => 'ie_hero_image', 'acf_key' => 'field_ie_dest_hero_image', 'url' => 'ie_hero_image_url', 'url_key' => 'field_ie_dest_hero_url'],
            'tour_package' => ['acf' => 'ie_hero_image', 'acf_key' => 'field_ie_pkg_hero_image', 'url' => 'ie_hero_image_url', 'url_key' => 'field_ie_pkg_hero_url'],
            'post' => ['acf' => 'ie_cover_image', 'acf_key' => 'field_ie_post_cover_image', 'url' => 'ie_cover_image_url', 'url_key' => 'field_ie_post_cover_url'],
        ];

        foreach ($targets as $post_type => $keys) {
            $posts = get_posts([
                'post_type' => $post_type,
                'post_status' => ['publish', 'draft', 'pending', 'private'],
                'posts_per_page' => 200,
            ]);
            foreach ($posts as $p) {
                $fallback_url = (string) get_post_meta($p->ID, $keys['url'], true);
                if (!has_post_thumbnail($p->ID) && preg_match('/\/assets\/seed\/([a-z0-9-]+)\.svg/i', $fallback_url, $m)) {
                    $jpg = strtolower($m[1]) . '.jpg';
                    $alt = (string) get_post_meta($p->ID, $keys['url'] . '_alt', true);
                    $att_id = ie_get_or_create_placeholder_attachment($jpg, $alt);
                    if ($att_id > 0) {
                        set_post_thumbnail($p->ID, $att_id);
                        ie_set_acf_meta($p->ID, $keys['acf'], $keys['acf_key'], $att_id);
                        $att_url = wp_get_attachment_url($att_id);
                        if ($att_url) {
                            ie_set_acf_meta($p->ID, $keys['url'], $keys['url_key'], set_url_scheme($att_url, 'https'));
                        }
                        $summary['posts_updated']++;
                    }
                }

                if ($post_type === 'tour_package') {
                    $decoded = ie_read_gallery($p->ID);
                    if (!empty($decoded)) {
                        $changed = false;
                        foreach ($decoded as &$item) {
                            if (!empty($item['url']) && preg_match('/\/assets\/seed\/([a-z0-9-]+)\.svg/i', (string) $item['url'], $gm)) {
                                $jpg = strtolower($gm[1]) . '.jpg';
                                $att_id = ie_get_or_create_placeholder_attachment($jpg, (string) ($item['alt'] ?? ''));
                                if ($att_id > 0) {
                                    $src = wp_get_attachment_image_src($att_id, 'full');
                                    if (is_array($src) && !empty($src[0])) {
                                        $item['url'] = set_url_scheme((string) $src[0], 'https');
                                        $item['width'] = max(1, (int) $src[1]);
                                        $item['height'] = max(1, (int) $src[2]);
                                        $changed = true;
                                    }
                                }
                            }
                        }
                        unset($item);
                        if ($changed) {
                            ie_save_json_meta($p->ID, 'ie_gallery_json', $decoded);
                            $summary['galleries_updated']++;
                        }
                    }
                }
            }
        }
    } finally {
        update_option('ie_suppress_webhook', $prev_suppress, false);
    }

    return $summary;
}

/**
 * 8. Gemini AI Auto-Translation (EN <-> ID) for Destinations, Packages, Posts & Promotions.
 */
function ie_get_post_locale($post_id) {
    $val = strtolower(trim((string) get_post_meta($post_id, 'ie_locale', true)));
    return in_array($val, ['en', 'id'], true) ? $val : 'en';
}

function ie_ensure_canonical_slug($post) {
    $post = get_post($post);
    if (!$post instanceof WP_Post) {
        return '';
    }
    $slug = trim((string) get_post_meta($post->ID, 'ie_slug', true));
    if ($slug !== '') {
        return $slug;
    }
    $derived = preg_replace('/-(en|id)$/i', '', (string) $post->post_name);
    if ($derived === '' || $derived === null) {
        $derived = sanitize_title($post->post_title);
    }
    $derived = sanitize_title($derived);
    if ($derived !== '') {
        update_post_meta($post->ID, 'ie_slug', $derived);
    }
    return $derived;
}

function ie_find_paired_translation($source_post_id, $target_locale) {
    $source = get_post($source_post_id);
    if (!$source instanceof WP_Post) {
        return null;
    }
    $slug = ie_canonical_slug($source->ID, preg_replace('/-(en|id)$/i', '', (string) $source->post_name));
    if ($slug === '') {
        return null;
    }

    $query_args = [
        'post_type' => $source->post_type,
        'post_status' => ['publish', 'draft', 'pending', 'private'],
        'posts_per_page' => 1,
        'post__not_in' => [$source->ID],
        'meta_query' => [
            'relation' => 'AND',
            ['key' => 'ie_slug', 'value' => $slug, 'compare' => '='],
            $target_locale === 'en'
                ? [
                    'relation' => 'OR',
                    ['key' => 'ie_locale', 'value' => 'en', 'compare' => '='],
                    ['key' => 'ie_locale', 'compare' => 'NOT EXISTS'],
                ]
                : ['key' => 'ie_locale', 'value' => $target_locale, 'compare' => '='],
        ],
    ];
    $matches = get_posts($query_args);
    if (!empty($matches)) {
        return $matches[0];
    }

    $expected_name = sanitize_title($slug . '-' . $target_locale);
    $by_path = get_page_by_path($expected_name, OBJECT, $source->post_type);
    if ($by_path && (int) $by_path->ID !== (int) $source->ID && $by_path->post_status !== 'trash') {
        return $by_path;
    }
    return null;
}

function ie_call_gemini_translate_json($payload, $source_locale, $target_locale) {
    $api_key = trim((string) get_option('ie_gemini_api_key', ''));
    if ($api_key === '') {
        return ['ok' => false, 'error' => 'Gemini API key is not configured. Go to Settings -> Indonesia Epic Sync to add your key.'];
    }

    $model = trim((string) get_option('ie_gemini_model', IE_DEFAULT_GEMINI_MODEL));
    if ($model === '') {
        $model = IE_DEFAULT_GEMINI_MODEL;
    }

    $lang_names = ['en' => 'English', 'id' => 'Indonesian (Bahasa Indonesia)'];
    $src_name = $lang_names[$source_locale] ?? $source_locale;
    $tgt_name = $lang_names[$target_locale] ?? $target_locale;

    $instruction = "You are a senior bilingual travel copywriter for Indonesia Epic, a boutique Indonesian travel operator.\n"
        . "Translate the string values in the provided JSON object from {$src_name} into natural, evocative, accurate {$tgt_name}.\n"
        . "Rules:\n"
        . "1. Return ONLY a valid JSON object with the EXACT same keys and array structure as the input.\n"
        . "2. Preserve all HTML tags and attributes unchanged (e.g. <p>, <h2>, <ul>, <li>, <strong>, <a>); translate only the human-readable text inside them.\n"
        . "3. Preserve proper place names, airport codes (e.g. SUB, DPS, LBJ, SOQ), timezones (WIB, WITA, WIT), hotel/resort names, and numbers.\n"
        . "4. Do NOT alter numeric fields such as dayNumber, and keep null values as null and empty strings as empty strings.\n"
        . "5. Use warm, polished travel editorial tone appropriate for {$tgt_name}.";

    $endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';

    $response = wp_remote_post($endpoint, [
        'timeout' => 45,
        'headers' => [
            'Content-Type' => 'application/json',
            'x-goog-api-key' => $api_key,
        ],
        'body' => wp_json_encode([
            'systemInstruction' => [
                'parts' => [['text' => $instruction]],
            ],
            'contents' => [
                [
                    'role' => 'user',
                    'parts' => [['text' => wp_json_encode($payload, JSON_UNESCAPED_UNICODE)]],
                ],
            ],
            'generationConfig' => [
                'temperature' => 0.2,
                'responseMimeType' => 'application/json',
            ],
        ]),
    ]);

    if (is_wp_error($response)) {
        return ['ok' => false, 'error' => 'Gemini request failed: ' . $response->get_error_message()];
    }

    $code = (int) wp_remote_retrieve_response_code($response);
    $raw_body = (string) wp_remote_retrieve_body($response);
    $decoded = json_decode($raw_body, true);

    if ($code < 200 || $code >= 300) {
        $err_msg = is_array($decoded) && !empty($decoded['error']['message'])
            ? (string) $decoded['error']['message']
            : ('HTTP ' . $code);
        return ['ok' => false, 'error' => 'Gemini API error: ' . $err_msg];
    }

    $text = '';
    if (is_array($decoded) && isset($decoded['candidates'][0]['content']['parts'][0]['text'])) {
        $text = trim((string) $decoded['candidates'][0]['content']['parts'][0]['text']);
    }
    if ($text === '') {
        return ['ok' => false, 'error' => 'Gemini returned an empty translation response.'];
    }

    $text = preg_replace('/^```(?:json)?\s*|\s*```$/i', '', $text);
    $translated = json_decode($text, true);
    if (!is_array($translated)) {
        return ['ok' => false, 'error' => 'Gemini returned invalid JSON for translation.'];
    }

    return ['ok' => true, 'data' => $translated];
}

function ie_translate_post_with_gemini($source_post_id, $target_locale = null, $overwrite_existing = true) {
    $source = get_post($source_post_id);
    if (!$source instanceof WP_Post) {
        return ['ok' => false, 'error' => 'Source post not found.'];
    }
    if (!in_array($source->post_type, ['destination', 'tour_package', 'post', 'promotion'], true)) {
        return ['ok' => false, 'error' => 'Unsupported post type for translation.'];
    }

    $src_locale = ie_get_post_locale($source->ID);
    if (!$target_locale || !in_array($target_locale, ['en', 'id'], true)) {
        $target_locale = $src_locale === 'id' ? 'en' : 'id';
    }
    if ($target_locale === $src_locale) {
        return ['ok' => false, 'error' => 'Source and target language cannot be the same.'];
    }

    $slug = ie_ensure_canonical_slug($source);
    if ($slug === '') {
        return ['ok' => false, 'error' => 'Please enter a title or Canonical Storefront Slug before translating.'];
    }

    $existing = ie_find_paired_translation($source->ID, $target_locale);
    if ($existing && !$overwrite_existing) {
        return [
            'ok' => true,
            'action' => 'skipped_existing',
            'post_id' => (int) $existing->ID,
            'status' => $existing->post_status,
            'edit_url' => get_edit_post_link($existing->ID, 'raw'),
        ];
    }

    $payload = ['title' => (string) $source->post_title];

    if ($source->post_type === 'destination') {
        $payload['region'] = (string) get_post_meta($source->ID, 'ie_region', true);
        $payload['tagline'] = (string) get_post_meta($source->ID, 'ie_tagline', true);
        $payload['description'] = (string) get_post_meta($source->ID, 'ie_description', true);
        $payload['highlights'] = ie_lines_to_array(get_post_meta($source->ID, 'ie_highlights', true));
        $payload['contentHtml'] = (string) $source->post_content;
        $payload['heroAlt'] = (string) get_post_meta($source->ID, 'ie_hero_image_url_alt', true);
    } elseif ($source->post_type === 'tour_package') {
        $payload['destinationName'] = (string) get_post_meta($source->ID, 'ie_destination_name', true);
        $payload['summary'] = (string) get_post_meta($source->ID, 'ie_summary', true);
        $payload['description'] = (string) get_post_meta($source->ID, 'ie_description', true);
        $payload['meetingPoint'] = (string) get_post_meta($source->ID, 'ie_meeting_point', true);
        $payload['inclusions'] = ie_lines_to_array(get_post_meta($source->ID, 'ie_inclusions', true));
        $payload['exclusions'] = ie_lines_to_array(get_post_meta($source->ID, 'ie_exclusions', true));
        $payload['contentHtml'] = (string) $source->post_content;
        $payload['heroAlt'] = (string) get_post_meta($source->ID, 'ie_hero_image_url_alt', true);
        $payload['itinerary'] = ie_read_itinerary($source->ID);

        $gallery = ie_read_gallery($source->ID);
        $gallery_alts = [];
        foreach ($gallery as $g) {
            $gallery_alts[] = (string) ($g['alt'] ?? '');
        }
        $payload['galleryAlts'] = $gallery_alts;
    } elseif ($source->post_type === 'post') {
        $payload['excerpt'] = (string) $source->post_excerpt;
        $payload['contentHtml'] = (string) $source->post_content;
        $payload['category'] = (string) get_post_meta($source->ID, 'ie_category_label', true);
        $payload['coverAlt'] = (string) get_post_meta($source->ID, 'ie_cover_image_url_alt', true);
    } elseif ($source->post_type === 'promotion') {
        $payload['eyebrow'] = (string) get_post_meta($source->ID, 'ie_eyebrow', true);
        $payload['highlightLabel'] = (string) get_post_meta($source->ID, 'ie_highlight_label', true);
        $payload['summary'] = (string) get_post_meta($source->ID, 'ie_summary', true);
        $payload['validUntilLabel'] = (string) get_post_meta($source->ID, 'ie_valid_until_label', true);
        $payload['ctaLabel'] = (string) get_post_meta($source->ID, 'ie_cta_label', true);
    }

    $res = ie_call_gemini_translate_json($payload, $src_locale, $target_locale);
    if (empty($res['ok'])) {
        return $res;
    }
    $tr = $res['data'];

    $default_status = get_option('ie_translate_status', 'draft');
    if (!in_array($default_status, ['draft', 'publish'], true)) {
        $default_status = 'draft';
    }
    $target_status = $existing ? $existing->post_status : $default_status;
    $target_post_name = sanitize_title($slug . '-' . $target_locale);

    $post_arr = [
        'post_type' => $source->post_type,
        'post_status' => $target_status,
        'post_name' => $target_post_name,
        'post_title' => (string) ($tr['title'] ?? $source->post_title),
    ];

    if ($source->post_type === 'destination') {
        $post_arr['post_content'] = (string) ($tr['contentHtml'] ?? $tr['description'] ?? $source->post_content);
        $post_arr['post_excerpt'] = (string) ($tr['tagline'] ?? $source->post_excerpt);
    } elseif ($source->post_type === 'tour_package') {
        $post_arr['post_content'] = (string) ($tr['contentHtml'] ?? $tr['description'] ?? $source->post_content);
        $post_arr['post_excerpt'] = (string) ($tr['summary'] ?? $source->post_excerpt);
    } elseif ($source->post_type === 'post') {
        $post_arr['post_content'] = (string) ($tr['contentHtml'] ?? $source->post_content);
        $post_arr['post_excerpt'] = (string) ($tr['excerpt'] ?? $source->post_excerpt);
        if (!$existing) {
            $post_arr['post_date'] = $source->post_date;
            $post_arr['post_date_gmt'] = $source->post_date_gmt;
        }
    }

    if ($existing) {
        $post_arr['ID'] = (int) $existing->ID;
        $target_id = wp_update_post(wp_slash($post_arr), true);
    } else {
        $target_id = wp_insert_post(wp_slash($post_arr), true);
    }

    if (is_wp_error($target_id) || !$target_id) {
        return ['ok' => false, 'error' => is_wp_error($target_id) ? $target_id->get_error_message() : 'Failed to save translated post.'];
    }

    $target_id = (int) $target_id;

    if (has_post_thumbnail($source->ID)) {
        set_post_thumbnail($target_id, get_post_thumbnail_id($source->ID));
    }

    if ($source->post_type === 'destination') {
        ie_set_acf_meta($target_id, 'ie_locale', 'field_ie_dest_locale', $target_locale);
        ie_set_acf_meta($target_id, 'ie_slug', 'field_ie_dest_slug', $slug);
        ie_set_acf_meta($target_id, 'ie_region', 'field_ie_dest_region', (string) ($tr['region'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_tagline', 'field_ie_dest_tagline', (string) ($tr['tagline'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_description', 'field_ie_dest_description', (string) ($tr['description'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_highlights', 'field_ie_dest_highlights', implode("\n", ie_lines_to_array($tr['highlights'] ?? [])));
        $hero_img = get_post_meta($source->ID, 'ie_hero_image', true);
        if ($hero_img !== '') ie_set_acf_meta($target_id, 'ie_hero_image', 'field_ie_dest_hero_image', $hero_img);
        $hero_url = get_post_meta($source->ID, 'ie_hero_image_url', true);
        if ($hero_url !== '') ie_set_acf_meta($target_id, 'ie_hero_image_url', 'field_ie_dest_hero_url', $hero_url);
        if (!empty($tr['heroAlt'])) {
            ie_set_acf_meta($target_id, 'ie_hero_image_url_alt', 'field_ie_dest_hero_alt', (string) $tr['heroAlt']);
        }
    } elseif ($source->post_type === 'tour_package') {
        ie_set_acf_meta($target_id, 'ie_locale', 'field_ie_pkg_locale', $target_locale);
        ie_set_acf_meta($target_id, 'ie_slug', 'field_ie_pkg_slug', $slug);
        ie_set_acf_meta($target_id, 'ie_destination_slug', 'field_ie_pkg_dest_slug', (string) get_post_meta($source->ID, 'ie_destination_slug', true));
        ie_set_acf_meta($target_id, 'ie_destination_name', 'field_ie_pkg_dest_name', (string) ($tr['destinationName'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_duration_days', 'field_ie_pkg_days', (int) get_post_meta($source->ID, 'ie_duration_days', true));
        ie_set_acf_meta($target_id, 'ie_duration_nights', 'field_ie_pkg_nights', (int) get_post_meta($source->ID, 'ie_duration_nights', true));
        ie_set_acf_meta($target_id, 'ie_summary', 'field_ie_pkg_summary', (string) ($tr['summary'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_description', 'field_ie_pkg_description', (string) ($tr['description'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_meeting_point', 'field_ie_pkg_meeting_point', (string) ($tr['meetingPoint'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_inclusions', 'field_ie_pkg_inclusions', implode("\n", ie_lines_to_array($tr['inclusions'] ?? [])));
        ie_set_acf_meta($target_id, 'ie_exclusions', 'field_ie_pkg_exclusions', implode("\n", ie_lines_to_array($tr['exclusions'] ?? [])));
        if (isset($tr['itinerary']) && is_array($tr['itinerary'])) {
            ie_save_json_meta($target_id, 'ie_itinerary_json', $tr['itinerary']);
        }
        $hero_img = get_post_meta($source->ID, 'ie_hero_image', true);
        if ($hero_img !== '') ie_set_acf_meta($target_id, 'ie_hero_image', 'field_ie_pkg_hero_image', $hero_img);
        $hero_url = get_post_meta($source->ID, 'ie_hero_image_url', true);
        if ($hero_url !== '') ie_set_acf_meta($target_id, 'ie_hero_image_url', 'field_ie_pkg_hero_url', $hero_url);
        if (!empty($tr['heroAlt'])) {
            ie_set_acf_meta($target_id, 'ie_hero_image_url_alt', 'field_ie_pkg_hero_alt', (string) $tr['heroAlt']);
        }

        $gallery = ie_read_gallery($source->ID);
        if (!empty($gallery)) {
            $translated_alts = isset($tr['galleryAlts']) && is_array($tr['galleryAlts']) ? $tr['galleryAlts'] : [];
            foreach ($gallery as $idx => &$g) {
                if (isset($translated_alts[$idx]) && trim((string) $translated_alts[$idx]) !== '') {
                    $g['alt'] = (string) $translated_alts[$idx];
                }
            }
            unset($g);
            ie_save_json_meta($target_id, 'ie_gallery_json', $gallery);
        }
    } elseif ($source->post_type === 'post') {
        ie_set_acf_meta($target_id, 'ie_locale', 'field_ie_post_locale', $target_locale);
        ie_set_acf_meta($target_id, 'ie_slug', 'field_ie_post_slug', $slug);
        ie_set_acf_meta($target_id, 'ie_category_label', 'field_ie_post_category', (string) ($tr['category'] ?? ''));
        $author_name = get_post_meta($source->ID, 'ie_author_name', true);
        if ($author_name !== '') ie_set_acf_meta($target_id, 'ie_author_name', 'field_ie_post_author', $author_name);
        $reading_min = get_post_meta($source->ID, 'ie_reading_minutes', true);
        if ($reading_min !== '') ie_set_acf_meta($target_id, 'ie_reading_minutes', 'field_ie_post_reading', (int) $reading_min);
        $cover_img = get_post_meta($source->ID, 'ie_cover_image', true);
        if ($cover_img !== '') ie_set_acf_meta($target_id, 'ie_cover_image', 'field_ie_post_cover_image', $cover_img);
        $cover_url = get_post_meta($source->ID, 'ie_cover_image_url', true);
        if ($cover_url !== '') ie_set_acf_meta($target_id, 'ie_cover_image_url', 'field_ie_post_cover_url', $cover_url);
        if (!empty($tr['coverAlt'])) {
            ie_set_acf_meta($target_id, 'ie_cover_image_url_alt', 'field_ie_post_cover_alt', (string) $tr['coverAlt']);
        }
    } elseif ($source->post_type === 'promotion') {
        ie_set_acf_meta($target_id, 'ie_locale', 'field_ie_promo_locale', $target_locale);
        ie_set_acf_meta($target_id, 'ie_slug', 'field_ie_promo_slug', $slug);
        ie_set_acf_meta($target_id, 'ie_eyebrow', 'field_ie_promo_eyebrow', (string) ($tr['eyebrow'] ?? 'Offer'));
        ie_set_acf_meta($target_id, 'ie_highlight_label', 'field_ie_promo_highlight', (string) ($tr['highlightLabel'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_summary', 'field_ie_promo_summary', (string) ($tr['summary'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_valid_until_label', 'field_ie_promo_valid_until', (string) ($tr['validUntilLabel'] ?? ''));
        ie_set_acf_meta($target_id, 'ie_cta_label', 'field_ie_promo_cta', (string) ($tr['ctaLabel'] ?? 'Explore'));
        $promo_copy = [
            'ie_href' => 'field_ie_promo_href',
            'ie_tone' => 'field_ie_promo_tone',
            'ie_starts_at' => 'field_ie_promo_starts_at',
            'ie_ends_at' => 'field_ie_promo_ends_at',
        ];
        foreach ($promo_copy as $copy_key => $field_key) {
            $val = get_post_meta($source->ID, $copy_key, true);
            if ($val !== '') ie_set_acf_meta($target_id, $copy_key, $field_key, $val);
        }
    }

    if ($target_status === 'publish') {
        $ct = ie_map_post_type_to_content_type($source->post_type);
        if ($ct) {
            ie_send_revalidate_webhook($ct, $slug, $target_id);
        }
    }

    return [
        'ok' => true,
        'action' => $existing ? 'updated' : 'created',
        'post_id' => $target_id,
        'status' => $target_status,
        'target_locale' => $target_locale,
        'edit_url' => get_edit_post_link($target_id, 'raw'),
    ];
}

function ie_render_translation_metabox($post) {
    $src_locale = ie_get_post_locale($post->ID);
    $target_locale = $src_locale === 'id' ? 'en' : 'id';
    $target_label = $target_locale === 'id' ? 'Indonesian (ID)' : 'English (EN)';
    $src_label = $src_locale === 'id' ? 'Indonesian (ID)' : 'English (EN)';
    $slug = ie_canonical_slug($post->ID, '');
    $paired = ie_find_paired_translation($post->ID, $target_locale);
    $api_configured = trim((string) get_option('ie_gemini_api_key', '')) !== '';
    $nonce = wp_create_nonce('ie_translate_post_' . $post->ID);
    ?>
    <div id="ie-translation-box-wrap" style="font-size:13px;">
        <p style="margin-top:0;">
            <strong>Current Language:</strong> <?php echo esc_html($src_label); ?><br />
            <strong>Canonical Slug:</strong> <code><?php echo esc_html($slug !== '' ? $slug : '(auto on translate)'); ?></code>
        </p>

        <?php if ($paired): ?>
            <p style="padding:8px 10px;background:#f0f6fc;border-left:3px solid #2271b1;margin:8px 0;">
                <strong><?php echo esc_html($target_label); ?>:</strong>
                <?php echo esc_html(ucfirst($paired->post_status)); ?><br />
                <a href="<?php echo esc_url(get_edit_post_link($paired->ID)); ?>">
                    Open <?php echo esc_html($target_label); ?> Editor &rarr;
                </a>
            </p>
        <?php else: ?>
            <p style="color:#646970;">No <?php echo esc_html($target_label); ?> version exists yet.</p>
        <?php endif; ?>

        <?php if (!$api_configured): ?>
            <p style="color:#b32d2e;">
                Gemini API key not configured.
                <a href="<?php echo esc_url(admin_url('options-general.php?page=indonesia-epic-sync')); ?>">Configure in Settings &rarr;</a>
            </p>
        <?php else: ?>
            <button
                type="button"
                id="ie-translate-btn"
                class="button button-primary"
                style="width:100%;"
                data-post-id="<?php echo esc_attr((string) $post->ID); ?>"
                data-target="<?php echo esc_attr($target_locale); ?>"
                data-has-paired="<?php echo $paired ? '1' : '0'; ?>"
                data-nonce="<?php echo esc_attr($nonce); ?>"
            >
                <?php echo $paired ? esc_html('Re-Translate to ' . $target_label) : esc_html('Auto-Translate to ' . $target_label); ?>
            </button>
            <p class="description" style="margin-top:6px;">
                Save/Update your latest edits first. Translates title, copy, ACF fields, and itinerary via Gemini.
            </p>
            <div id="ie-translate-status" style="margin-top:8px;"></div>
            <script>
            (function() {
                var btn = document.getElementById('ie-translate-btn');
                var statusEl = document.getElementById('ie-translate-status');
                if (!btn || btn.dataset.bound) return;
                btn.dataset.bound = '1';
                btn.addEventListener('click', function() {
                    if (btn.dataset.hasPaired === '1') {
                        if (!window.confirm('Overwrite the existing <?php echo esc_js($target_label); ?> translation with a fresh Gemini translation?')) {
                            return;
                        }
                    }
                    var originalText = btn.textContent;
                    btn.disabled = true;
                    btn.textContent = 'Translating with Gemini...';
                    statusEl.innerHTML = '';

                    var formData = new FormData();
                    formData.append('action', 'ie_auto_translate_post');
                    formData.append('post_id', btn.dataset.postId);
                    formData.append('target_locale', btn.dataset.target);
                    formData.append('_ajax_nonce', btn.dataset.nonce);

                    fetch(window.ajaxurl, { method: 'POST', credentials: 'same-origin', body: formData })
                        .then(function(r) { return r.json(); })
                        .then(function(res) {
                            statusEl.textContent = '';
                            var box = document.createElement('div');
                            box.style.padding = '8px';
                            if (res && res.success && res.data) {
                                box.style.background = '#edfaef';
                                box.style.borderLeft = '3px solid #00a32a';
                                var verb = res.data.action === 'updated' ? 'Updated' : 'Created';
                                box.appendChild(document.createTextNode(verb + ' (' + res.data.status + '). '));
                                if (res.data.edit_url) {
                                    var link = document.createElement('a');
                                    link.href = res.data.edit_url;
                                    var strong = document.createElement('strong');
                                    strong.textContent = 'Open translated post \u2192';
                                    link.appendChild(strong);
                                    box.appendChild(link);
                                }
                                btn.dataset.hasPaired = '1';
                            } else {
                                box.style.background = '#fcf0f1';
                                box.style.borderLeft = '3px solid #d63638';
                                var msg = (res && res.data && res.data.error) ? res.data.error : 'Translation failed.';
                                box.textContent = msg;
                            }
                            statusEl.appendChild(box);
                        })
                        .catch(function(err) {
                            statusEl.textContent = '';
                            var box = document.createElement('div');
                            box.style.padding = '8px';
                            box.style.background = '#fcf0f1';
                            box.style.borderLeft = '3px solid #d63638';
                            box.textContent = 'Request error: ' + err.message;
                            statusEl.appendChild(box);
                        })
                        .finally(function() {
                            btn.disabled = false;
                            btn.textContent = originalText;
                        });
                });
            })();
            </script>
        <?php endif; ?>
    </div>
    <?php
}

add_action('wp_ajax_ie_auto_translate_post', function () {
    $post_id = isset($_POST['post_id']) ? (int) $_POST['post_id'] : 0;
    $target_locale = isset($_POST['target_locale']) ? sanitize_text_field((string) wp_unslash($_POST['target_locale'])) : null;
    if (!$post_id || !current_user_can('edit_post', $post_id)) {
        wp_send_json_error(['error' => 'Permission denied.'], 403);
    }
    check_ajax_referer('ie_translate_post_' . $post_id);
    $result = ie_translate_post_with_gemini($post_id, $target_locale, true);
    if (!empty($result['ok'])) {
        wp_send_json_success($result);
    }
    wp_send_json_error(['error' => $result['error'] ?? 'Translation failed.'], 400);
});

/**
 * List Table Row Action: Quick "Translate to ID / EN".
 */
add_filter('post_row_actions', function ($actions, $post) {
    if (!$post instanceof WP_Post || !in_array($post->post_type, ['destination', 'tour_package', 'post', 'promotion'], true)) {
        return $actions;
    }
    if (!current_user_can('edit_post', $post->ID) || trim((string) get_option('ie_gemini_api_key', '')) === '') {
        return $actions;
    }
    $src_locale = ie_get_post_locale($post->ID);
    $target_locale = $src_locale === 'id' ? 'en' : 'id';
    $url = wp_nonce_url(
        admin_url('admin-post.php?action=ie_translate_row&post_id=' . $post->ID . '&target=' . $target_locale),
        'ie_translate_row_' . $post->ID
    );
    $label = $target_locale === 'id' ? 'Translate to ID' : 'Translate to EN';
    $actions['ie_translate'] = '<a href="' . esc_url($url) . '">' . esc_html($label) . '</a>';
    return $actions;
}, 10, 2);

add_action('admin_post_ie_translate_row', function () {
    $post_id = isset($_GET['post_id']) ? (int) $_GET['post_id'] : 0;
    $target = isset($_GET['target']) ? sanitize_text_field((string) wp_unslash($_GET['target'])) : null;
    if (!$post_id || !current_user_can('edit_post', $post_id)) {
        wp_die('Permission denied.');
    }
    check_admin_referer('ie_translate_row_' . $post_id);
    $result = ie_translate_post_with_gemini($post_id, $target, true);
    if (!empty($result['ok']) && !empty($result['edit_url'])) {
        wp_safe_redirect(add_query_arg('ie_translated', '1', $result['edit_url']));
        exit;
    }
    $err = urlencode((string) ($result['error'] ?? 'Translation failed.'));
    wp_safe_redirect(add_query_arg('ie_translate_err', $err, wp_get_referer() ?: admin_url()));
    exit;
});

add_action('admin_notices', function () {
    if (!empty($_GET['ie_translated'])) {
        echo '<div class="notice notice-success is-dismissible"><p>Gemini translation saved cleanly. Review the copy below and click <strong>Publish</strong> when ready.</p></div>';
    }
    if (!empty($_GET['ie_translate_err'])) {
        echo '<div class="notice notice-error is-dismissible"><p><strong>Translation error:</strong> ' . esc_html(sanitize_text_field((string) wp_unslash($_GET['ie_translate_err']))) . '</p></div>';
    }
});

/**
 * 9. Idempotent Seeder & Standardizer (EN + ID editorial content with ACF references & real Media Library assets).
 */
function ie_is_placeholder_attachment($att_id) {
    if ($att_id <= 0) {
        return true;
    }
    return trim((string) get_post_meta($att_id, '_ie_placeholder_key', true)) !== '';
}

function ie_attach_seed_image($post_id, $image_file, $localized_alt, $acf_name, $acf_key, $url_name, $url_key, $alt_key) {
    $att_id = ie_get_or_create_placeholder_attachment($image_file, $localized_alt);
    $current_thumb = (int) get_post_thumbnail_id($post_id);

    // Keep operator's custom uploaded photo if they replaced the placeholder; otherwise attach the Media Library JPG.
    if ($att_id > 0 && ($current_thumb === 0 || ie_is_placeholder_attachment($current_thumb))) {
        set_post_thumbnail($post_id, $att_id);
        ie_set_acf_meta($post_id, $acf_name, $acf_key, $att_id);
        $att_url = wp_get_attachment_url($att_id);
        if ($att_url) {
            ie_set_acf_meta($post_id, $url_name, $url_key, set_url_scheme($att_url, 'https'));
        }
    } elseif ($current_thumb > 0) {
        ie_set_acf_meta($post_id, $acf_name, $acf_key, $current_thumb);
        $att_url = wp_get_attachment_url($current_thumb);
        if ($att_url) {
            ie_set_acf_meta($post_id, $url_name, $url_key, set_url_scheme($att_url, 'https'));
        }
    }

    if ($localized_alt !== '') {
        ie_set_acf_meta($post_id, $url_name . '_alt', $alt_key, $localized_alt);
    }
}

function ie_seed_promotions($data = null, $force_update_existing = false) {
    if ($data === null) {
        $seed_path = __DIR__ . '/seed-data.json';
        if (!file_exists($seed_path)) {
            return 0;
        }
        $data = json_decode(file_get_contents($seed_path), true);
        if (!is_array($data)) {
            return 0;
        }
    }

    $count = 0;
    $prev_suppress = get_option('ie_suppress_webhook', '0');
    update_option('ie_suppress_webhook', '1', false);

    try {
        foreach (($data['promotions'] ?? []) as $item) {
            $post_name = sanitize_title($item['slug'] . '-' . $item['locale']);
            $existing = get_page_by_path($post_name, OBJECT, 'promotion');
            if ($existing) {
                $post_id = (int) $existing->ID;
                if ($force_update_existing) {
                    wp_update_post(wp_slash([
                        'ID' => $post_id,
                        'post_title' => $item['title'],
                    ]));
                }
            } else {
                $post_id = wp_insert_post(wp_slash([
                    'post_type' => 'promotion',
                    'post_status' => 'publish',
                    'post_name' => $post_name,
                    'post_title' => $item['title'],
                ]));
            }
            if (is_wp_error($post_id) || !$post_id) continue;

            if (!$existing || $force_update_existing) {
                ie_set_acf_meta($post_id, 'ie_locale', 'field_ie_promo_locale', $item['locale']);
                ie_set_acf_meta($post_id, 'ie_slug', 'field_ie_promo_slug', $item['slug']);
                ie_set_acf_meta($post_id, 'ie_eyebrow', 'field_ie_promo_eyebrow', $item['eyebrow'] ?? 'Offer');
                ie_set_acf_meta($post_id, 'ie_highlight_label', 'field_ie_promo_highlight', $item['highlightLabel'] ?? '');
                ie_set_acf_meta($post_id, 'ie_summary', 'field_ie_promo_summary', $item['summary'] ?? '');
                ie_set_acf_meta($post_id, 'ie_valid_until_label', 'field_ie_promo_valid_until', $item['validUntilLabel'] ?? '');
                ie_set_acf_meta($post_id, 'ie_cta_label', 'field_ie_promo_cta', $item['ctaLabel'] ?? 'Explore');
                ie_set_acf_meta($post_id, 'ie_href', 'field_ie_promo_href', $item['href'] ?? '/packages');
                ie_set_acf_meta($post_id, 'ie_tone', 'field_ie_promo_tone', $item['tone'] ?? 'brand');
                ie_set_acf_meta($post_id, 'ie_starts_at', 'field_ie_promo_starts_at', !empty($item['startsAt']) ? (string) $item['startsAt'] : '');
                ie_set_acf_meta($post_id, 'ie_ends_at', 'field_ie_promo_ends_at', !empty($item['endsAt']) ? (string) $item['endsAt'] : '');
            }
            $count++;
        }
    } finally {
        update_option('ie_suppress_webhook', $prev_suppress, false);
    }

    return $count;
}

function ie_seed_initial_content() {
    $seed_path = __DIR__ . '/seed-data.json';
    if (!file_exists($seed_path)) {
        return ['error' => 'seed-data.json missing'];
    }
    $data = json_decode(file_get_contents($seed_path), true);
    if (!is_array($data)) {
        return ['error' => 'Invalid seed-data.json'];
    }

    update_option('ie_suppress_webhook', '1', false);
    $counts = ['destinations' => 0, 'packages' => 0, 'posts' => 0, 'promotions' => 0];

    try {
        // Ensure all 11 placeholder JPG attachments exist in Media Library first.
        foreach (ie_placeholder_labels() as $jpg => $label) {
            ie_get_or_create_placeholder_attachment($jpg, $label);
        }

        foreach (($data['destinations'] ?? []) as $item) {
            $post_name = sanitize_title($item['slug'] . '-' . $item['locale']);
            $existing = get_page_by_path($post_name, OBJECT, 'destination');
            $post_arr = [
                'post_type' => 'destination',
                'post_name' => $post_name,
                'post_title' => $item['title'],
                'post_content' => $item['description'],
                'post_excerpt' => $item['tagline'],
            ];
            if ($existing) {
                $post_arr['ID'] = (int) $existing->ID;
                $post_id = wp_update_post(wp_slash($post_arr));
            } else {
                $post_arr['post_status'] = 'publish';
                $post_id = wp_insert_post(wp_slash($post_arr));
            }
            if (is_wp_error($post_id) || !$post_id) continue;

            ie_set_acf_meta($post_id, 'ie_locale', 'field_ie_dest_locale', $item['locale']);
            ie_set_acf_meta($post_id, 'ie_slug', 'field_ie_dest_slug', $item['slug']);
            ie_set_acf_meta($post_id, 'ie_region', 'field_ie_dest_region', $item['region']);
            ie_set_acf_meta($post_id, 'ie_tagline', 'field_ie_dest_tagline', $item['tagline']);
            ie_set_acf_meta($post_id, 'ie_description', 'field_ie_dest_description', $item['description']);
            ie_set_acf_meta($post_id, 'ie_highlights', 'field_ie_dest_highlights', implode("\n", $item['highlights']));
            ie_attach_seed_image(
                $post_id,
                $item['imageFile'],
                $item['imageAlt'],
                'ie_hero_image',
                'field_ie_dest_hero_image',
                'ie_hero_image_url',
                'field_ie_dest_hero_url',
                'field_ie_dest_hero_alt'
            );
            $counts['destinations']++;
        }

        foreach (($data['packages'] ?? []) as $item) {
            $post_name = sanitize_title($item['slug'] . '-' . $item['locale']);
            $existing = get_page_by_path($post_name, OBJECT, 'tour_package');
            $post_arr = [
                'post_type' => 'tour_package',
                'post_name' => $post_name,
                'post_title' => $item['title'],
                'post_content' => $item['description'],
                'post_excerpt' => $item['summary'],
            ];
            if ($existing) {
                $post_arr['ID'] = (int) $existing->ID;
                $post_id = wp_update_post(wp_slash($post_arr));
            } else {
                $post_arr['post_status'] = 'publish';
                $post_id = wp_insert_post(wp_slash($post_arr));
            }
            if (is_wp_error($post_id) || !$post_id) continue;

            ie_set_acf_meta($post_id, 'ie_locale', 'field_ie_pkg_locale', $item['locale']);
            ie_set_acf_meta($post_id, 'ie_slug', 'field_ie_pkg_slug', $item['slug']);
            ie_set_acf_meta($post_id, 'ie_destination_slug', 'field_ie_pkg_dest_slug', $item['destinationSlug']);
            ie_set_acf_meta($post_id, 'ie_destination_name', 'field_ie_pkg_dest_name', $item['destinationName']);
            ie_set_acf_meta($post_id, 'ie_duration_days', 'field_ie_pkg_days', (int) $item['durationDays']);
            ie_set_acf_meta($post_id, 'ie_duration_nights', 'field_ie_pkg_nights', (int) $item['durationNights']);
            ie_set_acf_meta($post_id, 'ie_summary', 'field_ie_pkg_summary', $item['summary']);
            ie_set_acf_meta($post_id, 'ie_description', 'field_ie_pkg_description', $item['description']);
            ie_set_acf_meta($post_id, 'ie_meeting_point', 'field_ie_pkg_meeting_point', $item['meetingPoint']);
            ie_set_acf_meta($post_id, 'ie_inclusions', 'field_ie_pkg_inclusions', implode("\n", $item['inclusions']));
            ie_set_acf_meta($post_id, 'ie_exclusions', 'field_ie_pkg_exclusions', implode("\n", $item['exclusions']));
            ie_save_json_meta($post_id, 'ie_itinerary_json', $item['itinerary']);
            // Clean up legacy ACF reference meta for removed raw JSON textareas.
            delete_post_meta($post_id, '_ie_itinerary_json');
            delete_post_meta($post_id, '_ie_gallery_json');

            ie_attach_seed_image(
                $post_id,
                $item['imageFile'],
                $item['imageAlt'],
                'ie_hero_image',
                'field_ie_pkg_hero_image',
                'ie_hero_image_url',
                'field_ie_pkg_hero_url',
                'field_ie_pkg_hero_alt'
            );

            $gallery = [];
            foreach (($item['galleryFiles'] ?? []) as $g) {
                $g_att_id = ie_get_or_create_placeholder_attachment($g['file'], $g['alt']);
                $src = $g_att_id > 0 ? wp_get_attachment_image_src($g_att_id, 'full') : false;
                if (is_array($src) && !empty($src[0])) {
                    $gallery[] = [
                        'url' => set_url_scheme((string) $src[0], 'https'),
                        'alt' => (string) $g['alt'],
                        'width' => max(1, (int) $src[1]),
                        'height' => max(1, (int) $src[2]),
                    ];
                }
            }
            ie_save_json_meta($post_id, 'ie_gallery_json', $gallery);
            $counts['packages']++;
        }

        foreach (($data['posts'] ?? []) as $item) {
            $post_name = sanitize_title($item['slug'] . '-' . $item['locale']);
            $existing = get_page_by_path($post_name, OBJECT, 'post');
            $post_arr = [
                'post_type' => 'post',
                'post_name' => $post_name,
                'post_title' => $item['title'],
                'post_content' => $item['contentHtml'],
                'post_excerpt' => $item['excerpt'],
            ];
            if ($existing) {
                $post_arr['ID'] = (int) $existing->ID;
                $post_id = wp_update_post(wp_slash($post_arr));
            } else {
                $post_arr['post_status'] = 'publish';
                $post_arr['post_date'] = $item['publishedAt'];
                $post_arr['post_date_gmt'] = $item['publishedAt'];
                $post_id = wp_insert_post(wp_slash($post_arr));
            }
            if (is_wp_error($post_id) || !$post_id) continue;

            ie_set_acf_meta($post_id, 'ie_locale', 'field_ie_post_locale', $item['locale']);
            ie_set_acf_meta($post_id, 'ie_slug', 'field_ie_post_slug', $item['slug']);
            ie_set_acf_meta($post_id, 'ie_category_label', 'field_ie_post_category', $item['category']);
            ie_set_acf_meta($post_id, 'ie_author_name', 'field_ie_post_author', $item['authorName']);
            ie_set_acf_meta($post_id, 'ie_reading_minutes', 'field_ie_post_reading', (int) $item['readingMinutes']);
            ie_attach_seed_image(
                $post_id,
                $item['imageFile'],
                $item['imageAlt'],
                'ie_cover_image',
                'field_ie_post_cover_image',
                'ie_cover_image_url',
                'field_ie_post_cover_url',
                'field_ie_post_cover_alt'
            );
            $counts['posts']++;
        }

        $counts['promotions'] = ie_seed_promotions($data, true);
        $counts['media'] = ie_import_placeholder_media();

        $hello = get_page_by_path('hello-world', OBJECT, 'post');
        if ($hello && $hello->post_status === 'publish') {
            wp_update_post(['ID' => $hello->ID, 'post_status' => 'draft']);
        }
    } finally {
        update_option('ie_suppress_webhook', '0', false);
    }

    return $counts;
}

function ie_flush_permalinks_now() {
    global $wp_rewrite;
    if ($wp_rewrite) {
        $wp_rewrite->set_permalink_structure('/%postname%/');
        if (!function_exists('save_mod_rewrite_rules')) {
            require_once ABSPATH . 'wp-admin/includes/misc.php';
        }
        if (!function_exists('insert_with_markers')) {
            require_once ABSPATH . 'wp-admin/includes/misc.php';
        }
        $wp_rewrite->flush_rules(true);
    }
}

add_action('wp_loaded', function () {
    if (get_option('ie_headless_bootstrapped_v2') !== '1') {
        if (!get_option('ie_webhook_url')) {
            update_option('ie_webhook_url', IE_DEFAULT_WEBHOOK_URL, false);
        }
        if (!get_option('ie_revalidate_secret') && IE_DEFAULT_REVALIDATE_SECRET !== '') {
            update_option('ie_revalidate_secret', IE_DEFAULT_REVALIDATE_SECRET, false);
        }
        ie_flush_permalinks_now();
        ie_seed_initial_content();
        update_option('ie_headless_bootstrapped_v2', '1', false);
    }

    if (get_option('ie_headless_bootstrapped_v3_promotions') !== '1') {
        ie_seed_promotions();
        update_option('ie_headless_bootstrapped_v3_promotions', '1', false);
        ie_send_revalidate_webhook('all');
    }

    if (get_option('ie_headless_bootstrapped_v4_media') !== '1' && !get_transient('ie_media_import_lock')) {
        set_transient('ie_media_import_lock', '1', 60);
        try {
            ie_import_placeholder_media();
            update_option('ie_headless_bootstrapped_v4_media', '1', false);
            ie_send_revalidate_webhook('all');
        } finally {
            delete_transient('ie_media_import_lock');
        }
    }

    // v1.4.0: One-time standardization of all 26 placeholder entries (clean UTF-8 itineraries,
    // ACF field key references, localized image Alt texts, and real Media Library assets).
    if (get_option('ie_headless_bootstrapped_v5_standard_placeholders') !== '1' && !get_transient('ie_v5_seed_lock')) {
        set_transient('ie_v5_seed_lock', '1', 60);
        try {
            ie_seed_initial_content();
            update_option('ie_headless_bootstrapped_v5_standard_placeholders', '1', false);
            ie_send_revalidate_webhook('all');
        } finally {
            delete_transient('ie_v5_seed_lock');
        }
    }
}, 99);

/**
 * 10. WP Admin Settings page: Settings -> Indonesia Epic Sync.
 */
add_action('admin_menu', function () {
    add_options_page(
        'Indonesia Epic Sync',
        'Indonesia Epic Sync',
        'manage_options',
        'indonesia-epic-sync',
        'ie_render_settings_page'
    );
});

function ie_render_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $notice = '';
    $notice_type = 'success';
    if ($_SERVER['REQUEST_METHOD'] === 'POST' && check_admin_referer('ie_sync_settings')) {
        if (isset($_POST['ie_save_settings'])) {
            update_option('ie_webhook_url', esc_url_raw(wp_unslash($_POST['ie_webhook_url'] ?? '')), false);
            $new_secret = trim((string) wp_unslash($_POST['ie_revalidate_secret'] ?? ''));
            if ($new_secret !== '') {
                update_option('ie_revalidate_secret', $new_secret, false);
            }
            $new_gemini_key = trim((string) wp_unslash($_POST['ie_gemini_api_key'] ?? ''));
            if ($new_gemini_key !== '') {
                update_option('ie_gemini_api_key', $new_gemini_key, false);
            }
            $gemini_model = sanitize_text_field((string) wp_unslash($_POST['ie_gemini_model'] ?? IE_DEFAULT_GEMINI_MODEL));
            update_option('ie_gemini_model', $gemini_model !== '' ? $gemini_model : IE_DEFAULT_GEMINI_MODEL, false);
            $translate_status = sanitize_text_field((string) wp_unslash($_POST['ie_translate_status'] ?? 'draft'));
            update_option('ie_translate_status', in_array($translate_status, ['draft', 'publish'], true) ? $translate_status : 'draft', false);
            update_option('ie_auto_translate_on_publish', !empty($_POST['ie_auto_translate_on_publish']) ? '1' : '0', false);
            $notice = 'Settings saved.';
        } elseif (isset($_POST['ie_test_gemini'])) {
            $res = ie_call_gemini_translate_json(['greeting' => 'Welcome to Indonesia Epic'], 'en', 'id');
            if (!empty($res['ok'])) {
                $notice = 'Gemini API connected! Sample EN -> ID: ' . (string) ($res['data']['greeting'] ?? wp_json_encode($res['data']));
            } else {
                $notice_type = 'error';
                $notice = 'Gemini API test failed: ' . (string) ($res['error'] ?? 'Unknown error');
            }
        } elseif (isset($_POST['ie_import_media'])) {
            $res = ie_import_placeholder_media();
            ie_send_revalidate_webhook('all');
            $notice = 'Media Library import completed: ' . wp_json_encode($res);
        } elseif (isset($_POST['ie_flush_permalinks'])) {
            ie_flush_permalinks_now();
            $notice = 'Permalinks flushed (/%postname%/).';
        } elseif (isset($_POST['ie_seed_content'])) {
            $res = ie_seed_initial_content();
            ie_send_revalidate_webhook('all');
            $notice = 'Seed completed: ' . wp_json_encode($res);
        } elseif (isset($_POST['ie_revalidate_all'])) {
            $res = ie_send_revalidate_webhook('all');
            $notice = 'Revalidate result: ' . wp_json_encode($res);
        }
    }
    $webhook_url = (string) get_option('ie_webhook_url', IE_DEFAULT_WEBHOOK_URL);
    $secret_set = trim((string) get_option('ie_revalidate_secret', '')) !== '';
    $gemini_key_set = trim((string) get_option('ie_gemini_api_key', '')) !== '';
    $gemini_model = (string) get_option('ie_gemini_model', IE_DEFAULT_GEMINI_MODEL);
    $translate_status = (string) get_option('ie_translate_status', 'draft');
    $auto_on_publish = get_option('ie_auto_translate_on_publish', '0') === '1';
    ?>
    <div class="wrap">
        <h1>Indonesia Epic Headless Sync &amp; AI Translation</h1>
        <?php if ($notice !== ''): ?>
            <div class="notice notice-<?php echo esc_attr($notice_type); ?> is-dismissible"><p><?php echo esc_html($notice); ?></p></div>
        <?php endif; ?>
        <form method="post">
            <?php wp_nonce_field('ie_sync_settings'); ?>
            <h2>Next.js Revalidation Webhook</h2>
            <table class="form-table">
                <tr>
                    <th><label for="ie_webhook_url">Next.js Revalidate Webhook URL</label></th>
                    <td><input type="url" id="ie_webhook_url" name="ie_webhook_url" class="regular-text" value="<?php echo esc_attr($webhook_url); ?>" /></td>
                </tr>
                <tr>
                    <th><label for="ie_revalidate_secret">HMAC Secret</label></th>
                    <td>
                        <input type="password" id="ie_revalidate_secret" name="ie_revalidate_secret" class="regular-text" placeholder="<?php echo $secret_set ? 'Configured (leave blank to keep)' : 'Enter 32-byte hex secret'; ?>" />
                        <p class="description">Must match <code>REVALIDATE_HMAC_SECRET</code> on indonesiaepic.com.</p>
                    </td>
                </tr>
            </table>

            <h2>Gemini AI Auto-Translation (EN &harr; ID)</h2>
            <table class="form-table">
                <tr>
                    <th><label for="ie_gemini_api_key">Gemini API Key</label></th>
                    <td>
                        <input type="password" id="ie_gemini_api_key" name="ie_gemini_api_key" class="regular-text" placeholder="<?php echo $gemini_key_set ? 'Configured (leave blank to keep)' : 'AIza...'; ?>" />
                        <p class="description">Create a free or paid key in <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>. Stored server-side only.</p>
                    </td>
                </tr>
                <tr>
                    <th><label for="ie_gemini_model">Gemini Model</label></th>
                    <td>
                        <input type="text" id="ie_gemini_model" name="ie_gemini_model" class="regular-text" value="<?php echo esc_attr($gemini_model); ?>" />
                        <p class="description">Recommended: <code>gemini-2.5-flash</code> (fast, accurate EN/ID travel copy).</p>
                    </td>
                </tr>
                <tr>
                    <th><label for="ie_translate_status">Default Status for New Translations</label></th>
                    <td>
                        <select id="ie_translate_status" name="ie_translate_status">
                            <option value="draft" <?php selected($translate_status, 'draft'); ?>>Draft (save for editorial review)</option>
                            <option value="publish" <?php selected($translate_status, 'publish'); ?>>Publish immediately</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <th>Auto-Translate on Publish</th>
                    <td>
                        <label>
                            <input type="checkbox" name="ie_auto_translate_on_publish" value="1" <?php checked($auto_on_publish); ?> />
                            Automatically generate a paired translation whenever you publish a new Destination, Tour Package, Promotion, or Post that does not have one yet.
                        </label>
                    </td>
                </tr>
            </table>

            <p class="submit">
                <button type="submit" name="ie_save_settings" class="button button-primary">Save Settings</button>
                <button type="submit" name="ie_test_gemini" class="button">Test Gemini API</button>
                <button type="submit" name="ie_revalidate_all" class="button">Send Revalidate All</button>
                <button type="submit" name="ie_import_media" class="button">Import Placeholder Photos to Media Library</button>
                <button type="submit" name="ie_flush_permalinks" class="button">Flush Permalinks</button>
                <button type="submit" name="ie_seed_content" class="button">Seed / Standardize Sample Content (EN + ID)</button>
            </p>
        </form>
        <hr />
        <p><strong>GraphQL Endpoint:</strong> <code><?php echo esc_html(home_url('/index.php?graphql')); ?></code></p>
        <p><strong>Storefront URL:</strong> <code>https://indonesiaepic.com</code></p>
    </div>
    <?php
}
