# Service de sauvegarde : pg_dump + chiffrement age + copie hors site (rclone) facultative
FROM postgres:16-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends age rclone ca-certificates && rm -rf /var/lib/apt/lists/*
COPY scripts/backup.sh /usr/local/bin/artis-backup
COPY backup/loop.sh /usr/local/bin/artis-backup-loop
RUN chmod +x /usr/local/bin/artis-backup /usr/local/bin/artis-backup-loop
CMD ["artis-backup-loop"]
