const { ipcRenderer } = require('electron');
const path = require('path');

// Глобальный список загрузок
let downloads = {};
let downloadsList = [];

// Инициализация
async function initDownloads() {
  // Восстанавливаем загрузки из storage
  try {
    const saved = await window.storage.get('downloads-list');
    if (saved) {
      downloadsList = JSON.parse(saved.value);
      downloads = {};
      downloadsList.forEach(d => {
        downloads[d.id] = d;
      });
      renderDownloadsList();
    }
  } catch (error) {
    console.error('Error loading downloads:', error);
  }
  
  // Слушаем события от main process
  ipcRenderer.on('download-added', (event, data) => {
    const download = {
      id: data.id,
      gameId: data.gameId,
      gameName: data.gameName,
      status: 'downloading',
      progress: 0,
      speed: 0,
      startTime: Date.now()
    };
    
    downloads[data.id] = download;
    downloadsList.unshift(download);
    renderDownloadsList();
    window.storage.set('downloads-list', JSON.stringify(downloadsList));
  });
  
  ipcRenderer.on('download-progress', (event, data) => {
    const download = downloads[data.downloadId];
    if (download) {
      download.progress = data.progress;
      renderDownloadsList();
    }
  });
  
  ipcRenderer.on('download-completed', (event, data) => {
    const download = downloads[data.downloadId];
    if (download) {
      download.status = 'completed';
      download.progress = 100;
      download.completedTime = Date.now();
      renderDownloadsList();
      window.storage.set('downloads-list', JSON.stringify(downloadsList));
    }
  });
  
  ipcRenderer.on('download-error', (event, data) => {
    const download = downloads[data.downloadId];
    if (download) {
      download.status = 'error';
      download.errorMessage = data.error;
      renderDownloadsList();
      window.storage.set('downloads-list', JSON.stringify(downloadsList));
    }
  });
}

// Добавить новую загрузку (не используется, управляется main процессом)
function addDownload(game) {
  // Отправляем запрос в main process
  return ipcRenderer.invoke('add-game-download', game);
}

// Отрендерить список загрузок
function renderDownloadsList() {
  const listContainer = document.getElementById('downloadsList');
  
  if (downloadsList.length === 0) {
    listContainer.innerHTML = '<p style="color: #777; text-align: center;">No downloads yet</p>';
    return;
  }
  
  listContainer.innerHTML = downloadsList.map(download => {
    const statusClass = download.status;
    const formattedSize = formatBytes(download.downloadedSize, download.totalSize);
    const speedText = formatSpeed(download.speed);
    
    return `
      <div class="download-item">
        <div class="download-header">
          <div class="download-title">${download.gameName}</div>
          <span class="download-status ${statusClass}">${formatStatus(download.status)}</span>
        </div>
        
        <div class="download-info">
          <span>${formattedSize}</span>
          <span>${speedText}</span>
          <span>${download.progress}%</span>
        </div>
        
        <div class="download-progress">
          <div class="download-progress-bar" style="width: ${download.progress}%"></div>
        </div>
        
        <div class="download-actions">
          ${download.status === 'downloading' ? 
            `<button class="download-btn pause" onclick="pauseDownload('${download.id}')">⏸ Pause</button>` :
            download.status === 'paused' ?
            `<button class="download-btn pause" onclick="resumeDownload('${download.id}')">▶ Resume</button>` :
            ''
          }
          <button class="download-btn delete" onclick="removeDownload('${download.id}')">🗑 Remove</button>
          ${download.status === 'completed' ?
            `<button class="download-btn" onclick="openGameFolder('${download.id}')">📁 Open Folder</button>` :
            ''
          }
        </div>
        
        ${download.errorMessage ? `<div style="color: #ef4444; font-size: 12px; margin-top: 8px;">Error: ${download.errorMessage}</div>` : ''}
      </div>
    `;
  }).join('');
}

// Приостановить загрузку
function pauseDownload(downloadId) {
  const download = downloads[downloadId];
  if (download) {
    download.status = 'paused';
    renderDownloadsList();
    window.storage.set('downloads-list', JSON.stringify(downloadsList));
  }
}

// Возобновить загрузку
function resumeDownload(downloadId) {
  const download = downloads[downloadId];
  if (download) {
    download.status = 'downloading';
    renderDownloadsList();
    // TODO: Возобновить загрузку с того же места
  }
}

// Удалить загрузку
function removeDownload(downloadId) {
  delete downloads[downloadId];
  downloadsList = downloadsList.filter(d => d.id !== downloadId);
  renderDownloadsList();
  window.storage.set('downloads-list', JSON.stringify(downloadsList));
}

// Открыть папку игры
function openGameFolder(downloadId) {
  const download = downloads[downloadId];
  if (download) {
    ipcRenderer.invoke('open-downloads-folder', download.gameId);
  }
}

// Форматирование размера
function formatBytes(current, total) {
  const cur = (current / 1024 / 1024).toFixed(2);
  const tot = (total / 1024 / 1024).toFixed(2);
  return `${cur}MB / ${tot}MB`;
}

// Форматирование скорости
function formatSpeed(speed) {
  if (speed === 0) return '-';
  const mb = (speed / 1024 / 1024).toFixed(2);
  return `${mb} MB/s`;
}

// Форматирование статуса
function formatStatus(status) {
  const statuses = {
    'queued': '⏳ Queued',
    'downloading': '📥 Downloading',
    'paused': '⏸ Paused',
    'completed': '✅ Completed',
    'error': '❌ Error'
  };
  return statuses[status] || status;
}

// Экспорт
module.exports = {
  addDownload,
  initDownloads,
  downloads,
  downloadsList
};