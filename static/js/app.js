// Global Application State
let appState = {
    updates: [],
    selectedUpdates: new Set(),
    activeCategory: 'all',
    searchQuery: '',
    selectedTags: new Set(['#BigQuery', '#GoogleCloud']) // default tags
};

// DOM Elements
const elements = {
    refreshBtn: document.getElementById('refresh-btn'),
    refreshIcon: document.getElementById('refresh-icon'),
    syncStatus: document.getElementById('sync-status'),
    searchInput: document.getElementById('search-input'),
    categoryFilterList: document.getElementById('category-filter-list'),
    activeFiltersBar: document.getElementById('active-filters-bar'),
    clearFiltersBtn: document.getElementById('clear-filters-btn'),
    feedLoader: document.getElementById('feed-loader'),
    feedError: document.getElementById('feed-error'),
    errorMessage: document.getElementById('error-message'),
    retryBtn: document.getElementById('retry-btn'),
    feedEmpty: document.getElementById('feed-empty'),
    releasesFeed: document.getElementById('releases-feed'),
    
    // Stats
    statTotal: document.getElementById('stat-total'),
    statFeatures: document.getElementById('stat-features'),
    statAnnouncements: document.getElementById('stat-announcements'),
    statOthers: document.getElementById('stat-others'),
    
    // Floating Selection Bar
    floatingActions: document.getElementById('floating-actions'),
    selectedCountBadge: document.getElementById('selected-count-badge'),
    deselectAllBtn: document.getElementById('deselect-all-btn'),
    tweetSelectedBtn: document.getElementById('tweet-selected-btn'),
    
    // Modal
    tweetModal: document.getElementById('tweet-modal'),
    closeModalBtn: document.getElementById('close-modal-btn'),
    tweetTemplateSelect: document.getElementById('tweet-template-select'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    tweetPreviewText: document.getElementById('tweet-preview-text'),
    charNumber: document.getElementById('char-number'),
    charWarning: document.getElementById('char-warning'),
    progressCircle: document.getElementById('progress-ring-circle'),
    copyTweetBtn: document.getElementById('copy-tweet-btn'),
    sendTweetBtn: document.getElementById('send-tweet-btn'),
    tagToggles: document.querySelectorAll('.tag-toggle'),
    toastContainer: document.getElementById('toast-container')
};

// SVG Progress Ring Constants
const CIRCLE_RADIUS = 14;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

function initApp() {
    // Set up SVG Progress Ring
    if (elements.progressCircle) {
        elements.progressCircle.style.strokeDasharray = `${CIRCLE_CIRCUMFERENCE} ${CIRCLE_CIRCUMFERENCE}`;
        elements.progressCircle.style.strokeDashoffset = CIRCLE_CIRCUMFERENCE;
    }

    // Load initial data
    fetchReleaseNotes();
    
    // Bind Event Listeners
    elements.refreshBtn.addEventListener('click', fetchReleaseNotes);
    elements.retryBtn.addEventListener('click', fetchReleaseNotes);
    
    elements.searchInput.addEventListener('input', (e) => {
        appState.searchQuery = e.target.value.toLowerCase().trim();
        filterAndRenderFeed();
    });
    
    // Category filter click
    elements.categoryFilterList.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-btn');
        if (!btn) return;
        
        // Remove active class from all
        elements.categoryFilterList.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        appState.activeCategory = btn.dataset.category;
        filterAndRenderFeed();
    });
    
    elements.clearFiltersBtn.addEventListener('click', clearFilters);
    
    // Selection Multi-actions
    elements.deselectAllBtn.addEventListener('click', clearSelection);
    elements.tweetSelectedBtn.addEventListener('click', openTweetComposerForSelected);
    
    // Modal Controls
    elements.closeModalBtn.addEventListener('click', closeComposer);
    elements.tweetTemplateSelect.addEventListener('change', updateTweetTextFromSelection);
    elements.tweetTextarea.addEventListener('input', handleTweetTextInput);
    
    elements.copyTweetBtn.addEventListener('click', copyTweetText);
    elements.sendTweetBtn.addEventListener('click', publishTweet);
    
    // Hashtags helper toggles
    elements.tagToggles.forEach(toggle => {
        const tag = toggle.dataset.tag;
        // set initial state in UI
        if (appState.selectedTags.has(tag)) {
            toggle.classList.add('active');
        }
        
        toggle.addEventListener('click', () => {
            if (appState.selectedTags.has(tag)) {
                appState.selectedTags.delete(tag);
                toggle.classList.remove('active');
            } else {
                appState.selectedTags.add(tag);
                toggle.classList.add('active');
            }
            updateTweetTextFromSelection();
        });
    });
    
    // Initial icons render
    lucide.createIcons();
}

