import json,subprocess,sys,glob,os,re
C="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/community"
for f in sorted(glob.glob(C+"/ready/steps/*.json")):
    p=json.load(open(f))["params"]; d=C+"/tmp/cfg"; os.makedirs(d,exist_ok=True); open(d+"/docker-compose.yml","w").write(p["content"]); open(d+"/.env","w").write(p["environment"]+"\n")
    r=subprocess.run(["docker","compose","-p",p["project_name"],"config","--format","json"],cwd=d,capture_output=True,text=True)
    print(os.path.basename(f), "valid" if r.returncode==0 else r.stderr[:300])
    if r.returncode==0: open(f"{C}/tmp/{os.path.basename(f)}.cfg","w").write(r.stdout)
