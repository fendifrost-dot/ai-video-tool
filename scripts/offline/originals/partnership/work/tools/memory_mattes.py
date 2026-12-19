"""Submit / poll / fetch the veed matte for the memory-photo clips through AVT's own edge functions (owner sign-in).
usage: memory_mattes.py submit m01 m02 ... | poll   (env AVT_TOKEN, AVT_APIKEY). State: people_cutouts/jobs.json"""
import json, os, sys, time, urllib.request, urllib.error
W = "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/work/allen/people_cutouts"
FN = "https://qoyxgnkvjukovkrvdaiq.supabase.co/functions/v1/"
H = {"apikey": os.environ["AVT_APIKEY"], "Authorization": "Bearer " + os.environ["AVT_TOKEN"], "Content-Type": "application/json"}
ids = json.load(open(f"{W}/asset_ids.json"))
jp = f"{W}/jobs.json"; jobs = json.load(open(jp)) if os.path.exists(jp) else {}

def call(fn, body):
    try:
        return json.loads(urllib.request.urlopen(urllib.request.Request(FN + fn, data=json.dumps(body).encode(), headers=H), timeout=120).read())
    except urllib.error.HTTPError as e:
        return {"http_error": e.code, "body": e.read().decode()[:400]}

def save(): json.dump(jobs, open(jp, "w"), indent=1)

if sys.argv[1] == "submit":
    for m in sys.argv[2:]:
        if m in jobs: print(m, "already submitted, skipped"); continue   # never a second charge
        a = call("matte-video-proxy", {"assetId": ids[m]})
        if not a.get("ok"): print(m, "REFUSED", a); continue
        jobs[m] = {"jobId": a["jobId"], "status_url": a["status_url"], "response_url": a["response_url"], "usd": a["estimate"]["usd"]}
        save(); print(m, "submitted", a["jobId"][:8], a["estimate"]["usd"])
else:
    for m, j in sorted(jobs.items()):
        out = f"{W}/alpha/memory_{m}_alpha.mp4"
        if os.path.exists(out): print(m, "have"); continue
        a = call("fal-queue-poll-proxy", {"status_url": j["status_url"], "response_url": j["response_url"]})
        st = a.get("status")
        if st != "COMPLETED": print(m, st, str(a.get("error") or a.get("http_error") or "")[:200]); continue
        txt = json.dumps(a)
        res = a.get("result") or a.get("response") or a
        j["answer_keys"] = sorted(res.keys()) if isinstance(res, dict) else None
        urls = [u for u in __import__("re").findall(r'https://[^"\\ ]+fal\.media[^"\\ ]+', txt)]
        al = [u for u in urls if "alpha" in u.lower() or "mask" in u.lower()]
        j["n_urls"] = len(urls); save()
        if not al: print(m, "COMPLETED but no alpha link; keys", j["answer_keys"], [u.split("/")[-1] for u in urls]); continue
        urllib.request.urlretrieve(al[0], out); print(m, "fetched", os.path.getsize(out))
