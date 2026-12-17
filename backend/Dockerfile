# Build do Angular: usa environment.prod.ts versionado (config pública do Firebase).
FROM node:22-alpine AS web
WORKDIR /web
# Vazio = mesma origem da API (o Spring Boot serve o SPA).
ARG API_BASE=
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN sed -i "s#apiBase: '[^']*'#apiBase: '${API_BASE}'#" src/environments/environment.prod.ts \
    && grep -q "apiBase: '${API_BASE}'," src/environments/environment.prod.ts \
    && npx ng build

# Build do backend com o bundle embutido em classpath:/static.
FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY backend/.mvn .mvn
COPY backend/mvnw backend/pom.xml ./
# O checkout no Windows pode converter o script para CRLF e quebrar o /bin/sh.
RUN sed -i 's/\r$//' mvnw
RUN sh ./mvnw -B -DskipTests dependency:go-offline
COPY backend/src src
COPY --from=web /web/dist/frontend/browser/ src/main/resources/static/
# Falha cedo se o bundle não chegou: um jar sem static derruba a rota /.
RUN test -f src/main/resources/static/index.html
RUN sh ./mvnw -B -DskipTests package
# Confirma que o Spring Boot empacotou o bundle dentro do jar.
RUN jar tf target/backend-0.1.0.jar | grep -q 'BOOT-INF/classes/static/index.html'

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/backend-0.1.0.jar app.jar
ENV JAVA_TOOL_OPTIONS="-Xmx320m"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