// Fetch Data from Python Backend API
async function fetchReleaseNotes() {
    showLoader();
    elements.refreshIcon.classList.add('spinner-spin');
    elements.refreshBtn.disabled = true;
    
    try {
        const response = await fetch('/api/releases');
        if (!response.ok) {
            throw new Error(`Server returned code ${response.status}`);
        }
        const data = await response.json();
        
        if (data.success) {
            appState.updates = data.updates;
            clearSelection();
            calculateAndRenderStats();
            filterAndRenderFeed();
            updateSyncStatus(true);
            showToast('Release notes fetched successfully', 'success');
        } else {
            throw new Error(data.error || 'Failed to fetch release notes.');
        }
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showError(error.message);
        updateSyncStatus(false);
        showToast('Error syncing with feed', 'error');
    } finally {
        elements.refreshIcon.classList.remove('spinner-spin');
        elements.refreshBtn.disabled = false;
    }
}

// UI State Management
function showLoader() {
    elements.feedLoader.classList.remove('hidden');
    elements.feedError.classList.add('hidden');
    elements.feedEmpty.classList.add('hidden');
    elements.releasesFeed.classList.add('hidden');
}

function showError(msg) {
    elements.feedLoader.classList.add('hidden');
    elements.feedError.classList.remove('hidden');
    elements.errorMessage.textContent = msg;
    elements.feedEmpty.classList.add('hidden');
    elements.releasesFeed.classList.add('hidden');
}

function showEmptyState() {
    elements.feedLoader.classList.add('hidden');
    elements.feedError.classList.add('hidden');
    elements.feedEmpty.classList.remove('hidden');
    elements.releasesFeed.classList.add('hidden');
}

function showFeed() {
    elements.feedLoader.classList.add('hidden');
    elements.feedError.classList.add('hidden');
    elements.feedEmpty.classList.add('hidden');
    elements.releasesFeed.classList.remove('hidden');
}

function updateSyncStatus(online) {
    if (online) {
        elements.syncStatus.classList.add('online');
        elements.syncStatus.querySelector('.status-text').textContent = 'Synced';
    } else {
        elements.syncStatus.classList.remove('online');
        elements.syncStatus.querySelector('.status-text').textContent = 'Sync Failed';
    }
}

// Stats Calculator
function calculateAndRenderStats() {
    const total = appState.updates.length;
    const features = appState.updates.filter(u => u.type.toLowerCase().includes('feature')).length;
    const announcements = appState.updates.filter(u => u.type.toLowerCase().includes('announcement')).length;
    const others = total - features - announcements;
    
    elements.statTotal.textContent = total;
    elements.statFeatures.textContent = features;
    elements.statAnnouncements.textContent = announcements;
    elements.statOthers.textContent = others;
}

// Filtering and Searching
function filterAndRenderFeed() {
    let filtered = appState.updates;
    
    // Category Filter
    if (appState.activeCategory !== 'all') {
        filtered = filtered.filter(u => u.type.toLowerCase() === appState.activeCategory.toLowerCase());
    }
    
    // Search Query Filter
    if (appState.searchQuery) {
        filtered = filtered.filter(u => {
            const matchText = (u.date + ' ' + u.type + ' ' + u.content_text).toLowerCase();
            return matchText.includes(appState.searchQuery);
        });
    }
    
    // Update active filter text
    updateActiveFilterBarText();
    
    if (filtered.length === 0) {
        showEmptyState();
    } else {
        showFeed();
        renderFeedItems(filtered);
    }
}

