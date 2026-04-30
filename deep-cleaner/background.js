// background.js - 后台服务工作线程
// 处理扩展的后台任务、清理逻辑和消息通信
// 版本: 2.0.1 - 修复版

const DEBUG = true;

function log(message, ...args) {
    if (DEBUG) {
        const timestamp = new Date().toISOString().substr(11, 12);
        console.log(`[${timestamp}] [BG] ${message}`, ...args);
    }
}

function logError(message, ...args) {
    const timestamp = new Date().toISOString().substr(11, 12);
    console.error(`[${timestamp}] [BG-ERROR] ${message}`, ...args);
}

function logWarn(message, ...args) {
    if (DEBUG) {
        const timestamp = new Date().toISOString().substr(11, 12);
        console.warn(`[${timestamp}] [BG-WARN] ${message}`, ...args);
    }
}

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

const CLEAN_TIMEOUT = 30000;

chrome.runtime.onInstalled.addListener((details) => {
    log('扩展安装/更新事件:', details.reason, '版本:', details.previousVersion);
    
    if (details.reason === 'install') {
        log('首次安装，初始化存储...');
        initializeStorage();
        
        showNotification({
            title: '深度缓存清理专家',
            message: '感谢安装！点击扩展图标开始清理浏览器缓存。'
        });
    } else if (details.reason === 'update') {
        log('更新安装，执行存储迁移...');
        migrateStorage();
        
        showNotification({
            title: '深度缓存清理专家已更新',
            message: '新版本已修复多个问题，请重新加载扩展后使用。'
        });
    }
});

function initializeStorage() {
    const initialData = {
        cleanCount: 0,
        totalFreed: 0,
        lastClean: null,
        cleanHistory: [],
        whitelist: [],
        settings: DEFAULT_SETTINGS,
        theme: 'light'
    };
    
    log('初始化存储数据:', initialData);
    
    chrome.storage.local.set(initialData, () => {
        if (chrome.runtime.lastError) {
            logError('初始化存储失败:', chrome.runtime.lastError);
        } else {
            log('存储初始化成功');
        }
    });
}

function migrateStorage() {
    log('开始存储迁移...');
    
    chrome.storage.local.get(null, (result) => {
        log('当前存储数据:', result);
        
        const updates = {};
        
        if (!result.whitelist) {
            updates.whitelist = [];
            log('添加缺失的 whitelist 字段');
        }
        if (!result.cleanHistory) {
            updates.cleanHistory = [];
            log('添加缺失的 cleanHistory 字段');
        }
        if (!result.theme) {
            updates.theme = 'light';
            log('添加缺失的 theme 字段');
        }
        
        if (!result.settings) {
            updates.settings = DEFAULT_SETTINGS;
            log('添加缺失的 settings 字段');
        } else {
            updates.settings = { ...DEFAULT_SETTINGS, ...result.settings };
            log('更新 settings 字段');
        }
        
        if (Object.keys(updates).length > 0) {
            log('执行存储更新:', updates);
            chrome.storage.local.set(updates, () => {
                if (chrome.runtime.lastError) {
                    logError('存储迁移失败:', chrome.runtime.lastError);
                } else {
                    log('存储迁移完成');
                }
            });
        } else {
            log('无需迁移，存储已是最新');
        }
    });
}

function showNotification(options) {
    log('显示通知:', options);
    
    chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon48.png',
        title: options.title,
        message: options.message
    }, (notificationId) => {
        if (chrome.runtime.lastError) {
            logError('创建通知失败:', chrome.runtime.lastError);
        } else {
            log('通知创建成功, ID:', notificationId);
        }
    });
}

function checkAutoClean() {
    log('检查自动清理...');
    
    chrome.storage.local.get(['settings', 'lastClean'], (result) => {
        log('自动清理检查 - 存储数据:', result);
        
        const settings = result.settings || DEFAULT_SETTINGS;

        if (settings.autoClean && result.lastClean) {
            const lastCleanDate = new Date(result.lastClean);
            const now = new Date();
            const daysSinceLastClean = Math.floor((now - lastCleanDate) / (1000 * 60 * 60 * 24));

            log(`距离上次清理: ${daysSinceLastClean} 天, 自动清理间隔: ${settings.autoCleanInterval} 天`);

            if (daysSinceLastClean >= settings.autoCleanInterval) {
                log('触发自动清理');
                performAutoClean();
            } else {
                log('未达到自动清理间隔');
            }
        } else {
            log('自动清理未启用或无上次清理记录');
        }
    });
}

