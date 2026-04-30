const DEBUG = true;

function log(message, ...args) {
    if (DEBUG) {
        const timestamp = new Date().toISOString().substr(11, 12);
        console.log(`[${timestamp}] [Popup] ${message}`, ...args);
    }
}

function logError(message, ...args) {
    const timestamp = new Date().toISOString().substr(11, 12);
    console.error(`[${timestamp}] [Popup-ERROR] ${message}`, ...args);
}

function logWarn(message, ...args) {
    if (DEBUG) {
        const timestamp = new Date().toISOString().substr(11, 12);
        console.warn(`[${timestamp}] [Popup-WARN] ${message}`, ...args);
    }
}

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

const CLEAN_TIMEOUT = 45000;
let isSelectAll = false;
let currentTheme = 'light';
let isCleaning = false;
let currentStepInterval = null;
let currentCleanTimeout = null;

document.addEventListener('DOMContentLoaded', init);

async function init() {
    log('Popup 初始化开始');
    
    try {
        await loadTheme();
        log('主题加载完成');
        
        loadStats();
        log('统计数据加载完成');
        
        loadWhitelistPreview();
        log('白名单预览加载完成');
        
        calculateCleanableSize();
        log('大小估算完成');
        
        setupEventListeners();
        log('事件监听器设置完成');
        
        log('Popup 初始化完成');
    } catch (error) {
        logError('Popup 初始化失败:', error);
        showStatus('初始化失败: ' + error.message, 'error');
    }
}

function setupEventListeners() {
    themeToggleBtn.addEventListener('click', toggleTheme);
    settingsBtn.addEventListener('click', openSettings);
    
    quickCleanBtn.addEventListener('click', () => {
        log('点击快速清理按钮');
        startClean(false);
    });
    
    fullCleanBtn.addEventListener('click', () => {
        log('点击一键全清按钮');
        startClean(true);
    });
    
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
            if (chrome.runtime.lastError) {
                logWarn('获取主题失败, 使用默认值:', chrome.runtime.lastError);
                currentTheme = 'light';
            } else {
                currentTheme = result.theme || 'light';
            }
            
            log('当前主题:', currentTheme);
            applyTheme(currentTheme);
            updateThemeIcon(currentTheme);
            resolve();
        });
    });
}

function applyTheme(theme) {
    log('应用主题:', theme);
    
    try {
        if (theme === 'auto') {
            const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            log('系统主题偏好:', prefersDark ? '深色' : '浅色');
            document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
        } else {
            document.documentElement.setAttribute('data-theme', theme);
        }
        log('主题应用成功');
    } catch (error) {
        logError('应用主题失败:', error);
    }
}

function updateThemeIcon(theme) {
    log('更新主题图标:', theme);
    
    const icon = themeToggleBtn.querySelector('svg');
    if (!icon) {
        logWarn('未找到主题图标元素');
        return;
    }
    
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
    log('切换主题');
    
    const themes = ['light', 'dark', 'auto'];
    const currentIndex = themes.indexOf(currentTheme);
    const nextIndex = (currentIndex + 1) % themes.length;
    currentTheme = themes[nextIndex];
    
    log('新主题:', currentTheme);
    
    chrome.storage.local.set({ theme: currentTheme }, () => {
        if (chrome.runtime.lastError) {
            logError('保存主题失败:', chrome.runtime.lastError);
            showStatus('保存主题失败', 'error');
        } else {
            applyTheme(currentTheme);
            updateThemeIcon(currentTheme);
            showStatus(`已切换到${getThemeName(currentTheme)}主题`, 'success');
        }
    });
}

function getThemeName(theme) {
    const names = { light: '浅色', dark: '深色', auto: '跟随系统' };
    return names[theme] || theme;
}

function openSettings() {
    log('打开设置页面');
    
    try {
        chrome.runtime.openOptionsPage(() => {
            if (chrome.runtime.lastError) {
                logError('打开设置页面失败:', chrome.runtime.lastError);
                showStatus('无法打开设置页面', 'error');
            }
        });
    } catch (error) {
        logError('打开设置页面异常:', error);
        showStatus('打开设置页面失败: ' + error.message, 'error');
    }
}

