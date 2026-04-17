/**
 * popup.js — Main controller for the Watchlist Manager extension popup.
 * Uses ES modules; all imports reference the src/ directory via relative paths.
 */

import { MOOD_GENRE_MAP, STATUS, STATUS_LABELS, CONTENT_TYPES } from '../src/config.js';
import {
    getWatchlist, removeItem, updateStatus, getApiKeys, saveApiKeys
} from '../src/storage.js';
import { fetchAndMergeMetadata, getStreamingProviders } from '../src/api.js';
import { recommend, getAllGenres, searchByDescription } from '../src/recommender.js';

// ── State ──────────────────────────────────────────────────────────────────
let watchlist = [];
let activeStatus = 'all';
let activeType = 'all';
let activeGenre = null;
let searchQuery = '';
let selectedMood = null;

// ── DOM refs ───────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

// ── Boot ───────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    watchlist = await getWatchlist();
    setupTabs();
    setupMyList();
    setupDiscover();
    await setupSettings();
    setupModal();
    renderList();
});

// ════════════════════════════════════════════
// TABS
// ════════════════════════════════════════════
function setupTabs() {
    document.querySelectorAll('.tab').forEach((tab) => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.tab').forEach((t) => {
                t.classList.remove('active');
                t.setAttribute('aria-selected', 'false');
            });
            document.querySelectorAll('.tab-content').forEach((p) => p.classList.remove('active'));

            tab.classList.add('active');
            tab.setAttribute('aria-selected', 'true');
            const panel = $('panel-' + tab.dataset.tab);
            if (panel) panel.classList.add('active');

            // Refresh list on every My List tab visit
            if (tab.dataset.tab === 'mylist') {
                getWatchlist().then((wl) => { watchlist = wl; renderList(); });
            }
        });
    });
}

// ════════════════════════════════════════════
// MY LIST
// ════════════════════════════════════════════
function setupMyList() {
    // Search
    $('searchInput').addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        renderList();
    });

    // Status pills
    $('statusPills').addEventListener('click', (e) => {
        const pill = e.target.closest('.pill');
        if (!pill) return;
        document.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        activeStatus = pill.dataset.status;
        renderList();
    });

    // Type chips
    $('typeRow').addEventListener('click', (e) => {
        const chip = e.target.closest('.type-chip');
        if (!chip) return;
        document.querySelectorAll('.type-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        activeType = chip.dataset.type;
        renderList();
    });
}

function renderGenreChips() {
    const genres = getAllGenres(watchlist);
    const container = $('genreChips');
    container.innerHTML = '';
    if (!genres.length) { container.style.display = 'none'; return; }
    container.style.display = 'flex';

    const allBtn = createGenreChip('All genres', null);
    if (!activeGenre) allBtn.classList.add('active');
    container.appendChild(allBtn);

    genres.forEach((g) => {
        const btn = createGenreChip(g, g);
        if (activeGenre === g) btn.classList.add('active');
        container.appendChild(btn);
    });
}

function createGenreChip(label, value) {
    const btn = document.createElement('button');
    btn.className = 'genre-chip';
    btn.textContent = label;
    btn.addEventListener('click', () => {
        activeGenre = value;
        document.querySelectorAll('.genre-chip').forEach((c) => c.classList.remove('active'));
        btn.classList.add('active');
        renderList();
    });
    return btn;
}

function getFilteredList() {
    let filtered = watchlist.filter((item) => {
        if (activeStatus !== 'all' && item.status !== activeStatus) return false;
        if (activeType !== 'all' && item.type !== activeType) return false;
        if (activeGenre && !(item.genres || []).includes(activeGenre)) return false;
        return true;
    });

    if (searchQuery) {
        filtered = searchByDescription(searchQuery, filtered);
    }

    return filtered;
}

function renderList() {
    renderGenreChips();
    const container = $('cardsContainer');
    const filtered = getFilteredList();

    // Preserve empty state element
    let emptyState = $('emptyState');
    if (!emptyState) {
        emptyState = document.createElement('div');
        emptyState.id = 'emptyState';
        emptyState.className = 'empty-state';
        emptyState.innerHTML = `<span class="empty-icon">🍿</span><p class="empty-title">No results</p><p class="empty-sub">Try adjusting your filters</p>`;
    }

    container.innerHTML = '';

    if (!filtered.length) {
        container.appendChild(emptyState);
        return;
    }

    filtered.forEach((item) => {
        container.appendChild(buildCard(item));
    });
}

