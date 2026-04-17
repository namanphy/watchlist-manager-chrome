import { OMDB_BASE, TMDB_BASE, TMDB_IMAGE_BASE, TMDB_REGION } from './config.js';
import { getApiKeys } from './storage.js';

/**
 * Search OMDB for a title. Returns RT scores, plot, year, type.
 * @param {string} title
 * @param {string} type - 'movie' | 'series' | '' (any)
 */
export async function searchOMDB(title, type = '') {
    const { omdbKey } = await getApiKeys();
    if (!omdbKey) return null;

    const params = new URLSearchParams({
        apikey: omdbKey,
        t: title,
        plot: 'short',
        r: 'json'
    });
    if (type === 'movie') params.set('type', 'movie');
    else if (type === 'tv') params.set('type', 'series');

    try {
        const res = await fetch(`${OMDB_BASE}?${params}`);
        const data = await res.json();
        if (data.Response === 'False') return null;

        // Extract Rotten Tomatoes ratings
        let rtTomatometer = null;
        let rtAudience = null;
        if (data.Ratings) {
            const rt = data.Ratings.find((r) => r.Source === 'Rotten Tomatoes');
            if (rt) rtTomatometer = rt.Value; // e.g. "87%"
        }

        return {
            imdbId: data.imdbID,
            title: data.Title,
            year: data.Year,
            type: data.Type === 'series' ? 'tv' : data.Type, // normalize
            plot: data.Plot,
            poster: data.Poster !== 'N/A' ? data.Poster : null,
            imdbRating: data.imdbRating !== 'N/A' ? data.imdbRating : null,
            rtTomatometer,
            rtAudience,
            director: data.Director !== 'N/A' ? data.Director : null,
            actors: data.Actors !== 'N/A' ? data.Actors : null,
            runtime: data.Runtime !== 'N/A' ? data.Runtime : null,
            rated: data.Rated !== 'N/A' ? data.Rated : null,
            country: data.Country !== 'N/A' ? data.Country : null,
            awards: data.Awards !== 'N/A' ? data.Awards : null
        };
    } catch (e) {
        console.error('[OMDB Error]', e);
        return null;
    }
}

/**
 * Search TMDB for a title. Returns genres, poster, streaming providers.
 * @param {string} title
 * @param {string} type - 'movie' | 'tv'
 */
export async function searchTMDB(title, type = 'movie') {
    const { tmdbKey } = await getApiKeys();
    if (!tmdbKey) return null;

    try {
        const endpoint = type === 'tv' ? 'tv' : 'movie';
        const searchRes = await fetch(
            `${TMDB_BASE}/search/${endpoint}?api_key=${tmdbKey}&query=${encodeURIComponent(title)}&include_adult=false`
        );
        const searchData = await searchRes.json();
        if (!searchData.results || searchData.results.length === 0) return null;

        const item = searchData.results[0];
        const tmdbId = item.id;

        // Get streaming providers
        const providers = await getStreamingProviders(tmdbId, type, tmdbKey);

        // Get genres
        const genreRes = await fetch(
            `${TMDB_BASE}/${endpoint}/${tmdbId}?api_key=${tmdbKey}`
        );
        const genreData = await genreRes.json();

        return {
            tmdbId,
            genres: genreData.genres ? genreData.genres.map((g) => g.name) : [],
            genreIds: item.genre_ids || [],
            poster: item.poster_path ? `${TMDB_IMAGE_BASE}${item.poster_path}` : null,
            backdrop: item.backdrop_path
                ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}`
                : null,
            overview: item.overview,
            voteAverage: item.vote_average,
            popularity: item.popularity,
            streamingProviders: providers,
            originalLanguage: item.original_language,
            releaseDate: item.release_date || item.first_air_date
        };
    } catch (e) {
        console.error('[TMDB Error]', e);
        return null;
    }
}

/**
 * Get streaming platforms for a title via TMDB /watch/providers.
 */
export async function getStreamingProviders(tmdbId, type, tmdbKey) {
    try {
        const endpoint = type === 'tv' ? 'tv' : 'movie';
        const res = await fetch(
            `${TMDB_BASE}/${endpoint}/${tmdbId}/watch/providers?api_key=${tmdbKey}`
        );
        const data = await res.json();
        const regionData = data.results?.[TMDB_REGION];
        if (!regionData) return [];

        const allProviders = [
            ...(regionData.flatrate || []),
            ...(regionData.rent || []).map((p) => ({ ...p, accessType: 'rent' })),
            ...(regionData.buy || []).map((p) => ({ ...p, accessType: 'buy' }))
        ];

        // Deduplicate by provider_id
        const seen = new Set();
        return allProviders
            .filter((p) => {
                if (seen.has(p.provider_id)) return false;
                seen.add(p.provider_id);
                return true;
            })
            .map((p) => ({
                id: p.provider_id,
                name: p.provider_name,
                logo: p.logo_path
                    ? `https://image.tmdb.org/t/p/w45${p.logo_path}`
                    : null,
                accessType: p.accessType || 'stream',
                link: regionData.link || null
            }))
            .slice(0, 8); // max 8 platforms
    } catch (e) {
        return [];
    }
}

