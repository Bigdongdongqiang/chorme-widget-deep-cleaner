// background.js
// 后台服务工作线程，处理扩展的后台任务

// 安装时初始化存储
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
        // 初始化存储数据
        chrome.storage.local.set({
            cleanCount: 0,
            totalFreed: 0,
            lastClean: null,
            settings: {
                autoClean: false,
                autoCleanInterval: 7, // 天
                notification: true
            }
        });

        // 显示欢迎通知
        chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon48.png',
            title: '深度缓存清理专家',
            message: '感谢安装！点击扩展图标开始清理浏览器缓存。'
        });
    } else if (details.reason === 'update') {
        // 显示更新通知
        chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon48.png',
            title: '深度缓存清理专家已更新',
            message: '新版本修复了存储清理问题，提升了清理效果。'
        });
    }
});

// 检查是否需要自动清理
function checkAutoClean() {
    chrome.storage.local.get(['settings', 'lastClean'], (result) => {
        const settings = result.settings || { autoClean: false, autoCleanInterval: 7 };

        if (settings.autoClean && result.lastClean) {
            const lastCleanDate = new Date(result.lastClean);
            const now = new Date();
            const daysSinceLastClean = Math.floor((now - lastCleanDate) / (1000 * 60 * 60 * 24));

            // 如果超过自动清理间隔，执行清理
            if (daysSinceLastClean >= settings.autoCleanInterval) {
                performAutoClean();
            }
        }
    });
}

// 执行自动清理
async function performAutoClean() {
    // 默认清理选项
    const dataTypes = {
        cache: true,
        cookies: true,
        localStorage: true,
        sessionStorage: true,
        indexedDB: true
    };

    try {
        // 清理常规浏览数据
        const browsingDataTypes = {
            cache: dataTypes.cache,
            cookies: dataTypes.cookies,
            history: false,
            downloads: false
        };

        await clearBrowsingData(browsingDataTypes);

        // 清理存储数据
        await clearStorageData(dataTypes);

        // 估算清理大小
        const estimatedSize = calculateEstimatedSize(dataTypes);

        // 更新统计信息
        await updateCleanStats(estimatedSize);

        // 显示清理通知
        if (result.settings.notification) {
            chrome.notifications.create({
                type: 'basic',
                iconUrl: 'icons/icon48.png',
                title: '自动清理完成',
                message: `已自动清理 ${formatSize(estimatedSize)} 的缓存数据，提升浏览器性能。`
            });
        }
    } catch (error) {
        console.error('自动清理失败:', error);
    }
}

// 执行手动清理
async function performManualClean(dataTypes) {
    try {
        // 清理常规浏览数据
        const browsingDataTypes = {
            cache: dataTypes.cache || false,
            cookies: dataTypes.cookies || false,
            history: dataTypes.history || false,
            downloads: dataTypes.downloads || false
        };

        await clearBrowsingData(browsingDataTypes);

        // 清理存储数据
        await clearStorageData(dataTypes);

        // 估算清理大小
        const estimatedSize = calculateEstimatedSize(dataTypes);

        // 更新统计信息
        const stats = await updateCleanStats(estimatedSize);

        return {
            success: true,
            size: estimatedSize,
            cleanCount: stats.cleanCount,
            totalFreed: stats.totalFreed
        };
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
    }
}

// 清理浏览数据
function clearBrowsingData(dataTypes) {
    return new Promise((resolve, reject) => {
        const timeRange = 0; // 清理所有时间范围

        chrome.browsingData.remove({ since: timeRange }, dataTypes, () => {
            if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
            } else {
                resolve();
            }
        });
    });
}

// 清理存储数据（localStorage, sessionStorage, IndexedDB）
async function clearStorageData(dataTypes) {
    // 获取所有打开的标签页
    const tabs = await chrome.tabs.query({});

    // 对每个标签页执行清理脚本
    for (const tab of tabs) {
        try {
            // 跳过特殊协议的标签页
            if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('about:')) {
                continue;
            }

            // 清理localStorage和sessionStorage
            if (dataTypes.localStorage || dataTypes.sessionStorage) {
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: (clearLS, clearSS) => {
                        if (clearLS) localStorage.clear();
                        if (clearSS) sessionStorage.clear();
                        return { success: true };
                    },
                    args: [dataTypes.localStorage, dataTypes.sessionStorage]
                });
            }

            // 清理IndexedDB
            if (dataTypes.indexedDB) {
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: () => {
                        return new Promise((resolve) => {
                            const req = indexedDB.webkitGetDatabaseNames();
                            req.onsuccess = (e) => {
                                const dbNames = e.target.result;
                                let remaining = dbNames.length;

                                if (remaining === 0) {
                                    resolve({ success: true });
                                    return;
                                }

                                dbNames.forEach(name => {
                                    const deleteReq = indexedDB.deleteDatabase(name);
                                    deleteReq.onsuccess = deleteReq.onerror = () => {
                                        if (--remaining === 0) {
                                            resolve({ success: true });
                                        }
                                    };
                                });
                            };
                            req.onerror = () => resolve({ success: false, error: req.error });
                        });
                    }
                });
            }
        } catch (error) {
            console.warn(`无法清理标签页 ${tab.id} 的存储数据:`, error);
        }
    }
}

// 估算清理大小
function calculateEstimatedSize(dataTypes) {
    let size = 0;
    // 根据清理类型估算大小（实际应用中可根据统计数据优化）
    if (dataTypes.cache) size += 5 * 1024 * 1024; // 估算5MB缓存
    if (dataTypes.cookies) size += 500 * 1024; // 估算500KB Cookie
    if (dataTypes.history) size += 2 * 1024 * 1024; // 估算2MB历史记录
    if (dataTypes.downloads) size += 1 * 1024 * 1024; // 估算1MB下载记录
    if (dataTypes.localStorage) size += 1 * 1024 * 1024; // 估算1MB Local Storage
    if (dataTypes.sessionStorage) size += 1 * 1024 * 1024; // 估算1MB Session Storage
    if (dataTypes.indexedDB) size += 5 * 1024 * 1024; // 估算5MB IndexedDB
    return size;
}

// 更新清理统计信息
function updateCleanStats(size) {
    return new Promise((resolve) => {
        chrome.storage.local.get(['cleanCount', 'totalFreed'], (result) => {
            const newCount = (result.cleanCount || 0) + 1;
            const newTotalFreed = (result.totalFreed || 0) + size;
            const now = Date.now();

            chrome.storage.local.set({
                cleanCount: newCount,
                totalFreed: newTotalFreed,
                lastClean: now
            }, () => {
                resolve({ cleanCount: newCount, totalFreed: newTotalFreed });
            });
        });
    });
}

// 格式化大小
function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

// 设置定期检查自动清理（每天检查一次）
try {
    chrome.alarms.create('autoCleanCheck', {
        periodInMinutes: 60 * 24, // 24小时
        when: Date.now() + 60000 // 1分钟后首次执行
    });
} catch (e) {
    console.error('创建定时任务失败:', e);
}

// 监听定时任务
chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'autoCleanCheck') {
        checkAutoClean();
    }
});

// 接收来自popup的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'performClean') {
        // 从popup接收清理请求
        performManualClean(request.dataTypes).then(result => {
            sendResponse(result);
        });
        return true; // 表示会异步发送响应
    } else if (request.action === 'estimateSize') {
        // 估算清理大小
        const estimatedSize = calculateEstimatedSize(request.dataTypes);
        sendResponse({ size: estimatedSize });
    }
});