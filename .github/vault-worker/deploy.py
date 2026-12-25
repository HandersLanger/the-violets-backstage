"""Publish only the existing Vault Worker, cloning its active version settings."""
import base64
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

WORKER = "the-violets-vault-api"
PUBLIC = "https://the-violets-vault-api.hanneslange64.workers.dev"
SOURCE = pathlib.Path(__file__).with_name("worker.mjs")
# Version-level settings documented by the REST API, not Worker-level routes or schedules.
SETTINGS = ("compatibility_date", "compatibility_flags", "limits", "placement", "cache_options", "exports", "usage_model", "logpush")
class DeploymentError(Exception):
    pass

def require(condition, message):
    if not condition:
        raise DeploymentError(message)

def api(path, body=None):
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    require(re.fullmatch(r"[a-fA-F0-9]{32}", account), "Missing or invalid CLOUDFLARE_ACCOUNT_ID.")
    require(token, "Missing CLOUDFLARE_API_TOKEN.")
    request = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/accounts/" + account + "/workers/" + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            result = json.load(response)
    except urllib.error.HTTPError as error:
        # Never print raw API replies, which might contain configuration or secrets.
        try:
            codes = [item.get("code") for item in json.load(error).get("errors", [])]
        except Exception:
            codes = []
        raise DeploymentError(f"Cloudflare HTTP {error.code}, error codes {codes}") from None
    require(result.get("success") is True, "Cloudflare API rejected the request.")
    return result["result"]

def active():
    versions = api(f"scripts/{WORKER}/deployments")["deployments"][0]["versions"]
    require(len(versions) == 1 and versions[0]["percentage"] == 100,
            "Refusing to overwrite an existing gradual deployment.")
    return versions[0]["version_id"]

def version(version_id, modules=False):
    return api(f"workers/{WORKER}/versions/{version_id}" + ("?include=modules" if modules else ""))

def binding_map(v):
    bindings = v.get("bindings")
    require(isinstance(bindings, list), "Unable to verify bindings.")
    found = {item["name"]: item for item in bindings}
    require(len(found) == len(bindings), "Duplicate binding.")
    require(found.get("DB", {}).get("type") == "d1" and found.get("VAULT", {}).get("type") == "r2_bucket",
            "The required DB and VAULT bindings are missing.")
    return found

def build_payload(old, old_id, source):
    bindings = binding_map(old)
    main = old.get("main_module")
    modules = old.get("modules")
    require(main and isinstance(modules, list) and len(modules) == 1 and modules[0]["name"] == main
            and modules[0]["content_type"] == "application/javascript+module",
            "Expected the existing single-module Vault Worker; no changes made.")
    require(old.get("compatibility_date"), "Existing compatibility date unavailable.")
    require(not old.get("containers") and not old.get("package_dependencies"),
            "Unexpected runtime configuration; manual review required.")
    require(all(x.get("type") == "worker" for x in old.get("exports", {}).values()),
            "Unexpected Worker exports; manual review required.")
    payload = {key: old[key] for key in SETTINGS if old.get(key) is not None}
    # Explicitly inherit from the deployed version, not an unpublished draft.
    payload.update(main_module=main, modules=[{"name": main, "content_type": modules[0]["content_type"],
                                               "content_base64": base64.b64encode(source).decode()}],
                   bindings=[{"name": name, "type": "inherit", "version_id": old_id} for name in bindings])
    return payload

def deploy(version_id):
    return api(f"scripts/{WORKER}/deployments", {"strategy": "percentage", "versions": [
        {"version_id": version_id, "percentage": 100}]})

def get_status(url, expected_code):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; Backstage deployment check)", "Accept": "application/json"}), timeout=15) as result:
            return result.status == expected_code, json.load(result)
    except urllib.error.HTTPError as error:
        return error.code == expected_code, {}
    except (OSError, ValueError):
        return False, {}

def healthy(expected, tries=12):
    for attempt in range(tries):
        ok, data = get_status(PUBLIC + "/", 200)
        denied, _ = get_status(PUBLIC + "/check", 401)
        if ok and denied and data.get("service") == "The Violets Vault API" and data.get("status") == "online" and data.get("version") == expected:
            if expected != "1.6" or data.get("features", {}).get("mediaThumbnails") is True:
                return True
        if attempt + 1 < tries:
            time.sleep(5)
    return False

def run():
    source = SOURCE.read_bytes()
    expected = re.search(rb'version:\s*"([0-9.]+)"', source)
    require(expected, "Worker version missing from source.")
    expected = expected.group(1).decode()
    before = active()
    ok, status = get_status(PUBLIC + "/", 200)
    require(ok and status.get("service") == "The Violets Vault API" and status.get("status") == "online",
            "Current Vault is not healthy; no changes made.")
    old_version = status["version"]
    old = version(before, modules=True)
    payload = build_payload(old, before, source)
    print("Existing version and required bindings verified.", flush=True)
    candidate = api(f"workers/{WORKER}/versions", payload)["id"]
    new = version(candidate)
    require(binding_map(old) == binding_map(new), "Candidate binding configuration differs; not deployed.")
    require(all(old.get(k) == new.get(k) for k in SETTINGS if k != "compatibility_flags")
            and sorted(old.get("compatibility_flags") or []) == sorted(new.get("compatibility_flags") or []),
            "Candidate runtime configuration differs; not deployed.")
    require(active() == before, "Active version changed concurrently; not deployed.")
    print("Candidate settings verified. Deploying.", flush=True)
    deploy(candidate)
    if healthy(expected):
        print(f"Vault {expected} online; unauthenticated access rejected.", flush=True)
        return
    if active() == candidate:
        print("Health check failed. Restoring previous deployment.", flush=True)
        deploy(before)
        require(healthy(old_version), "Rollback sent, but health check failed. Inspect Cloudflare.")
        raise DeploymentError("New version failed health check; previous version restored.")
    raise DeploymentError("Health check failed and active deployment changed concurrently. Manual review required.")

if __name__ == "__main__":
    try:
        run()
    except Exception as error:
        # Avoid dumping request bodies, response configuration or environment variables.
        print(str(error) if isinstance(error, DeploymentError) else f"Deployment stopped: {type(error).__name__}", file=sys.stderr)
        sys.exit(1)
