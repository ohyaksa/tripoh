#!/usr/bin/env python3
"""TripOh TO-008: read-only production rules/index inspection. No deploy, writes, IAM or travel reads."""
import datetime, hashlib, json, os, pathlib, subprocess, urllib.request
PROJECT = "tripoh-4566b"
BASE = "dc0caa8d5c78c1d8404c251d82a0070d69ffeac5"
CANDIDATE = "ec7889aae809fb0b479c7ea0c9c31579efdaf73e"
BASE_BLOB = "22a5c88df4ff6c175287507fd890a56998928e29"
CANDIDATE_BLOB = "0aad793759d52102198c2f394dd4069f83bd5861"
OLD = {("photos","image"),("receipts","image"),("publicPhotos","image")}
NEW = OLD | {("itineraryChanges","requestJson"),("itineraryChanges","planJson")}
def blob(data):
    return hashlib.sha1(("blob "+str(len(data))+"\0").encode()+data).hexdigest()
def cmd(*args):
    return subprocess.check_output(["gcloud",*args,"--quiet"],timeout=120,text=True)
def run():
    os.umask(0o077)
    stamp=datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out=pathlib.Path.home()/("tripoh-readonly-"+stamp)
    out.mkdir(mode=0o700)
    report={"project":PROJECT,"database":"(default)","checked_at_utc":stamp,"baseline_sha":BASE,"candidate_sha":CANDIDATE,"errors":[]}
    def save(name,value):
        (out/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    try:
        token=cmd("auth","print-access-token").strip()
        if not token: raise RuntimeError("No access token")
        def get(path):
            req=urllib.request.Request("https://firebaserules.googleapis.com/v1/"+path,headers={"Authorization":"Bearer "+token},method="GET")
            with urllib.request.urlopen(req,timeout=45) as res: return json.load(res)
        release=get("projects/"+PROJECT+"/releases/cloud.firestore")
        name=release["rulesetName"]
        if not name.startswith("projects/"+PROJECT+"/rulesets/"): raise RuntimeError("Unexpected ruleset project")
        ruleset=get(name)
        save("release.json",release)
        save("ruleset.json",ruleset)
        files=ruleset["source"]["files"]
        if len(files)!=1 or not isinstance(files[0].get("content"),str): raise RuntimeError("Unexpected Rules source structure; manual comparison needed")
        data=files[0]["content"].encode("utf-8")
        (out/"live-firestore.rules").write_bytes(data)
        actual=blob(data)
        report["rules"]={"ruleset":name,"release_update_time":release.get("updateTime"),"file":files[0].get("name"),"git_blob":actual,"sha256":hashlib.sha256(data).hexdigest(),"match":"BASELINE" if actual==BASE_BLOB else "CANDIDATE" if actual==CANDIDATE_BLOB else "DIFFERENT"}
    except Exception as e:
        report["errors"].append({"stage":"rules","error":str(e)})
    try:
        indexes=json.loads(cmd("firestore","indexes","composite","list","--project="+PROJECT,"--database=(default)","--format=json"))
        save("composite-indexes.json",indexes)
        report["composite_indexes"]={"count":len(indexes),"items":indexes}
    except Exception as e:
        report["errors"].append({"stage":"composite_indexes","error":str(e)})
    try:
        fields=json.loads(cmd("firestore","indexes","fields","list","--project="+PROJECT,"--database=(default)","--format=json"))
        save("field-indexes.json",fields)
        disabled=set()
        configured=[]
        for field in fields:
            name=field.get("name","")
            tail=name.split("/collectionGroups/",1)[-1]
            if "/fields/" not in tail: continue
            group,key=tail.split("/fields/",1)
            config=field.get("indexConfig",{})
            if config.get("usesAncestorConfig") is not True and config and not config.get("indexes") and not config.get("reverting",False):
                disabled.add((group,key))
            configured.append({"collectionGroup":group,"fieldPath":key,"indexConfig":config,"ttlConfig":field.get("ttlConfig")})
        report["field_indexes"]={"configured":configured,"baseline_missing":sorted(OLD-disabled),"candidate_missing":sorted(NEW-disabled),"additional_disabled":sorted(disabled-NEW)}
    except Exception as e:
        report["errors"].append({"stage":"field_indexes","error":str(e)})
    report["status"]="READ_ONLY_COMPLETE" if not report["errors"] else "READ_ONLY_PARTIAL"
    save("report.json",report)
    print(json.dumps(report,ensure_ascii=False,indent=2))
    print("LOCAL_BACKUP_DIR:",out)
    print("NO_DEPLOY_NO_DATA_WRITE")
    return 0 if not report["errors"] else 1
if __name__=="__main__":
    raise SystemExit(run())
