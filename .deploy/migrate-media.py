"""One-off, serialized stage migration from the retained PVC to private Spaces."""

import json
import os
from pathlib import Path
import subprocess
import time

NAMESPACE = "miogames-stage"
REPORT = Path("/tmp/miogames-media-report.json")


def main():
    if os.environ.get("GITHUB_REF") != "refs/heads/solar-pilot":
        raise RuntimeError("Media migration is restricted to solar-pilot")
    config = os.environ.pop("KUBECONFIG_STAGE")
    fd = os.memfd_create("miogames-media-kubeconfig", os.MFD_CLOEXEC)
    os.fchmod(fd, 0o600)
    os.write(fd, config.encode())
    config_path = f"/proc/self/fd/{fd}"

    def run(args, data=None):
        result = subprocess.run(args, input=data, text=True, capture_output=True,
                                pass_fds=(fd,), timeout=600)
        if result.returncode:
            raise RuntimeError(args[0] + " failed: " + result.stderr[-1800:])
        return result.stdout

    def kube(*args, data=None):
        return run(["kubectl", "--kubeconfig", config_path, "-n", NAMESPACE, *args], data)

    def helm(replicas):
        run(["helm", "upgrade", "--install", "miogames", ".deploy/helm",
             "--kubeconfig", config_path, "--namespace", NAMESPACE,
             "--set-string", "image.tag=" + os.environ["IMAGE_TAG"],
             "--set", "replicaCount=" + str(replicas), "--atomic", "--wait",
             "--timeout", "8m", "--history-max", "10"])

    try:
        # A second run must not attempt to remount a deleted legacy PVC.
        claims = json.loads(kube("get", "pvc", "miogames-data", "--ignore-not-found", "-o", "json") or "null")
        if not claims:
            helm(1)
            print("Legacy PVC already removed; normal deployment completed")
            return
        helm(0)
        for _ in range(80):
            if not json.loads(kube("get", "pods", "-l", "app=miogames", "-o", "json"))["items"]:
                break
            time.sleep(2)
        else:
            raise RuntimeError("Application writers did not stop")
        job_name = "miogames-media-" + str(int(time.time()))
        image = "registry.digitalocean.com/zion-registry/miogames:" + os.environ["IMAGE_TAG"]
        job = {"apiVersion": "batch/v1", "kind": "Job", "metadata": {"name": job_name},
               "spec": {"backoffLimit": 0, "activeDeadlineSeconds": 360,
                        "template": {"spec": {
                            "restartPolicy": "Never", "automountServiceAccountToken": False,
                            "nodeSelector": {"doks.digitalocean.com/node-pool": "stage-and-infra"},
                            "imagePullSecrets": [{"name": "zion-registry"}],
                            "containers": [{"name": "migrate", "image": image,
                                "command": ["python", "-m", "scripts.migrate_media_to_s3"],
                                "envFrom": [{"secretRef": {"name": "env"}}],
                                "resources": {"requests": {"cpu": "100m", "memory": "128Mi"},
                                              "limits": {"memory": "512Mi"}},
                                "volumeMounts": [{"name": "legacy", "mountPath": "/legacy-data", "readOnly": True}]}],
                            "volumes": [{"name": "legacy", "persistentVolumeClaim": {
                                "claimName": "miogames-data", "readOnly": True}}]}}}}
        kube("create", "-f", "-", data=json.dumps(job))
        for _ in range(130):
            status = json.loads(kube("get", "job", job_name, "-o", "json")).get("status", {})
            if status.get("succeeded"):
                break
            if status.get("failed"):
                raise RuntimeError("Media copy failed; PVC preserved and stage paused")
            time.sleep(3)
        else:
            raise RuntimeError("Media copy timed out; PVC preserved and stage paused")
        report = json.loads(kube("logs", "job/" + job_name).strip())
        assert report["bucket"] == "miogames-stage-media" and report["objects"]
        REPORT.write_text(json.dumps(report, indent=2) + "\n")
        kube("delete", "job", job_name, "--wait=true")
        helm(1)
        report.update({"image": image, "rollout_complete": True})
        REPORT.write_text(json.dumps(report, indent=2) + "\n")
        print(json.dumps({"bucket": report["bucket"], "verified_objects": len(report["objects"]),
                          "rollout_complete": True}))
    finally:
        os.close(fd)


if __name__ == "__main__":
    main()
