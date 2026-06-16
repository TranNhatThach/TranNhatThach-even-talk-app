// Global State
let releaseEntries = []; // Raw entries from Flask
let parsedUpdates = []; // Structured sub-updates
let currentFilteredUpdates = []; // Stored active updates for CSV export
let activeFilters = {
    type: 'all',
    search: ''
};
let activeDateFilter = {
    type: 'all',
    start: null,
    end: null
};
let currentEditUpdate = null; // Currently editing update in modal

// Starred, Read, and Batch state
let starredIds = JSON.parse(localStorage.getItem('starred_ids') || '[]');
let readIds = JSON.parse(localStorage.getItem('read_ids') || '[]');
let selectedUpdateIds = new Set();
let loadedDatesCount = 5; // Start with showing 5 dates (Infinite scroll)
const datesIncrement = 5;

// DOM Elements
const notesContainer = document.getElementById('notes-container');
const errorState = document.getElementById('error-state');
const errorMessage = document.getElementById('error-message');
const emptyState = document.getElementById('empty-state');
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');
const retryBtn = document.getElementById('retry-btn');
const exportCsvBtn = document.getElementById('export-csv-btn');
const lastUpdatedSpan = document.getElementById('last-updated');
const searchInput = document.getElementById('search-input');
const headerThemeCheckbox = document.getElementById('header-theme-checkbox');

// Filter count elements
const countAll = document.getElementById('count-all');
const countFeature = document.getElementById('count-feature');
const countIssue = document.getElementById('count-issue');
const countDeprecation = document.getElementById('count-deprecation');
const countOther = document.getElementById('count-other');
const countStarred = document.getElementById('count-starred');

// Date filter elements
const dateRangeSelect = document.getElementById('date-range-select');
const customDateInputs = document.getElementById('custom-date-inputs');
const startDateInput = document.getElementById('start-date');
const endDateInput = document.getElementById('end-date');

// Batch action elements
const batchActionsBar = document.getElementById('batch-actions-bar');
const batchCountText = document.getElementById('batch-count-text');
const batchCopyBtn = document.getElementById('batch-copy-btn');
const batchCsvBtn = document.getElementById('batch-csv-btn');
const batchReadBtn = document.getElementById('batch-read-btn');
const batchClearBtn = document.getElementById('batch-clear-btn');

// Stats elements
const statTotalEntries = document.getElementById('stat-total-entries');
const statTotalItems = document.getElementById('stat-total-items');

// Active filter bar elements
const activeFiltersBar = document.getElementById('active-filters-bar');
const activeFiltersList = document.getElementById('active-filters-list');
const clearFiltersBtn = document.getElementById('clear-filters-btn');
const resetFiltersBtn = document.getElementById('reset-filters-btn');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const tweetTextarea = document.getElementById('tweet-textarea');
const optIncludeTag = document.getElementById('opt-include-tag');
const optIncludeLink = document.getElementById('opt-include-link');
const copyTweetBtn = document.getElementById('copy-tweet-btn');
const publishTweetBtn = document.getElementById('publish-tweet-btn');
const previewBodyText = document.getElementById('preview-body-text');
const charCounter = document.getElementById('char-counter');
const progressRingCircle = document.getElementById('progress-ring-circle');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    setupEventListeners();
    fetchReleaseNotes();
});

// Setup Theme
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark-theme';
    document.body.className = savedTheme;
    if (headerThemeCheckbox) {
        headerThemeCheckbox.checked = (savedTheme === 'light-theme');
    }
}