async function performAutoClean() {
    log('执行自动清理...');
    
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
        log('自动清理结果:', result);
        
        if (result.success) {
            chrome.storage.local.get(['settings'], (storageResult) => {
                if (storageResult.settings && storageResult.settings.notification) {
                    showNotification({
                        title: '自动清理完成',
                        message: `已自动清理 ${formatSize(result.size)} 的缓存数据。`
                    });
                }
            });
        }
    } catch (error) {
        logError('自动清理异常:', error);
    }
}

async function performManualClean(dataTypes, timeRange = 0, isAutoClean = false) {
    log('========== 开始清理流程 ==========');
    log('清理类型:', dataTypes);
    log('时间范围:', timeRange === 0 ? '所有时间' : `${timeRange / 1000 / 60} 分钟前`);
    log('是否自动清理:', isAutoClean);
    
    const startTime = Date.now();
    let hasCookiesToRestore = false;
    
    try {
        const browsingDataTypes = {
            cache: dataTypes.cache || false,
            cookies: dataTypes.cookies || false,
            history: dataTypes.history || false,
            downloads: dataTypes.downloads || false
        };

        log('浏览数据类型:', browsingDataTypes);

        const whitelist = await getWhitelist();
        log('白名单:', whitelist);
        
        if (browsingDataTypes.cookies && whitelist.length > 0) {
            log('需要保护白名单 Cookie，开始保存...');
            hasCookiesToRestore = true;
            await protectWhitelistedCookies(whitelist);
            log('白名单 Cookie 保存完成');
        }

        if (browsingDataTypes.cache || browsingDataTypes.cookies || 
            browsingDataTypes.history || browsingDataTypes.downloads) {
            log('开始清理浏览数据...');
            await clearBrowsingData(browsingDataTypes, timeRange);
            log('浏览数据清理完成');
        } else {
            log('无需清理浏览数据');
        }

        if (hasCookiesToRestore) {
            log('开始恢复白名单 Cookie...');
            await restoreWhitelistedCookies();
            log('白名单 Cookie 恢复完成');
        }

        const storageDataTypes = {
            localStorage: dataTypes.localStorage || false,
            sessionStorage: dataTypes.sessionStorage || false,
            indexedDB: dataTypes.indexedDB || false
        };

        log('存储数据类型:', storageDataTypes);

        if (storageDataTypes.localStorage || storageDataTypes.sessionStorage || storageDataTypes.indexedDB) {
            log('开始清理存储数据...');
            await clearStorageData(storageDataTypes, whitelist);
            log('存储数据清理完成');
        } else {
            log('无需清理存储数据');
        }

        const estimatedSize = calculateEstimatedSize(dataTypes);
        log('估算释放空间:', formatSize(estimatedSize));
        
        const stats = await updateCleanStats(estimatedSize, dataTypes);
        log('统计数据更新完成:', stats);

        const duration = Date.now() - startTime;
        log(`========== 清理完成，耗时: ${duration}ms ==========`);

        return {
            success: true,
            size: estimatedSize,
            cleanCount: stats.cleanCount,
            totalFreed: stats.totalFreed,
            duration: duration
        };
    } catch (error) {
        const duration = Date.now() - startTime;
        logError(`清理过程中发生错误 (耗时: ${duration}ms):`, error);
        logError('错误堆栈:', error.stack);
        
        if (hasCookiesToRestore) {
            logWarn('发生错误，尝试恢复白名单 Cookie...');
            try {
                await restoreWhitelistedCookies();
                log('白名单 Cookie 恢复成功');
            } catch (restoreError) {
                logError('恢复白名单 Cookie 失败:', restoreError);
            }
        }
        
        return {
            success: false,
            error: error.message || '未知错误',
            errorStack: error.stack,
            duration: duration
        };
    }
}

async function getWhitelist() {
    return new Promise((resolve, reject) => {
        chrome.storage.local.get(['whitelist'], (result) => {
            if (chrome.runtime.lastError) {
                logError('获取白名单失败:', chrome.runtime.lastError);
                reject(new Error(chrome.runtime.lastError.message));
            } else {
                const whitelist = result.whitelist || [];
                resolve(whitelist);
            }
        });
    });
}

