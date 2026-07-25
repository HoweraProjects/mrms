# ── Build ────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src
COPY Directory.Build.props ./
COPY Mrms.sln ./
COPY src/ ./src/
COPY tests/ ./tests/
RUN dotnet restore Mrms.sln
RUN dotnet publish src/Mrms.Api/Mrms.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

# ── Runtime ──────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish ./
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENV ASPNETCORE_ENVIRONMENT=Production
ENTRYPOINT ["dotnet", "Mrms.Api.dll"]
