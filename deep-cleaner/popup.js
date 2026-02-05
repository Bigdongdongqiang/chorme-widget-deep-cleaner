// DOM元素
const cleanBtn = document.getElementById('cleanBtn');
const statusEl = document.getElementById('status');
const sizeInfoEl = document.getElementById('sizeInfo');
const checkboxes = document.querySelectorAll('.option-item input');
const timeRangeSelect = document.getElementById('timeRange');
const cleanCountEl = document.getElementById('cleanCount');
const totalFreedEl = document.getElementById('totalFreed');
const lastCleanEl = document.getElementById('lastClean');
const autoCleanCheckbox = document.getElementById('autoClean');
const autoCleanOptions = document.getElementById('autoCleanOptions');
const autoCleanIntervalSelect = document.getElementById('autoCleanInterval');

// 初始化
document.addEventListener('DOMContentLoaded', init);

function init() {
    // 加载统计数据
    loadStats();

    // 加载设置
    loadSettings();

    // 计算可清理的数据大小
    calculateCleanableSize();

    // 事件监听
    cleanBtn.addEventListener('click', startClean);
    checkboxes.forEach(checkbox => {
        checkbox.addEventListener('change', calculateCleanableSize);
    });
    timeRangeSelect.addEventListener('change', calculateCleanableSize);
    autoCleanCheckbox.addEventListener('change', toggleAutoCleanOptions);
    autoCleanIntervalSelect.addEventListener('change', saveSettings);
}

// 加载统计数据
function loadStats() {
    chrome.storage.local.get(['cleanCount', 'totalFreed', 'lastClean'], (result) => {
        cleanCountEl.textContent = result.cleanCount || 0;
        totalFreedEl.textContent = formatSize(result.totalFreed || 0);

        if (result.lastClean) {
            const date = new Date(result.lastClean);
            lastCleanEl.textContent = formatDate(date);
        } else {
            lastCleanEl.textContent = '从未';
        }
    });
}

// 加载设置
function loadSettings() {
    chrome.storage.local.get(['settings'], (result) => {
        const settings = result.settings || { autoClean: false, autoCleanInterval: 7 };
        autoCleanCheckbox.checked = settings.autoClean;
        autoCleanIntervalSelect.value = settings.autoCleanInterval;
        toggleAutoCleanOptions();
    });
}

// 保存设置
function saveSettings() {
    const settings = {
        autoClean: autoCleanCheckbox.checked,
        autoCleanInterval: parseInt(autoCleanIntervalSelect.value)
    };

    chrome.storage.local.set({ settings }, () => {
        setStatus('设置已保存', 'success');
        setTimeout(() => {
            setStatus('', '');
        }, 2000);
    });
}

// 切换自动清理选项显示
function toggleAutoCleanOptions() {
    autoCleanOptions.style.display = autoCleanCheckbox.checked ? 'flex' : 'none';
    if (autoCleanCheckbox.checked) {
        saveSettings();
    } else {
        saveSettings();
    }
}

// 计算可清理的数据大小（使用估算方法）
function calculateCleanableSize() {
    const dataTypes = getSelectedDataTypes();

    if (Object.keys(dataTypes).length === 0) {
        sizeInfoEl.textContent = '请选择要清理的内容';
        return;
    }

    // 向background发送估算请求
    chrome.runtime.sendMessage({
        action: 'estimateSize',
        dataTypes: dataTypes
    }, (response) => {
        if (chrome.runtime.lastError) {
            sizeInfoEl.textContent = '无法估算数据大小';
            return;
        }

        const formattedSize = formatSize(response.size);
        sizeInfoEl.textContent = `预计可清理: ${formattedSize}`;
    });
}

// 开始清理
function startClean() {
    const dataTypes = getSelectedDataTypes();

    // 校验：至少选择一项
    if (Object.keys(dataTypes).length === 0) {
        setStatus('请至少选择一项清理内容', 'error');
        return;
    }

    // 状态更新：加载中
    setLoadingState(true);
    setStatus('清理中...', 'loading');

    // 向background发送清理请求
    chrome.runtime.sendMessage({
        action: 'performClean',
        dataTypes: dataTypes,
        timeRange: parseInt(timeRangeSelect.value)
    }, (response) => {
        setLoadingState(false);

        if (chrome.runtime.lastError || !response.success) {
            setStatus('清理失败: ' + (response.error || '未知错误'), 'error');
        } else {
            setStatus(`清理完成！已释放 ${formatSize(response.size)} 空间`, 'success');
            // 更新统计数据
            cleanCountEl.textContent = response.cleanCount;
            totalFreedEl.textContent = formatSize(response.totalFreed);
            lastCleanEl.textContent = formatDate(new Date());
            // 清理成功后刷新当前活动标签页
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs.length > 0) {
                    chrome.tabs.reload(tabs[0].id);
                }
            });
        }
    });
}

// 获取用户选择的清理类型
function getSelectedDataTypes() {
    const dataTypes = {};
    checkboxes.forEach(checkbox => {
        if (checkbox.checked) {
            dataTypes[checkbox.dataset.type] = true;
        }
    });
    return dataTypes;
}

// 设置加载状态
function setLoadingState(isLoading) {
    cleanBtn.disabled = isLoading;
    cleanBtn.classList.toggle('loading', isLoading);
    checkboxes.forEach(checkbox => {
        checkbox.disabled = isLoading;
    });
    timeRangeSelect.disabled = isLoading;
}

// 设置状态提示
function setStatus(text, type) {
    statusEl.textContent = text;
    statusEl.className = 'status';
    if (type) {
        statusEl.classList.add(type);
    }
}

// 格式化大小
function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

// 格式化日期
function formatDate(date) {
    return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}
