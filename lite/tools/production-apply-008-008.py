#!/usr/bin/env python3
"""TO-DEC-008-008: apply only approved RC3 Firestore Rules; indexes read-only.
Run in owner-authenticated Cloud Shell. No documents, IAM, Auth, Hosting, or Pages writes."""
import datetime, hashlib, json, os, pathlib, subprocess, sys, urllib.request

PROJECT = "tripoh-4566b"
SHA = "a6d284c274e9ba8659a203cdbc8e555be07e0b6d"
CANDIDATE_BLOB = "25370f5a1275b875d71c074a7bb12e276c7a4764"
BASELINE_BLOBS = {"0aad793759d52102198c2f394dd4069f83bd5861"}
RELEASE = "projects/" + PROJECT + "/releases/cloud.firestore"
RULESET_PREFIX = "projects/" + PROJECT + "/rulesets/"
RULES_API = "https://firebaserules.googleapis.com/v1/"
RAW = "https://raw.githubusercontent.com/ohyaksa/tripoh/" + SHA + "/lite/firestore.rules"
OLD = {("photos","image"), ("receipts","image"), ("publicPhotos","image")}
TARGETS = {("itineraryChanges","planJson"), ("itineraryChanges","requestJson")}
ALL = OLD | TARGETS

def check(ok, msg):
    if not ok: raise RuntimeError(msg)

def blob(data):
    return hashlib.sha1(("blob "+str(len(data))+"\0").encode()+data).hexdigest()

def cmd(*args):
    return subprocess.check_output(["gcloud", *args, "--quiet"], timeout=900, text=True)

def index_cmd(*args):
    return cmd("firestore", "indexes", *args, "--project="+PROJECT, "--database=(default)", "--format=json")

def inventory():
    composite=json.loads(index_cmd("composite","list"))
    fields=json.loads(index_cmd("fields","list"))
    check(isinstance(composite,list) and isinstance(fields,list), "Unexpected index list response")
    check(not composite, "Unexpected composite indexes: stop for review")
    configured={}
    for f in fields:
        name=f.get("name","")
        prefix="projects/"+PROJECT+"/databases/(default)/collectionGroups/"
        check(name.startswith(prefix) and "/fields/" in name[len(prefix):], "Unexpected index resource")
        pair=tuple(name[len(prefix):].split("/fields/",1))
        check(pair not in configured, "Duplicate field configuration")
        configured[pair]=f
    default=("__default__","*")
    check(default in configured, "Default field configuration missing")
    allowed=ALL|{default}
    check(set(configured)<=allowed, "Unexpected custom fields: stop for review")
    disabled=set()
    for pair,f in configured.items():
        if pair==default: continue
        config=f.get("indexConfig",{})
        check(not f.get("ttlConfig"), "Unexpected TTL configuration")
        check(config and config.get("usesAncestorConfig") is not True and not config.get("indexes") and not config.get("reverting",False), "Unexpected custom index configuration: "+str(pair))
        disabled.add(pair)
    check(disabled==ALL, "Expected five existing exemptions not intact; no changes")
    return composite,fields,configured,disabled

