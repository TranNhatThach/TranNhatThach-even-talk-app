// Global State
let releaseEntries = []; // Raw entries from Flask
let parsedUpdates = []; // Structured sub-updates
let currentFilteredUpdates = []; // Stored active updates for CSV export
let activeFilters = {
    type: 'all',
    search: ''
};
let currentEditUpdate = null; // Currently editing update in modal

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
            applyFilters();
        }, 200);
    });

    // Type Filter Badges
    document.querySelectorAll('.filter-badge').forEach(badge => {
        badge.addEventListener('click', () => {
            document.querySelectorAll('.filter-badge').forEach(b => b.classList.remove('active'));
            badge.classList.add('active');
            activeFilters.type = badge.dataset.type;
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
}

// Filter and render updates
function applyFilters() {
    refreshIcon.classList.remove('spinning');
    refreshBtn.disabled = false;

    // Perform Filter
    const filtered = parsedUpdates.filter(item => {
        // Type filter
        if (activeFilters.type !== 'all' && item.typeName !== activeFilters.type) {
            return false;
        }
        // Search filter
        if (activeFilters.search) {
            const matchesSearch = item.text.toLowerCase().includes(activeFilters.search) || 
                                  item.type.toLowerCase().includes(activeFilters.search) ||
                                  item.date.toLowerCase().includes(activeFilters.search);
            if (!matchesSearch) return false;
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
    }
    applyFilters();
};

function resetFilters() {
    activeFilters.type = 'all';
    activeFilters.search = '';
    searchInput.value = '';
    document.querySelectorAll('.filter-badge').forEach(b => {
        b.classList.toggle('active', b.dataset.type === 'all');
    });
    applyFilters();
}

// Render parsed updates grouped by Date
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

    // Render groups
    Object.keys(groups).forEach(date => {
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
            const cardDiv = document.createElement('div');
            cardDiv.className = 'update-card';
            cardDiv.dataset.id = item.id;

            cardDiv.innerHTML = `
                <div class="card-header">
                    <span class="type-badge ${item.typeName}">${item.type}</span>
                    <div class="card-actions">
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

            // Bind Copy Button click handler
            cardDiv.querySelector('.copy-btn').addEventListener('click', () => {
                copyCardToClipboard(item);
            });

            // Bind Tweet Button click handler
            cardDiv.querySelector('.tweet-btn').addEventListener('click', () => {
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
    // CSV Headers
    csvRows.push('"Date","Type","Content","Link"');

    currentFilteredUpdates.forEach(item => {
        // Double quotes are escaped by doubling them in CSV standard
        const dateCell = item.date.replace(/"/g, '""');
        const typeCell = item.type.replace(/"/g, '""');
        const textCell = item.text.replace(/"/g, '""');
        const linkCell = item.link.replace(/"/g, '""');

        csvRows.push(`"${dateCell}","${typeCell}","${textCell}","${linkCell}"`);
    });

    const csvString = csvRows.join('\r\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const downloadLink = document.createElement('a');
    downloadLink.setAttribute('href', url);
    downloadLink.setAttribute('download', `bigquery_release_notes_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    URL.revokeObjectURL(url);

    showToast(`Exported ${currentFilteredUpdates.length} updates to CSV!`, 'success');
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
