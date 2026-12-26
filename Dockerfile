# MaintainerOS web console — static site, no build step.
#   docker build -t maintaineros .
#   docker run --rm -p 8080:80 maintaineros
#   open http://localhost:8080
FROM nginx:alpine

# Serve only the web console; CLI/SQL/tests stay out of the image.
COPY index.html manifest.json icon.svg robots.txt sitemap.xml /usr/share/nginx/html/
COPY assets /usr/share/nginx/html/assets

EXPOSE 80
