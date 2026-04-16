ARG VERSION=5.7.14
FROM dockware/dev:${VERSION}

ARG CONNECTOR_VERSION=2.2.0

# download and install SwagMigrationConnector
RUN curl -fsSL "https://github.com/shopware/SwagMigrationConnector/archive/refs/tags/${CONNECTOR_VERSION}.zip" \
        -o /tmp/connector.zip \
    && unzip -q /tmp/connector.zip -d /tmp/connector \
    && mkdir -p /var/www/html/custom/plugins \
    && mv "$(find /tmp/connector -mindepth 1 -maxdepth 1 -type d | head -1)" \
        /var/www/html/custom/plugins/SwagMigrationConnector \
    && rm -rf /tmp/connector.zip /tmp/connector

COPY fixtures/shopware5/shopware5x.sql /tmp/shopware5x.sql
COPY src/sources/shopware5/init.sh /source-init.sh
RUN chmod +x /source-init.sh

ENTRYPOINT ["/source-init.sh"]
