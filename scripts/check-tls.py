"""Public HTTPS preflight before enabling redirects. Use the runner's trusted roots."""
import socket, ssl, time
from datetime import datetime, timezone

context = ssl.create_default_context()
for host in ('prejob.ro', 'radar.prejob.ro'):
    with socket.create_connection((host,443), timeout=12) as sock:
        with context.wrap_socket(sock,server_hostname=host) as tls:
            cert=tls.getpeercert()
            issuer=dict(p for rdn in cert['issuer'] for p in rdn).get('commonName','?')
            expires=ssl.cert_time_to_seconds(cert['notAfter'])
            days=int((expires-time.time())/86400)
            print('PREJOB_TLS',host,tls.version(),issuer,datetime.fromtimestamp(expires,timezone.utc).date(),days,'days',flush=True)
            if issuer=='openai.com' or days<1:
                raise RuntimeError('Check certificate directly before redirecting')
            if days<14:
                print('::warning::Review AutoSSL for '+host)
