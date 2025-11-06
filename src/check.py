#!/usr/bin/env python3
"""
check_s3_paths.py
Скрипт для проверки структуры бакета S3 и вывода ключей объектов
"""

import boto3
import os

# Конфиг S3 из переменных окружения (или можно вставить прямо)
S3_CONFIG = {
    'endpoint_url': 'https://s3.regru.cloud',
    'bucket_name': 'dustore.public.games',
    'access_key': os.environ.get('S3_ACCESS_KEY', '7QBONCR6C6AA9CDZFMRI'),
    'secret_key': os.environ.get('S3_SECRET_KEY', 'HfIRtjxB2K0aVJODNO5qWdmrNhCdiOoSWLAiApJY'),
}

def main():
    s3 = boto3.client(
        's3',
        endpoint_url=S3_CONFIG['endpoint_url'],
        aws_access_key_id=S3_CONFIG['access_key'],
        aws_secret_access_key=S3_CONFIG['secret_key'],
        region_name='us-east-1'
    )

    prefix = input("Введите префикс для фильтрации (напр. developer/ или оставьте пустым для всего): ").strip()

    kwargs = {
        'Bucket': S3_CONFIG['bucket_name'],
        'Prefix': prefix
    }

    print(f"[INFO] Сканируем бакет '{S3_CONFIG['bucket_name']}' с префиксом '{prefix}'...\n")

    while True:
        response = s3.list_objects_v2(**kwargs)

        for obj in response.get('Contents', []):
            print(obj['Key'])

        if response.get('IsTruncated'):  # если больше 1000 объектов
            kwargs['ContinuationToken'] = response['NextContinuationToken']
        else:
            break

    print("\n[INFO] Сканирование завершено.")

if __name__ == "__main__":
    main()
