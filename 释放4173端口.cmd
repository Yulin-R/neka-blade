@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title 释放 4173 端口
echo 此操作会结束占用 TCP 4173 端口的程序。
echo.
powershell.exe -NoLogo -NoProfile -Command ^
  "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=New-Object System.Text.UTF8Encoding;" ^
  "$port=4173; $netstatPath=Join-Path $env:SystemRoot 'System32\netstat.exe';" ^
  "function Get-ListenerIds {" ^
  "  $rows=@(& $netstatPath -ano -p tcp);" ^
  "  if($LASTEXITCODE -ne 0){throw '无法查询端口占用情况。'};" ^
  "  $pattern='^\s*TCP\s+\S+:'+$port+'\s+\S+\s+LISTENING\s+(\d+)\s*$';" ^
  "  @($rows | ForEach-Object {if($_ -match $pattern){[int]$Matches[1]}} | Sort-Object -Unique);" ^
  "};" ^
  "try {" ^
  "  $listenerIds=@(Get-ListenerIds);" ^
  "  if($listenerIds.Count -eq 0){Write-Host ('端口 {0} 未被占用，无需释放。' -f $port); exit 0};" ^
  "  foreach($listenerId in $listenerIds){" ^
  "    if($listenerId -le 4){throw '端口由系统进程占用，无法通过此脚本释放。'};" ^
  "    if(@(Get-ListenerIds) -notcontains $listenerId){continue};" ^
  "    $ownerProcess=Get-Process -Id $listenerId -ErrorAction SilentlyContinue;" ^
  "    if($null -eq $ownerProcess){continue};" ^
  "    Write-Host ('正在结束占用端口的程序：{0}（PID {1}）' -f $ownerProcess.ProcessName,$listenerId);" ^
  "    Stop-Process -InputObject $ownerProcess -Force -ErrorAction Stop;" ^
  "    [void]$ownerProcess.WaitForExit(2000);" ^
  "  };" ^
  "  if(@(Get-ListenerIds).Count -gt 0){throw ('端口 {0} 仍被占用，请检查是否有程序自动重启。' -f $port)};" ^
  "  Write-Host ('端口 {0} 已释放，可以重新启动游戏。' -f $port); exit 0;" ^
  "} catch {" ^
  "  Write-Host ('释放失败：'+$_.Exception.Message);" ^
  "  Write-Host '如果提示拒绝访问，请右键此文件，选择以管理员身份运行。'; exit 1;" ^
  "}"
set "releaseExitCode=%errorlevel%"
echo.
pause
exit /b %releaseExitCode%
