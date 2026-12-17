# Etapa 1: Clona o repositório e compila o app TypeScript/Vite
FROM node:20-alpine AS builder

RUN apk add --no-cache git

WORKDIR /app
RUN git clone --depth 1 https://github.com/MCsoftweres/Bilheteria-Local-Eventos-PDV-e-Portaria.git .

RUN npm ci || npm install
RUN npm run build

# Etapa 2: Servir os arquivos estáticos com Nginx Alpine
FROM nginx:1.27-alpine

COPY --from=builder /app/dist /usr/share/nginx/html

# Configuração leve para SPA (fallback para index.html e suporte a .wasm do sql.js)
RUN cat <<'EOF' > /etc/nginx/conf.d/default.conf
server {
    listen 80;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location ~* \.wasm$ {
        default_type application/wasm;
    }
}
EOF

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
