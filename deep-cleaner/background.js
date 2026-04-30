// background.js - 后台服务工作线程
// 处理扩展的后台任务、清理逻辑和消息通信

const DEFAULT_SETTINGS = {
    autoClean: false,
    autoCleanInterval: 7,
    notification: true
};

const DEFAULT_DATA_TYPES = {
    cache: true,
    cookies: true,
    localStorage: true,
    sessionStorage: true,
    indexedDB: true,
    history: false,
    downloads: false
};

chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
        initializeStorage();
        
        showNotification({
            title: '深度缓存清理专家',
            message: '感谢安装！点击扩展图标开始清理浏览器缓存。'
        });
    } else if (details.reason === 'update') {
        migrateStorage();
        
        showNotification({
            title: '深度缓存清理专家已更新',
            message: '新版本支持白名单、深色主题和详细统计功能。'
        });
    }
});

function initializeStorage() {
    chrome.storage.local.set({
        cleanCount: 0,
        totalFreed: 0,
        lastClean: null,
        cleanHistory: [],
        whitelist: [],
        settings: DEFAULT_SETTINGS,
        theme: 'light'
    });
}

function migrateStorage() {
    chrome.storage.local.get(null, (result) => {
        const updates = {};
        
        if (!result.whitelist) updates.whitelist = [];
        if (!result.cleanHistory) updates.cleanHistory = [];
        if (!result.theme) updates.theme = 'light';
        
        if (!result.settings) {
            updates.settings = DEFAULT_SETTINGS;
        } else {
            updates.settings = { ...DEFAULT_SETTINGS, ...result.settings };
        }
        
        if (Object.keys(updates).length > 0) {
            chrome.storage.local.set(updates);
        }
    });
}

function showNotification(options) {
    chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon48.png',
        title: options.title,
        message: options.message
    });
}

function checkAutoClean() {
    chrome.storage.local.get(['settings', 'lastClean'], (result) => {
        const settings = result.settings || DEFAULT_SETTINGS;

        if (settings.autoClean && result.lastClean) {
            const lastCleanDate = new Date(result.lastClean);
            const now = new Date();
            const daysSinceLastClean = Math.floor((now - lastCleanDate) / (1000 * 60 * 60 * 24));

            if (daysSinceLastClean >= settings.autoCleanInterval) {
                performAutoClean();
            }
        }
    });
}

async function performAutoClean() {
    const dataTypes = {
        cache: true,
        cookies: true,
        localStorage: true,
        sessionStorage: true,
        indexedDB: true,
        history: false,
        downloads: false
    };

    try {
        const result = await performManualClean(dataTypes, 0, true);
        
        chrome.storage.local.get(['settings'], (storageResult) => {
            if (storageResult.settings && storageResult.settings.notification) {
                showNotification({
                    title: '自动清理完成',
                    message: `已自动清理 ${formatSize(result.size)} 的缓存数据。`
                });
            }
        });
    } catch (error) {
        console.error('自动清理失败:', error);
    }
}

async function performManualClean(dataTypes, timeRange = 0, isAutoClean = false) {
    try {
        const browsingDataTypes = {
            cache: dataTypes.cache || false,
            cookies: dataTypes.cookies || false,
            history: dataTypes.history || false,
            downloads: dataTypes.downloads || false
        };

        const whitelist = await getWhitelist();
        
        if (browsingDataTypes.cache || browsingDataTypes.cookies || 
            browsingDataTypes.history || browsingDataTypes.downloads) {
            await clearBrowsingData(browsingDataTypes, timeRange, whitelist);
        }

        const storageDataTypes = {
            localStorage: dataTypes.localStorage || false,
            sessionStorage: dataTypes.sessionStorage || false,
            indexedDB: dataTypes.indexedDB || false
        };

        if (storageDataTypes.localStorage || storageDataTypes.sessionStorage || storageDataTypes.indexedDB) {
            await clearStorageData(storageDataTypes, whitelist);
        }

        const estimatedSize = calculateEstimatedSize(dataTypes);
        const stats = await updateCleanStats(estimatedSize, dataTypes);

        return {
            success: true,
            size: estimatedSize,
            cleanCount: stats.cleanCount,
            totalFreed: stats.totalFreed
        };
    } catch (error) {
        console.error('清理失败:', error);
        return {
            success: false,
            error: error.message
        };
    }
}

async function getWhitelist() {
    return new Promise((resolve) => {
        chrome.storage.local.get(['whitelist'], (result) => {
            resolve(result.whitelist || []);
        });
    });
}

