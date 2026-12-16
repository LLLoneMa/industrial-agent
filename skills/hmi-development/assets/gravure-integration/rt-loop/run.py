"""Build and run this project's private ServiceCom simulation. No device mode."""
import argparse
import hashlib
from contextlib import contextmanager
import http.client
from http.server import ThreadingHTTPServer
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time

from sdk import HERE, TARGET, build, require, sim_version

ROOT = HERE.parents[2]
UNSHARE = ['unshare', '-Urnmi', '--pid', '--fork', '--kill-child', '--propagation', 'private']
FBS = '/etc/opt/servicecom/tds.fbs'


def preflight():
    require(sys.platform == 'linux' and os.uname().machine == 'x86_64', '需要 Linux x64 厂商仿真环境')
    missing = [x for x in ('unshare', 'mount', 'servicecom', 'node', 'pip', 'jq', 'uvx', 'bash')
               if not shutil.which(x)]
    require(not missing, '缺少工具 ' + ', '.join(missing))
    require(Path(FBS).is_file() and importlib.util.find_spec('tds_rt_variable_configurator'),
            '缺少厂商 OD 配置器或 ServiceCom FBS')
    subprocess.run(['node', '--experimental-websocket', '-e',
                    "for(const m of ['vue','vue/compiler-sfc','vue-router','typescript'])require(m)"],
                   cwd=ROOT / 'hmi', check=True)
    subprocess.run(UNSHARE + ['true'], check=True)


def prepare_network():
    import fcntl
    require(os.getpid() == 1 and os.environ['IA_PARENT_NET'] != os.readlink('/proc/self/ns/net')
            and socket.if_nameindex() == [(1, 'lo')], '未创建独立的仿真网络，拒绝运行')
    subprocess.run(['mount', '-t', 'tmpfs', 'tmpfs', '/dev/shm'], check=True)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        fcntl.ioctl(sock, 0x8914, struct.pack('16sH22x', b'lo', 1))
        sock.bind(('127.0.0.1', 0))


def stop(child):
    if child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=3)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()


@contextmanager
def running(args, cwd, **kwargs):
    child = subprocess.Popen(args, cwd=cwd, **kwargs)
    try:
        yield child
    finally:
        stop(child)


def inside(work, mode, host=None):
    prepare_network()
    rt = work / 'rt-app'
    client = work / 'client'
    binary = rt / '.build' / TARGET / 'Debug/rt-app'
    require(binary.is_file() and binary.resolve() == binary, '无效仿真产物')
    require(hashlib.sha256(binary.read_bytes()).hexdigest() == (client / 'binary.sha256').read_text(),
            '构建后仿真程序已变化')
    version = sim_version(binary)
    require(version.read_bytes() == (client / 'expected-version.json').read_bytes(), '构建后版本文件已变化')
    service_env = dict(os.environ, RT_APP_VERSION_INFO_PATH=str(version))
    service = ['servicecom', '--bind', '127.0.0.1', '--no-acrn', '--fbs', FBS]
    app = [str(binary), '-m', '-e', str(rt / 'eni/rt_app_sample.xml'), '-c', '1000', '-Q', '-a']
    env = dict(os.environ, SERVICE_COM_IP='127.0.0.1', RT_APP_STDOUT_LOG_LEVEL='ERROR')
    node_env = dict(os.environ, NODE_PATH=str(ROOT / 'hmi/node_modules'),
                    IA_SIM_NS=os.readlink('/proc/self/ns/net'))
    node = ['node', '--experimental-websocket', 'gateway.cjs', mode]
    if host:
        node += [str(HERE / 'preview/preview.cjs'), host, str((ROOT / 'hmi/dist').resolve())]
    with running(service, rt, env=service_env, stdout=subprocess.DEVNULL) as svc:
        time.sleep(1)
        require(svc.poll() is None, 'ServiceCom 启动失败')
        with running(app, rt, env=env, stdout=subprocess.DEVNULL) as first:
            time.sleep(1)
            require(first.poll() is None, '仿真 RT 启动失败')
            with running(node, client, env=node_env) as gateway:
                deadline = time.monotonic() + 45
                while gateway.poll() is None:
                    require(svc.poll() is None and first.poll() is None, '仿真服务意外退出')
                    if mode == 'verify':
                        require(time.monotonic() < deadline, '组件验证超时')
                        if (client / 'cycle-tested').is_file():
                            stop(first)
                            while not (client / 'offline-tested').is_file():
                                require(gateway.poll() is None and time.monotonic() < deadline, '断线验证失败')
                                time.sleep(.05)
                            with running(app, rt, env=env, stdout=subprocess.DEVNULL) as second:
                                require(gateway.wait(timeout=18) == 0 and second.poll() is None
                                        and svc.poll() is None, '恢复验证失败')
                            return
                    time.sleep(.05)
                raise RuntimeError('仿真客户端提前退出')


