const whitelistInput = document.getElementById('whitelistInput');
const addDomainBtn = document.getElementById('addDomainBtn');
const addCurrentTabBtn = document.getElementById('addCurrentTabBtn');
const whitelistEl = document.getElementById('whitelist');
const themeRadios = document.querySelectorAll('input[name="theme"]');
const autoCleanCheckbox = document.getElementById('autoClean');
const autoCleanOptions = document.getElementById('autoCleanOptions');
const autoCleanIntervalSelect = document.getElementById('autoCleanInterval');
const notificationCheckbox = document.getElementById('notification');
const statCleanCountEl = document.getElementById('statCleanCount');
const statTotalFreedEl = document.getElementById('statTotalFreed');
const statLastCleanEl = document.getElementById('statLastClean');
const clearStatsBtn = document.getElementById('clearStatsBtn');
const cleanHistoryEl = document.getElementById('cleanHistory');

document.addEventListener('DOMContentLoaded', init);

function init() {
    loadTheme();
    loadWhitelist();
    loadSettings();
    loadStats();
    loadCleanHistory();
    setupEventListeners();
}

function setupEventListeners() {
    addDomainBtn.addEventListener('click', addDomain);
    addCurrentTabBtn.addEventListener('click', addCurrentTab);
    whitelistInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') addDomain();
    });

    themeRadios.forEach(radio => {
        radio.addEventListener('change', handleThemeChange);
    });

    autoCleanCheckbox.addEventListener('change', toggleAutoCleanOptions);
    autoCleanIntervalSelect.addEventListener('change', saveSettings);
    notificationCheckbox.addEventListener('change', saveSettings);

    clearStatsBtn.addEventListener('click', clearStats);
}

function loadTheme() {
    chrome.storage.local.get(['theme'], (result) => {
        const theme = result.theme || 'light';
        applyTheme(theme);
        
        const radio = document.querySelector(`input[name="theme"][value="${theme}"]`);
        if (radio) radio.checked = true;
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

function handleThemeChange(e) {
    const theme = e.target.value;
    chrome.storage.local.set({ theme }, () => {
        applyTheme(theme);
        showToast('主题已保存', 'success');
    });
}

function loadWhitelist() {
    chrome.storage.local.get(['whitelist'], (result) => {
        const whitelist = result.whitelist || [];
        renderWhitelist(whitelist);
    });
}

function renderWhitelist(whitelist) {
    if (whitelist.length === 0) {
        whitelistEl.innerHTML = '<p class="empty-list">暂无白名单网站</p>';
        return;
    }

    whitelistEl.innerHTML = whitelist.map(domain => `
        <div class="domain-tag" data-domain="${domain}">
            <span>${domain}</span>
            <button class="remove-btn" data-domain="${domain}">&times;</button>
        </div>
    `).join('');

    whitelistEl.querySelectorAll('.remove-btn').forEach(btn => {
        btn.addEventListener('click', () => removeDomain(btn.dataset.domain));
    });
}

function isValidDomain(domain) {
    if (!domain || domain.trim() === '') return false;
    
    const cleanDomain = domain.trim().toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .replace(/\/.*$/, '');
    
    const domainRegex = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9](?:\.[a-zA-Z]{2,})+$/;
    return domainRegex.test(cleanDomain);
}

function normalizeDomain(domain) {
    return domain.trim().toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .replace(/\/.*$/, '');
}

function addDomain() {
    const rawDomain = whitelistInput.value.trim();
    if (!rawDomain) {
        showToast('请输入域名', 'error');
        return;
    }

    const domain = normalizeDomain(rawDomain);
    
    if (!isValidDomain(domain)) {
        showToast('请输入有效的域名', 'error');
        return;
    }

    chrome.storage.local.get(['whitelist'], (result) => {
        const whitelist = result.whitelist || [];
        
        if (whitelist.includes(domain)) {
            showToast('该域名已在白名单中', 'error');
            return;
        }

        whitelist.push(domain);
        
        chrome.storage.local.set({ whitelist }, () => {
            renderWhitelist(whitelist);
            whitelistInput.value = '';
            showToast(`已添加 ${domain} 到白名单`, 'success');
        });
    });
}

function addCurrentTab() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs.length === 0) {
            showToast('无法获取当前标签页', 'error');
            return;
        }

        const tab = tabs[0];
        const url = tab.url;

        if (!url || url.startsWith('chrome://') || url.startsWith('about:') || url.startsWith('chrome-extension:')) {
            showToast('无法将此页面添加到白名单', 'error');
            return;
        }

        try {
            const urlObj = new URL(url);
            const domain = urlObj.hostname.replace(/^www\./, '');
            
            chrome.storage.local.get(['whitelist'], (result) => {
                const whitelist = result.whitelist || [];
                
                if (whitelist.includes(domain)) {
                    showToast('该域名已在白名单中', 'error');
                    return;
                }

                whitelist.push(domain);
                
                chrome.storage.local.set({ whitelist }, () => {
                    renderWhitelist(whitelist);
                    showToast(`已添加 ${domain} 到白名单`, 'success');
                });
            });
        } catch (e) {
            showToast('无法解析当前标签页URL', 'error');
        }
    });
}