/**
 * Merge OMDB + TMDB data into a unified watchlist item object.
 * @param {string} title
 * @param {string} type - 'movie' | 'tv'
 */
export async function fetchAndMergeMetadata(title, type = 'movie') {
    const [omdb, tmdb] = await Promise.all([
        searchOMDB(title, type),
        searchTMDB(title, type)
    ]);

    const id = omdb?.imdbId || tmdb?.tmdbId?.toString() || `manual_${Date.now()}`;

    return {
        id,
        title: omdb?.title || title,
        type,
        year: omdb?.year || tmdb?.releaseDate?.split('-')[0] || '',
        plot: omdb?.plot || tmdb?.overview || '',
        poster: omdb?.poster || tmdb?.poster || null,
        backdrop: tmdb?.backdrop || null,
        genres: tmdb?.genres || [],
        genreIds: tmdb?.genreIds || [],
        imdbId: omdb?.imdbId || null,
        tmdbId: tmdb?.tmdbId || null,
        imdbRating: omdb?.imdbRating || null,
        rtTomatometer: omdb?.rtTomatometer || null,
        rtAudience: omdb?.rtAudience || null,
        voteAverage: tmdb?.voteAverage || null,
        streamingProviders: tmdb?.streamingProviders || [],
        director: omdb?.director || null,
        actors: omdb?.actors || null,
        runtime: omdb?.runtime || null,
        rated: omdb?.rated || null,
        awards: omdb?.awards || null,
        country: omdb?.country || null,
        language: tmdb?.originalLanguage || null
    };
}

/**
 * Fetch trending titles from TMDB for Discover when watchlist is empty.
 */
export async function fetchTrendingByGenre(genreIds, type = 'movie', language = '', region = '') {
    const { tmdbKey } = await getApiKeys();
    if (!tmdbKey || !genreIds.length) return [];

    try {
        const endpoint = type === 'tv' ? 'tv' : 'movie';
        // Randomize page to get different results every time
        const randomPage = Math.floor(Math.random() * 5) + 1;
        const params = new URLSearchParams({
            api_key: tmdbKey,
            with_genres: genreIds.join('|'),
            sort_by: 'popularity.desc',
            'vote_count.gte': '100',
            page: randomPage.toString()
        });
        if (language) params.set('with_original_language', language);
        if (region) params.set('region', region);
        const res = await fetch(`${TMDB_BASE}/discover/${endpoint}?${params}`);
        const data = await res.json();

        // Shuffle the results array
        const results = (data.results || []).sort(() => Math.random() - 0.5);

        return results.slice(0, 10).map((item) => ({
            id: `tmdb_${item.id}`,
            tmdbId: item.id,
            title: item.title || item.name,
            type,
            year: (item.release_date || item.first_air_date || '').split('-')[0],
            plot: item.overview,
            poster: item.poster_path ? `${TMDB_IMAGE_BASE}${item.poster_path}` : null,
            genreIds: item.genre_ids || [],
            voteAverage: item.vote_average,
            streamingProviders: []
        }));
    } catch (e) {
        return [];
    }
}