function buildCard(item) {
    const card = document.createElement('div');
    card.className = 'card';
    card.dataset.id = item.id;

    // Poster
    const posterEl = item.poster
        ? Object.assign(document.createElement('img'), {
            src: item.poster, alt: item.title, className: 'card-poster'
        })
        : Object.assign(document.createElement('div'), {
            className: 'card-poster-placeholder',
            textContent: item.type === 'tv' ? '📺' : item.type === 'podcast' ? '🎧' : '🎬'
        });

    // Info
    const info = document.createElement('div');
    info.className = 'card-info';

    // Title
    const titleEl = document.createElement('div');
    titleEl.className = 'card-title';
    titleEl.title = item.title;
    titleEl.textContent = item.title;

    // Meta row
    const meta = document.createElement('div');
    meta.className = 'card-meta';
    const typeBadge = document.createElement('span');
    typeBadge.className = 'card-type-badge';
    typeBadge.textContent = item.type === 'tv' ? '📺 TV' : item.type === 'podcast' ? '🎧 Pod' : '🎬 Film';
    meta.appendChild(typeBadge);
    if (item.year) meta.insertAdjacentText('beforeend', item.year);

    // Ratings
    const ratings = document.createElement('div');
    ratings.className = 'card-ratings';

    if (item.rtTomatometer) {
        const rt = document.createElement('span');
        rt.className = 'rating-chip rating-rt';
        rt.innerHTML = `🍅 ${item.rtTomatometer}`;
        ratings.appendChild(rt);
    }
    if (item.imdbRating) {
        const imdb = document.createElement('span');
        imdb.className = 'rating-chip rating-imdb';
        imdb.innerHTML = `⭐ ${item.imdbRating}`;
        ratings.appendChild(imdb);
    }

    // Extra Meta (Language, Rated, Runtime)
    const extraMeta = document.createElement('div');
    extraMeta.className = 'card-extra-meta';

    if (item.language) {
        const lang = document.createElement('span');
        lang.className = 'meta-chip lang';
        lang.textContent = item.language.toUpperCase();
        extraMeta.appendChild(lang);
    }
    if (item.rated && item.rated !== 'N/A') {
        const rated = document.createElement('span');
        rated.className = 'meta-chip rated';
        rated.textContent = item.rated;
        extraMeta.appendChild(rated);
    }
    if (item.runtime && item.runtime !== 'N/A') {
        const runtime = document.createElement('span');
        runtime.className = 'meta-chip runtime';
        runtime.textContent = item.runtime;
        extraMeta.appendChild(runtime);
    }

    // Director
    let directorEl = null;
    if (item.director && item.director !== 'N/A') {
        directorEl = document.createElement('div');
        directorEl.className = 'card-director';
        directorEl.textContent = `Dir: ${item.director}`;
    }

    // Genres
    const genresEl = document.createElement('div');
    genresEl.className = 'card-genres';
    genresEl.textContent = (item.genres || []).join(' · ');

    // Streaming
    const streaming = document.createElement('div');
    streaming.className = 'card-streaming';
    (item.streamingProviders || []).slice(0, 4).forEach((p) => {
        if (p.logo) {
            const logo = Object.assign(document.createElement('img'), {
                src: p.logo, alt: p.name, title: p.name, className: 'streaming-logo'
            });
            streaming.appendChild(logo);
        } else {
            const name = Object.assign(document.createElement('span'), {
                className: 'streaming-name',
                textContent: p.name
            });
            streaming.appendChild(name);
        }
    });

    info.appendChild(titleEl);
    info.appendChild(meta);
    if (ratings.children.length) info.appendChild(ratings);
    if (extraMeta.children.length) info.appendChild(extraMeta);
    if (directorEl) info.appendChild(directorEl);
    if (item.genres?.length) info.appendChild(genresEl);
    if (item.streamingProviders?.length) info.appendChild(streaming);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const statusSelect = document.createElement('select');
    statusSelect.className = 'status-select';
    Object.entries(STATUS_LABELS).forEach(([val, label]) => {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label;
        if (val === item.status) opt.selected = true;
        statusSelect.appendChild(opt);
    });
    statusSelect.addEventListener('change', async (e) => {
        await updateStatus(item.id, e.target.value);
        watchlist = await getWatchlist();
        renderList();
    });

    const removeBtn = document.createElement('button');
    removeBtn.className = 'remove-btn';
    removeBtn.title = 'Remove from watchlist';
    removeBtn.textContent = '✕';
    removeBtn.addEventListener('click', async () => {
        card.style.opacity = '0.4';
        await removeItem(item.id);
        watchlist = await getWatchlist();
        renderList();
    });

    actions.appendChild(statusSelect);
    actions.appendChild(removeBtn);

    card.appendChild(posterEl);
    card.appendChild(info);
    card.appendChild(actions);

    return card;
}

