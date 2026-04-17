import { fetchAndMergeMetadata } from '../src/api.js';
import { addItem, getApiKeys } from '../src/storage.js';

// ── Context Menu Setup ──────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
        id: 'add-to-watchlist',
        title: 'Add to Watchlist',
        contexts: ['selection', 'page']
    });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId === 'add-to-watchlist') {
        const title = info.selectionText || tab.title || '';
        await handleAddToWatchlist({ title, type: 'movie', source: 'contextMenu' }, tab.id);
    }
});

// ── Message Listener ────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'ADD_TO_WATCHLIST') {
        handleAddToWatchlist(message.payload, sender.tab?.id)
            .then((result) => sendResponse({ success: true, result }))
            .catch((err) => sendResponse({ success: false, error: err.message }));
        return true; // keep channel open for async
    }

    if (message.type === 'CHECK_API_KEYS') {
        getApiKeys().then((keys) => {
            sendResponse({ hasOmdb: !!keys.omdbKey, hasTmdb: !!keys.tmdbKey });
        });
        return true;
    }

    if (message.type === 'FETCH_METADATA') {
        const { title, type } = message.payload;
        fetchAndMergeMetadata(title, type)
            .then((data) => sendResponse({ success: true, data }))
            .catch((err) => sendResponse({ success: false, error: err.message }));
        return true;
    }
});

// ── Core Add Logic ──────────────────────────────────────────────────────────
async function handleAddToWatchlist(payload, tabId) {
    const { title, type = 'movie' } = payload;
    if (!title) throw new Error('No title provided');

    // Fetch enriched metadata
    const item = await fetchAndMergeMetadata(title, type);
    const result = await addItem(item);

    // Notify content script with result
    if (tabId) {
        chrome.tabs.sendMessage(tabId, {
            type: 'WATCHLIST_RESULT',
            payload: { added: result.added, title: item.title }
        }).catch(() => { }); // tab may not have content script
    }

    return result;
}