function clearBrowsingData(dataTypes, timeRange, whitelist) {
    return new Promise(async (resolve, reject) => {
        if (dataTypes.cookies && whitelist.length > 0) {
            await protectWhitelistedCookies(whitelist);
        }

        chrome.browsingData.remove({ since: timeRange }, dataTypes, () => {
            if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
            } else {
                resolve();
            }
        });
    });
}

async function protectWhitelistedCookies(whitelist) {
    return new Promise((resolve) => {
        chrome.cookies.getAll({}, (cookies) => {
            const protectedCookies = cookies.filter(cookie => {
                return whitelist.some(domain => {
                    const cookieDomain = cookie.domain.replace(/^\./, '');
                    return cookieDomain === domain || cookieDomain.endsWith('.' + domain);
                });
            });

            const savedCookies = protectedCookies.map(cookie => ({
                url: getCookieUrl(cookie),
                name: cookie.name,
                value: cookie.value,
                domain: cookie.domain,
                path: cookie.path,
                secure: cookie.secure,
                httpOnly: cookie.httpOnly,
                expirationDate: cookie.expirationDate,
                sameSite: cookie.sameSite
            }));

            chrome.storage.local.set({ protectedCookies: savedCookies }, () => {
                resolve();
            });
        });
    });
}

function getCookieUrl(cookie) {
    const protocol = cookie.secure ? 'https://' : 'http://';
    const domain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
    return `${protocol}${domain}${cookie.path}`;
}

async function restoreWhitelistedCookies() {
    return new Promise((resolve) => {
        chrome.storage.local.get(['protectedCookies'], (result) => {
            const protectedCookies = result.protectedCookies || [];
            
            if (protectedCookies.length === 0) {
                resolve();
                return;
            }

            let restored = 0;
            protectedCookies.forEach(cookieData => {
                const setDetails = {
                    url: cookieData.url,
                    name: cookieData.name,
                    value: cookieData.value,
                    path: cookieData.path,
                    secure: cookieData.secure,
                    httpOnly: cookieData.httpOnly
                };

                if (cookieData.expirationDate) {
                    setDetails.expirationDate = cookieData.expirationDate;
                }

                if (cookieData.sameSite && cookieData.sameSite !== 'unspecified') {
                    setDetails.sameSite = cookieData.sameSite;
                }

                chrome.cookies.set(setDetails, () => {
                    if (chrome.runtime.lastError) {
                        console.warn('恢复 Cookie 失败:', cookieData.name, chrome.runtime.lastError);
                    }
                    if (++restored >= protectedCookies.length) {
                        chrome.storage.local.remove('protectedCookies', resolve);
                    }
                });
            });

            if (protectedCookies.length === 0) {
                resolve();
            }
        });
    });
}

async function clearStorageData(dataTypes, whitelist) {
    const tabs = await chrome.tabs.query({});

    for (const tab of tabs) {
        try {
            if (!tab.url || tab.url.startsWith('chrome://') || 
                tab.url.startsWith('about:') || 
                tab.url.startsWith('chrome-extension:')) {
                continue;
            }

            let shouldSkip = false;
            try {
                const urlObj = new URL(tab.url);
                const tabDomain = urlObj.hostname.replace(/^www\./, '');
                
                shouldSkip = whitelist.some(domain => {
                    return tabDomain === domain || tabDomain.endsWith('.' + domain);
                });
            } catch (e) {
                console.warn('无法解析 URL:', tab.url);
            }

            if (shouldSkip) {
                continue;
            }

            if (dataTypes.localStorage || dataTypes.sessionStorage) {
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: (clearLS, clearSS) => {
                        try {
                            if (clearLS && typeof localStorage !== 'undefined') {
                                localStorage.clear();
                            }
                            if (clearSS && typeof sessionStorage !== 'undefined') {
                                sessionStorage.clear();
                            }
                            return { success: true };
                        } catch (e) {
                            return { success: false, error: e.message };
                        }
                    },
                    args: [dataTypes.localStorage, dataTypes.sessionStorage]
                });
            }

            if (dataTypes.indexedDB) {
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: async () => {
                        try {
                            if (typeof indexedDB === 'undefined') {
                                return { success: true };
                            }

                            let dbNames = [];
                            
                            if (indexedDB.databases) {
                                const databases = await indexedDB.databases();
                                dbNames = databases.map(db => db.name);
                            } else if (indexedDB.webkitGetDatabaseNames) {
                                const req = indexedDB.webkitGetDatabaseNames();
                                dbNames = await new Promise((resolve, reject) => {
                                    req.onsuccess = (e) => resolve(Array.from(e.target.result));
                                    req.onerror = () => reject(req.error);
                                });
                            }

                            if (dbNames.length === 0) {
                                return { success: true };
                            }

                            for (const name of dbNames) {
                                await new Promise((resolve) => {
                                    const deleteReq = indexedDB.deleteDatabase(name);
                                    deleteReq.onsuccess = deleteReq.onerror = () => resolve();
                                });
                            }

                            return { success: true };
                        } catch (e) {
                            return { success: false, error: e.message };
                        }
                    }
                });
            }
        } catch (error) {
            console.warn(`无法清理标签页 ${tab.id} 的存储数据:`, error);
        }
    }
}

