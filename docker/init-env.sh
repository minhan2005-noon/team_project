#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -e .env ]; then
  if ! grep -q '^INTERNAL_API_SECRET=' .env; then
    internal_key=$(openssl rand -hex 32)
    printf '\nINTERNAL_API_SECRET=%s\n' "$internal_key" >> .env
    echo 'Đã bổ sung INTERNAL_API_SECRET vào .env hiện tại.'
  else
    echo 'Đã có .env ở thư mục gốc. Compose sẽ dùng cấu hình hiện tại.'
  fi
  exit 0
fi
umask 077
env_tmp=$(mktemp ./.env.new.XXXXXX)
trap 'rm -f "$env_tmp"' EXIT
db_key=$(openssl rand -hex 24)
auth_key=$(openssl rand -hex 32)
internal_key=$(openssl rand -hex 32)
sed -e "s/^POSTGRES_PASSWORD=$/POSTGRES_PASSWORD=$db_key/" \
    -e "s/^BETTER_AUTH_SECRET=$/BETTER_AUTH_SECRET=$auth_key/" \
    -e "s/^INTERNAL_API_SECRET=$/INTERNAL_API_SECRET=$internal_key/" .env.example > "$env_tmp"
# Tạo file một lần, kể cả khi hai tiến trình cùng khởi tạo.
ln "$env_tmp" .env
echo 'Đã tạo .env ở thư mục gốc với quyền đọc/ghi của chủ sở hữu.'
