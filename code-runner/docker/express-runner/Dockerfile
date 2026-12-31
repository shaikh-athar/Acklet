FROM node:20-alpine
RUN mkdir -p /opt/express-app && cd /opt/express-app && npm init -y >/dev/null 2>&1 && npm install --no-audit --no-fund express@4.21.2 && chmod -R a+rX /opt/express-app
ENV NODE_PATH=/opt/express-app/node_modules
WORKDIR /code
