const { ipcRenderer } = require('electron');
const API_URL = 'https://dustore.ru/api/get_all_games';
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');

const gradients = [
  'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
  'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
  'linear-gradient(135deg, #ff9a56 0%, #ff6a88 100%)',
];

let downloads = {};
let downloadsList = [];

function initDownloads() {
  console.log('Initializing downloads');
  
  try {
    if (window.storage && window.storage.get) {
      window.storage.get('downloads-list').then(saved => {
        if (saved && saved.value) {
          downloadsList = JSON.parse(saved.value);
          downloads = {};
          downloadsList.forEach(d => {
            downloads[d.id] = d;
          });
          renderDownloadsList();
        }
      });
    }
  } catch (e) {
    console.error('Error loading downloads:', e);
  }
  
  ipcRenderer.on('download-added', (event, data) => {
    console.log('Download added:', data);
    const download = {
      id: data.id,
      gameId: data.gameId,
      gameName: data.gameName,
      status: 'downloading',
      progress: 0,
      startTime: Date.now()
    };
    
    downloads[data.id] = download;
    downloadsList.unshift(download);
    renderDownloadsList();
  });
  
  ipcRenderer.on('download-completed', (event, data) => {
    const download = downloads[data.downloadId];
    if (download) {
      download.status = 'completed';
      download.progress = 100;
      renderDownloadsList();
    }
  });
  
  ipcRenderer.on('download-error', (event, data) => {
    const download = downloads[data.downloadId];
    if (download) {
      download.status = 'error';
      download.errorMessage = data.error;
      renderDownloadsList();
    }
  });
}

function renderDownloadsList() {
  const listContainer = document.getElementById('downloadsList');
  if (!listContainer) return;
  
  if (downloadsList.length === 0) {
    listContainer.innerHTML = '<p style="color: #777; text-align: center;">No downloads yet</p>';
    return;
  }
  
  listContainer.innerHTML = downloadsList.map(download => {
    return '<div class="download-item">' +
      '<div class="download-header">' +
      '<div class="download-title">' + download.gameName + '</div>' +
      '<span class="download-status ' + download.status + '">' + formatStatus(download.status) + '</span>' +
      '</div>' +
      '<div class="download-progress">' +
      '<div class="download-progress-bar" style="width: ' + download.progress + '%"></div>' +
      '</div>' +
      '</div>';
  }).join('');
}

function formatStatus(status) {
  const map = {
    'downloading': '📥 Downloading',
    'completed': '✅ Completed',
    'error': '❌ Error'
  };
  return map[status] || status;
}

async function fetchGames() {
  try {
    const response = await fetch(API_URL);
    if (!response.ok) throw new Error('HTTP error');
    return await response.json();
  } catch (e) {
    console.error('Error fetching games:', e);
    return [];
  }
}

async function initGamesGrid() {
  const gamesGrid = document.getElementById('gamesGrid');
  gamesGrid.innerHTML = '<p style="color: #888; text-align: center; grid-column: 1 / -1;">Loading games...</p>';
  
  const games = await fetchGames();
  gamesGrid.innerHTML = '';
  
  if (games.length === 0) {
    gamesGrid.innerHTML = '<p style="color: #888; text-align: center; grid-column: 1 / -1;">No games found</p>';
    return;
  }
  
  games.forEach((game, index) => {
//   console.log(game);

    const gradient = gradients[index % gradients.length];
    const gameTitle = game.name || game.title || 'Unknown';
    const gameGenre = game.genre || game.category || 'Game';
    const bannerUrl = game.banner_url || '';
    const backgroundStyle = bannerUrl 
      ? 'background-image: url(' + bannerUrl + '); background-size: cover; background-position: center;'
      : 'background: ' + gradient;
    
    const card = document.createElement('div');
    card.className = 'game-card';
    card.innerHTML = '<div class="game-card-inner">' +
      '<div class="game-card-image" style="' + backgroundStyle + '"></div>' +
      '<div class="game-card-content">' +
      '<div><div class="game-card-title">' + gameTitle + '</div>' +
      '<div class="game-card-genre">' + gameGenre + '</div></div>' +
      '<button class="game-card-play">Открыть</button>' +
      '</div></div>';
    
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const rotateX = (y - centerY) / 10;
      const rotateY = (centerX - x) / 10;
      const cardInner = card.querySelector('.game-card-inner');
      cardInner.style.transform = 'scale(1.08) rotateX(' + rotateX + 'deg) rotateY(' + rotateY + 'deg)';
    });
    
    card.addEventListener('mouseleave', () => {
      const cardInner = card.querySelector('.game-card-inner');
      cardInner.style.transform = 'scale(1) rotateX(0deg) rotateY(0deg)';
    });
    
    card.addEventListener('click', () => {
      openGameDetail(game);
    });
    
    gamesGrid.appendChild(card);
  });
}

