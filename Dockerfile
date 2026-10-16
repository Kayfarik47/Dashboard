FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
RUN npm install --omit=dev
COPY *.js *.json ./
COPY public ./public
COPY private ./private
COPY test ./test
RUN npm test
EXPOSE 3000
CMD ["npm","start"]
