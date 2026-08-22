// Bump this string on every deploy (any change works -- a timestamp is easiest).
// The service worker names its cache after it, so a new value forces every
// client to fetch fresh assets and drop the old cache instead of being stuck
// on a stale cached version indefinitely.
const APP_VERSION = "2026-08-22T21-00-00";
