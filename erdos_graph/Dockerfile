FROM node:20-slim AS base

WORKDIR /app

COPY package.json ./

RUN npm install --production && npm cache clean --force

COPY . .

EXPOSE 3000

CMD ["npm", "start"]
