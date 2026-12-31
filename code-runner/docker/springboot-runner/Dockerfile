FROM maven:3.9.9-eclipse-temurin-21-alpine
ENV MAVEN_USER_HOME=/opt/m2
RUN mkdir -p /opt/spring-template/src/main/java/com/example/app /opt/m2
COPY pom.xml /opt/spring-template/pom.xml
COPY App.java /opt/spring-template/src/main/java/com/example/app/App.java
RUN cd /opt/spring-template && mvn -q -B -Dmaven.repo.local=/opt/m2/repository dependency:go-offline package -DskipTests && rm -rf /opt/spring-template/target && chmod -R a+rX /opt/spring-template /opt/m2
WORKDIR /code
