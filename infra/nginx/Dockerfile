FROM owasp/modsecurity-crs:nginx-alpine

ENV HTTPS_PORT=8443

USER root
RUN install -d -m 0755 -o nginx -g nginx /var/log/syncspace
USER nginx

# Writes the Prometheus login file and Neko network ACLs at start.
COPY --chmod=0755 40-prometheus-htpasswd.sh 41-neko-network-acl.sh /docker-entrypoint.d/

COPY conf.d/default.conf.template \
     /etc/nginx/templates/conf.d/default.conf.template
COPY grafana-404.html /usr/share/nginx/html/grafana-404.html