// Event Listeners
function setupEventListeners() {
    // Theme Toggle Switch in Header
    if (headerThemeCheckbox) {
        headerThemeCheckbox.addEventListener('change', (e) => {
            const newTheme = e.target.checked ? 'light-theme' : 'dark-theme';
            document.body.className = newTheme;
            localStorage.setItem('theme', newTheme);
            showToast(`Switched to ${e.target.checked ? 'light' : 'dark'} mode`, 'info');
        });
    }

    // Refresh Feed
    refreshBtn.addEventListener('click', fetchReleaseNotes);
    retryBtn.addEventListener('click', fetchReleaseNotes);

    // Search Input
    let searchTimeout;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            activeFilters.search = e.target.value.trim().toLowerCase();
            loadedDatesCount = 5; // Reset infinite scroll count on search
            applyFilters();
        }, 200);
    });

    // Date Range Selection
    if (dateRangeSelect) {
        dateRangeSelect.addEventListener('change', (e) => {
            const val = e.target.value;
            activeDateFilter.type = val;
            if (val === 'custom') {
                customDateInputs.style.display = 'flex';
            } else {
                customDateInputs.style.display = 'none';
            }
            loadedDatesCount = 5; // Reset infinite scroll count
            applyFilters();
        });
    }

    // Custom Date inputs
    if (startDateInput) {
        startDateInput.addEventListener('input', () => {
            loadedDatesCount = 5;
            applyFilters();
        });
    }
    if (endDateInput) {
        endDateInput.addEventListener('input', () => {
            loadedDatesCount = 5;
            applyFilters();
        });
    }

    // Infinite scroll listener inside main content panel
    const mainContent = document.querySelector('.main-content');
    if (mainContent) {
        mainContent.addEventListener('scroll', () => {
            if (mainContent.scrollTop + mainContent.clientHeight >= mainContent.scrollHeight - 120) {
                loadMoreDates();
            }
        });
    }

    // Type Filter Badges
    document.querySelectorAll('.filter-badge').forEach(badge => {
        badge.addEventListener('click', () => {
            document.querySelectorAll('.filter-badge').forEach(b => b.classList.remove('active'));
            badge.classList.add('active');
            activeFilters.type = badge.dataset.type;
            loadedDatesCount = 5; // Reset infinite scroll count on filter
            applyFilters();
        });
    });

    // Active Filters Bar
    clearFiltersBtn.addEventListener('click', resetFilters);
    resetFiltersBtn.addEventListener('click', resetFilters);

    // Modal Events
    closeModalBtn.addEventListener('click', hideTweetModal);
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) hideTweetModal();
    });

    // Composer Input Realtime updates
    tweetTextarea.addEventListener('input', () => {
        updateTweetPreview();
    });

    optIncludeTag.addEventListener('change', () => {
        regenerateTweetText();
    });

    optIncludeLink.addEventListener('change', () => {
        regenerateTweetText();
    });

    // Composer Actions
    copyTweetBtn.addEventListener('click', copyTweetToClipboard);
    publishTweetBtn.addEventListener('click', openXComposer);

    // CSV Export Action
    if (exportCsvBtn) {
        exportCsvBtn.addEventListener('click', exportToCSV);
    }

    // Batch Actions buttons
    if (batchCopyBtn) batchCopyBtn.addEventListener('click', copySelectedUpdates);
    if (batchCsvBtn) batchCsvBtn.addEventListener('click', exportSelectedToCSV);
    if (batchReadBtn) batchReadBtn.addEventListener('click', markSelectedAsRead);
    if (batchClearBtn) batchClearBtn.addEventListener('click', clearBatchSelection);
}

// Fetch Release Notes from backend
async function fetchReleaseNotes() {
    showLoadingState();
    
    try {
        const response = await fetch('/api/release-notes');
        const data = await response.json();
        
        if (data.success) {
            releaseEntries = data.entries;
            processReleaseEntries();
            updateStatsAndFiltersCount();
            applyFilters();
            
            const now = new Date();
            lastUpdatedSpan.textContent = `Last updated: ${now.toLocaleTimeString()}`;
            showToast('Release notes successfully refreshed', 'success');
        } else {
            showErrorState(data.error || 'Failed to fetch release notes.');
        }
    } catch (err) {
        showErrorState('Network error: Unable to contact release notes server.');
        console.error('Error fetching release notes:', err);
    }
}