// ════════════════════════════════════════════
// DISCOVER
// ════════════════════════════════════════════
function setupDiscover() {
    const moodGrid = $('moodGrid');

    Object.entries(MOOD_GENRE_MAP).forEach(([key, mood]) => {
        const btn = document.createElement('button');
        btn.className = 'mood-btn';
        btn.dataset.mood = key;
        btn.innerHTML = `<span class="mood-emoji">${mood.emoji}</span><span>${mood.label}</span>`;
        btn.addEventListener('click', () => {
            moodGrid.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('selected'));
            btn.classList.add('selected');
            selectedMood = key;
            $('discoverSearch').value = ''; // Clear search if mood selected
            $('recommendBtn').disabled = false;
            $('recommendResult').classList.add('hidden');
        });
        moodGrid.appendChild(btn);
    });

    $('discoverSearch').addEventListener('input', (e) => {
        const val = e.target.value.trim();
        if (val) {
            moodGrid.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('selected'));
            selectedMood = null;
            $('recommendBtn').disabled = false;
        } else if (!selectedMood) {
            $('recommendBtn').disabled = true;
        }
    });

    $('recommendBtn').addEventListener('click', async () => {
        const searchVal = $('discoverSearch').value.trim();
        if (!selectedMood && !searchVal) return;

        const btn = $('recommendBtn');
        btn.disabled = true;
        btn.innerHTML = '<span>⏳ Finding…</span>';

        // Refresh watchlist first
        const wl = await getWatchlist();
        let pick = null;

        if (searchVal) {
            // Natural Language Search in Watchlist first
            const localResults = searchByDescription(searchVal, wl.filter(i => i.status !== STATUS.WATCHED));
            if (localResults.length) {
                pick = localResults[0];
            }
        } else if (selectedMood) {
            const picks = recommend(selectedMood, wl, 3);
            pick = picks[0];
        }

        // If no local pick, fetch from TMDB
        if (!pick) {
            const { fetchTrendingByGenre, searchTMDB, fetchAndMergeMetadata } = await import('../src/api.js');

            if (searchVal) {
                // Search TMDB directly with the description
                const tmdbResults = await searchTMDB(searchVal, 'movie');
                if (tmdbResults) {
                    pick = await fetchAndMergeMetadata(tmdbResults.title, 'movie');
                }
            } else if (selectedMood) {
                const genreIds = MOOD_GENRE_MAP[selectedMood].tmdbIds;
                const lang = $('discoverLang').value;
                const region = $('discoverRegion').value;
                const trending = await fetchTrendingByGenre(genreIds, 'movie', lang, region);
                if (trending.length) {
                    pick = trending[0];
                    // Try to enrich with OMDB
                    const fullItem = await fetchAndMergeMetadata(pick.title, pick.type);
                    pick = { ...pick, ...fullItem };
                }
            }
        } else {
            // Enrich streaming if missing
            if (!pick.streamingProviders?.length && pick.tmdbId) {
                const { tmdbKey } = await getApiKeys();
                if (tmdbKey) {
                    pick.streamingProviders = await getStreamingProviders(pick.tmdbId, pick.type, tmdbKey);
                }
            }
        }

        btn.disabled = false;
        btn.innerHTML = '<span class="recommend-btn-icon">✨</span><span>Recommend Me Something</span>';

        if (!pick) {
            $('recommendResult').classList.remove('hidden');
            $('resultCard').innerHTML = `<div style="padding:16px;text-align:center;color:var(--muted)">No recommendations found. Add more items or enter API keys in Settings.</div>`;
            return;
        }

        renderResultCard(pick);
    });
}

