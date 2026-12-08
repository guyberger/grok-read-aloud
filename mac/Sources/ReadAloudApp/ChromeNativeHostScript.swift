import Foundation

/// The native-messaging host Chrome launches. The bytes are the script in
/// `mac/Support/chrome-native-host.py`. The app writes them on launch because
/// the app bundle the build script assembles does not carry extra files.
enum ChromeNativeHostScript {
    static let source = #"""
#!/usr/bin/env python3
"""Relay Chrome native messaging to the menu-bar app's socket.

Chrome owns stdin and stdout. The app owns the socket. This process is the
host named in the native messaging manifest. It does not read the page and
it does not speak.
"""
import os
import socket
import struct
import sys
import threading

MAX_BYTES = 1024 * 1024


def socket_path():
    override = os.environ.get("READ_ALOUD_BRIDGE_SOCK", "").strip()
    if override:
        return override
    return os.path.expanduser("~/Library/Application Support/Read Aloud/bridge.sock")


def read_exact(read, count):
    buf = b""
    while len(buf) < count:
        chunk = read(count - len(buf))
        if not chunk:
            return None
        buf += chunk
    return buf


def read_frame(read):
    raw = read_exact(read, 4)
    if raw is None:
        return None
    (count,) = struct.unpack("<I", raw)
    if count > MAX_BYTES:
        return None
    return read_exact(read, count)


def pack_frame(payload):
    return struct.pack("<I", len(payload)) + payload


def recv_exact(sock, count):
    buf = b""
    while len(buf) < count:
        chunk = sock.recv(count - len(buf))
        if not chunk:
            return None
        buf += chunk
    return buf


def main():
    sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    sock.connect(socket_path())
    stdin = sys.stdin.buffer
    stdout = sys.stdout.buffer

    def chrome_to_app():
        try:
            while True:
                payload = read_frame(stdin.read)
                if payload is None:
                    break
                sock.sendall(pack_frame(payload))
        finally:
            try:
                sock.shutdown(socket.SHUT_WR)
            except OSError:
                pass

    threading.Thread(target=chrome_to_app, daemon=True).start()
    try:
        while True:
            raw = recv_exact(sock, 4)
            if raw is None:
                break
            (count,) = struct.unpack("<I", raw)
            if count > MAX_BYTES:
                break
            payload = recv_exact(sock, count)
            if payload is None:
                break
            stdout.write(pack_frame(payload))
            stdout.flush()
    finally:
        try:
            sock.close()
        except OSError:
            pass


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit(1)
"""#
}
