# Invoked only on a private staged package or a verified manager-owned tree.
$ErrorActionPreference = 'Stop'
$root = $env:ASA_MOD_ROOT
$mode = $env:ASA_MOD_MODE
$account = [Security.Principal.WindowsIdentity]::GetCurrent().User
$system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$items = @(Get-Item -LiteralPath $root -Force) + @(Get-ChildItem -LiteralPath $root -Recurse -Force)
if ($mode -eq 'seal') { [array]::Reverse($items) }
foreach ($item in $items) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected link' }
    if ($mode -eq 'move' -and $item.FullName -ne $root) { continue }
    $acl = $item.GetAccessControl()
    $access = if ($mode -in @('release','move')) { 'FullControl' } else { 'ReadAndExecute' }
    if ($mode -eq 'check') {
        if (!$acl.AreAccessRulesProtected) { throw 'Unprotected file' }
        $rules = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
        if ($rules.Count -lt 1) { throw 'Missing ACL' }
        foreach ($rule in $rules) {
            if ($rule.AccessControlType -ne 'Allow' -or
                $rule.IdentityReference.Value -notin @($account.Value,$system.Value) -or
                ($rule.FileSystemRights.value__ -band (-bnot 0x1200a9))) { throw 'Unexpected write access' }
        }
    } else {
        if ($mode -notin @('seal','release','move')) { throw 'Invalid mode' }
        $acl.SetAccessRuleProtection($true,$false)
        foreach ($rule in @($acl.Access)) { $acl.RemoveAccessRuleSpecific($rule) }
        foreach ($sid in @($account,$system)) {
            $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,$access,'Allow'))
        }
        $item.SetAccessControl($acl)
    }
}
