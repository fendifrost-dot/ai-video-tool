# Loaded only for cloud-render gcloud calls. Prefer IPv4 when IPv6 hangs.
import socket

_orig = socket.getaddrinfo

def getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    infos = _orig(host, port, family, type, proto, flags)
    v4 = [item for item in infos if item[0] == socket.AF_INET]
    return v4 or infos

socket.getaddrinfo = getaddrinfo
