"""Observe only View selections on the local Studio connection to the configured mixer."""
import ipaddress
import json
import os
import re
import shlex
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time


def publish(group):
    print(json.dumps(group, separators=(',', ':')), flush=True)


def studio_ports(host):
    pid = subprocess.run(['/usr/bin/pgrep', '-x', 'dMix Studio'], capture_output=True, text=True).stdout.strip()
    if not pid.isdecimal():
        return None
    sockets = subprocess.run(['/usr/sbin/lsof', '-nP', '-a', '-p', pid, '-iTCP',
                              '-sTCP:ESTABLISHED'], capture_output=True, text=True).stdout
    local = re.findall(r'127\.0\.0\.1:(\d+)->127\.0\.0\.1:(\d+)', sockets)
    if len(local) == 1 and re.search(r'->' + re.escape(host) + r':80\s', sockets):
        return pid, *local[0]
    return None


class ViewFrames:
    def __init__(self):
        self.pending = bytearray()
        self.expected = None

    def consume(self, sequence, payload):
        if not payload:
            return
        if self.expected is not None:
            delta = (sequence - self.expected + 2**31) % 2**32 - 2**31
            if delta < 0:
                payload = payload[-delta:]
                if not payload:
                    return
                sequence = self.expected
            elif delta > 0:
                self.pending.clear()
                publish(None)
        self.expected = (sequence + len(payload)) % 2**32
        self.pending.extend(payload)
        while len(self.pending) >= 2:
            opcode, mask_length = self.pending[:2]
            # Studio emits complete client text messages on its established WS connection.
            if opcode not in (0x81, 0x88, 0x89, 0x8a) or not mask_length & 128:
                self.pending.clear()
                publish(None)
                return
            size = mask_length & 127
            start = 2
            if size >= 126:
                start += 2 if size == 126 else 8
                if len(self.pending) < start:
                    return
                size = int.from_bytes(self.pending[2:start], 'big')
            if size > 2**20:
                self.pending.clear()
                publish(None)
                return
            end = start + 4 + size
            if len(self.pending) < end:
                return
            key = self.pending[start:start+4]
            body = self.pending[start+4:end]
            del self.pending[:end]
            if opcode == 0x81:
                decoded = bytes(b ^ key[i % 4] for i, b in enumerate(body))
                if decoded.startswith(b'42') and b'VIEW_GROUP' in decoded:
                    self.view(decoded)

    @staticmethod
    def view(payload):
        try:
            event, message = json.loads(payload[2:])
            if isinstance(message, str):
                message = json.loads(message)
            if event != 'message' or message.get('cmd') != 'VIEW_GROUP':
                return
            args = message['args']
            publish({k: args.get(k) for k in ('idx', 'unit', 'ids')})
        except (ValueError, TypeError, KeyError, AttributeError):
            publish(None)


def read_packets(stream):
    header = stream.read(24)
    if len(header) != 24:
        return
    endian = {'d4c3b2a1': '<', 'a1b2c3d4': '>'}[header[:4].hex()]
    if struct.unpack(endian+'I', header[20:])[0] != 0:
        raise ValueError('Expected a macOS loopback capture')
    frames = ViewFrames()
    while True:
        record = stream.read(16)
        if len(record) < 16:
            return
        size, wire = struct.unpack(endian+'II', record[8:])
        if size > 262144:
            raise ValueError('Invalid capture length')
        packet = stream.read(size)
        if size != wire or len(packet) != size:
            frames = ViewFrames()
            publish(None)
            continue
        ip = packet[4:]
        if len(ip) < 40 or ip[0] >> 4 != 4 or ip[9] != 6:
            continue
        tcp = ip[(ip[0] & 15)*4:int.from_bytes(ip[2:4], 'big')]
        if len(tcp) >= 20:
            frames.consume(int.from_bytes(tcp[4:8], 'big'), tcp[(tcp[12] >> 4)*4:])


# Only the system capture tool needs privilege. The supervisor stops it when
# the user-side Unix socket closes, including a launcher or observer crash.
SUPERVISOR = r'''
use strict;
use IO::Socket::UNIX;
use POSIX ':sys_wait_h';
my ($path, $filter) = @ARGV;
my $peer = IO::Socket::UNIX->new(Type=>SOCK_STREAM, Peer=>$path) or die "Observer closed";
my $pid = fork(); defined $pid or die "Cannot start capture";
if (!$pid) {
    open STDOUT, '>&', $peer or die;
    exec '/usr/sbin/tcpdump','-p','-i','lo0','-y','NULL','-n','-s','65535','-U','-w','-',$filter;
    exit 1;
}
my $fd=''; vec($fd,fileno($peer),1)=1;
while (waitpid($pid,WNOHANG)==0) {
    my $ready=$fd;
    if (select($ready,undef,undef,0.3)>0) {kill 'TERM',$pid; waitpid($pid,0); last}
}
'''


def observe(host, ports):
    _, server, client = ports
    rule = (f'ip and tcp and src host 127.0.0.1 and dst host 127.0.0.1 '
            f'and src port {client} and dst port {server}')
    with tempfile.TemporaryDirectory(prefix='dmix-views-', dir='/tmp') as directory, socket.socket(socket.AF_UNIX) as listener:
        path = directory + '/events'
        listener.bind(path)
        listener.listen(1)
        listener.settimeout(0.5)
        # No user-controlled program is elevated. The socket path and numeric filter
        # are generated here. Use the system Perl with fixed absolute executable paths.
        command = shlex.join(['/usr/bin/perl','-e',SUPERVISOR,path,rule])
        prompt = 'on run argv\ndo shell script (item 1 of argv) with prompt "Follow Live dMix Views while the S3 bridge runs" with administrator privileges\nend run'
        auth = subprocess.Popen(['/usr/bin/osascript','-e',prompt,command], stdout=subprocess.DEVNULL)
        try:
            while auth.poll() is None:
                try:
                    peer, _ = listener.accept()
                    break
                except socket.timeout:
                    continue
            else:
                raise RuntimeError('macOS did not start the Studio View observer')
            with peer, peer.makefile('rb') as stream:
                reader = threading.Thread(target=read_packets, args=(stream,), daemon=True)
                reader.start()
                print('Following Studio loopback connection',file=sys.stderr,flush=True)
                while reader.is_alive() and studio_ports(host) == ports:
                    reader.join(timeout=1)
                peer.shutdown(socket.SHUT_RDWR)
        finally:
            if auth.poll() is None:
                auth.terminate()
            auth.wait()


if __name__ == '__main__':
    host = str(ipaddress.IPv4Address(sys.argv[1]))
    # The launcher's pipe closing also covers a hard kill of the parent.
    threading.Thread(target=lambda: (sys.stdin.buffer.read(), os.kill(os.getpid(),signal.SIGTERM)),
                     daemon=True).start()
    while True:
        publish(None)
        ports = studio_ports(host)
        if ports:
            observe(host, ports)
        time.sleep(1)