function clearBrowsingData(dataTypes, timeRange) {
    log('执行 clearBrowsingData, 类型:', dataTypes, '时间范围:', timeRange);
    
    return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
            logError('clearBrowsingData 超时');
            reject(new Error('清理浏览数据超时'));
        }, 10000);

        chrome.browsingData.remove({ since: timeRange }, dataTypes, () => {
            clearTimeout(timeoutId);
            
            if (chrome.runtime.lastError) {
                logError('chrome.browsingData.remove 失败:', chrome.runtime.lastError);
                reject(new Error(chrome.runtime.lastError.message));
            } else {
                log('chrome.browsingData.remove 执行成功');
                resolve();
            }
        });
    });
}

async function protectWhitelistedCookies(whitelist) {
    log('执行 protectWhitelistedCookies, 白名单:', whitelist);
    
    return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
            logError('protectWhitelistedCookies 超时');
            reject(new Error('保存白名单 Cookie 超时'));
        }, 5000);

        chrome.cookies.getAll({}, (cookies) => {
            clearTimeout(timeoutId);
            
            log('获取到所有 Cookie 数量:', cookies.length);
            
            const protectedCookies = cookies.filter(cookie => {
                const isProtected = whitelist.some(domain => {
                    const cookieDomain = cookie.domain.replace(/^\./, '');
                    const matches = cookieDomain === domain || cookieDomain.endsWith('.' + domain);
                    return matches;
                });
                
                if (isProtected) {
                    log('保护 Cookie:', cookie.domain, cookie.name);
                }
                
                return isProtected;
            });

            log('需要保护的 Cookie 数量:', protectedCookies.length);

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

            log('保存 Cookie 到存储...');
            chrome.storage.local.set({ protectedCookies: savedCookies }, () => {
                if (chrome.runtime.lastError) {
                    logError('保存 Cookie 到存储失败:', chrome.runtime.lastError);
                    reject(new Error(chrome.runtime.lastError.message));
                } else {
                    log(`成功保存 ${savedCookies.length} 个 Cookie`);
                    resolve();
                }
            });
        });
    });
}

function getCookieUrl(cookie) {
    const protocol = cookie.secure ? 'https://' : 'http://';
    const domain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
    const url = `${protocol}${domain}${cookie.path}`;
    return url;
}

async function restoreWhitelistedCookies() {
    log('执行 restoreWhitelistedCookies');
    
    return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
            logError('restoreWhitelistedCookies 超时');
            resolve();
        }, 10000);

        chrome.storage.local.get(['protectedCookies'], (result) => {
            const protectedCookies = result.protectedCookies || [];
            log('从存储获取到的 Cookie 数量:', protectedCookies.length);
            
            if (protectedCookies.length === 0) {
                clearTimeout(timeoutId);
                log('没有需要恢复的 Cookie');
                resolve();
                return;
            }

            let restored = 0;
            let failed = 0;
            const total = protectedCookies.length;

            protectedCookies.forEach((cookieData, index) => {
                log(`恢复 Cookie [${index + 1}/${total}]:`, cookieData.name, cookieData.domain);
                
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

                chrome.cookies.set(setDetails, (cookie) => {
                    if (chrome.runtime.lastError) {
                        logWarn(`恢复 Cookie 失败 [${index + 1}]:`, cookieData.name, chrome.runtime.lastError.message);
                        failed++;
                    } else {
                        log(`Cookie 恢复成功 [${index + 1}]:`, cookie?.name || cookieData.name);
                        restored++;
                    }
                    
                    if (restored + failed >= total) {
                        clearTimeout(timeoutId);
                        log(`Cookie 恢复完成: 成功 ${restored}, 失败 ${failed}`);
                        
                        chrome.storage.local.remove('protectedCookies', () => {
                            if (chrome.runtime.lastError) {
                                logWarn('清理临时 Cookie 存储失败:', chrome.runtime.lastError);
                            }
                            resolve();
                        });
                    }
                });
            });
        });
    });
}

