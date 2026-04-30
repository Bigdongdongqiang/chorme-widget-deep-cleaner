const themeToggleBtn = document.getElementById('themeToggle');
const settingsBtn = document.getElementById('settingsBtn');
const quickCleanBtn = document.getElementById('quickCleanBtn');
const fullCleanBtn = document.getElementById('fullCleanBtn');
const selectAllBtn = document.getElementById('selectAllBtn');
const checkboxes = document.querySelectorAll('.option-item input[type="checkbox"]');
const timeRangeSelect = document.getElementById('timeRange');
const sizeInfoEl = document.getElementById('sizeInfo');
const sizeValueEl = document.querySelector('.size-value');
const progressContainer = document.getElementById('progressContainer');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const statusEl = document.getElementById('status');
const cleanCountEl = document.getElementById('cleanCount');
const totalFreedEl = document.getElementById('totalFreed');
const lastCleanEl = document.getElementById('lastClean');
const manageWhitelistBtn = document.getElementById('manageWhitelistBtn');
const whitelistPreviewEl = document.getElementById('whitelistPreview');

let isSelectAll = false;
let currentTheme = 'light';

document.addEventListener('DOMContentLoaded', init);

async function init() {
    await loadTheme();
    loadStats();
    loadWhitelistPreview();
    calculateCleanableSize();
    setupEventListeners();
}

function setupEventListeners() {
    themeToggleBtn.addEventListener('click', toggleTheme);
    settingsBtn.addEventListener('click', openSettings);
    
    quickCleanBtn.addEventListener('click', () => startClean(false));
    fullCleanBtn.addEventListener('click', () => startClean(true));
    
    selectAllBtn.addEventListener('click', toggleSelectAll);
    
    checkboxes.forEach(checkbox => {
        checkbox.addEventListener('change', calculateCleanableSize);
    });
    
    timeRangeSelect.addEventListener('change', calculateCleanableSize);
    
    manageWhitelistBtn.addEventListener('click', openSettings);
}

async function loadTheme() {
    return new Promise((resolve) => {
        chrome.storage.local.get(['theme'], (result) => {
            currentTheme = result.theme || 'light';
            applyTheme(currentTheme);
            updateThemeIcon(currentTheme);
            resolve();
        });
    });
}

function applyTheme(theme) {
    if (theme === 'auto') {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
    } else {
        document.documentElement.setAttribute('data-theme', theme);
    }
}

function updateThemeIcon(theme) {
    const icon = themeToggleBtn.querySelector('svg');
    if (theme === 'dark') {
        icon.innerHTML = `
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        `;
    } else if (theme === 'auto') {
        icon.innerHTML = `
            <circle cx="12" cy="12" r="5"/>
            <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>
        `;
    } else {
        icon.innerHTML = `
            <circle cx="12" cy="12" r="5"/>
            <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>
        `;
    }
}

function toggleTheme() {
    const themes = ['light', 'dark', 'auto'];
    const currentIndex = themes.indexOf(currentTheme);
    const nextIndex = (currentIndex + 1) % themes.length;
    currentTheme = themes[nextIndex];
    
    chrome.storage.local.set({ theme: currentTheme }, () => {
        applyTheme(currentTheme);
        updateThemeIcon(currentTheme);
        showStatus(`已切换到${getThemeName(currentTheme)}主题`, 'success');
    });
}

function getThemeName(theme) {
    const names = { light: '浅色', dark: '深色', auto: '跟随系统' };
    return names[theme] || theme;
}

function openSettings() {
    chrome.runtime.openOptionsPage();
}

function toggleSelectAll() {
    isSelectAll = !isSelectAll;
    
    checkboxes.forEach(checkbox => {
        checkbox.checked = isSelectAll;
    });
    
    selectAllBtn.textContent = isSelectAll ? '取消全选' : '全选';
    calculateCleanableSize();
}

function loadStats() {
    chrome.storage.local.get(['cleanCount', 'totalFreed', 'lastClean'], (result) => {
        animateValue(cleanCountEl, 0, result.cleanCount || 0, 500);
        totalFreedEl.textContent = formatSize(result.totalFreed || 0);
        
        if (result.lastClean) {
            const date = new Date(result.lastClean);
            lastCleanEl.textContent = formatRelativeTime(date);
        } else {
            lastCleanEl.textContent = '从未';
        }
    });
}

function animateValue(element, start, end, duration) {
    const range = end - start;
    const startTime = performance.now();
    
    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const easeProgress = 1 - Math.pow(1 - progress, 3);
        
        element.textContent = Math.round(start + range * easeProgress);
        
        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }
    
    requestAnimationFrame(update);
}

function loadWhitelistPreview() {
    chrome.storage.local.get(['whitelist'], (result) => {
        const whitelist = result.whitelist || [];
        
        if (whitelist.length === 0) {
            whitelistPreviewEl.innerHTML = '<span class="empty-text">暂无白名单网站</span>';
            return;
        }

        const displayList = whitelist.slice(0, 3);
        const remaining = whitelist.length - 3;
        
        let html = displayList.map(domain => 
            `<span class="whitelist-tag">${domain}</span>`
        ).join('');
        
        if (remaining > 0) {
            html += `<span class="whitelist-tag">+${remaining} 更多</span>`;
        }
        
        whitelistPreviewEl.innerHTML = html;
    });
}

