"""Optional Windows test setup: fetch only mongod.exe from MongoDB's official ZIP.

Uses HTTP ranges and ZIP CRC validation to avoid downloading debug symbols.
Run: python scripts/fetch-test-mongo.py
Then set MONGOMS_SYSTEM_BINARY to the printed path before running Bun tests.
"""
import concurrent.futures
import io
from pathlib import Path
import urllib.request
import zipfile

URL = "https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-8.0.17.zip"


class RemoteZip(io.RawIOBase):
    def __init__(self):
        with urllib.request.urlopen(urllib.request.Request(URL, method="HEAD"), timeout=60) as response:
            self.size = int(response.headers["Content-Length"])
        self.position = 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=0):
        self.position = offset if whence == 0 else self.position + offset if whence == 1 else self.size + offset
        return self.position

    def read(self, size=-1):
        size = self.size - self.position if size < 0 else min(size, self.size - self.position)
        if size <= 0:
            return b""
        start = self.position
        self.position += size

        def fetch(bounds):
            begin, end = bounds
            request = urllib.request.Request(URL, headers={"Range": f"bytes={begin}-{end}"})
            with urllib.request.urlopen(request, timeout=120) as response:
                if response.status != 206:
                    raise RuntimeError("Server does not support range requests")
                data = response.read()
                if len(data) != end - begin + 1:
                    raise RuntimeError("Incomplete download range")
                return data

        chunks = [(i, min(i + 4 * 1024 * 1024, start + size) - 1) for i in range(start, start + size, 4 * 1024 * 1024)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            return b"".join(pool.map(fetch, chunks))


destination = Path(__file__).resolve().parents[1] / ".cache" / "mongodb"
destination.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(RemoteZip()) as archive:
    binary = next(info for info in archive.infolist() if info.filename.endswith("/bin/mongod.exe"))
    print(f"Downloading {binary.compress_size / 1024 / 1024:.1f} MiB executable, excluding debug symbols.", flush=True)
    data = archive.read(binary)  # zipfile verifies the entry CRC before returning.
    output = destination / "mongod.exe"
    output.write_bytes(data)
    print(output, flush=True)