function openGameDetail(game) {
  const detailPage = document.getElementById('gameDetailPage');
  const bannerUrl = game.banner_url || '';
  
  document.getElementById('detailBanner').style.backgroundImage = bannerUrl 
    ? 'url(' + bannerUrl + ')' 
    : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
  
  document.getElementById('detailTitle').textContent = game.name || game.title || 'Unknown';
  document.getElementById('detailGenre').textContent = game.genre || game.category || 'Game';
  document.getElementById('detailRating').textContent = game.rating ? '★ ' + game.rating : '★ N/A';
  document.getElementById('detailDescription').textContent = game.description || 'No description available';
  
  const trailerContainer = document.getElementById('detailTrailer');
  trailerContainer.innerHTML = '';
  
  if (game.trailer_url) {
    if (game.trailer_url.includes('youtube.com') || game.trailer_url.includes('youtu.be')) {
      const videoId = game.trailer_url.includes('youtu.be') 
        ? game.trailer_url.split('youtu.be/')[1]
        : game.trailer_url.split('v=')[1];
      trailerContainer.innerHTML = '<iframe src="https://www.youtube.com/embed/' + videoId + '" allowfullscreen></iframe>';
    }
  }
  
  document.getElementById('detailDeveloper').textContent = game.developer || 'Unknown';
  document.getElementById('detailPublisher').textContent = game.publisher || 'Unknown';
  document.getElementById('detailReleaseDate').textContent = game.release_date || 'N/A';
  document.getElementById('detailPlatform').textContent = game.platform || 'Windows';
  
  const screenshotsGrid = document.getElementById('detailScreenshotsGrid');
  screenshotsGrid.innerHTML = '';
  
  let screenshots = [];
  if (game.screenshots) {
    if (typeof game.screenshots === 'string') {
      try {
        screenshots = JSON.parse(game.screenshots);
      } catch (e) {
        screenshots = [];
      }
    } else if (Array.isArray(game.screenshots)) {
      screenshots = game.screenshots;
    }
  }
  
  if (screenshots && screenshots.length > 0) {
    screenshots.forEach((screenshot) => {
      let screenshotUrl = '';
      if (typeof screenshot === 'string') {
        screenshotUrl = screenshot;
      } else if (screenshot.path) {
        screenshotUrl = screenshot.path;
      } else if (screenshot.url) {
        screenshotUrl = screenshot.url;
      }
      
      if (screenshotUrl) {
        const item = document.createElement('div');
        item.className = 'screenshot-item';
        item.innerHTML = '<img src="' + screenshotUrl + '" alt="Screenshot">';
        screenshotsGrid.appendChild(item);
      }
    });
  }
  
  detailPage.classList.add('active');
  document.body.style.overflow = 'hidden';
  window.scrollTo(0, 0);
  
  setupDownloadButton(game);
}