function toggleSelectAll() {
    log('切换全选状态, 当前:', isSelectAll);
    
    isSelectAll = !isSelectAll;
    
    checkboxes.forEach(checkbox => {
        checkbox.checked = isSelectAll;
    });
    
    selectAllBtn.textContent = isSelectAll ? '取消全选' : '全选';
    log('全选状态已更新:', isSelectAll);
    
    calculateCleanableSize();
}

function loadStats() {
    log('加载统计数据');
    
    chrome.storage.local.get(['cleanCount', 'totalFreed', 'lastClean'], (result) => {
        if (chrome.runtime.lastError) {
            logWarn('获取统计数据失败:', chrome.runtime.lastError);
            return;
        }
        
        log('统计数据:', result);
        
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
    log('加载白名单预览');
    
    chrome.storage.local.get(['whitelist'], (result) => {
        if (chrome.runtime.lastError) {
            logWarn('获取白名单失败:', chrome.runtime.lastError);
            return;
        }
        
        const whitelist = result.whitelist || [];
        log('白名单:', whitelist);
        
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
    log('计算可清理大小');
    
    const dataTypes = getSelectedDataTypes();
    log('选中的数据类型:', dataTypes);

    if (Object.keys(dataTypes).length === 0) {
        sizeValueEl.textContent = '请选择要清理的内容';
        sizeValueEl.style.color = 'var(--text-secondary)';
        return;
    }

    try {
        chrome.runtime.sendMessage({
            action: 'estimateSize',
            dataTypes: dataTypes
        }, (response) => {
            if (chrome.runtime.lastError) {
                logWarn('估算大小失败:', chrome.runtime.lastError);
                sizeValueEl.textContent = '无法估算';
                sizeValueEl.style.color = 'var(--text-secondary)';
                return;
            }

            log('大小估算结果:', response);
            
            const formattedSize = formatSize(response.size);
            sizeValueEl.textContent = formattedSize;
            sizeValueEl.style.color = 'var(--primary-color)';
        });
    } catch (error) {
        logError('发送估算消息失败:', error);
        sizeValueEl.textContent = '估算出错';
        sizeValueEl.style.color = 'var(--danger-color)';
    }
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

function startClean(isFullClean = false) {
    log('开始清理流程, isFullClean:', isFullClean);
    
    if (isCleaning) {
        logWarn('清理正在进行中，忽略重复请求');
        showStatus('清理正在进行中...', 'loading');
        return;
    }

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
        log('一键全清数据类型:', dataTypes);
    } else {
        dataTypes = getSelectedDataTypes();
        log('快速清理数据类型:', dataTypes);
        
        if (Object.keys(dataTypes).length === 0) {
            logWarn('未选择任何清理项');
            showStatus('请至少选择一项清理内容', 'error');
            return;
        }
    }

    isCleaning = true;
    log('设置清理状态为: 进行中');
    
    setLoadingState(true);
    showProgress();
    showStatus(isFullClean ? '正在执行一键全清...' : '正在清理...', 'loading');
    
    const timeRange = parseInt(timeRangeSelect.value);
    const action = isFullClean ? 'performFullClean' : 'performClean';
    
    log('清理参数: timeRange=', timeRange, 'action=', action);

    const steps = ['准备中...', '清理缓存...', '清理Cookie...', '清理存储数据...', '完成中...'];
    let currentStep = 0;
    
    currentStepInterval = setInterval(() => {
        currentStep = Math.min(currentStep + 1, steps.length - 1);
        updateProgress((currentStep / steps.length) * 100, steps[currentStep]);
        log('清理进度:', Math.round((currentStep / steps.length) * 100) + '%', '-', steps[currentStep]);
    }, 800);

    currentCleanTimeout = setTimeout(() => {
        logError('清理超时');
        cleanUpCleanState();
        showStatus('清理超时，请检查扩展权限后重试。详细信息请查看控制台。', 'error');
        showDetailedError('清理操作已超时（45秒）。可能的原因：\n1. 扩展缺少必要权限\n2. 浏览器正在处理大量数据\n3. Service Worker 可能已停止\n\n请尝试：\n- 在扩展管理页面重新加载扩展\n- 检查扩展权限设置\n- 关闭一些标签页后重试');
    }, CLEAN_TIMEOUT);

    try {
        log('发送清理消息到 background...');
        
        chrome.runtime.sendMessage({
            action: action,
            dataTypes: dataTypes,
            timeRange: timeRange
        }, async (response) => {
            log('收到 background 响应:', response);
            
            if (currentCleanTimeout) {
                clearTimeout(currentCleanTimeout);
                currentCleanTimeout = null;
                log('已清除超时定时器');
            }
            
            if (currentStepInterval) {
                clearInterval(currentStepInterval);
                currentStepInterval = null;
                log('已清除步骤定时器');
            }

            if (chrome.runtime.lastError) {
                logError('消息通信错误:', chrome.runtime.lastError);
                cleanUpCleanState();
                
                const errorMsg = chrome.runtime.lastError.message || '未知错误';
                showStatus('清理失败: ' + errorMsg, 'error');
                showDetailedError(`消息通信错误：\n${errorMsg}\n\n可能的解决方案：\n1. 重新加载扩展\n2. 检查扩展权限\n3. 重启浏览器后重试`);
                return;
            }

            if (!response) {
                logError('收到空响应');
                cleanUpCleanState();
                showStatus('清理失败: 未收到响应', 'error');
                showDetailedError('Background 未返回任何响应。可能 Service Worker 已停止运行。\n\n请尝试重新加载扩展。');
                return;
            }

            updateProgress(100, '完成!');
            
            setLoadingState(false);
            hideProgress();
            isCleaning = false;
            log('清理状态已重置');

            if (!response.success) {
                logError('清理失败, 响应:', response);
                
                const errorMsg = response.error || '未知错误';
                const errorStack = response.errorStack || '';
                
                showStatus(`清理失败: ${errorMsg}`, 'error');
                showDetailedError(`清理失败详细信息：\n\n错误: ${errorMsg}\n\n堆栈: ${errorStack}\n\n耗时: ${response.duration || '未知'}ms\n\n请查看控制台获取更多日志信息。`);
            } else {
                log('清理成功, 结果:', response);
                
                showStatus(`清理完成！已释放 ${formatSize(response.size)} 空间 (耗时 ${response.duration || 0}ms)`, 'success');
                
                animateValue(cleanCountEl, parseInt(cleanCountEl.textContent), response.cleanCount, 500);
                totalFreedEl.textContent = formatSize(response.totalFreed);
                lastCleanEl.textContent = '刚刚';
                
                log('尝试重新加载活动标签页...');
                try {
                    await reloadActiveTab();
                    log('活动标签页重新加载成功');
                } catch (reloadError) {
                    logWarn('重新加载标签页失败:', reloadError);
                }
                
                setTimeout(() => {
                    hideStatus();
                }, 5000);
            }
        });
    } catch (error) {
        logError('发送清理消息异常:', error);
        cleanUpCleanState();
        showStatus('清理失败: ' + error.message, 'error');
        showDetailedError(`发送清理请求时发生异常：\n\n${error.message}\n\n${error.stack}`);
    }
}

function cleanUpCleanState() {
    log('清理状态, 重置所有状态变量');
    
    if (currentStepInterval) {
        clearInterval(currentStepInterval);
        currentStepInterval = null;
    }
    
    if (currentCleanTimeout) {
        clearTimeout(currentCleanTimeout);
        currentCleanTimeout = null;
    }
    
    setLoadingState(false);
    hideProgress();
    isCleaning = false;
}

function showProgress() {
    log('显示进度条');
    progressContainer.classList.remove('hidden');
    progressFill.style.width = '0%';
    progressText.textContent = '准备中...';
}

function hideProgress() {
    log('隐藏进度条');
    setTimeout(() => {
        if (progressContainer) {
            progressContainer.classList.add('hidden');
        }
    }, 500);
}

function updateProgress(percent, text) {
    if (progressFill) {
        progressFill.style.width = `${percent}%`;
    }
    if (progressText && text) {
        progressText.textContent = text;
    }
}

function setLoadingState(isLoading) {
    log('设置加载状态:', isLoading);
    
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
    log('显示状态:', type, '-', text);
    
    statusEl.textContent = text;
    statusEl.className = `status ${type}`;
    
    requestAnimationFrame(() => {
        statusEl.classList.add('visible');
    });
}

function hideStatus() {
    log('隐藏状态');
    if (statusEl) {
        statusEl.classList.remove('visible');
    }
}

function showDetailedError(errorDetails) {
    logError('详细错误信息:\n', errorDetails);
    
    const existingModal = document.getElementById('errorModal');
    if (existingModal) {
        existingModal.remove();
    }
    
    const modal = document.createElement('div');
    modal.id = 'errorModal';
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0,0,0,0.7);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10000;
        padding: 20px;
    `;
    
    modal.innerHTML = `
        <div style="
            background: var(--bg-card, #fff);
            color: var(--text-primary, #333);
            padding: 20px;
            border-radius: 12px;
            max-width: 360px;
            width: 100%;
            max-height: 80vh;
            overflow-y: auto;
            box-shadow: 0 4px 20px rgba(0,0,0,0.3);
        ">
            <h3 style="
                margin: 0 0 12px 0;
                color: var(--danger-color, #ef4444);
                font-size: 16px;
            ">⚠️ 清理失败详情</h3>
            <pre style="
                margin: 0 0 16px 0;
                padding: 12px;
                background: var(--bg-secondary, #f5f5f5);
                border-radius: 8px;
                font-size: 12px;
                white-space: pre-wrap;
                word-break: break-word;
                line-height: 1.5;
                color: var(--text-primary, #333);
            ">${escapeHtml(errorDetails)}</pre>
            <div style="display: flex; gap: 10px;">
                <button id="copyErrorBtn" style="
                    flex: 1;
                    padding: 10px;
                    background: var(--primary-color, #4285f4);
                    color: white;
                    border: none;
                    border-radius: 8px;
                    cursor: pointer;
                    font-size: 13px;
                ">复制错误信息</button>
                <button id="closeErrorModalBtn" style="
                    flex: 1;
                    padding: 10px;
                    background: var(--bg-secondary, #f5f5f5);
                    color: var(--text-primary, #333);
                    border: none;
                    border-radius: 8px;
                    cursor: pointer;
                    font-size: 13px;
                ">关闭</button>
            </div>
            <p style="
                margin: 12px 0 0 0;
                font-size: 11px;
                color: var(--text-secondary, #666);
                text-align: center;
            ">💡 请查看浏览器控制台 (F12) 获取更详细的调试日志</p>
        </div>
    `;
    
    document.body.appendChild(modal);
    
    document.getElementById('closeErrorModalBtn').addEventListener('click', () => {
        modal.remove();
    });
    
    document.getElementById('copyErrorBtn').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(errorDetails);
            showStatus('错误信息已复制到剪贴板', 'success');
        } catch (e) {
            logWarn('复制失败:', e);
            showStatus('复制失败，请手动选择复制', 'error');
        }
    });
    
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.remove();
        }
    });
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

async function reloadActiveTab() {
    return new Promise((resolve, reject) => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (chrome.runtime.lastError) {
                logWarn('查询标签页失败:', chrome.runtime.lastError);
                reject(chrome.runtime.lastError);
                return;
            }
            
            if (tabs.length > 0) {
                log('重新加载标签页:', tabs[0].id);
                chrome.tabs.reload(tabs[0].id, () => {
                    if (chrome.runtime.lastError) {
                        logWarn('重新加载标签页失败:', chrome.runtime.lastError);
                        reject(chrome.runtime.lastError);
                    } else {
                        resolve();
                    }
                });
            } else {
                logWarn('没有找到活动标签页');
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

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (currentTheme === 'auto') {
        log('系统主题变化, 重新应用 auto 主题');
        applyTheme('auto');
    }
});

log('Popup 脚本已加载');
log('DEBUG 模式:', DEBUG);
