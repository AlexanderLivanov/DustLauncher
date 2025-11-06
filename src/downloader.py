#!/usr/bin/env python3
"""
DuStore Game Downloader Window
Отдельное окно для скачивания игр
"""

import customtkinter as ctk
import tkinter as tk
from tkinter import messagebox
import boto3
import json
import os
import sys
from pathlib import Path
from threading import Thread, Event
import time

# Устанавливаем тему
ctk.set_appearance_mode("dark")
ctk.set_default_color_theme("blue")

# S3 конфиг из переменных окружения
S3_CONFIG = {
    'endpoint_url': 'https://s3.regru.cloud',
    'bucket_name': 'dustore.public.games',
    'access_key': os.environ.get('S3_ACCESS_KEY', '7QBONCR6C6AA9CDZFMRI'),
    'secret_key': os.environ.get('S3_SECRET_KEY', 'HfIRtjxB2K0aVJODNO5qWdmrNhCdiOoSWLAiApJY'),
}


class GameDownloadWindow:
    def __init__(self, game_id, game_name, developer, download_dir):
        self.game_id = game_id
        self.game_name = game_name
        self.developer = developer
        self.download_dir = download_dir
        
        self.is_paused = False
        self.is_cancelled = False
        self.pause_event = Event()
        self.pause_event.set()
        
        self.s3_client = None
        self.download_thread = None
        
        # Создаём главное окно
        self.root = ctk.CTk()
        self.root.title(f"🎮 Downloading: {game_name}")
        self.root.geometry("500x300")
        self.root.resizable(False, False)
        
        self.setup_ui()
        self.init_s3()
        self.start_download()
    
    def setup_ui(self):
        """Создать интерфейс"""
        
        # Главный контейнер
        main_frame = ctk.CTkFrame(self.root)
        main_frame.pack(fill="both", expand=True, padx=20, pady=20)
        
        # Название игры
        title_label = ctk.CTkLabel(
            main_frame,
            text=f"🎮 {self.game_name}",
            font=("Arial", 18, "bold")
        )
        title_label.pack(pady=(0, 20))
        
        # Прогресс бар
        self.progress_bar = ctk.CTkProgressBar(main_frame)
        self.progress_bar.set(0)
        self.progress_bar.pack(fill="x", pady=10)
        
        # Информация о прогрессе
        self.progress_label = ctk.CTkLabel(
            main_frame,
            text="0% | 0 MB / 0 MB | 0 MB/s",
            font=("Arial", 12),
            text_color="#888888"
        )
        self.progress_label.pack(pady=5)
        
        # Статус
        self.status_label = ctk.CTkLabel(
            main_frame,
            text="⏳ Инициализация...",
            font=("Arial", 11),
            text_color="#888888"
        )
        self.status_label.pack(pady=10)
        
        # Лог вывода
        log_label = ctk.CTkLabel(
            main_frame,
            text="📋 Лог",
            font=("Arial", 10, "bold")
        )
        log_label.pack(anchor="w", pady=(10, 5))
        
        log_frame = ctk.CTkFrame(main_frame)
        log_frame.pack(fill="both", expand=True, pady=5)
        
        self.log_text = tk.Text(
            log_frame,
            bg="#212121",
            fg="#00ff00",
            font=("Courier", 8),
            height=5
        )
        self.log_text.pack(side="left", fill="both", expand=True)
        
        log_scroll = tk.Scrollbar(log_frame, command=self.log_text.yview)
        log_scroll.pack(side="right", fill="y")
        self.log_text.config(yscrollcommand=log_scroll.set)
        self.log_text.config(state="disabled")
        
        # Кнопки управления
        button_frame = ctk.CTkFrame(main_frame)
        button_frame.pack(fill="x", pady=(10, 0))
        
        self.pause_btn = ctk.CTkButton(
            button_frame,
            text="⏸ Pause",
            command=self.toggle_pause,
            fg_color="#f59e0b",
            hover_color="#d97706",
            width=120
        )
        self.pause_btn.pack(side="left", padx=5)
        
        self.cancel_btn = ctk.CTkButton(
            button_frame,
            text="❌ Cancel",
            command=self.cancel_download,
            fg_color="#ef4444",
            hover_color="#dc2626",
            width=120
        )
        self.cancel_btn.pack(side="left", padx=5)
        
        self.close_btn = ctk.CTkButton(
            button_frame,
            text="✓ Close",
            command=self.close_window,
            fg_color="#10b981",
            hover_color="#059669",
            width=120,
            state="disabled"
        )
        self.close_btn.pack(side="left", padx=5)
    
    def init_s3(self):
        """Инициализировать S3 клиент"""
        try:
            self.s3_client = boto3.client(
                's3',
                endpoint_url=S3_CONFIG['endpoint_url'],
                aws_access_key_id=S3_CONFIG['access_key'],
                aws_secret_access_key=S3_CONFIG['secret_key'],
                region_name='us-east-1'
            )
            self.add_log("✅ S3 клиент инициализирован")
        except Exception as e:
            self.add_log(f"❌ Ошибка S3: {str(e)}")
            messagebox.showerror("Ошибка", f"Ошибка S3: {str(e)}")
            self.root.destroy()
    
    def start_download(self):
        """Начать скачивание"""
        self.download_thread = Thread(target=self.download_game, daemon=True)
        self.download_thread.start()
    
    def download_game(self):
        """Скачать игру"""
        try:
            # Получаем манифест
            self.update_status("📥 Получение манифеста...")
            manifest_key = f"{self.developer}/{self.game_id}/manifest.json"
            print("[DEBUG] Bucket:", S3_CONFIG['bucket_name'])
            print("[DEBUG] Manifest key:", manifest_key)
            # print(f"[DEBUG] Downloading from bucket={S3_CONFIG['bucket_name']}, key={manifest_key}")

            response = self.s3_client.get_object(
                Bucket=S3_CONFIG['bucket_name'],
                Key=manifest_key
            )
            manifest = json.loads(response['Body'].read().decode('utf-8'))
            
            files = manifest.get('files', {})
            total_files = len(files)
            downloaded = 0
            
            self.add_log(f"📦 Всего файлов: {total_files}")
            
            # Создаём папку
            game_path = Path(self.download_dir) / self.game_id
            game_path.mkdir(parents=True, exist_ok=True)
            
            for i, (file_path, file_info) in enumerate(files.items()):
                # Проверяем паузу и отмену
                self.pause_event.wait()
                if self.is_cancelled:
                    self.add_log("❌ Скачивание отменено")
                    break
                
                try:
                    full_path = game_path / file_path
                    full_path.parent.mkdir(parents=True, exist_ok=True)
                    
                    s3_key = f"{self.developer}/{self.game_id}/files/{file_path}"
                    
                    self.update_status(f"📥 {file_path}")
                    self.s3_client.download_file(
                        S3_CONFIG['bucket_name'],
                        s3_key,
                        str(full_path)
                    )
                    
                    downloaded += 1
                    progress = (i + 1) / total_files
                    self.progress_bar.set(progress)
                    
                    percent = int(progress * 100)
                    self.progress_label.configure(text=f"{percent}% | Файл {i+1}/{total_files}")
                    self.add_log(f"✓ {file_path}")
                
                except Exception as e:
                    self.add_log(f"❌ Ошибка {file_path}: {str(e)}")
            
            if not self.is_cancelled:
                self.progress_bar.set(1.0)
                self.progress_label.configure(text="100% | Завершено!")
                self.update_status(f"✅ Загруженo {downloaded}/{total_files} файлов")
                self.add_log(f"\n✅ Скачивание завершено!")
                self.pause_btn.configure(state="disabled")
                self.cancel_btn.configure(state="disabled")
                self.close_btn.configure(state="normal")
                print("DOWNLOAD_COMPLETE")
                sys.exit(0)
        
        except Exception as e:
            self.add_log(f"\n❌ Ошибка скачивания: {str(e)}")
            self.update_status("❌ Ошибка")
            messagebox.showerror("Ошибка", f"Ошибка скачивания: {str(e)}")
    
    def toggle_pause(self):
        """Пауза/Продолжить"""
        if self.is_paused:
            self.is_paused = False
            self.pause_event.set()
            self.pause_btn.configure(text="⏸ Pause")
            self.add_log("▶ Продолжение...")
        else:
            self.is_paused = True
            self.pause_event.clear()
            self.pause_btn.configure(text="▶ Resume")
            self.add_log("⏸ Пауза...")
    
    def cancel_download(self):
        """Отменить скачивание"""
        self.is_cancelled = True
        self.pause_event.set()  # Разблокируем паузу
        self.pause_btn.configure(state="disabled")
        self.cancel_btn.configure(state="disabled")
        self.add_log("❌ Скачивание отменяется...")
    
    def update_status(self, text):
        """Обновить статус"""
        self.status_label.configure(text=text)
        self.root.update()
    
    def add_log(self, text):
        """Добавить в лог"""
        self.log_text.config(state="normal")
        self.log_text.insert(tk.END, text + "\n")
        self.log_text.see(tk.END)
        self.log_text.config(state="disabled")
        self.root.update()
    
    def close_window(self):
        """Закрыть окно"""
        self.root.destroy()
    
    def run(self):
        """Запустить окно"""
        self.root.mainloop()


def main():
    """Главная функция"""
    if len(sys.argv) < 4:
        print("Usage: python downloader_window.py <game_id> <game_name> <developer> <download_dir>")
        sys.exit(1)
    
    game_id = sys.argv[1]
    game_name = sys.argv[2]
    developer = sys.argv[3]
    download_dir = sys.argv[4]
    
    window = GameDownloadWindow(game_id, game_name, developer, download_dir)
    window.run()


if __name__ == '__main__':
    main()