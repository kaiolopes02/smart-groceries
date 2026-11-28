FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN sh ./mvnw -B -DskipTests dependency:go-offline
COPY src src
RUN sh ./mvnw -B -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/backend-0.1.0.jar app.jar
ENV JAVA_TOOL_OPTIONS="-Xmx320m"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