async function clearStorageData(dataTypes, whitelist) {
    log('执行 clearStorageData, 类型:', dataTypes);
    
    try {
        const tabs = await chrome.tabs.query({});
        log('获取到标签页数量:', tabs.length);

        for (let i = 0; i < tabs.length; i++) {
            const tab = tabs[i];
            log(`处理标签页 [${i + 1}/${tabs.length}]: id=${tab.id}, url=${tab.url}`);
            
            try {
                if (!tab.url || tab.url.startsWith('chrome://') || 
                    tab.url.startsWith('about:') || 
                    tab.url.startsWith('chrome-extension:')) {
                    log(`跳过特殊协议标签页: ${tab.url}`);
                    continue;
                }

                let shouldSkip = false;
                try {
                    const urlObj = new URL(tab.url);
                    const tabDomain = urlObj.hostname.replace(/^www\./, '');
                    log(`标签页域名: ${tabDomain}`);
                    
                    shouldSkip = whitelist.some(domain => {
                        const matches = tabDomain === domain || tabDomain.endsWith('.' + domain);
                        if (matches) {
                            log(`域名 ${tabDomain} 匹配白名单 ${domain}, 跳过`);
                        }
                        return matches;
                    });
                } catch (e) {
                    logWarn(`无法解析 URL: ${tab.url}`, e);
                }

                if (shouldSkip) {
                    continue;
                }

                if (dataTypes.localStorage || dataTypes.sessionStorage) {
                    log('执行 localStorage/sessionStorage 清理...');
                    try {
                        const result = await chrome.scripting.executeScript({
                            target: { tabId: tab.id },
                            func: (clearLS, clearSS) => {
                                try {
                                    let clearedLS = false;
                                    let clearedSS = false;
                                    
                                    if (clearLS && typeof localStorage !== 'undefined') {
                                        localStorage.clear();
                                        clearedLS = true;
                                    }
                                    if (clearSS && typeof sessionStorage !== 'undefined') {
                                        sessionStorage.clear();
                                        clearedSS = true;
                                    }
                                    return { success: true, clearedLS, clearedSS };
                                } catch (e) {
                                    return { success: false, error: e.message };
                                }
                            },
                            args: [dataTypes.localStorage, dataTypes.sessionStorage]
                        });
                        log('localStorage/sessionStorage 清理结果:', result);
                    } catch (scriptError) {
                        logWarn(`执行脚本失败 (可能是权限问题):`, scriptError.message);
                    }
                }

                if (dataTypes.indexedDB) {
                    log('执行 IndexedDB 清理...');
                    try {
                        const result = await chrome.scripting.executeScript({
                            target: { tabId: tab.id },
                            func: async () => {
                                try {
                                    if (typeof indexedDB === 'undefined') {
                                        return { success: true, message: 'indexedDB 不可用' };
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
                                        return { success: true, message: '没有 IndexedDB 数据库' };
                                    }

                                    log(`找到 ${dbNames.length} 个 IndexedDB 数据库:`, dbNames);

                                    for (const name of dbNames) {
                                        await new Promise((resolve) => {
                                            const deleteReq = indexedDB.deleteDatabase(name);
                                            deleteReq.onsuccess = deleteReq.onerror = () => resolve();
                                        });
                                    }

                                    return { success: true, deletedCount: dbNames.length };
                                } catch (e) {
                                    return { success: false, error: e.message };
                                }
                            }
                        });
                        log('IndexedDB 清理结果:', result);
                    } catch (scriptError) {
                        logWarn(`执行 IndexedDB 清理脚本失败:`, scriptError.message);
                    }
                }
            } catch (tabError) {
                logError(`处理标签页 ${tab.id} 时出错:`, tabError);
            }
        }
        
        log('clearStorageData 完成');
    } catch (error) {
        logError('clearStorageData 异常:', error);
        throw error;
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
            log(`估算 ${type}: ${formatSize(estimate)}`);
        }
    }

    log(`总估算大小: ${formatSize(size)}`);
    return size;
}