// Process entries: Parse HTML content to extract sub-updates
function processReleaseEntries() {
    parsedUpdates = [];
    const parser = new DOMParser();

    releaseEntries.forEach(entry => {
        const doc = parser.parseFromString(entry.content, 'text/html');
        const headings = doc.querySelectorAll('h3');
        
        const dateStr = entry.title; // e.g. "June 15, 2026"
        const entryLink = entry.link;

        if (headings.length === 0) {
            // No structural h3 headers, treat as one General/Other update
            const textContent = doc.body.textContent.trim();
            parsedUpdates.push({
                id: entry.id,
                date: dateStr,
                type: 'General',
                typeName: 'other',
                content: entry.content,
                text: textContent,
                link: entryLink
            });
            return;
        }

        headings.forEach((h3, index) => {
            const typeStr = h3.textContent.trim();
            const typeName = normalizeType(typeStr);
            
            // Gather all sibling elements until next h3
            let current = h3.nextElementSibling;
            let contentHtml = '';
            let textParts = [];

            while (current && current.tagName !== 'H3') {
                contentHtml += current.outerHTML;
                textParts.push(current.textContent.trim());
                current = current.nextElementSibling;
            }

            const plainText = textParts.join(' ');
            const updateId = `${entry.id}_sub_${index}`;

            parsedUpdates.push({
                id: updateId,
                date: dateStr,
                type: typeStr,
                typeName: typeName,
                content: contentHtml,
                text: plainText,
                link: entryLink
            });
        });
    });
}

// Normalize release note type for badge classes and filtering
function normalizeType(typeStr) {
    const lower = typeStr.toLowerCase();
    if (lower.includes('feature') || lower.includes('new')) return 'feature';
    if (lower.includes('issue') || lower.includes('fix') || lower.includes('bug') || lower.includes('broken')) return 'issue';
    if (lower.includes('deprecation') || lower.includes('deprecated') || lower.includes('announcement')) return 'deprecation';
    return 'other';
}

// UI State Toggles
function showLoadingState() {
    notesContainer.style.display = 'flex';
    notesContainer.innerHTML = `
        <div class="skeleton-group">
            <div class="skeleton-date"></div>
            <div class="skeleton-card"></div>
            <div class="skeleton-card"></div>
        </div>
        <div class="skeleton-group">
            <div class="skeleton-date"></div>
            <div class="skeleton-card"></div>
        </div>
    `;
    errorState.style.display = 'none';
    emptyState.style.display = 'none';
    refreshIcon.classList.add('spinning');
    refreshBtn.disabled = true;
}

function showErrorState(msg) {
    notesContainer.style.display = 'none';
    emptyState.style.display = 'none';
    errorState.style.display = 'flex';
    errorMessage.textContent = msg;
    refreshIcon.classList.remove('spinning');
    refreshBtn.disabled = false;
    showToast('Failed to load release notes', 'error');
}

// Update counters in sidebar
function updateStatsAndFiltersCount() {
    statTotalEntries.textContent = releaseEntries.length;
    statTotalItems.textContent = parsedUpdates.length;

    // Count types
    const counts = {
        all: parsedUpdates.length,
        feature: 0,
        issue: 0,
        deprecation: 0,
        other: 0
    };

    parsedUpdates.forEach(item => {
        if (counts[item.typeName] !== undefined) {
            counts[item.typeName]++;
        } else {
            counts.other++;
        }
    });

    countAll.textContent = counts.all;
    countFeature.textContent = counts.feature;
    countIssue.textContent = counts.issue;
    countDeprecation.textContent = counts.deprecation;
    countOther.textContent = counts.other;
    if (countStarred) {
        countStarred.textContent = starredIds.length;
    }
}