function calculateCleanableSize() {
    const dataTypes = getSelectedDataTypes();

    if (Object.keys(dataTypes).length === 0) {
        sizeValueEl.textContent = '请选择要清理的内容';
        sizeValueEl.style.color = 'var(--text-secondary)';
        return;
    }

    chrome.runtime.sendMessage({
        action: 'estimateSize',
        dataTypes: dataTypes
    }, (response) => {
        if (chrome.runtime.lastError) {
            sizeValueEl.textContent = '无法估算';
            sizeValueEl.style.color = 'var(--text-secondary)';
            return;
        }

        const formattedSize = formatSize(response.size);
        sizeValueEl.textContent = formattedSize;
        sizeValueEl.style.color = 'var(--primary-color)';
    });
}

function getSelectedDataTypes() {
    const dataTypes = {};
    checkboxes.forEach(checkbox => {
        if (checkbox.checked) {
            dataTypes[checkbox.dataset.type] = true;
        }
    });
    return dataTypes;
}

async function startClean(isFullClean = false) {
    let dataTypes;
    
    if (isFullClean) {
        dataTypes = {
            cache: true,
            cookies: true,
            localStorage: true,
            sessionStorage: true,
            indexedDB: true,
            history: true,
            downloads: true
        };
    } else {
        dataTypes = getSelectedDataTypes();
        
        if (Object.keys(dataTypes).length === 0) {
            showStatus('请至少选择一项清理内容', 'error');
            return;
        }
    }

    setLoadingState(true);
    showProgress();
    showStatus(isFullClean ? '正在执行一键全清...' : '正在清理...', 'loading');
    
    const timeRange = parseInt(timeRangeSelect.value);
    const action = isFullClean ? 'performFullClean' : 'performClean';
    
    const steps = ['准备中...', '清理缓存...', '清理Cookie...', '清理存储数据...', '完成中...'];
    let currentStep = 0;
    
    const stepInterval = setInterval(() => {
        currentStep = Math.min(currentStep + 1, steps.length - 1);
        updateProgress((currentStep / steps.length) * 100, steps[currentStep]);
    }, 500);

    chrome.runtime.sendMessage({
        action: action,
        dataTypes: dataTypes,
        timeRange: timeRange
    }, async (response) => {
        clearInterval(stepInterval);
        updateProgress(100, '完成!');
        
        setLoadingState(false);
        hideProgress();

        if (chrome.runtime.lastError || !response || !response.success) {
            const errorMsg = response?.error || chrome.runtime.lastError?.message || '未知错误';
            showStatus(`清理失败: ${errorMsg}`, 'error');
        } else {
            showStatus(`清理完成！已释放 ${formatSize(response.size)} 空间`, 'success');
            
            animateValue(cleanCountEl, parseInt(cleanCountEl.textContent), response.cleanCount, 500);
            totalFreedEl.textContent = formatSize(response.totalFreed);
            lastCleanEl.textContent = '刚刚';
            
            await reloadActiveTab();
        }
        
        setTimeout(() => {
            hideStatus();
        }, 3000);
    });
}

function showProgress() {
    progressContainer.classList.remove('hidden');
    progressFill.style.width = '0%';
    progressText.textContent = '准备中...';
}

function hideProgress() {
    setTimeout(() => {
        progressContainer.classList.add('hidden');
    }, 500);
}

function updateProgress(percent, text) {
    progressFill.style.width = `${percent}%`;
    if (text) {
        progressText.textContent = text;
    }
}

function setLoadingState(isLoading) {
    quickCleanBtn.disabled = isLoading;
    fullCleanBtn.disabled = isLoading;
    selectAllBtn.disabled = isLoading;
    
    checkboxes.forEach(checkbox => {
        checkbox.disabled = isLoading;
    });
    timeRangeSelect.disabled = isLoading;
    
    if (isLoading) {
        quickCleanBtn.classList.add('loading');
        fullCleanBtn.classList.add('loading');
    } else {
        quickCleanBtn.classList.remove('loading');
        fullCleanBtn.classList.remove('loading');
    }
}

function showStatus(text, type = 'success') {
    statusEl.textContent = text;
    statusEl.className = `status ${type}`;
    
    requestAnimationFrame(() => {
        statusEl.classList.add('visible');
    });
}

function hideStatus() {
    statusEl.classList.remove('visible');
}

async function reloadActiveTab() {
    return new Promise((resolve) => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs.length > 0) {
                chrome.tabs.reload(tabs[0].id, resolve);
            } else {
                resolve();
            }
        });
    });
}

function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function formatRelativeTime(date) {
    const now = new Date();
    const diff = now - date;
    
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (seconds < 60) return '刚刚';
    if (minutes < 60) return `${minutes}分钟前`;
    if (hours < 24) return `${hours}小时前`;
    if (days < 7) return `${days}天前`;
    
    return date.toLocaleString('zh-CN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function formatDate(date) {
    return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (currentTheme === 'auto') {
        applyTheme('auto');
    }
});
