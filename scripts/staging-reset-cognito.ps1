<#
.SYNOPSIS
  One-off staging reset, Cognito half: deletes every user in the STAGING user
  pool (mandi-staging, af-south-1) except KEEP_EMAIL. Never production.

.DESCRIPTION
  Run on your own PC with the AWS CLI v2 and the mandi profile. Dry run by
  default: prints how many users it would delete and keep. -Confirm deletes.
  Output is counts only: never an email address.

  Refuses unless:
    - the pool is exactly "mandi-staging" in af-south-1 (exactly one such pool);
    - KEEP_EMAIL exists in that pool, is enabled and is in the superadmin group;
    - its Cognito sub equals -KeepUserId, the web.users id that
      `node scripts/staging-reset.mjs` (the database dry run) prints after
      checking that the same account exists in the database as superadmin.
      Your PC can't reach the staging database, so this id is the link.

.EXAMPLE
  $env:AWS_PROFILE = "mandi"
  $env:KEEP_EMAIL  = "dev@joinmandi.com"
  .\scripts\staging-reset-cognito.ps1 -KeepUserId <id from the DB dry run>            # dry run
  .\scripts\staging-reset-cognito.ps1 -KeepUserId <id from the DB dry run> -Confirm   # deletes
#>
# No [CmdletBinding()] on purpose: it would make -Confirm PowerShell's own
# prompt switch. Here -Confirm means "really delete".
param(
  [string]$KeepUserId,
  [string]$KeepEmail = $env:KEEP_EMAIL,
  [switch]$Confirm
)

$ErrorActionPreference = "Stop"
$Region   = "af-south-1"
$PoolName = "mandi-staging"

function Refuse([string]$Message) {
  Write-Host "REFUSED: $Message" -ForegroundColor Red
  exit 2
}

# Runs the AWS CLI and returns its JSON output as objects. Throws on failure,
# with the CLI's error code only (its messages can echo a username).
function Invoke-Aws {
  # Windows PowerShell 5.1 turns redirected stderr into a terminating error
  # under "Stop"; read the exit code instead.
  $ErrorActionPreference = "Continue"
  $out = & aws @args --region $Region --output json 2>&1
  if ($LASTEXITCODE -ne 0) {
    $text = ($out | Out-String)
    $code = if ($text -match '\(([A-Za-z]+Exception|[A-Za-z]+Error)\)') { $Matches[1] } else { "aws exit $LASTEXITCODE" }
    throw [System.Exception]::new($code)
  }
  $json = ($out | Out-String).Trim()
  if ($json) { return $json | ConvertFrom-Json }
  return $null
}

# ── Guards ───────────────────────────────────────────────────────
if ($env:AWS_PROFILE -ne "mandi") { Refuse 'set $env:AWS_PROFILE = "mandi" first' }
if (-not $KeepEmail -or $KeepEmail.Trim() -notmatch '^[^\s@]+@[^\s@]+\.[^\s@]+$') {
  Refuse "KEEP_EMAIL is required (the one superadmin to keep)"
}
$KeepEmail = $KeepEmail.Trim().ToLowerInvariant()
if (-not $KeepUserId -or $KeepUserId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') {
  Refuse "-KeepUserId is required: the 'KEEP_EMAIL web.users id' line from the database dry run"
}
$KeepUserId = $KeepUserId.ToLowerInvariant()

$pools = @((Invoke-Aws cognito-idp list-user-pools --max-results 60).UserPools | Where-Object { $_.Name -eq $PoolName })
if ($pools.Count -ne 1) { Refuse "expected exactly one user pool named $PoolName in $Region, found $($pools.Count)" }
$PoolId = $pools[0].Id

try {
  $keep = Invoke-Aws cognito-idp admin-get-user --user-pool-id $PoolId --username $KeepEmail
} catch {
  if ($_.Exception.Message -eq "UserNotFoundException") { Refuse "KEEP_EMAIL does not exist in $PoolName" }
  throw
}
$keepSub = ($keep.UserAttributes | Where-Object { $_.Name -eq "sub" } | Select-Object -First 1).Value
if (-not $keep.Enabled) { Refuse "KEEP_EMAIL is disabled in Cognito" }
if ($keepSub -ne $KeepUserId) { Refuse "KEEP_EMAIL's Cognito sub does not match -KeepUserId (its web.users id)" }
$groups = @((Invoke-Aws cognito-idp admin-list-groups-for-user --user-pool-id $PoolId --username $KeepEmail).Groups | ForEach-Object { $_.GroupName })
if ($groups -notcontains "superadmin") { Refuse "KEEP_EMAIL is not in the Cognito superadmin group" }

# ── Plan ─────────────────────────────────────────────────────────
# The CLI pages through list-users itself.
$users = @((Invoke-Aws cognito-idp list-users --user-pool-id $PoolId).Users)
$isKeep = {
  param($u)
  $sub = ($u.Attributes | Where-Object { $_.Name -eq "sub" } | Select-Object -First 1).Value
  ($sub -eq $keepSub) -or ($u.Username -eq $keep.Username)
}
$toKeep   = @($users | Where-Object { & $isKeep $_ })
$toDelete = @($users | Where-Object { -not (& $isKeep $_) })
if ($toKeep.Count -ne 1) { Refuse "expected KEEP_EMAIL once in the user list, found $($toKeep.Count)" }

Write-Host "Pool $PoolName ($Region). KEEP_EMAIL: in Cognito, enabled, superadmin group, sub matches the database."
Write-Host ("Users: {0} in the pool, {1} to delete, {2} to keep." -f $users.Count, $toDelete.Count, $toKeep.Count)
$byStatus = $toDelete | Group-Object UserStatus | Sort-Object Name
foreach ($g in $byStatus) { Write-Host ("  to delete, {0}: {1}" -f $g.Name, $g.Count) }

if (-not $Confirm) {
  Write-Host "DRY RUN: nothing deleted. To delete, run again with -Confirm."
  exit 0
}

# ── Delete ───────────────────────────────────────────────────────
$deleted = 0
$failed  = @{}
foreach ($u in $toDelete) {
  try {
    Invoke-Aws cognito-idp admin-delete-user --user-pool-id $PoolId --username $u.Username | Out-Null
    $deleted++
  } catch {
    $code = $_.Exception.Message
    if ($failed.ContainsKey($code)) { $failed[$code]++ } else { $failed[$code] = 1 }
  }
}

$left = @((Invoke-Aws cognito-idp list-users --user-pool-id $PoolId).Users)
$keptStill = @($left | Where-Object { & $isKeep $_ }).Count
Write-Host ("Deleted {0} of {1}. Users left in the pool: {2} (KEEP_EMAIL present: {3})." -f $deleted, $toDelete.Count, $left.Count, ($keptStill -eq 1))
foreach ($k in $failed.Keys) { Write-Host ("  failed, {0}: {1}" -f $k, $failed[$k]) -ForegroundColor Yellow }
if ($failed.Count -gt 0 -or $keptStill -ne 1 -or $left.Count -ne 1) {
  Write-Host "Not clean: run it again (it only deletes what is left)." -ForegroundColor Yellow
  exit 1
}
Write-Host "Done."
