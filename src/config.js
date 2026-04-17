// API Configuration
export const OMDB_BASE = 'https://www.omdbapi.com/';
export const TMDB_BASE = 'https://api.themoviedb.org/3';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w300';
export const TMDB_REGION = 'US';

// Mood → TMDB Genre ID mapping
// TMDB genre IDs: https://developers.themoviedb.org/3/genres/get-movie-list
export const MOOD_GENRE_MAP = {
  happy: {
    label: 'Happy',
    emoji: '😄',
    genres: ['Comedy', 'Animation', 'Family', 'Adventure'],
    tmdbIds: [35, 16, 10751, 12],
    description: 'Feel-good films & shows'
  },
  thrilled: {
    label: 'Thrilled',
    emoji: '🤩',
    genres: ['Action', 'Thriller', 'Adventure', 'Science Fiction'],
    tmdbIds: [28, 53, 12, 878],
    description: 'High-octane excitement'
  },
  sad: {
    label: 'Sad',
    emoji: '😢',
    genres: ['Drama', 'Romance'],
    tmdbIds: [18, 10749],
    description: 'Emotional & heartfelt stories'
  },
  scared: {
    label: 'Scared',
    emoji: '😱',
    genres: ['Horror', 'Mystery', 'Thriller'],
    tmdbIds: [27, 9648, 53],
    description: 'For a good scare'
  },
  inspired: {
    label: 'Inspired',
    emoji: '✨',
    genres: ['Documentary', 'History', 'Biography'],
    tmdbIds: [99, 36],
    description: 'True stories that move you'
  },
  romantic: {
    label: 'Romantic',
    emoji: '💕',
    genres: ['Romance', 'Drama', 'Comedy'],
    tmdbIds: [10749, 18, 35],
    description: 'Love is in the air'
  },
  adventurous: {
    label: 'Adventurous',
    emoji: '🧭',
    genres: ['Adventure', 'Fantasy', 'Science Fiction'],
    tmdbIds: [12, 14, 878],
    description: 'Worlds beyond your own'
  },
  relaxed: {
    label: 'Relaxed',
    emoji: '😌',
    genres: ['Animation', 'Family', 'Comedy', 'Documentary'],
    tmdbIds: [16, 10751, 35, 99],
    description: 'Easy-going & chill'
  }
};

// Status options for watchlist items
export const STATUS = {
  WANT_TO_WATCH: 'want_to_watch',
  WATCHING: 'watching',
  WATCHED: 'watched'
};

export const STATUS_LABELS = {
  want_to_watch: '📌 Want to Watch',
  watching: '▶️ Watching',
  watched: '✅ Watched'
};

// Content types
export const CONTENT_TYPES = {
  MOVIE: 'movie',
  TV: 'tv',
  PODCAST: 'podcast'
};