// Filter and render updates
function applyFilters() {
    refreshIcon.classList.remove('spinning');
    refreshBtn.disabled = false;

    // Perform Filter
    const filtered = parsedUpdates.filter(item => {
        // Type/Starred filter
        if (activeFilters.type !== 'all') {
            if (activeFilters.type === 'starred') {
                if (!starredIds.includes(item.id)) return false;
            } else if (item.typeName !== activeFilters.type) {
                return false;
            }
        }
        // Search filter
        if (activeFilters.search) {
            const matchesSearch = item.text.toLowerCase().includes(activeFilters.search) || 
                                  item.type.toLowerCase().includes(activeFilters.search) ||
                                  item.date.toLowerCase().includes(activeFilters.search);
            if (!matchesSearch) return false;
        }
        // Date range filter
        const itemDate = new Date(item.date);
        const today = new Date();
        today.setHours(23, 59, 59, 999);

        if (activeDateFilter.type === '7days') {
            const diffTime = Math.abs(today - itemDate);
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            if (diffDays > 7) return false;
        } else if (activeDateFilter.type === '30days') {
            const diffTime = Math.abs(today - itemDate);
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            if (diffDays > 30) return false;
        } else if (activeDateFilter.type === 'custom') {
            if (startDateInput && startDateInput.value) {
                const start = new Date(startDateInput.value);
                start.setHours(0, 0, 0, 0);
                if (itemDate < start) return false;
            }
            if (endDateInput && endDateInput.value) {
                const end = new Date(endDateInput.value);
                end.setHours(23, 59, 59, 999);
                if (itemDate > end) return false;
            }
        }
        return true;
    });

    currentFilteredUpdates = filtered;
    updateActiveFiltersBar();

    if (filtered.length === 0) {
        notesContainer.style.display = 'none';
        errorState.style.display = 'none';
        emptyState.style.display = 'flex';
        return;
    }

    emptyState.style.display = 'none';
    errorState.style.display = 'none';
    notesContainer.style.display = 'flex';
    
    renderUpdates(filtered);
}

// Update top active filter description
function updateActiveFiltersBar() {
    const list = [];
    if (activeFilters.type !== 'all') {
        list.push(`<span class="active-filter-tag">${activeFilters.type.toUpperCase()}<span class="active-filter-remove" onclick="removeFilter('type')">&times;</span></span>`);
    }
    if (activeFilters.search) {
        list.push(`<span class="active-filter-tag">Search: "${activeFilters.search}"<span class="active-filter-remove" onclick="removeFilter('search')">&times;</span></span>`);
    }
    if (activeDateFilter.type !== 'all') {
        let label = activeDateFilter.type === 'custom' ? 'Custom Date' : activeDateFilter.type;
        list.push(`<span class="active-filter-tag">${label.toUpperCase()}<span class="active-filter-remove" onclick="removeFilter('date')">&times;</span></span>`);
    }

    if (list.length > 0) {
        activeFiltersList.innerHTML = list.join('');
        activeFiltersBar.style.display = 'flex';
    } else {
        activeFiltersBar.style.display = 'none';
    }
}

// Globals to help with inline filter removal
window.removeFilter = function(filterKey) {
    if (filterKey === 'type') {
        activeFilters.type = 'all';
        document.querySelectorAll('.filter-badge').forEach(b => {
            b.classList.toggle('active', b.dataset.type === 'all');
        });
    } else if (filterKey === 'search') {
        activeFilters.search = '';
        searchInput.value = '';
    } else if (filterKey === 'date') {
        activeDateFilter.type = 'all';
        if (dateRangeSelect) dateRangeSelect.value = 'all';
        if (customDateInputs) customDateInputs.style.display = 'none';
        if (startDateInput) startDateInput.value = '';
        if (endDateInput) endDateInput.value = '';
    }
    loadedDatesCount = 5;
    applyFilters();
};

function resetFilters() {
    activeFilters.type = 'all';
    activeFilters.search = '';
    searchInput.value = '';
    activeDateFilter.type = 'all';
    if (dateRangeSelect) dateRangeSelect.value = 'all';
    if (customDateInputs) customDateInputs.style.display = 'none';
    if (startDateInput) startDateInput.value = '';
    if (endDateInput) endDateInput.value = '';
    document.querySelectorAll('.filter-badge').forEach(b => {
        b.classList.toggle('active', b.dataset.type === 'all');
    });
    loadedDatesCount = 5;
    applyFilters();
}

