@echo off
chcp 936 >nul
setlocal
title 一键提交到 GitHub - Neka Blade

rem ==================== 可修改的配置 ====================
rem PROJECT = 要提交的目录。默认是本脚本所在目录（%~dp0）。
rem 也支持绝对路径，例如：
rem set "PROJECT=D:\Users\rao'jin'lin\Desktop\neka-blade-0.31"
rem 把本脚本放到别处、再用绝对路径指向项目，就不会把自己提交进去。
set "PROJECT=%~dp0"
set "REPO=https://github.com/Yulin-R/neka-blade.git"
set "BRANCH=main"
set "ADD=-A"
set "MSG=chore: 同步本地 0.3.1 版本"
set "NAME=Yulin-R"
set "EMAIL=133378321+Yulin-R@users.noreply.github.com"
rem ======================================================
rem REPO   = 提交到哪个仓库（改这一行就能换目标仓库）
rem BRANCH = 提交到哪个分支
rem ADD    = 提交哪些文件：-A 表示全部；也可写 "src index.html style.css"
rem MSG    = 提交说明
rem NAME / EMAIL = 提交作者
rem 想排除某个文件/文件夹，请编辑项目目录下的 .gitignore
rem ======================================================

cd /d "%~dp0"

cd /d "%PROJECT%" 2>nul
if errorlevel 1 (
  echo.
  echo   [错误] 找不到要提交的目录：
  echo   %PROJECT%
  goto :done
)

echo.
echo   目录：%CD%
echo   仓库：%REPO%
echo   分支：%BRANCH%
echo.

set "GIT=git"
where git >nul 2>nul
if errorlevel 1 set "GIT=C:\Program Files\Git\cmd\git.exe"
"%GIT%" --version >nul 2>nul
if errorlevel 1 (
  echo   [错误] 没有找到 Git。先安装：winget install --id Git.Git -e
  goto :done
)

set "FIRST=0"
if not exist ".git" set "FIRST=1"

if "%FIRST%"=="1" (
  echo   首次使用：初始化仓库...
  "%GIT%" init -b %BRANCH% >nul
  "%GIT%" config core.autocrlf false
  "%GIT%" config core.quotepath false
  "%GIT%" config user.name "%NAME%"
  "%GIT%" config user.email "%EMAIL%"
)
"%GIT%" config http.schannelCheckRevoke false

"%GIT%" remote get-url origin >nul 2>nul
if errorlevel 1 ("%GIT%" remote add origin %REPO%) else ("%GIT%" remote set-url origin %REPO%)

echo   连接远端...
"%GIT%" fetch origin
"%GIT%" rev-parse --verify --quiet origin/%BRANCH% >nul
if errorlevel 1 (
  echo   远端还没有 %BRANCH% 分支，将创建首次提交。
) else (
  if "%FIRST%"=="1" (
    echo   接入远端历史...
    "%GIT%" reset --soft origin/%BRANCH%
  )
)

echo   暂存改动...
"%GIT%" add %ADD%

"%GIT%" status --porcelain > "%TEMP%\neka_blade_status.txt"
set "SIZE=0"
for %%A in ("%TEMP%\neka_blade_status.txt") do set "SIZE=%%~zA"

if "%SIZE%"=="0" (
  echo   没有需要提交的新改动。
  goto :push
)

echo   本次改动：
type "%TEMP%\neka_blade_status.txt"
echo.
"%GIT%" commit -m "%MSG%"
if errorlevel 1 (
  echo   [错误] 提交失败，请看上面的提示。
  goto :done
)

:push
echo   推送到 GitHub...
"%GIT%" push -u origin %BRANCH%
if errorlevel 1 (
  echo   推送被拒绝，先与远端同步再重试...
  "%GIT%" pull --rebase origin %BRANCH%
  "%GIT%" push -u origin %BRANCH%
  if errorlevel 1 (
    echo   [错误] 推送仍未成功，请把上面的信息发给我。
    goto :done
  )
)

echo.
echo   完成。最近提交：
"%GIT%" log --oneline -3
echo.
"%GIT%" status -sb

:done
echo.
if /i not "%~1"=="-nopause" pause
endlocal
