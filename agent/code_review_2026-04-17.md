# Code Review — Watchlist Manager Chrome Extension
**Date:** 2026-04-17  
**Reviewer:** Antigravity AI  
**Files Reviewed:** `manifest.json`, `background/background.js`, `content/content.js`, `content/content.css`, `popup/popup.html`, `popup/popup.js`, `src/api.js`, `src/config.js`, `src/recommender.js`, `src/storage.js`

---

## Summary

Overall, this is a well-structured MV3 Chrome extension with good separation of concerns across modules. The code is generally readable and follows modern JS practices. The areas below range from **security bugs** and **logic errors** to **UX issues** and **enhancement opportunities**.

---

## 🔴 Critical / Bugs

### 1. API Keys Exposed in Network Request URLs — `src/api.js`
**Severity: High**  
Both OMDB and TMDB API keys are embedded directly in URL query strings (lines 23, 70, 83, 115), meaning they appear in network logs and browser history in plain text.

```js
// Line 70 — api.js
`${TMDB_BASE}/search/${endpoint}?api_key=${tmdbKey}&query=...`
```

**Fix:** Use `Authorization` headers for TMDB (it supports Bearer tokens) and keep keys out of URL parameters where possible.

```js
// Better approach for TMDB
fetch(`${TMDB_BASE}/search/${endpoint}?query=...`, {
    headers: { Authorization: `Bearer ${tmdbKey}` }
})
```

---

### 2. `rtAudience` is Always `null` — `src/api.js` (lines 29-33)
**Severity: Medium (silent data loss)**  
The variable `rtAudience` is declared on line 29 but never populated — OMDB does expose an "Rotten Tomatoes" audience score via `data.Ratings`, but the code only reads `rtTomatometer`. The field is then forwarded all the way to the storage/recommend logic where it never contributes.

```js
// Line 29-33 — api.js
let rtAudience = null; // ← always stays null
if (data.Ratings) {
    const rt = data.Ratings.find((r) => r.Source === 'Rotten Tomatoes');
    if (rt) rtTomatometer = rt.Value;
    // rtAudience is never set
}
```

**Fix:** Parse `Audience Score` if available (not provided by OMDB standard tier, so either remove the field or document the limitation clearly):

```js
// Remove rtAudience from the return object if it can never be populated,
// or source it from a different API tier.
```

---

### 3. `chrome.storage.sync.clear()` Clears ALL Synced Data — `popup/popup.js` (line 514)
**Severity: High**  
The "Clear Watchlist" button calls `chrome.storage.sync.clear()` which nukes **all** keys in the sync store — not just `watchlist_items`. If any other extension or future code path writes to `chrome.storage.sync`, this would wipe it too.

```js
// popup.js line 514
await new Promise((res) => chrome.storage.sync.clear(res)); // ← too broad
```

**Fix:**
```js
await new Promise((res) => chrome.storage.sync.remove(['watchlist_items'], res));
```

---

### 4. Manual Add Modal — Response from `ADD_TO_WATCHLIST` Not Checked — `popup/popup.js` (line 570-573)
**Severity: Medium**  
For non-podcast items in the modal, a message is sent to the background but the response is never processed. If the background fails (e.g., API keys are missing), the user is not informed — the modal just silently closes.

```js
// popup.js line 570-573
await chrome.runtime.sendMessage({
    type: 'ADD_TO_WATCHLIST',
    payload: { title, type }
}); // response is completely ignored
```

**Fix:** Await and validate the response:

```js
const response = await chrome.runtime.sendMessage({
    type: 'ADD_TO_WATCHLIST',
    payload: { title, type }
});
if (!response?.success) {
    // Show error to user, don't close modal
    throw new Error(response?.error || 'Failed to add item');
}
```

---

### 5. `MutationObserver` in `content.js` Never Disconnected — Memory Leak
**Severity: Medium**  
The `MutationObserver` created in `init()` observes the entire `document.body` with `subtree: true` and is never stored or disconnected. On long-running Google sessions, this keeps firing on every DOM change.

```js
// content.js line 18-28
new MutationObserver(() => { ... }).observe(document.body, { childList: true, subtree: true });
// ← no reference kept, never .disconnect() called
```

**Fix:** Store the observer and disconnect after navigation or when appropriate:

```js
let observer = null;
function init() {
    tryInject();
    observer = new MutationObserver(() => { ... });
    observer.observe(document.body, { childList: true, subtree: true });
}
```

---

