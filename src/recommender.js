import { MOOD_GENRE_MAP, STATUS } from './config.js';

/**
 * Parse numeric score from RT string like "87%" → 87
 */
function parseScore(scoreStr) {
    if (!scoreStr) return 0;
    return parseInt(scoreStr.replace('%', ''), 10) || 0;
}

/**
 * Get a relevance score for an item given a mood (based on genre overlap).
 * @param {Object} item - watchlist item
 * @param {string} mood - key from MOOD_GENRE_MAP
 * @returns {number} 0–100 relevance
 */
function getMoodRelevance(item, mood) {
    const moodData = MOOD_GENRE_MAP[mood];
    if (!moodData) return 0;

    const itemGenres = (item.genres || []).map((g) => g.toLowerCase());
    const itemGenreIds = item.genreIds || [];

    // Check name overlap
    const nameOverlap = moodData.genres.filter((g) =>
        itemGenres.includes(g.toLowerCase())
    ).length;

    // Check TMDB ID overlap
    const idOverlap = moodData.tmdbIds.filter((id) =>
        itemGenreIds.includes(id)
    ).length;

    const totalGenres = moodData.genres.length;
    const relevance = ((nameOverlap + idOverlap) / (totalGenres * 2)) * 100;
    return relevance;
}

/**
 * Score an item for recommendation quality (RT score + IMDB + TMDB).
 */
function qualityScore(item) {
    const rt = parseScore(item.rtTomatometer);
    const imdb = parseFloat(item.imdbRating || 0) * 10; // scale to 100
    const tmdb = (item.voteAverage || 0) * 10; // scale to 100
    // Weighted average — RT carries most weight
    return rt * 0.5 + imdb * 0.3 + tmdb * 0.2;
}

/**
 * Get mood-filtered + quality-sorted recommendations from the watchlist.
 * Only considers items that are NOT yet "watched".
 * @param {string} mood
 * @param {Array} watchlist
 * @param {number} limit
 * @returns {Array}
 */
export function recommend(mood, watchlist, limit = 5) {
    const unwatched = watchlist.filter((i) => i.status !== STATUS.WATCHED);

    // Score each item
    const scored = unwatched.map((item) => ({
        ...item,
        _moodScore: getMoodRelevance(item, mood),
        _qualityScore: qualityScore(item),
        _totalScore: getMoodRelevance(item, mood) * 0.6 + qualityScore(item) * 0.4
    }));

    // If mood produces results, return mood-filtered sorted by quality
    const moodFiltered = scored
        .filter((i) => i._moodScore > 0)
        .sort((a, b) => b._totalScore - a._totalScore);

    if (moodFiltered.length > 0) return moodFiltered.slice(0, limit);

    // Fallback: return highest-quality unwatched items
    return scored.sort((a, b) => b._qualityScore - a._qualityScore).slice(0, limit);
}

/**
 * Get the single best recommendation for a mood.
 * Returns null if watchlist is empty.
 * @param {string} mood
 * @param {Array} watchlist
 * @returns {Object|null}
 */
export function getTopPick(mood, watchlist) {
    const results = recommend(mood, watchlist, 1);
    return results[0] || null;
}

/**
 * Check if an item matches a given mood.
 * @param {Object} item
 * @param {string} mood
 * @returns {boolean}
 */
export function itemMatchesMood(item, mood) {
    return getMoodRelevance(item, mood) > 0;
}

/**
 * Keyword-based search for natural language queries in the watchlist.
 * Matches against title, plot, and genres.
 * @param {string} query
 * @param {Array} list
 * @returns {Array}
 */
export function searchByDescription(query, list) {
    if (!query) return list;
    const keywords = query.toLowerCase().split(/\s+/).filter(k => k.length > 2);
    if (!keywords.length) return list;

    return list.map(item => {
        let score = 0;
        const title = (item.title || '').toLowerCase();
        const plot = (item.plot || '').toLowerCase();
        const genres = (item.genres || []).map(g => g.toLowerCase());

        keywords.forEach(kw => {
            if (title.includes(kw)) score += 10;
            if (plot.includes(kw)) score += 5;
            if (genres.some(g => g.includes(kw))) score += 8;
        });

        return { ...item, _searchScore: score };
    })
        .filter(item => item._searchScore > 0)
        .sort((a, b) => b._searchScore - a._searchScore);
}

/**
 * Get all genres present in the watchlist (for filter chips).
 * @param {Array} watchlist
 * @returns {string[]}
 */
export function getAllGenres(watchlist) {
    const genreSet = new Set();
    watchlist.forEach((item) => {
        (item.genres || []).forEach((g) => genreSet.add(g));
    });
    return Array.from(genreSet).sort();
}
