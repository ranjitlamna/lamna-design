param(
  [Parameter(Mandatory = $true)][string]$Action,
  [string]$ArgsJson = '{}',
  [string]$Session = 'lamna-retest'
)
$body = @{ action = $Action; args = (ConvertFrom-Json $ArgsJson); session = $Session } | ConvertTo-Json -Depth 8 -Compress
$res = Invoke-RestMethod -Uri 'http://127.0.0.1:10086/command' -Method Post -ContentType 'application/json' -Body $body
$res | ConvertTo-Json -Depth 12 -Compress