### 6. `getStorage()` Comment Is Misleading — `src/storage.js` (lines 7-10)
**Severity: Low**  
The function's JSDoc says "sync preferred, local fallback" but it *always* returns `chrome.storage.sync`. The fallback only happens in `saveWatchlist`. But `getWatchlist` only reads from `sync` — if data was ever written to `local` as a fallback, it would NOT be retrieved.

```js
// storage.js line 8-10
function getStorage() {
    return chrome.storage.sync; // always sync
}
```

**Fix:** `getWatchlist` should also try to fall back to local storage if the sync result is empty, mirroring `saveWatchlist`:

```js
export async function getWatchlist() {
    const syncResult = await new Promise((resolve) =>
        chrome.storage.sync.get([STORAGE_KEY], resolve)
    );
    if (syncResult[STORAGE_KEY]?.length) return syncResult[STORAGE_KEY];

    // Fallback: check local storage (in case quota triggered fallback on write)
    const localResult = await new Promise((resolve) =>
        chrome.storage.local.get([STORAGE_KEY], resolve)
    );
    return localResult[STORAGE_KEY] || [];
}
```

---

## 🟡 Logic / Correctness Issues

### 7. Content Script — `tryInject` Called on Every DOM Mutation — `content/content.js` (line 25)
When the URL has *not* changed, `tryInject()` is called on every single DOM mutation. Since `tryInject()` has a guard (`if (currentPill) return`), it's cheap when a pill is shown — but expensive when it's not (it runs all the selectors again on every mutation).

**Fix:** Add a `debounce` or throttle to the non-URL mutation path:

```js
let injectQueued = false;
// in the observer:
if (!injectQueued) {
    injectQueued = true;
    setTimeout(() => { injectQueued = false; tryInject(); }, 300);
}
```

---

### 8. `cleanTitle` Strips Content After First `(` — `content/content.js` (line 121)
```js
function cleanTitle(str) {
    return str.replace(/\s+/g, ' ').trim().split(' (')[0].trim();
}
```
Titles like `"M*A*S*H (TV Series)"` work fine, but titles that legitimately contain `(` in their name — e.g., `"(500) Days of Summer"` — would be incorrectly stripped to an empty string or a partial title.

**Fix:** Only strip a trailing year/parenthetical if it looks like a year or type annotation:
```js
function cleanTitle(str) {
    return str.replace(/\s+/g, ' ').trim().replace(/\s+\(\d{4}.*\)$/, '').trim();
}
```

---

### 9. Discover — Natural Language Search Hits TMDB with Raw User Input — `popup/popup.js` (line 378)
```js
const tmdbResults = await searchTMDB(searchVal, 'movie');
```
The TMDB search endpoint is a title search, not a semantic/description search. A query like `"sad movie about war"` sent directly to TMDB will likely return nothing useful or an incorrect result. The intent is correct (description → movie), but the fallback silently returns wrong results without informing the user.

**Fix / Enhancement:** Either:
- Show a clear message that description-based search is limited to your own watchlist when no API results are meaningful.
- Or scope `discoverSearch` clearly as a title search with a label change in the UI.

---

### 10. `recommend()` Mutates Scored Object Scores Twice — `src/recommender.js` (line 62-66)
`getMoodRelevance` is called twice for each item: once for `_moodScore` and once inside `_totalScore`. This is redundant computation.

```js
const scored = unwatched.map((item) => ({
    ...item,
    _moodScore: getMoodRelevance(item, mood),        // called once
    _qualityScore: qualityScore(item),
    _totalScore: getMoodRelevance(item, mood) * 0.6 + qualityScore(item) * 0.4  // called again
}));
```

**Fix:**
```js
const scored = unwatched.map((item) => {
    const moodScore = getMoodRelevance(item, mood);
    const qualScore = qualityScore(item);
    return { ...item, _moodScore: moodScore, _qualityScore: qualScore, _totalScore: moodScore * 0.6 + qualScore * 0.4 };
});
```

---

### 11. `inspired` Mood Missing `Biography` TMDB Genre ID — `src/config.js` (line 38-44)
```js
inspired: {
    genres: ['Documentary', 'History', 'Biography'],
    tmdbIds: [99, 36],   // ← only 2 IDs for 3 genres labels
    ...
}
```
`Biography` isn't a TMDB genre — TMDB uses `History (36)` and `Documentary (99)`. The `genres` array lists `"Biography"` but TMDB won't return biography-tagged results from this. The mismatch means "Biography" name will never match a TMDB ID overlap, reducing recommendation quality.