function calculateEstimatedSize(dataTypes) {
    let size = 0;
    const estimates = {
        cache: 10 * 1024 * 1024,
        cookies: 500 * 1024,
        history: 3 * 1024 * 1024,
        downloads: 1 * 1024 * 1024,
        localStorage: 2 * 1024 * 1024,
        sessionStorage: 500 * 1024,
        indexedDB: 10 * 1024 * 1024
    };

    for (const [type, estimate] of Object.entries(estimates)) {
        if (dataTypes[type]) {
            size += estimate;
        }
    }

    return size;
}

function updateCleanStats(size, dataTypes) {
    return new Promise((resolve) => {
        chrome.storage.local.get(['cleanCount', 'totalFreed', 'cleanHistory'], (result) => {
            const newCount = (result.cleanCount || 0) + 1;
            const newTotalFreed = (result.totalFreed || 0) + size;
            const now = Date.now();

            const historyItem = {
                timestamp: now,
                size: size,
                dataTypes: Object.keys(dataTypes).filter(key => dataTypes[key])
            };

            let cleanHistory = result.cleanHistory || [];
            cleanHistory.unshift(historyItem);
            if (cleanHistory.length > 50) {
                cleanHistory = cleanHistory.slice(0, 50);
            }

            chrome.storage.local.set({
                cleanCount: newCount,
                totalFreed: newTotalFreed,
                lastClean: now,
                cleanHistory: cleanHistory
            }, () => {
                resolve({ cleanCount: newCount, totalFreed: newTotalFreed });
            });
        });
    });
}

function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

async function getStorageUsage() {
    return new Promise((resolve) => {
        chrome.storage.local.getBytesInUse(null, (bytes) => {
            resolve(bytes);
        });
    });
}

async function performFullClean(timeRange = 0) {
    const allDataTypes = {
        cache: true,
        cookies: true,
        localStorage: true,
        sessionStorage: true,
        indexedDB: true,
        history: true,
        downloads: true
    };

    return performManualClean(allDataTypes, timeRange, false);
}

try {
    chrome.alarms.create('autoCleanCheck', {
        periodInMinutes: 60 * 24,
        when: Date.now() + 60000
    });
} catch (e) {
    console.error('创建定时任务失败:', e);
}

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'autoCleanCheck') {
        checkAutoClean();
    }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'performClean') {
        performManualClean(request.dataTypes, request.timeRange || 0).then(result => {
            sendResponse(result);
        });
        return true;
    } else if (request.action === 'estimateSize') {
        const estimatedSize = calculateEstimatedSize(request.dataTypes);
        sendResponse({ size: estimatedSize });
    } else if (request.action === 'performFullClean') {
        performFullClean(request.timeRange || 0).then(result => {
            sendResponse(result);
        });
        return true;
    } else if (request.action === 'getWhitelist') {
        getWhitelist().then(whitelist => {
            sendResponse({ whitelist });
        });
        return true;
    } else if (request.action === 'addToWhitelist') {
        getWhitelist().then(whitelist => {
            if (!whitelist.includes(request.domain)) {
                whitelist.push(request.domain);
                chrome.storage.local.set({ whitelist }, () => {
                    sendResponse({ success: true, whitelist });
                });
            } else {
                sendResponse({ success: false, message: '已在白名单中' });
            }
        });
        return true;
    } else if (request.action === 'removeFromWhitelist') {
        getWhitelist().then(whitelist => {
            const newWhitelist = whitelist.filter(d => d !== request.domain);
            chrome.storage.local.set({ whitelist: newWhitelist }, () => {
                sendResponse({ success: true, whitelist: newWhitelist });
            });
        });
        return true;
    }
});
