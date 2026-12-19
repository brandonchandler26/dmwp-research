"""Sealed data files (audit S1): the robot and the app read and write the same sealed format; without a key nothing changes."""
import base64, json, os, subprocess, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
ROOT = os.path.join(os.path.dirname(__file__), "..")
KEY = base64.b64encode(bytes(range(32))).decode()


def test_save_load_sealed_and_deterministic(tmp_path, monkeypatch):
    import common
    monkeypatch.setenv("DATA_KEY", KEY)
    p = tmp_path / "x.json"
    common.save_json(p, {"t": "IVV", "sh": 1172300000})
    raw = p.read_bytes()
    assert raw.startswith(b'{"sealed":"dmwp1"') and b"IVV" not in raw          # licensed content is not readable in the repo
    assert common.load_json(p) == {"t": "IVV", "sh": 1172300000}
    common.save_json(p, {"t": "IVV", "sh": 1172300000})
    assert p.read_bytes() == raw                                                 # unchanged data -> identical bytes (no git churn)


def test_no_key_means_plain_files(tmp_path, monkeypatch):
    import common
    monkeypatch.delenv("DATA_KEY", raising=False)
    p = tmp_path / "x.json"
    common.save_json(p, {"a": 1})
    assert json.loads(p.read_text()) == {"a": 1}


def test_app_and_robot_open_each_others_files(tmp_path, monkeypatch):
    import vault
    monkeypatch.setenv("DATA_KEY", KEY)
    sealed_py = vault.seal_bytes(json.dumps({"from": "robot"}).encode()).decode()
    js = r"""
const fs=require('fs'),vm=require('vm');const src=fs.readFileSync(process.argv[1],'utf8');
const store={};const ctx={console,TextEncoder,TextDecoder,Blob,Response,CompressionStream,DecompressionStream,crypto:globalThis.crypto,btoa,atob,localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]}};
vm.createContext(ctx);vm.runInContext('const EDITION="full";const LSK=k=>k;'+src.slice(src.indexOf('const VAULT = {'),src.indexOf('const dataRepo =')),ctx);
(async()=>{vm.runInContext('VAULT.setKey('+JSON.stringify(process.argv[2])+')',ctx);
 const a=await vm.runInContext('VAULT.openJSON',ctx)(process.argv[3]);
 const b=await vm.runInContext('VAULT.seal',ctx)(JSON.stringify({from:'app'}));
 console.log(JSON.stringify({a,b}));})();"""
    out = subprocess.run(["node", "-e", js, os.path.join(ROOT, "src", "core.js"), KEY, sealed_py], capture_output=True, text=True, check=True).stdout
    r = json.loads(out)
    assert r["a"] == {"from": "robot"}
    assert json.loads(vault.open_bytes(r["b"].encode())) == {"from": "app"}
