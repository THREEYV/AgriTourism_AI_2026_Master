$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
function Invoke-BuildTool($tool, [string[]]$parameters) {
    & $tool @parameters
    if ($LASTEXITCODE -ne 0) { throw "$tool failed ($LASTEXITCODE)" }
}
$sdk = $env:ANDROID_HOME
if (!$sdk) { $sdk = "$PWD\tmp\android-sdk" }
$jar = "$sdk\platforms\android-35\android.jar"
$tools = "$sdk\build-tools\35.0.0"
if (!(Test-Path "$tools\aapt2.exe")) { $tools = "$sdk\build-tools\android-15" }
if (!(Test-Path $jar) -or !(Test-Path "$tools\aapt2.exe")) { throw 'Set ANDROID_HOME to an SDK with Android 35 and build-tools 35.0.0' }
if (!(Test-Path dist/index.html)) { throw 'Run npm run build first' }
$version = (Get-Content package.json -Raw -Encoding UTF8 | ConvertFrom-Json).version
$work = "$PWD\tmp\apk-$([guid]::NewGuid().ToString('N'))"
$out = "$PWD\release\v$version"
New-Item -ItemType Directory -Force "$work\res\drawable-nodpi","$work\classes","$work\dex",$out | Out-Null
Copy-Item public/xiangyun.png "$work\res\drawable-nodpi\xiangyun.png"
Invoke-BuildTool "$tools\aapt2.exe" @('compile','--dir',"$work\res",'-o',"$work\res.zip")
Invoke-BuildTool "$tools\aapt2.exe" @('link','-I',$jar,'--manifest','android/AndroidManifest.xml','-o',"$work\raw.apk","$work\res.zip")
Invoke-BuildTool javac @('-encoding','UTF-8','-source','8','-target','8','-bootclasspath',"$jar;$tools\core-lambda-stubs.jar",'-d',"$work\classes",'android/MainActivity.java')
$classes = (Get-ChildItem "$work\classes" -Recurse -Filter '*.class').FullName
Invoke-BuildTool java (@('-cp',"$tools\lib\d8.jar",'com.android.tools.r8.D8','--min-api','26','--lib',$jar,'--output',"$work\dex") + $classes)
# JDK jar stores nested asset paths with Android-compatible forward slashes on Windows.
Copy-Item dist "$work\assets" -Recurse
Invoke-BuildTool jar @('uf',"$work\raw.apk",'-C',"$work\dex",'classes.dex','-C',$work,'assets')
$entries = & jar tf "$work\raw.apk"
if ($entries -match '\\' -or !($entries -match '^assets/assets/.*[.]js$')) { throw 'Invalid Android asset paths' }
Invoke-BuildTool "$tools\zipalign.exe" @('-f','4',"$work\raw.apk","$work\aligned.apk")
$keyFolder = Join-Path $env:LOCALAPPDATA 'XiangYunSigning'
New-Item -ItemType Directory -Force $keyFolder | Out-Null
$key = "$keyFolder\release.p12"
$pass = "$keyFolder\password.dpapi"
$apk = "$out\XiangYun-Android-$version.apk"
try {
    if (!(Test-Path $pass)) {
        if (Test-Path $key) { throw 'Restore signing password before rebuilding' }
        $bytes = New-Object byte[] 32
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $pass
    }
    $credential = New-Object System.Net.NetworkCredential('signer', (Get-Content $pass | ConvertTo-SecureString))
    $env:XY_SIGN_PASS = $credential.Password
    if (!(Test-Path $key)) {
        Invoke-BuildTool keytool @('-genkeypair','-keystore',$key,'-storetype','PKCS12','-alias','xiangyun','-storepass:env','XY_SIGN_PASS','-keypass:env','XY_SIGN_PASS','-keyalg','RSA','-keysize','3072','-validity','10950','-dname','CN=XiangYun AI')
    }
    Invoke-BuildTool java @('-jar',"$tools\lib\apksigner.jar",'sign','--ks',$key,'--ks-key-alias','xiangyun','--ks-pass','env:XY_SIGN_PASS','--out',$apk,"$work\aligned.apk")
} finally { Remove-Item Env:XY_SIGN_PASS -ErrorAction SilentlyContinue }
Invoke-BuildTool java @('-jar',"$tools\lib\apksigner.jar",'verify','--verbose','--print-certs',$apk)
Invoke-BuildTool "$tools\zipalign.exe" @('-c','4',$apk)
Write-Output $apk