**Fix:** Either remove `'Biography'` from the `genres` array (since there's no TMDB mapping for it), or add a note that it's used only for name-label display and not ID matching.

---

### 12. Discover — `pick` Merging Can Overwrite Critical Fields — `popup/popup.js` (lines 390-391)
```js
const fullItem = await fetchAndMergeMetadata(pick.title, pick.type);
pick = { ...pick, ...fullItem }; // fullItem overrides everything
```
If `fetchAndMergeMetadata` returns a different `id` (possible when OMDB and TMDB disagree), the merged `pick.id` could be inconsistent. The `tmdb_` prefix–based id from the trending result is replaced by an imdbId from the enriched lookup.

---

## 🟢 Enhancements / Quality of Life

### 13. No Error Handling in `getWatchlist` / `removeItem` on Storage Failure
`chrome.storage` can fail (e.g., extension context invalidated). `getWatchlist`, `removeItem`, `updateStatus`, and `updateItem` all use `resolve`-only Promise wrappers with no rejection path for `chrome.runtime.lastError`. This can cause silent failures and show stale data.

**Fix:** Check `chrome.runtime.lastError` in all storage callbacks and reject the promise accordingly.

---

### 14. `searchByDescription` Filters Out Short Keywords — `src/recommender.js` (line 111)
```js
const keywords = query.toLowerCase().split(/\s+/).filter(k => k.length > 2);
```
Words like `"AI"`, `"TV"`, `"war"`, `"sad"` are all 2-3 chars and will be ignored. The filter `> 2` is too aggressive for a media/TV context.

**Fix:** Lower threshold to `>= 2` or keep a small allowlist of common short media terms.

---

### 15. `popup.js` Imports `getStreamingProviders` but It's Not a Dynamic Import
```js
// Line 10 — top-level import
import { fetchAndMergeMetadata, getStreamingProviders } from '../src/api.js';
// ...
// Line 374 — dynamic import inside a handler
const { fetchTrendingByGenre, searchTMDB, fetchAndMergeMetadata } = await import('../src/api.js');
```
`fetchAndMergeMetadata` is already imported at the top level. The dynamic import at line 374 re-imports the same module unnecessarily. This works because modules are cached, but it's confusing to read and could cause subtle tree-shaking issues in a bundled build.

**Fix:** Import `fetchTrendingByGenre` and `searchTMDB` at the top of the file alongside the other static imports.

---

### 16. Google Fonts External Request in Popup — `popup/popup.html` (lines 8-10)
```html
<link href="https://fonts.googleapis.com/css2?family=Inter..." rel="stylesheet" />
```
This makes an external network request every time the popup opens. Chrome may block this if the user is offline, causing fallback to system fonts. It also adds latency to popup open time.

**Fix:** Self-host the font as WOFF2 files bundled with the extension, added to `web_accessible_resources`.

---

### 17. No Keyboard Accessibility for Modal — `popup/popup.js` & `popup/popup.html`
The modal has `role="dialog"` and `aria-modal="true"` but:
- There's no `Escape` key listener to close the modal.
- Focus is not trapped inside the modal when open.
- Focus is not returned to the trigger button on close.

**Fix:**
```js
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.classList.contains('hidden')) close();
});
```

---

### 18. `context menu` Defaults to `'movie'` Type — `background/background.js` (line 16)
```js
await handleAddToWatchlist({ title, type: 'movie', source: 'contextMenu' }, tab.id);
```
When right-clicking on selected text (e.g., a TV show title), the type is hardcoded to `'movie'`. The user has no way to specify it's a TV show via the context menu.

**Fix / Enhancement:** Either add sub-menu items (`Add as Movie`, `Add as TV Show`), or default to detecting from context like the content script does.

---

### 19. No Rate Limiting or Request Debouncing on Metadata Fetch
Adding items quickly (multiple context menu clicks, or rapid manual adds) will fire parallel `fetchAndMergeMetadata` calls without throttling. Both OMDB and TMDB have rate limits (OMDB is 1000 req/day on free tier).

**Enhancement:** Add a simple request queue or debounce mechanism in `api.js`.

---

### 20. `content.js` Uses `innerHTML` with User-Supplied Data — XSS Risk
```js
// content.js line 133-145 — pill inner HTML
pill.innerHTML = `
  <span class="wl-pill-title">${shortTitle}</span>
  ...
`
```
`shortTitle` is derived from the Google Knowledge Panel DOM (`kpTitle`) or the URL's `q` parameter — both are technically user-controlled. If a malicious page sets the Knowledge Panel title to contain `<script>` or event-handler attributes, it could execute within the content script's page context.

**Fix:** Use `textContent` to set individual elements instead of embedding title data in `innerHTML`, which the `createPill` function already partially does with separate DOM elements — but the `pill.innerHTML` block still includes `${shortTitle}` inline.

```js
// Safe approach — set title text separately
const titleEl = pill.querySelector('.wl-pill-title');
titleEl.textContent = shortTitle;
```

---

### 21. `manifest.json` — Missing `"notifications"` Permission
The extension shows toast UI notifications but never requests the `notifications` permission. The current toasts are DOM-injected, which is fine — but if there's ever a desire to show native OS notifications (e.g., "background add complete"), the permission isn't declared.

This is not a bug, just a forward-planning note.

---

### 22. `popup.js` — `activeGenre` State Not Reset on Type Filter Change
When a user filters by type (e.g., Movies) and then by genre (e.g., Horror), if they switch the type filter to TV Shows, the `activeGenre` state still holds "Horror". Since TV shows may not have "Horror" as a TMDB genre label, the list would appear empty without a clear explanation.

**Fix:** Reset `activeGenre = null` whenever the type or status filter changes.

---

### 23. `saveWatchlist` Fallback Has No Error Handling — `src/storage.js` (line 33)
```js
chrome.storage.local.set({ [STORAGE_KEY]: items }, resolve);
```
The local storage fallback has no error handling. If local also fails, `resolve` is called with no error indication.

---

## 📋 Minor / Style

| # | File | Issue |
|---|------|-------|
| 24 | `src/config.js` | `CONTENT_TYPES.PODCAST` is defined but never used in `api.js` or `recommender.js` — podcasts bypass OMDB/TMDB entirely. |
| 25 | `popup/popup.js` | The `$` helper shadows `document.getElementById` but is not the real `$` — could confuse jQuery users; rename to `getEl` or `byId` for clarity. |
| 26 | `popup/popup.js` | `buildCard` creates many DOM elements imperatively — consider extracting a `createEl(tag, props)` helper to reduce repetition. |
| 27 | `content/content.js` | The IIFE wrapper `(function () { 'use strict'; ... })()` is unnecessary in a content script context since MV3 content scripts are already isolated. |
| 28 | `src/api.js` | `fetchTrendingByGenre` uses `'|'` (OR) for genre matching via `with_genres`. This returns results matching *any* of the genres, not films that match *all*. This may be intentional but should be documented. |
| 29 | `background/background.js` | The `catch(() => { })` on line 59 silently swallows errors when sending messages to tabs — at minimum log the error. |
| 30 | `popup/popup.js` | `renderResultCard` uses `ratings.innerHTML +=` in a loop which re-parses HTML on every iteration. Build the ratings as DOM nodes instead. |

---

## 🔧 Enhancement Ideas

1. **Export / Import Watchlist**: Allow users to export their list as JSON and re-import it — useful for backup and cross-device sync beyond Chrome Sync quota limits.
2. **Pagination or Virtual Scrolling**: For large watchlists, all cards are rendered at once. Consider lazy rendering after 30+ items.
3. **"Already Added" Indicator on Google Search**: After an item is added, subsequent visits to the same search should show a "✓ In Watchlist" state rather than the add button.
4. **Watched Date Tracking**: When status is changed to `watched`, record a `watchedAt` timestamp for potential stats/history views.
5. **Offline Grace**: Show a "you're offline" message rather than silently failing when OMDB/TMDB requests fail due to no connectivity.
6. **TMDB TV Search Uses Wrong Field for Title**: In `fetchTrendingByGenre`, the title is read as `item.title || item.name`. For TV shows returned by TMDB discover, the field is always `name`, not `title`. This is handled correctly, but `searchTMDB` only returns `item.title || item.name` as `overview` — the actual TV title is accessible but not explicitly mapped.

---

## Priority Summary

| Priority | Count | Items |
|----------|-------|-------|
| 🔴 Critical | 6 | #1 (API key exposure), #3 (sync.clear), #4 (silent modal fail), #5 (memory leak), #6 (storage fallback miss), #20 (XSS) |
| 🟡 Logic | 6 | #2, #7, #8, #9, #11, #12 |
| 🟢 Enhancement | 17 | #10, #13–#19, #21–#30 |