function renderResultCard(item) {
    const card = $('resultCard');
    card.innerHTML = '';

    if (item.backdrop) {
        const backdrop = Object.assign(document.createElement('img'), {
            src: item.backdrop, alt: item.title, className: 'result-backdrop'
        });
        card.appendChild(backdrop);
    }

    const body = document.createElement('div');
    body.className = 'result-body';

    const title = document.createElement('div');
    title.className = 'result-title';
    title.textContent = `${item.title}${item.year ? ` (${item.year})` : ''}`;

    const plot = document.createElement('div');
    plot.className = 'result-plot';
    plot.textContent = item.plot || item.overview || '';

    const ratings = document.createElement('div');
    ratings.className = 'result-ratings';
    if (item.rtTomatometer) {
        ratings.innerHTML += `<span class="rating-chip rating-rt">🍅 ${item.rtTomatometer}</span>`;
    }
    if (item.imdbRating) {
        ratings.innerHTML += `<span class="rating-chip rating-imdb">⭐ ${item.imdbRating}</span>`;
    }
    if (item.voteAverage) {
        ratings.innerHTML += `<span class="rating-chip" style="background:rgba(16,185,129,0.15);color:#34d399;border:1px solid rgba(16,185,129,0.3)">TMDB ${item.voteAverage.toFixed(1)}</span>`;
    }

    body.appendChild(title);
    if (item.plot || item.overview) body.appendChild(plot);
    if (ratings.children.length) body.appendChild(ratings);

    // Streaming
    const providers = item.streamingProviders || [];
    if (providers.length) {
        const platformRow = document.createElement('div');
        platformRow.className = 'result-platforms';
        const label = document.createElement('span');
        label.className = 'result-platforms-label';
        label.textContent = 'Watch on:';
        platformRow.appendChild(label);
        providers.slice(0, 5).forEach((p) => {
            if (p.logo) {
                const logo = Object.assign(document.createElement('img'), {
                    src: p.logo, alt: p.name, title: p.name, className: 'streaming-logo'
                });
                if (p.link) {
                    const a = document.createElement('a');
                    a.href = p.link;
                    a.target = '_blank';
                    a.appendChild(logo);
                    platformRow.appendChild(a);
                } else {
                    platformRow.appendChild(logo);
                }
            } else {
                platformRow.insertAdjacentHTML('beforeend', `<span class="streaming-name">${p.name}</span>`);
            }
        });
        body.appendChild(platformRow);
    } else {
        body.insertAdjacentHTML(
            'beforeend',
            `<div style="font-size:11px;color:var(--muted)">Streaming info unavailable — add your TMDB key in Settings</div>`
        );
    }

    card.appendChild(body);
    $('recommendResult').classList.remove('hidden');
}

// ════════════════════════════════════════════
// SETTINGS
// ════════════════════════════════════════════
async function setupSettings() {
    const { omdbKey, tmdbKey } = await getApiKeys();
    if (omdbKey) $('omdbKey').value = omdbKey;
    if (tmdbKey) $('tmdbKey').value = tmdbKey;

    $('saveKeysBtn').addEventListener('click', async () => {
        const omdb = $('omdbKey').value.trim();
        const tmdb = $('tmdbKey').value.trim();
        await saveApiKeys(omdb, tmdb);
        const status = $('saveStatus');
        status.className = 'save-status ok';
        status.textContent = '✓ Keys saved!';
        setTimeout(() => { status.textContent = ''; }, 3000);
    });

    $('clearDataBtn').addEventListener('click', async () => {
        if (!confirm('Delete your entire watchlist? This cannot be undone.')) return;
        await new Promise((res) => chrome.storage.sync.clear(res));
        await new Promise((res) => chrome.storage.local.remove(['watchlist_items'], res));
        watchlist = [];
        renderList();
        const status = $('saveStatus');
        status.className = 'save-status ok';
        status.textContent = '✓ Watchlist cleared.';
        setTimeout(() => { status.textContent = ''; }, 3000);
    });
}

// ════════════════════════════════════════════
// MANUAL ADD MODAL
// ════════════════════════════════════════════
function setupModal() {
    const overlay = $('modalOverlay');
    const open = () => overlay.classList.remove('hidden');
    const close = () => { overlay.classList.add('hidden'); $('manualTitle').value = ''; };

    $('addManualBtn').addEventListener('click', open);
    $('modalClose').addEventListener('click', close);
    $('modalCancel').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    // Show/hide podcast-only fields
    $('manualType').addEventListener('change', (e) => {
        $('podcastFields').classList.toggle('hidden', e.target.value !== 'podcast');
    });

    $('modalAdd').addEventListener('click', async () => {
        const title = $('manualTitle').value.trim();
        const type = $('manualType').value;
        if (!title) { $('manualTitle').focus(); return; }

        const addBtn = $('modalAdd');
        addBtn.disabled = true;
        $('modalAddLabel').textContent = 'Adding…';

        try {
            let item;
            if (type === 'podcast') {
                const { addItem } = await import('../src/storage.js');
                item = {
                    id: `podcast_${Date.now()}`,
                    title,
                    type: 'podcast',
                    year: '',
                    plot: $('podcastNote')?.value?.trim() || '',
                    poster: null,
                    genres: ['Podcast'],
                    genreIds: [],
                    streamingProviders: [],
                    link: $('podcastLink')?.value?.trim() || null
                };
                await addItem(item);
            } else {
                await chrome.runtime.sendMessage({
                    type: 'ADD_TO_WATCHLIST',
                    payload: { title, type }
                });
            }

            watchlist = await getWatchlist();
            renderList();
            close();
        } catch (e) {
            console.error(e);
        } finally {
            addBtn.disabled = false;
            $('modalAddLabel').textContent = 'Add';
        }
    });
}