// Render parsed updates grouped by Date (including Infinite Scroll slicing)
function renderUpdates(updates) {
    notesContainer.innerHTML = '';

    // Group updates by date
    const groups = {};
    updates.forEach(item => {
        if (!groups[item.date]) {
            groups[item.date] = [];
        }
        groups[item.date].push(item);
    });

    // Get sorted dates descending
    const sortedDates = Object.keys(groups).sort((a, b) => new Date(b) - new Date(a));
    
    // Slice dates for Infinite Scroll
    const slicedDates = sortedDates.slice(0, loadedDatesCount);

    // Render groups
    slicedDates.forEach(date => {
        const dateGroupDiv = document.createElement('div');
        dateGroupDiv.className = 'date-group';

        const headerDiv = document.createElement('div');
        headerDiv.className = 'date-header';
        headerDiv.innerHTML = `
            <svg class="date-header-icon" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
            <h2>${date}</h2>
            <div class="date-divider"></div>
        `;
        dateGroupDiv.appendChild(headerDiv);

        groups[date].forEach(item => {
            const isStarred = starredIds.includes(item.id);
            const isRead = readIds.includes(item.id);
            const isSelected = selectedUpdateIds.has(item.id);

            const cardDiv = document.createElement('div');
            cardDiv.className = `update-card ${isRead ? 'read' : ''} ${isSelected ? 'selected' : ''}`;
            cardDiv.dataset.id = item.id;

            cardDiv.innerHTML = `
                <label class="card-select-container">
                    <input type="checkbox" class="card-select-checkbox" data-id="${item.id}" ${isSelected ? 'checked' : ''}>
                    <span class="card-select-checkmark"></span>
                </label>
                
                ${!isRead ? '<div class="unread-dot" title="Unread update"></div>' : ''}

                <div class="card-header">
                    <span class="type-badge ${item.typeName}">${item.type}</span>
                    <div class="card-actions">
                        <button class="card-action-btn star-btn ${isStarred ? 'active' : ''}" title="${isStarred ? 'Unstar update' : 'Star update'}">
                            <svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="2" fill="${isStarred ? 'currentColor' : 'none'}" stroke-linecap="round" stroke-linejoin="round">
                                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                            </svg>
                        </button>
                        <button class="card-action-btn copy-btn" title="Copy text to clipboard">
                            <svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                            </svg>
                        </button>
                        <button class="card-action-btn tweet-btn" title="Post this update on X">
                            <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                            </svg>
                        </button>
                    </div>
                </div>
                <div class="card-body">
                    ${item.content}
                </div>
            `;

            // Adjust anchors inside card content to open in new tab
            cardDiv.querySelectorAll('.card-body a').forEach(link => {
                link.setAttribute('target', '_blank');
                link.setAttribute('rel', 'noopener noreferrer');
            });

            // Bind checkbox select toggle
            const checkbox = cardDiv.querySelector('.card-select-checkbox');
            checkbox.addEventListener('change', (e) => {
                const checked = e.target.checked;
                if (checked) {
                    selectedUpdateIds.add(item.id);
                    cardDiv.classList.add('selected');
                } else {
                    selectedUpdateIds.delete(item.id);
                    cardDiv.classList.remove('selected');
                }
                updateBatchActionsBar();
            });

            // Bind card body click to mark read (excluding action clicks)
            cardDiv.addEventListener('click', (e) => {
                if (e.target.closest('.card-action-btn') || e.target.closest('.card-select-container') || e.target.tagName === 'A') {
                    return;
                }
                markAsRead(item.id);
            });

            // Bind Star Button click handler
            cardDiv.querySelector('.star-btn').addEventListener('click', () => {
                toggleStarUpdate(item.id);
            });

            // Bind Copy Button click handler
            cardDiv.querySelector('.copy-btn').addEventListener('click', () => {
                markAsRead(item.id);
                copyCardToClipboard(item);
            });

            // Bind Tweet Button click handler
            cardDiv.querySelector('.tweet-btn').addEventListener('click', () => {
                markAsRead(item.id);
                showTweetModal(item);
            });

            dateGroupDiv.appendChild(cardDiv);
        });

        notesContainer.appendChild(dateGroupDiv);
    });
}