function updateActiveFilterBarText() {
    const hasCategory = appState.activeCategory !== 'all';
    const hasSearch = appState.searchQuery !== '';
    
    if (hasCategory || hasSearch) {
        elements.activeFiltersBar.classList.remove('hidden');
        let text = 'Active filters: ';
        if (hasCategory) text += `Category: <strong>${appState.activeCategory}</strong>`;
        if (hasCategory && hasSearch) text += ' + ';
        if (hasSearch) text += `Search: "<strong>${appState.searchQuery}</strong>"`;
        
        elements.activeFiltersBar.querySelector('.active-filters-text').innerHTML = text;
    } else {
        elements.activeFiltersBar.classList.add('hidden');
    }
}

function clearFilters() {
    elements.searchInput.value = '';
    appState.searchQuery = '';
    
    // Reset category filter active button
    elements.categoryFilterList.querySelectorAll('.filter-btn').forEach(btn => {
        if (btn.dataset.category === 'all') {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    appState.activeCategory = 'all';
    
    filterAndRenderFeed();
}

// Render Feed Cards
function renderFeedItems(items) {
    elements.releasesFeed.innerHTML = '';
    
    items.forEach(update => {
        const isChecked = appState.selectedUpdates.has(update.id);
        
        const card = document.createElement('div');
        card.className = `release-card ${isChecked ? 'selected' : ''}`;
        card.dataset.id = update.id;
        
        // Determine type badge color class
        let badgeClass = 'badge-default';
        const typeLower = update.type.toLowerCase();
        if (typeLower.includes('feature')) badgeClass = 'badge-feature';
        else if (typeLower.includes('announcement')) badgeClass = 'badge-announcement';
        else if (typeLower.includes('deprecation')) badgeClass = 'badge-deprecation';
        else if (typeLower.includes('issue') || typeLower.includes('bug')) badgeClass = 'badge-issue';
        
        card.innerHTML = `
            <div class="release-card-header">
                <div class="release-meta">
                    <span class="badge ${badgeClass}">${update.type}</span>
                    <span class="release-date">
                        <i data-lucide="calendar" style="width: 14px; height: 14px;"></i>
                        ${update.date}
                    </span>
                </div>
                
                <div class="release-card-actions">
                    <!-- Single Tweet button -->
                    <button class="btn btn-secondary btn-sm single-tweet-btn" title="Tweet this update">
                        <i data-lucide="twitter" style="width: 14px; height: 14px; color: var(--twitter-color);"></i>
                        <span>Tweet</span>
                    </button>
                    
                    <!-- Select checkbox -->
                    <label class="card-checkbox-container" title="Select for multi-tweet">
                        <input type="checkbox" class="update-select-checkbox" ${isChecked ? 'checked' : ''}>
                        <span class="checkmark"></span>
                    </label>
                </div>
            </div>
            
            <div class="release-card-body">
                ${update.content_html}
            </div>
        `;
        
        // Add event listeners
        
        // Single Tweet Button
        card.querySelector('.single-tweet-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            openTweetComposerForSingle(update);
        });
        
        // Checkbox selection toggle
        const checkbox = card.querySelector('.update-select-checkbox');
        checkbox.addEventListener('change', (e) => {
            toggleUpdateSelection(update.id, checkbox.checked);
        });
        
        // Clicking card body or anywhere selects/deselects if not clicking links
        card.addEventListener('click', (e) => {
            if (e.target.tagName.toLowerCase() === 'a' || e.target.closest('a') || e.target.closest('.single-tweet-btn')) {
                return; // let links work normally and single tweet work
            }
            // Toggle selection
            const checked = !checkbox.checked;
            checkbox.checked = checked;
            toggleUpdateSelection(update.id, checked);
        });
        
        elements.releasesFeed.appendChild(card);
    });
    
    // Re-create icons for new elements
    lucide.createIcons();
}

// Selection Tracking
function toggleUpdateSelection(id, isSelected) {
    const card = document.querySelector(`.release-card[data-id="${id}"]`);
    
    if (isSelected) {
        appState.selectedUpdates.add(id);
        if (card) card.classList.add('selected');
    } else {
        appState.selectedUpdates.delete(id);
        if (card) card.classList.remove('selected');
    }
    
    updateFloatingActionBar();
}

function clearSelection() {
    appState.selectedUpdates.clear();
    
    // Uncheck all check boxes in the UI
    document.querySelectorAll('.update-select-checkbox').forEach(cb => cb.checked = false);
    document.querySelectorAll('.release-card').forEach(card => card.classList.remove('selected'));
    
    updateFloatingActionBar();
}

function updateFloatingActionBar() {
    const count = appState.selectedUpdates.size;
    if (count > 0) {
        elements.selectedCountBadge.textContent = count;
        elements.floatingActions.classList.add('visible');
        elements.floatingActions.classList.remove('hidden');
    } else {
        elements.floatingActions.classList.remove('visible');
        elements.floatingActions.classList.add('hidden');
    }
}

// Tweet Generation & Composer Modal Logic

// Single Tweet Composer Open
function openTweetComposerForSingle(update) {
    // Temporarily clear select set and just add this single one
    // to compose a tweet specifically for it
    appState.tempSelected = [update];
    elements.tweetTemplateSelect.value = 'announcement';
    updateTweetTextFromSelection(true);
    openComposer();
}

// Selected Multi-Tweet Composer Open
function openTweetComposerForSelected() {
    if (appState.selectedUpdates.size === 0) return;
    
    const selectedList = Array.from(appState.selectedUpdates).map(id => {
        return appState.updates.find(u => u.id === id);
    }).filter(Boolean);
    
    appState.tempSelected = selectedList;
    
    // Use multi summary template as default for multi select
    elements.tweetTemplateSelect.value = 'summary';
    updateTweetTextFromSelection(true);
    openComposer();
}

function openComposer() {
    elements.tweetModal.classList.add('visible');
    elements.tweetModal.classList.remove('hidden');
    elements.tweetTextarea.focus();
}

function closeComposer() {
    elements.tweetModal.classList.remove('visible');
    elements.tweetModal.classList.add('hidden');
    appState.tempSelected = null;
}

function updateTweetTextFromSelection(resetCursor = false) {
    const items = appState.tempSelected || [];
    if (items.length === 0) return;
    
    const template = elements.tweetTemplateSelect.value;
    const tags = Array.from(appState.selectedTags).join(' ');
    
    let generatedText = '';
    
    // Calculate total character budget for actual update content
    // Limit is 280, but let's calculate exact length of wrapper
    if (items.length === 1) {
        const item = items[0];
        const date = item.date;
        const type = item.type;
        const bodyText = item.content_text;
        
        if (template === 'announcement') {
            const prefix = `🚀 New BigQuery Update (${date}) [${type}]:\n\n`;
            const suffix = `\n\n${tags}`;
            const allowedLen = 280 - prefix.length - suffix.length - 5;
            const body = bodyText.length > allowedLen ? bodyText.slice(0, allowedLen) + '...' : bodyText;
            generatedText = `${prefix}${body}${suffix}`;
        } else if (template === 'summary') {
            const prefix = `📝 BigQuery ${type} (${date}):\n"`;
            const suffix = `"\n\nRead more details inside BQ Pulse. ${tags}`;
            const allowedLen = 280 - prefix.length - suffix.length - 5;
            const body = bodyText.length > allowedLen ? bodyText.slice(0, allowedLen) + '...' : bodyText;
            generatedText = `${prefix}${body}${suffix}`;
        } else { // minimal
            const prefix = `🔗 BQ Release (${date}) [${type}]: `;
            const suffix = ` ${tags}`;
            const allowedLen = 280 - prefix.length - suffix.length - 5;
            const body = bodyText.length > allowedLen ? bodyText.slice(0, allowedLen) + '...' : bodyText;
            generatedText = `${prefix}${body}${suffix}`;
        }
    } else {
        // Multi select
        const dateText = items[0].date; // Use date from first item
        if (template === 'announcement') {
            let prefix = `🚀 Multiple BigQuery Updates (${dateText}):\n\n`;
            let suffix = `\n\nTracked via BQ Pulse. ${tags}`;
            
            // Format each as bullet
            let bullets = items.map(item => `• [${item.type}] ${item.content_text}`).join('\n');
            const allowedLen = 280 - prefix.length - suffix.length - 5;
            if (bullets.length > allowedLen) {
                bullets = bullets.slice(0, allowedLen) + '...';
            }
            generatedText = `${prefix}${bullets}${suffix}`;
        } else if (template === 'summary') {
            let prefix = `📝 BigQuery releases digest:\n`;
            let suffix = `\n\nDetails inside BQ Pulse. ${tags}`;
            
            // Short summaries
            let bullets = items.map(item => {
                const text = item.content_text;
                const truncated = text.length > 50 ? text.slice(0, 47) + '...' : text;
                return `• ${item.type}: ${truncated}`;
            }).join('\n');
            
            const allowedLen = 280 - prefix.length - suffix.length - 5;
            if (bullets.length > allowedLen) {
                bullets = bullets.slice(0, allowedLen) + '...';
            }
            generatedText = `${prefix}${bullets}${suffix}`;
        } else { // minimal
            const bullets = items.map(item => `• ${item.type} (${item.date})`).join('\n');
            const prefix = `🔗 BigQuery Updates:\n`;
            const suffix = `\n\nCheck BQ Pulse. ${tags}`;
            generatedText = `${prefix}${bullets}${suffix}`;
        }
    }
    
    elements.tweetTextarea.value = generatedText;
    updatePreviewAndStats(generatedText);
    
    if (resetCursor) {
        elements.tweetTextarea.selectionStart = elements.tweetTextarea.selectionEnd = 0;
    }
}

function handleTweetTextInput(e) {
    updatePreviewAndStats(e.target.value);
}

function updatePreviewAndStats(text) {
    // Update live simulated preview card
    elements.tweetPreviewText.textContent = text || 'Drafting your update...';
    
    // Character Limit Calculator
    const textLength = text.length;
    const remaining = 280 - textLength;
    elements.charNumber.textContent = remaining;
    
    // Update SVG Progress ring
    const percent = Math.min(100, (textLength / 280) * 100);
    const offset = CIRCLE_CIRCUMFERENCE - (percent / 100) * CIRCLE_CIRCUMFERENCE;
    elements.progressCircle.style.strokeDashoffset = offset;
    
    // Highlight and style indicator based on remaining chars
    if (remaining < 0) {
        elements.progressCircle.style.stroke = '#ef4444'; // Red
        elements.charNumber.style.color = '#ef4444';
        elements.charWarning.classList.remove('hidden');
    } else if (remaining <= 20) {
        elements.progressCircle.style.stroke = '#f59e0b'; // Amber warning
        elements.charNumber.style.color = '#f59e0b';
        elements.charWarning.classList.add('hidden');
    } else {
        elements.progressCircle.style.stroke = 'var(--primary-color)'; // Standard Indigo
        elements.charNumber.style.color = 'var(--text-secondary)';
        elements.charWarning.classList.add('hidden');
    }
}

// Copy Action
function copyTweetText() {
    const text = elements.tweetTextarea.value;
    if (!text) return;
    
    navigator.clipboard.writeText(text).then(() => {
        showToast('Copied to clipboard!', 'success');
        
        // Toggle temporary class on copy button to show completion checkmark
        const copyIcon = elements.copyTweetBtn.querySelector('i');
        const originalHTML = elements.copyTweetBtn.innerHTML;
        
        elements.copyTweetBtn.innerHTML = `<i data-lucide="check" style="color: #10b981;"></i><span>Copied</span>`;
        lucide.createIcons();
        
        setTimeout(() => {
            elements.copyTweetBtn.innerHTML = originalHTML;
            lucide.createIcons();
        }, 2000);
    }).catch(err => {
        console.error('Clipboard copy failed:', err);
        showToast('Failed to copy text', 'error');
    });
}

// Share Intent trigger
function publishTweet() {
    const text = elements.tweetTextarea.value;
    if (!text) return;
    
    const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(intentUrl, '_blank', 'noopener,noreferrer,width=550,height=420');
    showToast('Redirected to Twitter/X sharing intent!', 'success');
}

// Toast Notifications System
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconName = 'info';
    if (type === 'success') iconName = 'check-circle';
    else if (type === 'error') iconName = 'alert-circle';
    
    toast.innerHTML = `
        <i data-lucide="${iconName}"></i>
        <span>${message}</span>
    `;
    
    elements.toastContainer.appendChild(toast);
    lucide.createIcons();
    
    // Trigger animation
    setTimeout(() => {
        toast.classList.add('visible');
    }, 10);
    
    // Auto dismiss
    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 3500);
}
