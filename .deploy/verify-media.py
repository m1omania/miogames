"""Exercise private Spaces through the deployed application without DB writes."""

import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import time
import urllib.error
import urllib.request
import uuid

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPZkAAAAASUVORK5CYII=")


def main():
    config = os.environ.pop("KUBECONFIG_STAGE")
    fd = os.memfd_create("miogames-storage-verification", os.MFD_CLOEXEC)
    os.fchmod(fd, 0o600)
    os.write(fd, config.encode())

    def kube(*args):
        result = subprocess.run(["kubectl", "--kubeconfig", f"/proc/self/fd/{fd}",
                                 "-n", "miogames-stage", *args],
                                text=True, capture_output=True, pass_fds=(fd,), timeout=90)
        if result.returncode:
            raise RuntimeError("Storage verification command failed: " + result.stderr[-1200:])
        return result.stdout

    name = "storage-check-" + uuid.uuid4().hex + ".png"
    key = "partner-logos/" + name
    try:
        deployment = json.loads(kube("get", "deployment", "miogames", "-o", "json"))
        assert deployment["status"]["readyReplicas"] >= 1
        assert not any("persistentVolumeClaim" in v for v in deployment["spec"]["template"]["spec"]["volumes"])
        result = json.loads(kube("exec", "deployment/miogames", "--", "python", "-c",
            "import json;from sqlalchemy import text;from app.database import engine;"
            "from app.config import get_settings;from app.services.media_storage import save_media,uses_s3;"
            "assert engine.dialect.name=='postgresql' and uses_s3();"
            "assert get_settings().s3_bucket=='miogames-stage-media';"
            "c=engine.connect();assert c.execute(text('SELECT current_database()')).scalar_one()=='miogames_stage';c.close();"
            "save_media('partner-logos'," + repr(name) + "," + repr(PNG) + ");"
            "print(json.dumps({'postgresql':True,'s3':True,'pvc_mounted':False}))"))
        url = "https://games.devastation.ru/media/" + key
        for attempt in range(4):
            try:
                with urllib.request.urlopen(url, timeout=20) as response:
                    assert response.status == 200 and response.read() == PNG
                    assert response.headers.get_content_type() == "image/png"
                break
            except urllib.error.URLError:
                if attempt == 3:
                    raise
                time.sleep(3)
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=20) as response:
            assert response.status == 200 and int(response.headers["Content-Length"]) == len(PNG)
        for blocked_url, status in [
            ("https://miogames-stage-media.fra1.digitaloceanspaces.com/" + key, 403),
            ("https://games.devastation.ru/media/archives/miogames.db", 404),
        ]:
            try:
                urllib.request.urlopen(blocked_url, timeout=20)
            except urllib.error.HTTPError as exc:
                assert exc.code == status
            else:
                raise AssertionError("A private path was publicly accessible")
        result.update({"bucket": "miogames-stage-media", "media_get": 200, "media_head": 200,
                       "anonymous_object_get": 403, "public_archive_route": 404,
                       "media_sha256": hashlib.sha256(PNG).hexdigest()})
        Path("/tmp/miogames-storage-verification.json").write_text(json.dumps(result, indent=2) + "\n")
        print(json.dumps(result))
    finally:
        try:
            kube("exec", "deployment/miogames", "--", "python", "-c",
                 "from app.config import get_settings;from app.services.media_storage import s3_client;"
                 "s3_client().delete_object(Bucket=get_settings().s3_bucket,Key=" + repr(key) + ")")
        finally:
            os.close(fd)


if __name__ == "__main__":
    main()