class Bridge(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.settimeout(1.35)
        self.sock.connect(self.socket_path)

    def exchange(self, body=None):
        payload = None if body is None else json.dumps(body)
        try:
            self.request('GET' if body is None else 'POST', '/api/gravure', payload,
                         {'Content-Type': 'application/json'})
            response = self.getresponse()
            return response.status, json.loads(response.read())
        finally:
            self.close()


def serve(work, process):
    # Reuse the Demo static handler and its strict Host/Origin checks. Only a private
    # Unix socket crosses the namespace, never a host-facing ServiceCom listener.
    sys.path.insert(0, str(HERE.parent))
    from gravure_sim import Handler

    class Line:
        @staticmethod
        def exchange(body=None):
            client = Bridge('localhost')
            client.socket_path = str(work / 'api.sock')
            return client.exchange(body)

        def read(self):
            code, data = self.exchange()
            if code != 200:
                raise ConnectionError('RT offline')
            return data

        def request(self, body):
            if not isinstance(body, dict):
                return False
            code, data = self.exchange(body)
            if code == 409:
                return False
            if code != 202 or data.get('accepted') is not True:
                raise ConnectionError('RT acknowledgement unknown')
            return True

    class Proxy(Handler):
        def handle_one_request(self):
            try:
                super().handle_one_request()
            except (OSError, http.client.HTTPException, ValueError):
                self.reply(503, {})

    with ThreadingHTTPServer(('127.0.0.1', 0), Proxy) as server:
        server.host = f'127.0.0.1:{server.server_port}'
        server.line, server.dist = Line(), (ROOT / 'hmi/dist').resolve()
        server.timeout = .4
        deadline = time.monotonic() + 18
        while not (work / 'api.sock').is_socket():
            require(process.poll() is None and time.monotonic() < deadline, '仿真网关未就绪')
            time.sleep(.1)
        server.line.read()
        print('http://' + server.host + '/gravure', flush=True)
        while process.poll() is None:
            server.handle_request()
        raise RuntimeError('隔离服务已退出')


def launch(work, mode, host=None):
    for name in ('gateway.cjs', 'loop.cjs', 'verify.cjs'):
        shutil.copyfile(HERE / name, work / 'client' / name)
    args = UNSHARE + [sys.executable, '-B', str(HERE / 'run.py'), mode, '--isolated']
    if host:
        args += ['--preview-host', host]
    with running(args, work, env=dict(os.environ, IA_PARENT_NET=os.readlink('/proc/self/ns/net'))) as child:
        if mode == 'verify':
            require(child.wait(timeout=75) == 0, '厂商 RT 联合验证未通过')
        elif host:
            deadline = time.monotonic() + 22
            while not (work / 'preview.sock').is_socket():
                require(child.poll() is None and time.monotonic() < deadline, '在线预览未就绪')
                time.sleep(.1)
            with running(['node', str(HERE / 'preview/preview.cjs'), 'relay'], work,
                         stdin=subprocess.DEVNULL) as relay:
                print('请从受限 Ports 打开 https://' + host + '/ ，输入该浏览器显示的配对编号。'
                      '输入 revoke 撤销，Ctrl+C 结束。', flush=True)
                while relay.poll() is None and child.poll() is None:
                    time.sleep(.3)
                raise RuntimeError('预览或隔离进程已退出')
        else:
            serve(work, child)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['verify', 'serve'])
    parser.add_argument('--preview-host', help='受访问控制的 8080 HTTPS 转发域名，不含协议、路径或端口')
    parser.add_argument('--isolated', action='store_true', help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.preview_host is not None:
        require(args.mode == 'serve' and args.preview_host and not args.preview_host.startswith('-'),
                '仅 serve 支持在线预览，请填写完整的转发域名')
        subprocess.run(['node', '-e', "if(!require('./preview.cjs').validHost(process.argv[1]))process.exit(1);"
                        "if(require('./node_modules/ws/package.json').version!=='8.23.2')process.exit(1)",
                        args.preview_host], cwd=HERE / 'preview', check=True)
    if args.isolated:
        inside(Path.cwd(), args.mode, args.preview_host)
        return
    preflight()
    if args.mode == 'serve':
        require((ROOT / 'hmi/dist/index.html').is_file(), '请先构建当前 HMI')
    with tempfile.TemporaryDirectory(prefix='ia-sim-', dir='/tmp') as directory:
        work = Path(directory)
        build(ROOT, work)
        launch(work, args.mode, args.preview_host)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
    except (OSError, RuntimeError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        sys.exit(f'厂商仿真未通过，未切换到其他服务。{exc}')