def run():
    check(sys.argv[1:]==["TO-DEC-008-008"],"Exact approval identifier required")
    os.umask(0o077)
    out=pathlib.Path.home()/("tripoh-apply-008-008-"+datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ"))
    out.mkdir(mode=0o700)
    report={"approval":"TO-DEC-008-008","project":PROJECT,"candidate_sha":SHA,"stage":"initial","actions":[],"status":"STOPPED"}
    def save(name,value):
        (out/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    def stage(name):
        report["stage"]=name
        save("report.json",report)
        print("STAGE:",name,flush=True)
    try:
        stage("verify_pinned_candidate")
        with urllib.request.urlopen(RAW,timeout=45) as res:
            data=res.read()
        check(blob(data)==CANDIDATE_BLOB,"Candidate source checksum mismatch")
        source=data.decode("utf-8")
        (out/"approved-firestore.rules").write_bytes(data)
        token=cmd("auth","print-access-token").strip()
        check(bool(token),"Google authentication required")
        def api(path,method="GET",body=None):
            check(path.startswith("projects/"+PROJECT+"/"),"Unexpected rules API project")
            req=urllib.request.Request(RULES_API+path,method=method,
                data=None if body is None else json.dumps(body,ensure_ascii=False).encode("utf-8"),
                headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"})
            with urllib.request.urlopen(req,timeout=90) as res:
                return json.load(res)
        def get_source(name):
            check(name.startswith(RULESET_PREFIX),"Unexpected ruleset project")
            rs=api(name)
            files=rs["source"]["files"]
            check(len(files)==1 and isinstance(files[0].get("content"),str),"Unexpected Rules source structure")
            return rs,files[0]["content"]
        stage("live_read_only_precheck")
        release=api(RELEASE)
        check(release.get("name")==RELEASE,"Unexpected release")
        old_name=release["rulesetName"]
        old_rs,old_text=get_source(old_name)
        live_blob=blob(old_text.encode("utf-8"))
        already=live_blob==CANDIDATE_BLOB
        check(already or live_blob in BASELINE_BLOBS,"Live Rules differ from verified baseline: no changes")
        composite,fields,config,disabled=inventory()
        save("before-release.json",release)
        save("before-ruleset.json",old_rs)
        (out/"before-firestore.rules").write_text(old_text,encoding="utf-8")
        save("before-composite-indexes.json",composite)
        save("before-field-indexes.json",fields)
        report.update({"before_ruleset":old_name,"before_rules_blob":live_blob,"before_exemptions":sorted(disabled)})
        stage("verify_existing_indexes_read_only")
        check(disabled==ALL,"Expected existing index exemptions absent; stop before Rules publish")
        stage("verify_release_unchanged")
        now=api(RELEASE)
        check(now.get("rulesetName")==old_name and now.get("updateTime")==release.get("updateTime"),"Release changed concurrently: stop before Rules publish")
        if not already:
            stage("create_approved_ruleset")
            created=api("projects/"+PROJECT+"/rulesets","POST",{"source":{"files":[{"name":"firestore.rules","content":source}]}})
            new_name=created["name"]
            check(new_name.startswith(RULESET_PREFIX),"Unexpected created ruleset")
            report["created_ruleset"]=new_name
            save("created-ruleset.json",created)
            _,created_text=get_source(new_name)
            check(blob(created_text.encode("utf-8"))==CANDIDATE_BLOB,"Created Rules source mismatch")
            now=api(RELEASE)
            check(now.get("rulesetName")==old_name and now.get("updateTime")==release.get("updateTime"),"Release changed concurrently: stop before Rules publish")
            stage("publish_approved_ruleset_only")
            report["actions"].append("REQUEST release update")
            save("report.json",report)
            response=api(RELEASE,"PATCH",{"release":{"name":RELEASE,"rulesetName":new_name},"updateMask":"rulesetName"})
            save("release-update-response.json",response)
            report["actions"].append("RELEASE update returned")
            save("report.json",report)
        else:
            new_name=old_name
        stage("verify_live_rules_and_indexes")
        final_release=api(RELEASE)
        final_rs,final_text=get_source(final_release["rulesetName"])
        check(final_release["rulesetName"]==new_name and blob(final_text.encode("utf-8"))==CANDIDATE_BLOB,"Live Rules not verified")
        save("after-release.json",final_release)
        save("after-ruleset.json",final_rs)
        comp3,fields3,config3,disabled3=inventory()
        check(disabled3==ALL and config3==config and comp3==composite,"Index verification mismatch")
        save("after-field-indexes.json",fields3)
        save("after-composite-indexes.json",comp3)
        report.update({"status":"TO_008_008_APPLIED_VERIFIED","stage":"complete","after_ruleset":new_name,"after_rules_blob":blob(final_text.encode("utf-8")),"rules_match":"V48_RC3_APPROVED_SOURCE","no_index_write":True,"exemptions_verified":sorted(disabled3),"composite_count":len(comp3),"no_document_write":True,"no_app_deploy":True})
    except Exception as e:
        report["error"]=str(e)
        report["status"]="STOPPED_REVIEW_REQUIRED"
    save("report.json",report)
    print(json.dumps(report,ensure_ascii=False,indent=2))
    print("LOCAL_BACKUP_DIR:",out)
    print("NO_APP_DEPLOY_NO_DOCUMENT_WRITE_NO_INDEX_WRITE")
    return 0 if report["status"]=="TO_008_008_APPLIED_VERIFIED" else 1
if __name__=="__main__":
    raise SystemExit(run())
