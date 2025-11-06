const { ipcRenderer } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');

function renderGameButton(gameData) {
  const gamesRoot = path.join(os.homedir(), 'AppData', 'Local', 'DustLauncher', 'games');
  const gamePath = path.join(gamesRoot, gameData.studio_id, gameData.id);

  const container = document.getElementById(`game-${gameData.id}-button`);
  container.innerHTML = ''; // очищаем

  if (fs.existsSync(gamePath) && fs.readdirSync(gamePath).length > 0) {
    // Если игра есть, показываем "Играть"
    const playBtn = document.createElement('button');
    playBtn.textContent = 'Играть';
    playBtn.onclick = () => {
      const exePath = path.join(gamePath, gameData.game_executable);
      if (fs.existsSync(exePath)) {
        spawn(exePath, { cwd: gamePath, detached: true, stdio: 'ignore' }).unref();
      } else {
        alert('Исполняемый файл игры не найден!');
      }
    };
    container.appendChild(playBtn);
  } else {
    // Иначе "Скачать"
    const downloadBtn = document.createElement('button');
    downloadBtn.textContent = 'Скачать';
    downloadBtn.onclick = () => {
      ipcRenderer.invoke('add-game-download', {
        id: gameData.id,
        name: gameData.name,
        developer: gameData.studio_id
      });
    };
    container.appendChild(downloadBtn);
  }
}
