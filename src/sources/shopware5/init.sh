#!/bin/bash
set -euo pipefail

API_USERNAME="${MTS_SOURCE_API_USERNAME:-mts-api}"
API_PASSWORD="${MTS_SOURCE_API_PASSWORD:-mts-api-password}"
API_KEY="${MTS_SOURCE_API_KEY:-mts-api-key-12345678901234567890}"

log() { echo "[shopware5-init] $*"; }

# Start dockware in background and keep its PID for the final wait
/bin/bash /entrypoint.sh &
DOCKWARE_PID=$!

log "Waiting for MySQL..."
until mysql -uroot -proot -e "SELECT 1" >/dev/null 2>&1; do sleep 2; done
log "MySQL ready"

log "Waiting for Shopware database bootstrap..."
until mysql -uroot -proot shopware -e "SELECT 1 FROM s_core_shops LIMIT 1" >/dev/null 2>&1; do sleep 2; done
log "Shopware database ready"

log "Importing fixture data..."
mysql -uroot -proot shopware < /tmp/shopware5x.sql
log "Fixture data imported"

# The fixture schema is from 5.7, but 5.4 names this column ID
if [[ "${MTS_SOURCE_VERSION:-}" == 5.4.* ]]; then
    mysql -uroot -proot shopware -e "ALTER TABLE s_order_documents CHANGE id ID int NOT NULL AUTO_INCREMENT;"
    log "Restored 5.4 column s_order_documents.ID"
fi

cd /var/www/html

# Deactivate plugins present in the database but missing from the filesystem.
# Dockware images may have such entries which cause boot errors on sw:plugin:refresh.
log "Deactivating filesystem-absent plugins..."
PLUGIN_NAMES=$(
    find /var/www/html/engine/Shopware/Plugins/Default -mindepth 2 -maxdepth 2 -type d 2>/dev/null | xargs -I{} basename {}
    find /var/www/html/custom/plugins -mindepth 1 -maxdepth 1 -type d 2>/dev/null | xargs -I{} basename {}
)
IN_CLAUSE=$(echo "$PLUGIN_NAMES" | sort -u | awk '{printf "'"'"'%s'"'"',",$0}' | sed 's/,$//')
mysql -uroot -proot shopware \
    -e "UPDATE s_core_plugins SET active=0, installation_date=NULL WHERE name NOT IN ($IN_CLAUSE);" \
    2>/dev/null || true
mysql -uroot -proot shopware \
    -e "DELETE FROM s_core_subscribes WHERE pluginID NOT IN (SELECT id FROM s_core_plugins WHERE active=1);" \
    2>/dev/null || true

# Disable SSL-only enforcement in the connector (test environment uses plain HTTP)
sed -i 's/throw new UnsecureRequestException[^;]*;//g' \
    /var/www/html/custom/plugins/SwagMigrationConnector/Controllers/SwagMigrationApiControllerBase.php

# Install and activate SwagMigrationConnector (files already in place from Dockerfile)
log "Installing and activating SwagMigrationConnector..."
php bin/console sw:plugin:refresh
INSTALL_OUT=$(php bin/console sw:plugin:install --activate SwagMigrationConnector 2>&1) || true
echo "$INSTALL_OUT" | grep -qiE "successfully installed|already installed|activated|already activated" || { echo "$INSTALL_OUT"; exit 1; }
php bin/console sw:cache:clear
log "SwagMigrationConnector ready"

# Create the API user that the migration runner will use to connect
log "Creating API user..."
mysql -uroot -proot shopware <<SQL
INSERT INTO s_core_auth (roleID, localeID, username, password, encoder, apiKey, name, email, active)
VALUES (
    (SELECT id FROM s_core_auth_roles ORDER BY id LIMIT 1),
    (SELECT id FROM s_core_locales ORDER BY id LIMIT 1),
    '$API_USERNAME',
    MD5('$API_PASSWORD'),
    'LegacyBackendMd5',
    '$API_KEY',
    'MTS API User',
    'mts@example.com',
    1
);
SQL
log "API user ready"

touch /tmp/source-ready
log "Setup complete"

wait $DOCKWARE_PID