// Tweet/X Modal Controls
function showTweetModal(updateItem) {
    currentEditUpdate = updateItem;
    
    // Set checkboxes to default state
    optIncludeTag.checked = true;
    optIncludeLink.checked = true;

    regenerateTweetText();

    // Show overlay
    tweetModal.style.display = 'flex';
    document.body.style.overflow = 'hidden'; // Lock background scroll
    tweetTextarea.focus();
}

function hideTweetModal() {
    tweetModal.style.display = 'none';
    document.body.style.overflow = ''; // Unlock scroll
    currentEditUpdate = null;
}

// Generate the initial/updated text based on checkbox options
function regenerateTweetText() {
    if (!currentEditUpdate) return;

    const type = currentEditUpdate.type;
    const date = currentEditUpdate.date;
    const text = currentEditUpdate.text;
    const link = currentEditUpdate.link;

    // Create prefix
    const prefix = `BigQuery ${type} (${date}): `;
    let suffix = "";
    
    if (optIncludeTag.checked) {
        suffix += " #BigQuery";
    }

    // Standard short links count as 23 characters on X. Let's make sure our length math is sound.
    // Calculate max length available for description text
    const fixedUrlLength = 23; 
    let fixedPartsLen = prefix.length + (optIncludeLink.checked ? (fixedUrlLength + 2) : 0) + suffix.length; // +2 for double newline or spacing
    
    let textLimit = 280 - fixedPartsLen;
    let truncatedText = text;
    if (truncatedText.length > textLimit) {
        truncatedText = truncatedText.substring(0, textLimit - 3) + "...";
    }

    // Assemble final text
    let finalText = `${prefix}${truncatedText}`;
    if (optIncludeLink.checked) {
        finalText += `\n\n${link}`;
    }
    if (optIncludeTag.checked) {
        finalText += suffix;
    }

    tweetTextarea.value = finalText;
    updateTweetPreview();
}

// Live Update Tweet Preview UI & character counts
function updateTweetPreview() {
    const text = tweetTextarea.value;
    
    // Update body preview
    // Convert links in preview to style them nicely
    const escapedText = escapeHtml(text);
    const linkifiedText = escapedText.replace(/(https?:\/\/[^\s]+)/g, '<span class="tweet-preview-link">$1</span>');
    previewBodyText.innerHTML = linkifiedText;

    // Calculate length, taking into account X/Twitter short links behavior (23 chars per URL)
    const count = calculateTwitterLength(text);
    charCounter.textContent = `${count} / 280`;

    // Reset indicator classes
    charCounter.className = 'char-counter';
    
    // Calculate progress ring
    const radius = 9;
    const circumference = 2 * Math.PI * radius;
    let percent = Math.min((count / 280) * 100, 100);
    const offset = circumference - (percent / 100) * circumference;
    progressRingCircle.style.strokeDasharray = `${circumference} ${circumference}`;
    progressRingCircle.style.strokeDashoffset = offset;

    // Set colors based on character usage
    if (count > 280) {
        charCounter.classList.add('danger');
        progressRingCircle.style.stroke = '#f4212e';
        publishTweetBtn.disabled = true;
        publishTweetBtn.style.opacity = 0.5;
        publishTweetBtn.style.cursor = 'not-allowed';
    } else if (count >= 260) {
        charCounter.classList.add('warning');
        progressRingCircle.style.stroke = '#ffd400';
        publishTweetBtn.disabled = false;
        publishTweetBtn.style.opacity = 1;
        publishTweetBtn.style.cursor = 'pointer';
    } else {
        progressRingCircle.style.stroke = '#1d9bf0';
        publishTweetBtn.disabled = false;
        publishTweetBtn.style.opacity = 1;
        publishTweetBtn.style.cursor = 'pointer';
    }
}

// Calculate Twitter length correctly (URLs = 23 chars)
function calculateTwitterLength(text) {
    const urlRegex = /https?:\/\/[^\s]+/g;
    // Replace all URLs with a placeholder of 23 characters
    const replaced = text.replace(urlRegex, "a".repeat(23));
    return replaced.length;
}

// Helper to escape HTML tags in text
function escapeHtml(text) {
    return text
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}

