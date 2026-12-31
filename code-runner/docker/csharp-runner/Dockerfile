FROM mcr.microsoft.com/dotnet/sdk:8.0

ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 \
    DOTNET_NOLOGO=1 \
    DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1 \
    NUGET_PACKAGES=/opt/nuget \
    DOTNET_CLI_HOME=/tmp/dotnet-home

RUN mkdir -p /opt/template /opt/nuget && \
    cd /opt/template && \
    dotnet new console --no-restore -n App -o /opt/template && \
    dotnet restore /opt/template/App.csproj && \
    dotnet build /opt/template/App.csproj -c Release --no-restore && \
    chmod -R a+rX /opt/template /opt/nuget

WORKDIR /code
