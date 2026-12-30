import json,subprocess,tarfile,io,os
def c(*a): return subprocess.run(["curl","-s","-m","50","-L",*a],capture_output=True).stdout
T=json.loads(c("https://auth.docker.io/token?service=registry.docker.io&scope=repository:library/traefik:pull"))["token"]; H=["-H",f"Authorization: Bearer {T}"]
m=json.loads(c(*H,"-H","Accept: application/vnd.oci.image.manifest.v1+json","https://registry-1.docker.io/v2/library/traefik/manifests/sha256:c999a937a1bb51ba36c79adf2c9db1d1bb196896b66d524d30ef4945606d565f"))
for l in m["layers"]:
    print(l["digest"][:20],l["size"])
    if l["size"]<20_000_000: continue
    import hashlib
    b=c(*H,"https://registry-1.docker.io/v2/library/traefik/blobs/"+l["digest"]); print(len(b), "digest ok:", "sha256:"+hashlib.sha256(b).hexdigest()==l["digest"])
    t=tarfile.open(fileobj=io.BytesIO(b)); 
    for x in t:
        if x.name.endswith("bin/traefik"): open("traefik","wb").write(t.extractfile(x).read()); os.chmod("traefik",0o755); print("traefik",x.size)