// Copy Tweet text to Clipboard
async function copyTweetToClipboard() {
    try {
        await navigator.clipboard.writeText(tweetTextarea.value);
        showToast('Tweet copied to clipboard!', 'success');
    } catch (err) {
        showToast('Could not copy text automatically', 'error');
        console.error('Failed to copy text:', err);
    }
}

// Open X Intent URL
function openXComposer() {
    const text = tweetTextarea.value;
    const encoded = encodeURIComponent(text);
    const xUrl = `https://twitter.com/intent/tweet?text=${encoded}`;
    
    window.open(xUrl, '_blank', 'noopener,noreferrer');
    hideTweetModal();
    showToast('Redirected to X / Twitter', 'success');
}

// Toast Notifications Helper
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    let svgIcon = '';
    if (type === 'success') {
        svgIcon = `
            <svg class="toast-icon" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
        `;
    } else if (type === 'error') {
        svgIcon = `
            <svg class="toast-icon" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
        `;
    } else {
        svgIcon = `
            <svg class="toast-icon" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="16" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
        `;
    }

    toast.innerHTML = `
        ${svgIcon}
        <span>${message}</span>
    `;

    container.appendChild(toast);

    // Fade out and remove after 4 seconds
    setTimeout(() => {
        toast.style.animation = 'toastFadeOut 0.3s forwards';
        toast.addEventListener('animationend', () => {
            toast.remove();
        });
    }, 4000);
}

// Copy an individual card's update details to the clipboard
async function copyCardToClipboard(item) {
    const copyText = `BigQuery ${item.type} (${item.date}):\n${item.text}\n\nDocumentation: ${item.link}`;
    try {
        await navigator.clipboard.writeText(copyText);
        showToast('Update copied to clipboard!', 'success');
    } catch (err) {
        showToast('Failed to copy text', 'error');
        console.error('Copy to clipboard failed:', err);
    }
}

