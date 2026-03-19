@echo off
:: RecNPack Release Script
:: Usage: release.bat 1.0.1
:: Copies the installer from the source build, tags, and pushes.
:: You still need to manually upload the .exe on GitHub Releases page.

set VERSION=%1
if "%VERSION%"=="" (
    echo Usage: release.bat ^<version^>
    echo Example: release.bat 1.0.2
    exit /b 1
)

echo.
echo ==============================================
echo  RecNPack Release Script — v%VERSION%
echo ==============================================
echo.

:: Confirm
set /p CONFIRM=Tag and push v%VERSION%? (y/n):
if /i not "%CONFIRM%"=="y" exit /b 0

:: Tag the commit
git tag -a "v%VERSION%" -m "Release v%VERSION%"
if errorlevel 1 (
    echo ERROR: Failed to create tag.
    exit /b 1
)

:: Push tag to GitHub
git push origin main
git push origin "v%VERSION%"
if errorlevel 1 (
    echo ERROR: Failed to push. Make sure remote 'origin' is set.
    exit /b 1
)

echo.
echo ✓ Tag v%VERSION% pushed to GitHub.
echo.
echo NEXT STEPS:
echo  1. Go to: https://github.com/YOUR_USERNAME/RecNPack/releases/new
echo  2. Select tag: v%VERSION%
echo  3. Upload: RecNPack Setup %VERSION%.exe
echo  4. Write release notes and publish.
echo.
pause
