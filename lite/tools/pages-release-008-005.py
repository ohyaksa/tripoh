#!/usr/bin/env python3
"""TO-DEC-008-005: use existing approval-locked Pages workflow, no Firebase writes."""
import datetime, json, os, pathlib, subprocess, sys, urllib.request
SOURCE="ohyaksa/tripoh"
HOST="ai-tripoh/ai-tripoh.github.io"
NEW_SHA="21e7efe9aa5ffbe93abb76c15a87a8f907d620d4"
OLD_SHA="ec7889aae809fb0b479c7ea0c9c31579efdaf73e"
HOST_SHA="fb1d185c70bbd986233ee8e92e28207c275e45a3"
LEGACY="release/v42-legacy-hold-20261211"
LEGACY_SHA="a75e5e7a922ef1f7cd551b8f714899b93b925960"
LAST_RELEASE=49253128742
WORKFLOW="approved-release.yml"
VALUES={
 "TRIPOH_APPROVED_SOURCE_SHA":(OLD_SHA,NEW_SHA),
 "TRIPOH_APPROVED_RUNTIME_DIGEST":("8136a5db08f4d6476bafc6a186a8f9a873dd3a34f3de60aee079ed594a303d62","21a50655844a89e66d4aa7584fa9ced098a52c2552ffd04cf6a59815c1d63df2"),
 "TRIPOH_APPROVED_PUBLISH_DIGEST":("44a6c2e0e1ce0d1e0502f748046c96d66e7268f707e0ea854d84d0ddc8718b9e","fcbc60bc96006bb4ee385f9829c5d00ca4dbbe4e0e0b487dedc86590b0ad5e94")
}
def check(ok,msg):
    if not ok: raise RuntimeError(msg)
def gh(*args):
    return subprocess.check_output(["gh",*args],text=True,timeout=90)
def api(path):
    return json.loads(gh("api",path))
def ref(repo,branch):
    return api("repos/"+repo+"/git/ref/heads/"+branch)["object"]["sha"]
def public_sha():
    req=urllib.request.Request("https://ai-tripoh.github.io/source-sha.txt",headers={"Cache-Control":"no-cache"})
    with urllib.request.urlopen(req,timeout=30) as r: return r.read().decode().strip()
def run():
    check(sys.argv[1:]==["TO-DEC-008-005"],"Exact approval identifier required")
    os.umask(0o077)
    out=pathlib.Path.home()/("tripoh-release-008-005-"+datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ"))
    out.mkdir(mode=0o700)
    report={"approval":"TO-DEC-008-005","source_sha":NEW_SHA,"stage":"initial","status":"STOPPED","actions":[]}
    def save(name,value):
        (out/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    def stage(name):
        report["stage"]=name
        save("report.json",report)
        print("STAGE:",name,flush=True)
    def refs():
        check(ref(SOURCE,"main")==NEW_SHA,"Source main changed")
        check(ref(SOURCE,LEGACY)==LEGACY_SHA,"V42 preservation ref changed")
        check(ref(HOST,"main")==HOST_SHA,"Hosting main changed")
    def releases():
        return api("repos/"+HOST+"/actions/workflows/"+WORKFLOW+"/runs?per_page=10")["workflow_runs"]
    def release_gate():
        runs=releases()
        check(bool(runs),"Release run history missing")
        check(all(r["status"]=="completed" for r in runs),"Another release run is active")
        check(runs[0]["id"]==LAST_RELEASE and runs[0]["conclusion"]=="success","Latest release changed: verify before dispatch")
    try:
        stage("read_only_precheck")
        refs()
        legacy=api("repos/"+SOURCE+"/pages")
        host=api("repos/"+HOST+"/pages")
        save("before-pages-settings.json",{"legacy":legacy,"hosting":host})
        check(legacy.get("build_type")=="legacy" and legacy.get("source",{}).get("branch")==LEGACY and legacy.get("source",{}).get("path")=="/","V42 Pages configuration not as approved")
        check(host.get("build_type")=="workflow","Official hosting is not workflow-based")
        wf=api("repos/"+HOST+"/actions/workflows/"+WORKFLOW)
        check(wf.get("state")=="active","Approved release workflow disabled")
        old_public=public_sha()
        report["public_source_before"]=old_public
        if old_public==NEW_SHA:
            report.update({"stage":"complete","status":"ALREADY_PUBLISHED_VERIFY_RUN"})
        else:
            check(old_public==OLD_SHA,"Unexpected live source SHA")
            release_gate()
            old={}
            for key,(previous,approved) in VALUES.items():
                v=api("repos/"+HOST+"/actions/variables/"+key)["value"]
                check(v in (previous,approved),"Unexpected approval variable: "+key)
                old[key]=v
            save("before-release-variables.json",old)
            stage("set_only_approved_release_variables")
            for key,(_,approved) in VALUES.items():
                if old[key]!=approved:
                    report["actions"].append("REQUEST "+key)
                    save("report.json",report)
                    gh("variable","set",key,"--repo",HOST,"--body",approved)
                    report["actions"].append("VERIFIED_COMMAND "+key)
                    save("report.json",report)
            for key,(_,approved) in VALUES.items():
                check(api("repos/"+HOST+"/actions/variables/"+key)["value"]==approved,"Approval variable mismatch: "+key)
            refs()
            release_gate()
            check(public_sha()==OLD_SHA,"Live site changed before dispatch")
            stage("dispatch_existing_workflow")
            report["actions"].append("REQUEST workflow dispatch")
            save("report.json",report)
            gh("workflow","run",WORKFLOW,"--repo",HOST,"--ref","main","-f","source_sha="+NEW_SHA,"-f","confirmation=PUBLISH")
            report["actions"].append("DISPATCH command returned")
            report["stage"]="dispatched"
            report["status"]="TO_008_005_DISPATCHED"
            try:
                latest=releases()[0]
                if latest["id"]!=LAST_RELEASE:
                    report["observed_run"]={"id":latest["id"],"url":latest.get("html_url"),"status":latest.get("status"),"conclusion":latest.get("conclusion")}
            except Exception:
                pass
    except Exception as e:
        report["status"]="STOPPED_REVIEW_REQUIRED"
        report["error"]=str(e)
    save("report.json",report)
    print(json.dumps(report,ensure_ascii=False,indent=2))
    print("LOCAL_REPORT_DIR:",out)
    print("NO_FIREBASE_OR_TRAVEL_DOCUMENT_WRITE")
    return 0 if report["status"] in ("TO_008_005_DISPATCHED","ALREADY_PUBLISHED_VERIFY_RUN") else 1
if __name__=="__main__":
    raise SystemExit(run())