// Export the currently filtered updates to a CSV file
function exportToCSV() {
    if (currentFilteredUpdates.length === 0) {
        showToast('No updates to export', 'error');
        return;
    }

    const csvRows = [];
    csvRows.push('"Date","Type","Content","Link"');

    currentFilteredUpdates.forEach(item => {
        const dateCell = item.date.replace(/"/g, '""');
        const typeCell = item.type.replace(/"/g, '""');
        const textCell = item.text.replace(/"/g, '""');
        const linkCell = item.link.replace(/"/g, '""');

        csvRows.push(`"${dateCell}","${typeCell}","${textCell}","${linkCell}"`);
    });

    triggerCSVDownload(csvRows.join('\r\n'), `bigquery_release_notes_${new Date().toISOString().slice(0, 10)}.csv`);
    showToast(`Exported ${currentFilteredUpdates.length} updates to CSV!`, 'success');
}

// Trigger CSV string download
function triggerCSVDownload(csvString, filename) {
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const downloadLink = document.createElement('a');
    downloadLink.setAttribute('href', url);
    downloadLink.setAttribute('download', filename);
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    URL.revokeObjectURL(url);
}

// Load more dates on Infinite scroll scroll-down
function loadMoreDates() {
    // Get list of unique dates matching filters
    const groups = {};
    currentFilteredUpdates.forEach(item => {
        groups[item.date] = true;
    });
    const uniqueDates = Object.keys(groups);

    if (loadedDatesCount < uniqueDates.length) {
        loadedDatesCount += datesIncrement;
        
        // Quick update without fully losing scroll focus
        const mainContent = document.querySelector('.main-content');
        const prevScrollTop = mainContent ? mainContent.scrollTop : 0;
        
        renderUpdates(currentFilteredUpdates);
        
        if (mainContent) mainContent.scrollTop = prevScrollTop;
    }
}

// Star/Unstar a release update
function toggleStarUpdate(id) {
    const idx = starredIds.indexOf(id);
    if (idx === -1) {
        starredIds.push(id);
        showToast('Added to Starred list', 'success');
    } else {
        starredIds.splice(idx, 1);
        showToast('Removed from Starred list', 'info');
    }
    
    // Save to localStorage
    localStorage.setItem('starred_ids', JSON.stringify(starredIds));
    
    // Refresh count on sidebar
    if (countStarred) countStarred.textContent = starredIds.length;
    
    // Re-render
    applyFilters();
}

// Mark an update as read
function markAsRead(id) {
    if (readIds.includes(id)) return;
    
    readIds.push(id);
    localStorage.setItem('read_ids', JSON.stringify(readIds));
    
    // Find the card element in DOM and dynamically update classes to prevent full re-render flickering
    const cardEl = document.querySelector(`.update-card[data-id="${id}"]`);
    if (cardEl) {
        cardEl.classList.add('read');
        const dot = cardEl.querySelector('.unread-dot');
        if (dot) dot.remove();
    }
}

// Batch Actions Logic
function updateBatchActionsBar() {
    if (selectedUpdateIds.size > 0) {
        batchActionsBar.classList.add('active');
        batchCountText.textContent = `${selectedUpdateIds.size} update(s) selected`;
    } else {
        batchActionsBar.classList.remove('active');
    }
}

function clearBatchSelection() {
    selectedUpdateIds.clear();
    document.querySelectorAll('.card-select-checkbox').forEach(cb => cb.checked = false);
    document.querySelectorAll('.update-card').forEach(card => card.classList.remove('selected'));
    updateBatchActionsBar();
}

// Batch Copy to clipboard
async function copySelectedUpdates() {
    if (selectedUpdateIds.size === 0) return;
    
    const selectedList = [];
    selectedUpdateIds.forEach(id => {
        const item = parsedUpdates.find(u => u.id === id);
        if (item) {
            selectedList.push(`- BigQuery ${item.type} (${item.date}): ${item.text} [Docs: ${item.link}]`);
            markAsRead(id);
        }
    });

    const consolidatedText = `BigQuery Release Notes Summary:\n\n${selectedList.join('\n\n')}`;
    
    try {
        await navigator.clipboard.writeText(consolidatedText);
        showToast(`Copied ${selectedUpdateIds.size} updates to clipboard!`, 'success');
        clearBatchSelection();
    } catch (err) {
        showToast('Copy failed', 'error');
        console.error('Batch copy failed:', err);
    }
}

// Batch Export to CSV
function exportSelectedToCSV() {
    if (selectedUpdateIds.size === 0) return;

    const csvRows = [];
    csvRows.push('"Date","Type","Content","Link"');

    selectedUpdateIds.forEach(id => {
        const item = parsedUpdates.find(u => u.id === id);
        if (item) {
            const dateCell = item.date.replace(/"/g, '""');
            const typeCell = item.type.replace(/"/g, '""');
            const textCell = item.text.replace(/"/g, '""');
            const linkCell = item.link.replace(/"/g, '""');
            csvRows.push(`"${dateCell}","${typeCell}","${textCell}","${linkCell}"`);
            markAsRead(id);
        }
    });

    triggerCSVDownload(csvRows.join('\r\n'), `bigquery_release_notes_selected_${new Date().toISOString().slice(0, 10)}.csv`);
    showToast(`Exported ${selectedUpdateIds.size} updates to CSV!`, 'success');
    clearBatchSelection();
}

// Batch Mark as Read
function markSelectedAsRead() {
    if (selectedUpdateIds.size === 0) return;

    selectedUpdateIds.forEach(id => {
        if (!readIds.includes(id)) {
            readIds.push(id);
        }
    });

    localStorage.setItem('read_ids', JSON.stringify(readIds));
    showToast(`Marked ${selectedUpdateIds.size} updates as read`, 'success');
    
    // Refresh DOM to show read opacity and remove dots
    clearBatchSelection();
    applyFilters();
}

// Add stylesheet rules for fade out animation if not in CSS
const styleSheet = document.createElement('style');
styleSheet.innerHTML = `
@keyframes toastFadeOut {
    from { opacity: 1; transform: translateX(0); }
    to { opacity: 0; transform: translateX(100px); }
}
.tweet-preview-link {
    color: #1d9bf0;
    text-decoration: none;
}
.tweet-preview-link:hover {
    text-decoration: underline;
}
`;
document.head.appendChild(styleSheet);