function setupDownloadButton(game) {
  setTimeout(() => {
    const downloadBtn = document.getElementById('downloadGameBtn');
    if (!downloadBtn) return;

    // Стили кнопки
    Object.assign(downloadBtn.style, {
      display: 'block',
      width: '100%',
      padding: '16px 32px',
      background: 'linear-gradient(135deg, #00d4ff 0%, #7c3aed 100%)',
      border: 'none',
      borderRadius: '8px',
      color: 'white',
      fontWeight: '700',
      fontSize: '15px',
      cursor: 'pointer'
    });

    // Проверяем, установлена ли игра
    const gameDir = path.join(
      os.homedir(),
      'AppData',
      'Local',
      'DustLauncher',
      'games',
      String(game.id)
    );

    console.log(gameDir);

    const isInstalled = fs.existsSync(gameDir) && fs.readdirSync(gameDir).length > 0;
    console.log(isInstalled);
    if (isInstalled) {
      downloadBtn.textContent = '▶️ Запустить игру';
      downloadBtn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        console.log(game.game_executable);
        const exePath = path.join(gameDir, game.game_exec || 'game.exe');
        // console.log('Launching game:', exePath);

        if (fs.existsSync(exePath)) {
          try {
            spawn(exePath, { cwd: gameDir, detached: true, stdio: 'ignore' }).unref();
          } catch (err) {
            console.error('Ошибка запуска игры:', err);
            alert('Ошибка при запуске игры: ' + err.message);
          }
        } else {
          alert('Исполняемый файл не найден:\n' + exePath);
        }
      };
    } else {
      // --- ИГРА НЕ УСТАНОВЛЕНА ---
      downloadBtn.textContent = '⬇️ Установить';
      downloadBtn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        handleDownloadClick(game);
      };
    }
  }, 100);
}

async function handleDownloadClick(game) {
  console.log('Download clicked:', game.name);
  
  if (!game || !game.id) {
    alert('Invalid game');
    return;
  }
  
  try {
    const result = await ipcRenderer.invoke('add-game-download', {
      id: game.id,
      name: game.name || game.title,
      developer: game.developer,
      banner_url: game.banner_url
    });
    
    console.log('Download started:', result);
    
    const detailPage = document.getElementById('gameDetailPage');
    detailPage.classList.add('closing');
    
    setTimeout(() => {
      detailPage.classList.remove('active', 'closing');
      document.body.style.overflow = 'auto';
      
      const downloadBtn = document.querySelector('[data-section="downloads"]');
      if (downloadBtn) {
        downloadBtn.click();
      }
    }, 400);
  } catch (e) {
    console.error('Download error:', e);
    alert('Download error: ' + e.message);
  }
}

function closeGameDetail() {
  const detailPage = document.getElementById('gameDetailPage');
  detailPage.classList.add('closing');
  
  setTimeout(() => {
    detailPage.classList.remove('active', 'closing');
    document.body.style.overflow = 'auto';
  }, 400);
}

document.getElementById('backBtn').addEventListener('click', closeGameDetail);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const detailPage = document.getElementById('gameDetailPage');
    if (detailPage && detailPage.classList.contains('active')) {
      closeGameDetail();
    }
  }
});

const toggleBtn = document.getElementById('toggleSidebar');
const sidebar = document.getElementById('sidebar');

if (toggleBtn && sidebar) {
  toggleBtn.addEventListener('click', () => {
    sidebar.classList.toggle('hidden');
  });
}

const navBtns = document.querySelectorAll('.nav-btn');
const contentSections = document.querySelectorAll('.content-section');

navBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    navBtns.forEach(b => b.classList.remove('active'));
    contentSections.forEach(section => section.classList.remove('active'));
    
    btn.classList.add('active');
    const sectionId = btn.dataset.section;
    const section = document.getElementById(sectionId);
    if (section) {
      section.classList.add('active');
    }
  });
});

document.querySelector('.minimize-btn').addEventListener('click', () => {
  ipcRenderer.invoke('minimize-window');
});

document.querySelector('.close-btn').addEventListener('click', () => {
  ipcRenderer.invoke('close-window');
});

window.addEventListener('DOMContentLoaded', () => {
  console.log('DOM loaded');
  initGamesGrid();
  initDownloads();
});