function updateCleanStats(size, dataTypes) {
    log('更新清理统计, 大小:', formatSize(size));
    
    return new Promise((resolve, reject) => {
        chrome.storage.local.get(['cleanCount', 'totalFreed', 'cleanHistory'], (result) => {
            if (chrome.runtime.lastError) {
                logError('获取统计数据失败:', chrome.runtime.lastError);
                reject(new Error(chrome.runtime.lastError.message));
                return;
            }
            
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
                log('清理历史记录已裁剪至 50 条');
            }

            const updates = {
                cleanCount: newCount,
                totalFreed: newTotalFreed,
                lastClean: now,
                cleanHistory: cleanHistory
            };

            log('保存统计数据:', updates);
            
            chrome.storage.local.set(updates, () => {
                if (chrome.runtime.lastError) {
                    logError('保存统计数据失败:', chrome.runtime.lastError);
                    reject(new Error(chrome.runtime.lastError.message));
                } else {
                    log('统计数据保存成功');
                    resolve({ cleanCount: newCount, totalFreed: newTotalFreed });
                }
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
    log('执行一键全清...');
    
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
    log('定时任务已创建: autoCleanCheck');
} catch (e) {
    logError('创建定时任务失败:', e);
}

chrome.alarms.onAlarm.addListener((alarm) => {
    log('收到定时任务:', alarm.name);
    if (alarm.name === 'autoCleanCheck') {
        checkAutoClean();
    }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    log('收到消息:', request.action, '来自:', sender.tab?.id || 'popup');
    log('消息详情:', request);
    
    const action = request.action;
    
    const handleError = (error, actionName) => {
        logError(`${actionName} 处理失败:`, error);
        sendResponse({
            success: false,
            error: error.message || '未知错误',
            errorStack: error.stack
        });
    };
    
    try {
        if (action === 'performClean') {
            log('处理 performClean 请求...');
            
            performManualClean(request.dataTypes, request.timeRange || 0)
                .then(result => {
                    log('performClean 完成, 结果:', result);
                    sendResponse(result);
                })
                .catch(error => handleError(error, 'performClean'));
            
            return true;
        } 
        else if (action === 'estimateSize') {
            log('处理 estimateSize 请求...');
            try {
                const estimatedSize = calculateEstimatedSize(request.dataTypes);
                sendResponse({ size: estimatedSize, success: true });
            } catch (error) {
                handleError(error, 'estimateSize');
            }
        } 
        else if (action === 'performFullClean') {
            log('处理 performFullClean 请求...');
            
            performFullClean(request.timeRange || 0)
                .then(result => {
                    log('performFullClean 完成, 结果:', result);
                    sendResponse(result);
                })
                .catch(error => handleError(error, 'performFullClean'));
            
            return true;
        } 
        else if (action === 'getWhitelist') {
            log('处理 getWhitelist 请求...');
            
            getWhitelist()
                .then(whitelist => {
                    sendResponse({ success: true, whitelist });
                })
                .catch(error => handleError(error, 'getWhitelist'));
            
            return true;
        } 
        else if (action === 'addToWhitelist') {
            log('处理 addToWhitelist 请求, 域名:', request.domain);
            
            getWhitelist()
                .then(whitelist => {
                    if (!whitelist.includes(request.domain)) {
                        whitelist.push(request.domain);
                        chrome.storage.local.set({ whitelist }, () => {
                            if (chrome.runtime.lastError) {
                                handleError(new Error(chrome.runtime.lastError.message), 'addToWhitelist');
                            } else {
                                sendResponse({ success: true, whitelist });
                            }
                        });
                    } else {
                        sendResponse({ success: false, message: '已在白名单中', whitelist });
                    }
                })
                .catch(error => handleError(error, 'addToWhitelist'));
            
            return true;
        } 
        else if (action === 'removeFromWhitelist') {
            log('处理 removeFromWhitelist 请求, 域名:', request.domain);
            
            getWhitelist()
                .then(whitelist => {
                    const newWhitelist = whitelist.filter(d => d !== request.domain);
                    chrome.storage.local.set({ whitelist: newWhitelist }, () => {
                        if (chrome.runtime.lastError) {
                            handleError(new Error(chrome.runtime.lastError.message), 'removeFromWhitelist');
                        } else {
                            sendResponse({ success: true, whitelist: newWhitelist });
                        }
                    });
                })
                .catch(error => handleError(error, 'removeFromWhitelist'));
            
            return true;
        }
        else {
            logWarn('未知的消息类型:', action);
            sendResponse({ success: false, error: '未知的消息类型: ' + action });
        }
    } catch (error) {
        logError('消息处理异常:', error);
        sendResponse({
            success: false,
            error: error.message || '消息处理异常',
            errorStack: error.stack
        });
    }
});

log('Background Service Worker 已启动');
log('DEBUG 模式:', DEBUG);