function removeDomain(domain) {
    chrome.storage.local.get(['whitelist'], (result) => {
        const whitelist = (result.whitelist || []).filter(d => d !== domain);
        
        chrome.storage.local.set({ whitelist }, () => {
            renderWhitelist(whitelist);
            showToast(`已从白名单中移除 ${domain}`, 'success');
        });
    });
}

function loadSettings() {
    chrome.storage.local.get(['settings'], (result) => {
        const settings = result.settings || {
            autoClean: false,
            autoCleanInterval: 7,
            notification: true
        };
        
        autoCleanCheckbox.checked = settings.autoClean;
        autoCleanIntervalSelect.value = settings.autoCleanInterval;
        notificationCheckbox.checked = settings.notification;
        
        toggleAutoCleanOptions();
    });
}

function toggleAutoCleanOptions() {
    if (autoCleanCheckbox.checked) {
        autoCleanOptions.classList.remove('hidden');
    } else {
        autoCleanOptions.classList.add('hidden');
    }
    saveSettings();
}

function saveSettings() {
    const settings = {
        autoClean: autoCleanCheckbox.checked,
        autoCleanInterval: parseInt(autoCleanIntervalSelect.value),
        notification: notificationCheckbox.checked
    };

    chrome.storage.local.set({ settings }, () => {
        showToast('设置已保存', 'success');
    });
}

function loadStats() {
    chrome.storage.local.get(['cleanCount', 'totalFreed', 'lastClean'], (result) => {
        statCleanCountEl.textContent = result.cleanCount || 0;
        statTotalFreedEl.textContent = formatSize(result.totalFreed || 0);

        if (result.lastClean) {
            const date = new Date(result.lastClean);
            statLastCleanEl.textContent = formatDate(date);
        } else {
            statLastCleanEl.textContent = '从未';
        }
    });
}

function loadCleanHistory() {
    chrome.storage.local.get(['cleanHistory'], (result) => {
        const history = result.cleanHistory || [];
        renderCleanHistory(history);
    });
}

function renderCleanHistory(history) {
    if (history.length === 0) {
        cleanHistoryEl.innerHTML = '<p class="empty-list">暂无清理记录</p>';
        return;
    }

    cleanHistoryEl.innerHTML = history.map(item => `
        <div class="history-item">
            <div class="history-info">
                <div class="history-types">
                    ${item.dataTypes.map(type => `<span class="history-type-tag">${getDataTypeName(type)}</span>`).join('')}
                </div>
                <div class="history-time">${formatDate(new Date(item.timestamp))}</div>
            </div>
            <div class="history-size">-${formatSize(item.size)}</div>
        </div>
    `).join('');
}

function getDataTypeName(type) {
    const names = {
        cache: '缓存',
        cookies: 'Cookie',
        history: '历史',
        downloads: '下载',
        localStorage: 'LocalStorage',
        sessionStorage: 'SessionStorage',
        indexedDB: 'IndexedDB'
    };
    return names[type] || type;
}

function clearStats() {
    if (!confirm('确定要清除所有统计数据吗？此操作不可撤销。')) {
        return;
    }

    chrome.storage.local.set({
        cleanCount: 0,
        totalFreed: 0,
        lastClean: null,
        cleanHistory: []
    }, () => {
        loadStats();
        loadCleanHistory();
        showToast('统计数据已清除', 'success');
    });
}

function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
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

function showToast(message, type = 'success') {
    const existingToast = document.querySelector('.toast');
    if (existingToast) existingToast.remove();

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    chrome.storage.local.get(['theme'], (result) => {
        if (result.theme === 'auto') {
            applyTheme('auto');
        }
    });
});
