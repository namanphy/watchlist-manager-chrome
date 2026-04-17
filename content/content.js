/**
 * content.js — Floating pill approach for Watchlist button.
 * Works on ALL Google searches — with or without a Knowledge Panel.
 * Detects movie/TV/podcast via URL query keywords + Knowledge Panel signals.
 */

(function () {
    'use strict';

    let currentPill = null;

    // ── Boot ───────────────────────────────────────────────────────────────
    function init() {
        tryInject();

        // Re-run on Google SPA navigation (URL changes without page reload)
        let lastUrl = location.href;
        new MutationObserver(() => {
            if (location.href !== lastUrl) {
                lastUrl = location.href;
                currentPill?.remove();
                currentPill = null;
                setTimeout(tryInject, 600); // wait for DOM to settle
            } else {
                tryInject();
            }
        }).observe(document.body, { childList: true, subtree: true });
    }

    // ── Main injection logic ───────────────────────────────────────────────
    function tryInject() {
        if (currentPill) return; // already shown

        const detected = detectContent();
        if (!detected) return;

        currentPill = createPill(detected.title, detected.type);
        document.body.appendChild(currentPill);
    }

    // ── Detect movie/TV/podcast from page context ─────────────────────────
    function detectContent() {
        const q = new URLSearchParams(location.search).get('q') || '';
        const qLower = q.toLowerCase();

        // 1. Check Knowledge Panel subtitle (most reliable signal)
        const kpSubtypeEl =
            document.querySelector('[data-attrid="subtitle"]') ||
            document.querySelector('.qrShPb') ||
            document.querySelector('.wwUB2c') ||
            document.querySelector('.Yt2yLc');
        const kpText = (kpSubtypeEl?.textContent || '').toLowerCase();

        // 2. Check for entertainment-specific widgets on the page
        const hasRatingWidget =
            document.querySelector('[data-attrid*="rating"]') ||
            document.querySelector('[data-attrid*="film"]') ||
            document.querySelector('[data-attrid*="movie"]') ||
            document.querySelector('.KbY3Qb') || // RT widget
            document.querySelector('[data-attrid="hw:/collection/movies:year"]') ||
            document.querySelector('[class*="kp-header"]') ||
            document.querySelector('.kp-wholepage');

        // 3. Keyword matching on the search query
        const movieKws = [' movie', ' film', ' cinema', 'movies', 'films'];
        const tvKws = [' tv show', ' tv series', ' series', ' show', ' episode', ' season'];
        const podcastKws = [' podcast'];

        let type = null;
        let cleanedTitle = q;

        // KP-based type detection
        if (kpText.match(/\b(film|movie|motion picture)\b/)) { type = 'movie'; }
        else if (kpText.match(/\b(tv series|television|sitcom|miniseries|show)\b/)) { type = 'tv'; }
        else if (kpText.includes('podcast')) { type = 'podcast'; }

        // Rating widget present → almost certainly a movie/show
        if (!type && hasRatingWidget) { type = 'movie'; }

        // URL keyword fallback
        if (!type) {
            for (const kw of movieKws) {
                if (qLower.includes(kw)) {
                    type = 'movie';
                    cleanedTitle = q.replace(new RegExp(kw.trim(), 'gi'), '').trim();
                    break;
                }
            }
        }
        if (!type) {
            for (const kw of tvKws) {
                if (qLower.includes(kw)) {
                    type = 'tv';
                    cleanedTitle = q.replace(new RegExp(kw.trim(), 'gi'), '').trim();
                    break;
                }
            }
        }
        if (!type) {
            for (const kw of podcastKws) {
                if (qLower.includes(kw)) {
                    type = 'podcast';
                    cleanedTitle = q.replace(new RegExp(kw.trim(), 'gi'), '').trim();
                    break;
                }
            }
        }

        if (!type) return null;

        // Prefer Knowledge Panel title over cleaned query
        const kpTitle =
            document.querySelector('[data-attrid="title"]')?.textContent?.trim() ||
            document.querySelector('.qrShPb span')?.textContent?.trim();

        const title = cleanTitle(kpTitle || cleanedTitle || q);
        return { title, type };
    }

    function cleanTitle(str) {
        return str.replace(/\s+/g, ' ').trim().split(' (')[0].trim();
    }

    // ── Build the floating pill ─────────────────────────────────────────────
    function createPill(title, type) {
        const pill = document.createElement('div');
        pill.id = 'wl-floating-pill';

        const typeEmoji = type === 'tv' ? '📺' : type === 'podcast' ? '🎧' : '🎬';
        const typeLabel = type === 'tv' ? 'TV Show' : type === 'podcast' ? 'Podcast' : 'Movie';
        const shortTitle = title.length > 28 ? title.slice(0, 28) + '…' : title;

        pill.innerHTML = `
      <div class="wl-pill-top">
        <span class="wl-pill-icon">${typeEmoji}</span>
        <div class="wl-pill-text">
          <span class="wl-pill-type">${typeLabel}</span>
          <span class="wl-pill-title">${shortTitle}</span>
        </div>
        <button class="wl-pill-close" title="Dismiss">✕</button>
      </div>
      <button class="wl-pill-btn" id="wl-add-btn">
        <span id="wl-btn-label">＋ Add to Watchlist</span>
      </button>
    `;

        // Dismiss
        pill.querySelector('.wl-pill-close').addEventListener('click', (e) => {
            e.stopPropagation();
            pill.classList.add('wl-pill-exit');
            setTimeout(() => { pill.remove(); currentPill = null; }, 300);
        });

        // Add to watchlist
        pill.querySelector('#wl-add-btn').addEventListener('click', () => {
            const btn = pill.querySelector('#wl-add-btn');
            const label = pill.querySelector('#wl-btn-label');
            btn.disabled = true;
            label.textContent = '⏳ Adding…';

            chrome.runtime.sendMessage(
                { type: 'ADD_TO_WATCHLIST', payload: { title, type } },
                (response) => {
                    if (chrome.runtime.lastError || !response?.success) {
                        btn.disabled = false;
                        label.textContent = '＋ Add to Watchlist';
                        showToast('❌ Failed. Check API keys in Settings.', 'error');
                        return;
                    }
                    const { added, result } = response;
                    if (result?.added === false) {
                        label.textContent = '✓ Already in list';
                        btn.classList.add('wl-btn-already');
                        showToast(`"${title}" is already in your watchlist.`, 'info');
                    } else {
                        label.textContent = '✓ Added!';
                        btn.classList.add('wl-btn-done');
                        showToast(`✅ "${title}" added to your watchlist!`, 'success');
                    }
                    setTimeout(() => {
                        pill.classList.add('wl-pill-exit');
                        setTimeout(() => { pill.remove(); currentPill = null; }, 300);
                    }, 2000);
                }
            );
        });

        return pill;
    }

    // ── Toast notification ─────────────────────────────────────────────────
    function showToast(message, type = 'info') {
        document.querySelectorAll('.wl-toast').forEach((t) => t.remove());
        const toast = document.createElement('div');
        toast.className = `wl-toast ${type}`;
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => {
            toast.classList.add('fade-out');
            toast.addEventListener('animationend', () => toast.remove(), { once: true });
        }, 3200);
    }

    // ── Start ──────────────────────────────────────────────────────────────
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 400); // give Google time to render Knowledge Panel
    }
})();
