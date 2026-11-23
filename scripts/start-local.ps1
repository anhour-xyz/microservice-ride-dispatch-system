param([switch]$LocalMail)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$logs = Join-Path $root '.runtime'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
$services = @(
    @{ Name='auth'; Path='auth-service'; Port=8081 },
    @{ Name='location'; Path='location-service/location-service'; Port=8082 },
    @{ Name='ride'; Path='ride-service/ride-service'; Port=8083 },
    @{ Name='matching'; Path='matching-service/matching-service'; Port=8084 },
    @{ Name='user'; Path='user-service'; Port=8085 },
    @{ Name='notification'; Path='notification-service/notification-service'; Port=8086 }
)
if ($LocalMail) {
    $env:MAIL_HOST='localhost'; $env:MAIL_PORT='1025'
    $env:MAIL_USERNAME='local'; $env:MAIL_PASSWORD='local'
    $env:MAIL_FROM='relay@example.test'
}
foreach ($service in $services) {
    $client = [System.Net.Sockets.TcpClient]::new()
    try { $client.Connect('127.0.0.1', $service.Port); $listening = $true }
    catch { $listening = $false }
    finally { $client.Dispose() }
    if ($listening) { Write-Output "$($service.Name): port $($service.Port) already occupied; skipped"; continue }
    $jar = Join-Path $root "$($service.Path)/target/$($service.Path.Split('/')[-1])-0.0.1-SNAPSHOT.jar"
    if (!(Test-Path -LiteralPath $jar)) { throw "Build the service first: $jar" }
    $arguments = @('-jar', ('"' + $jar + '"'))
    if ($service.Name -eq 'notification') {
        $arguments += @(
            '--spring.kafka.consumer.key-deserializer=org.apache.kafka.common.serialization.StringDeserializer',
            '--spring.kafka.consumer.value-deserializer=org.springframework.kafka.support.serializer.JacksonJsonDeserializer',
            '--spring.kafka.consumer.properties.spring.json.use.type.headers=false',
            '--spring.kafka.consumer.properties.spring.json.value.default.type=com.rideshare.notification_service.event.RideMatchedEvent'
        )
        if ($LocalMail) {
            $arguments += @('--spring.mail.properties.mail.smtp.auth=false', '--spring.mail.properties.mail.smtp.starttls.enable=false', '--spring.mail.properties.mail.smtp.starttls.required=false')
        }
    }
    $process = Start-Process java -ArgumentList $arguments -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput "$logs/$($service.Name).log" -RedirectStandardError "$logs/$($service.Name).err.log" -PassThru
    Write-Output "$($service.Name): PID $($process.Id), port $($service.Port) (check logs for readiness)"
}
