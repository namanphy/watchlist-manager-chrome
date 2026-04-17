import { STATUS } from './config.js';

const STORAGE_KEY = 'watchlist_items';

/**
 * Returns the appropriate storage area (sync preferred, local fallback).
 */
function getStorage() {
    return chrome.storage.sync;
}

/**
 * Fetch the full watchlist array.
 * @returns {Promise<Array>}
 */
export async function getWatchlist() {
    return new Promise((resolve) => {
        getStorage().get([STORAGE_KEY], (result) => {
            resolve(result[STORAGE_KEY] || []);
        });
    });
}

/**
 * Save the full watchlist array.
 * @param {Array} items
 */
async function saveWatchlist(items) {
    return new Promise((resolve, reject) => {
        getStorage().set({ [STORAGE_KEY]: items }, () => {
            if (chrome.runtime.lastError) {
                // Sync quota exceeded — fall back to local
                chrome.storage.local.set({ [STORAGE_KEY]: items }, resolve);
            } else {
                resolve();
            }
        });
    });
}

/**
 * Add a new item to the watchlist.
 * @param {Object} item
 */
export async function addItem(item) {
    const list = await getWatchlist();
    // Avoid duplicates by imdbID or generated id
    const exists = list.some((i) => i.id === item.id);
    if (exists) return { added: false, item };
    const newItem = {
        ...item,
        status: STATUS.WANT_TO_WATCH,
        addedAt: Date.now()
    };
    list.unshift(newItem);
    await saveWatchlist(list);
    return { added: true, item: newItem };
}

/**
 * Remove an item by its id.
 * @param {string} id
 */
export async function removeItem(id) {
    const list = await getWatchlist();
    const filtered = list.filter((i) => i.id !== id);
    await saveWatchlist(filtered);
}

/**
 * Update the status of a watchlist item.
 * @param {string} id
 * @param {string} status
 */
export async function updateStatus(id, status) {
    const list = await getWatchlist();
    const updated = list.map((i) => (i.id === id ? { ...i, status } : i));
    await saveWatchlist(updated);
}

/**
 * Update any fields on a watchlist item.
 * @param {string} id
 * @param {Object} fields
 */
export async function updateItem(id, fields) {
    const list = await getWatchlist();
    const updated = list.map((i) => (i.id === id ? { ...i, ...fields } : i));
    await saveWatchlist(updated);
}

/**
 * Get/set API keys in local storage.
 */
export async function getApiKeys() {
    return new Promise((resolve) => {
        chrome.storage.local.get(['omdb_key', 'tmdb_key'], (result) => {
            resolve({ omdbKey: result.omdb_key || '', tmdbKey: result.tmdb_key || '' });
        });
    });
}

export async function saveApiKeys(omdbKey, tmdbKey) {
    return new Promise((resolve) => {
        chrome.storage.local.set({ omdb_key: omdbKey, tmdb_key: tmdbKey }, resolve);
    });
}
