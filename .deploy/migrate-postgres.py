"""One-off stage cutover, enabled explicitly through a repository variable.

The operator updates DATABASE_URL in Vault after the pause step completes.
Kubeconfig stays in memory; application credentials stay in Vault/Kubernetes.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from datetime import datetime, timezone

NAMESPACE = "miogames-stage"
PG_HOST = "private-solar-api-stage-do-user-13702314-0.l.db.ondigitalocean.com"
STATE = Path("/tmp/miogames-postgres-state.json")
REPORT = Path("/tmp/miogames-postgres-report.json")


def main():
    if os.environ.get("GITHUB_REF") != "refs/heads/solar-pilot":
        raise RuntimeError("Cutover is restricted to solar-pilot")
    kubeconfig = os.environ.pop("KUBECONFIG_STAGE")
    if not kubeconfig.strip():
        raise RuntimeError("Missing namespace kubeconfig")
    fd = os.memfd_create("miogames-maintenance-kubeconfig", os.MFD_CLOEXEC)
    os.fchmod(fd, 0o600)
    os.write(fd, kubeconfig.encode())
    config_arg = "/proc/self/fd/" + str(fd)

    def run(args, data=None, timeout=540):
        result = subprocess.run(args, input=data, text=True, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, pass_fds=(fd,), timeout=timeout)
        if result.returncode:
            # No command carries credentials as arguments or inline resource values.
            raise RuntimeError(args[0] + " failed: " + result.stderr[-2000:])
        return result.stdout

    def kube(*args, data=None):
        return run(["kubectl", "--kubeconfig", config_arg, "-n", NAMESPACE, *args], data)

    def helm(replicas):
        run(["helm", "upgrade", "--install", "miogames", ".deploy/helm",
             "--kubeconfig", config_arg, "--namespace", NAMESPACE,
             "--set-string", "image.tag=" + os.environ["IMAGE_TAG"],
             "--set", "replicaCount=" + str(replicas), "--atomic", "--wait",
             "--timeout", "8m", "--history-max", "10"])

    try:
        if sys.argv[1] == "pause":
            timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            deployment = json.loads(kube("get", "deployment", "miogames", "-o", "json"))
            if deployment["spec"].get("replicas") not in (0, 1):
                raise RuntimeError("Unexpected writer count")
            if deployment["spec"].get("replicas") == 1 and deployment.get("status", {}).get("readyReplicas") == 1:
                info = json.loads(kube("exec", "deployment/miogames", "--", "python", "-c",
                    "import os,json;from sqlalchemy.engine import make_url;u=make_url(os.environ['DATABASE_URL']);"
                    "print(json.dumps({'backend':u.get_backend_name(),'host':u.host,'database':u.database}))"))
                if info["backend"] == "postgresql":
                    if info["host"] != PG_HOST or info["database"] != "miogames_stage":
                        raise RuntimeError("Unexpected PostgreSQL destination")
                    # A queued run may have captured the one-off flag before it
                    # was removed. Keep an already migrated application serving.
                    helm(1)
                    STATE.write_text(json.dumps({"already_postgres": True}))
                    print(json.dumps({"phase": "already_postgres"}), flush=True)
                    return
            helm(0)
            for _ in range(60):
                if not json.loads(kube("get", "pods", "-l", "app=miogames", "-o", "json"))["items"]:
                    break
                time.sleep(2)
            else:
                raise RuntimeError("Application writers did not terminate")
            version = kube("get", "secret", "env", "-o", "jsonpath={.metadata.resourceVersion}")
            state = {"env_resource_version": version,
                     "backup": "/data/backups/miogames-before-postgres-" + timestamp + ".db",
                     "job": "miogames-postgres-" + timestamp.lower(),
                     "image": "registry.digitalocean.com/zion-registry/miogames:" + os.environ["IMAGE_TAG"]}
            STATE.write_text(json.dumps(state))
            print(json.dumps({"phase": "paused", "env_resource_version": version}), flush=True)
            return

        if sys.argv[1] != "migrate":
            raise RuntimeError("Unknown cutover phase")
        state = json.loads(STATE.read_text())
        if state.get("already_postgres"):
            return
        deployment = json.loads(kube("get", "deployment", "miogames", "-o", "json"))
        if deployment["spec"].get("replicas") != 0:
            raise RuntimeError("Application must stay paused while migrating")
        wrapper = (
            "import os,sys;from sqlalchemy.engine import make_url;"
            "u=make_url(os.environ['DATABASE_URL']);"
            "is_pg=u.get_backend_name()=='postgresql';"
            "print('PostgreSQL configuration available' if is_pg else 'Waiting for Vault PostgreSQL configuration',flush=True);"
            "sys.exit(75) if not is_pg else None;"
            "assert u.host==" + repr(PG_HOST) + " and u.database=='miogames_stage';"
            "assert u.query.get('sslmode')=='verify-full';"
            "from scripts.migrate_sqlite_to_postgres import main;main()"
        )
        job = {
            "apiVersion": "batch/v1", "kind": "Job",
            "metadata": {"name": state["job"], "namespace": NAMESPACE},
            "spec": {"backoffLimit": 8, "activeDeadlineSeconds": 600,
                     "template": {"spec": {
                         "restartPolicy": "Never", "automountServiceAccountToken": False,
                         "nodeSelector": {"doks.digitalocean.com/node-pool": "stage-and-infra"},
                         "imagePullSecrets": [{"name": "zion-registry"}],
                         "containers": [{
                             "name": "migrate", "image": state["image"],
                             "command": ["python", "-c", wrapper, "--sqlite", "/data/miogames.db",
                                         "--backup", state["backup"]],
                             "envFrom": [{"secretRef": {"name": "env"}}],
                             "resources": {"requests": {"cpu": "100m", "memory": "192Mi"},
                                           "limits": {"memory": "768Mi"}},
                             "volumeMounts": [{"name": "data", "mountPath": "/data"},
                                              {"name": "ca", "mountPath": "/etc/miogames/postgresql", "readOnly": True}]}],
                         "volumes": [{"name": "data", "persistentVolumeClaim": {"claimName": "miogames-data"}},
                                     {"name": "ca", "configMap": {"name": "miogames-postgresql-ca"}}]}}}}
        kube("create", "-f", "-", data=json.dumps(job))
        deadline = time.monotonic() + 620
        while time.monotonic() < deadline:
            status = json.loads(kube("get", "job", state["job"], "-o", "json"))["status"]
            if status.get("succeeded"):
                break
            if any(c["type"] == "Failed" and c["status"] == "True" for c in status.get("conditions", [])):
                raise RuntimeError("Migration job failed; stage remains paused and SQLite is preserved")
            time.sleep(3)
        else:
            raise RuntimeError("Migration timed out; stage remains paused")
        logs = kube("logs", "job/" + state["job"], "--all-pods=true")
        reports = [json.loads(line[line.index('{'):]) for line in logs.splitlines()
                   if '{"backup":' in line or '{"tables":' in line]
        if len(reports) != 1 or len(reports[0]["tables"]) != 20:
            raise RuntimeError("Missing verified table report; stage remains paused")
        report = reports[0]
        report.update({"cluster": "solar-api-stage", "database": "miogames_stage",
                       "image": state["image"]})
        REPORT.write_text(json.dumps(report, indent=2) + "\n")
        print(json.dumps({"phase": "copied", "tables": len(report["tables"]),
                          "rows": sum(t["rows"] for t in report["tables"].values())}), flush=True)
        kube("delete", "job", state["job"], "--wait=true")
        helm(1)
        verification = (
            "import json;from pathlib import Path;from sqlalchemy import text;"
            "from app.database import engine;from app.models.user import User;"
            "c=engine.connect();t=c.begin();"
            "r=c.execute(text('SELECT current_database(),current_user,ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()')).one();"
            "assert engine.dialect.name=='postgresql' and r[0]=='miogames_stage' and r[1]=='miogames_stage' and r[2];"
            "new_id=c.execute(User.__table__.insert().values(email='migration-check@example.invalid',display_name='Migration check').returning(User.id)).scalar_one();"
            "t.rollback();c.close();"
            "assert Path(" + repr(state["backup"]) + ").is_file();"
            "print(json.dumps({'database':r[0],'user':r[1],'ssl':r[2],'write_rollback_ok':True,'generated_id':new_id,'sqlite_backup_exists':True}))"
        )
        result = json.loads(kube("exec", "deployment/miogames", "--", "python", "-c", verification))
        report["application_verification"] = result
        REPORT.write_text(json.dumps(report, indent=2) + "\n")
        print(json.dumps({"phase": "resumed", **result}), flush=True)
    finally:
        os.close(fd)


if __name__ == "__main__":
    main()
