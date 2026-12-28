// The app: controls, robots on their routes, live deployment, import and scans.
using System; using System.Collections; using System.Collections.Generic; using System.IO; using System.Linq; using System.Threading.Tasks; using Newtonsoft.Json; using Newtonsoft.Json.Linq; using UnityEngine; using UnityEngine.UIElements; using UnityEngine.Rendering;
public class Trail { // a robot's way across the site, with the corners rounded off
    public float[] T, D, Z; public Vector2[] P; public float Length => D[^1]; public float End => T[^1];
    public Trail(IEnumerable<(float t, int i)> keys, World w, bool fly) {
        var k = keys.ToList(); T = k.Select(q => q.t).ToArray(); P = k.Select(q => new Vector2((q.i % World.NX + .5f) * World.C, (q.i / World.NX + .5f) * World.C)).ToArray(); int n = P.Length; for (int s = 0; s < 5; s++) { var o = (Vector2[])P.Clone(); for (int i = 1; i < n - 1; i++) if ((o[i + 1] - o[i]).sqrMagnitude > 1e-5f && (o[i] - o[i - 1]).sqrMagnitude > 1e-5f) P[i] = (o[i - 1] + 2 * o[i] + o[i + 1]) / 4; }
        D = new float[n]; for (int i = 1; i < n; i++) D[i] = D[i - 1] + Vector2.Distance(P[i], P[i - 1]); Z = new float[n]; if (!fly) return; for (int i = 0; i < n; i++) { float top = 0; for (int a = -5; a <= 5; a++) for (int b = -5; b <= 5; b++) top = Mathf.Max(top, w.Ride(P[i].x + a * .2f, P[i].y + b * .2f)); Z[i] = top + 1.9f; } for (int s = 0; s < 12; s++) { var o = (float[])Z.Clone(); for (int i = 1; i < n - 1; i++) Z[i] = Mathf.Max(o[i], (o[i - 1] + o[i + 1]) / 2 * .98f); }
    }
    static float Look(float[] X, float[] Y, float x) { int i = Array.BinarySearch(X, x); if (i >= 0) { while (i + 1 < X.Length && X[i + 1] <= x) i++; return Y[i]; } i = ~i; if (i <= 0) return Y[0]; if (i >= X.Length) return Y[^1]; return Mathf.Lerp(Y[i - 1], Y[i], (x - X[i - 1]) / (X[i] - X[i - 1])); }
    public float Dist(float t) => Look(T, D, t); public float High(float d) => Look(D, Z, d);
    public Vector2 At(float d) { if (D.Length < 2) return P[0]; return d < 0 ? P[0] + (P[0] - At2(.4f)).normalized * -d : At2(d); }
    Vector2 At2(float d) { int i = Array.BinarySearch(D, d); if (i < 0) i = ~i; if (i <= 0) return P[0]; if (i >= D.Length) return P[^1]; float s = D[i] - D[i - 1]; return s < 1e-6f ? P[i] : Vector2.Lerp(P[i - 1], P[i], (d - D[i - 1]) / s); }
    public Vector2 Ahead(float d) { var v = At2(Mathf.Min(Length, d + .3f)) - At2(Mathf.Max(0, d - .3f)); return v.sqrMagnitude < 1e-6f ? Vector2.right : v.normalized; }
}
public partial class App : MonoBehaviour {
    public JS js; public World world; public Stage stage; public Air air; string shot, dataDir;
    class Runner { public Bot b; public Trail t; public float last, speed; public LineRenderer line; public JToken data; public Label tag; public Vector2 side; public float dustAt; }
    readonly List<Runner> runners = new(); GameObject cast; JToken lists, advice, live; float clock, rate = 1; bool lineup, playing = true, isLive, routes = true; int seed = 1, seen; string site = "building"; readonly List<(LineRenderer ring, Label tag, JToken p)> spots = new(); readonly List<(LineRenderer l, float until, Runner a, Runner b)> radio = new(); int told; LineRenderer startRing, goalRing;
    Vector3 look = new(0, .6f, 0); float turn = 215, tilt = 24, far = 17; Runner follow; float res = 67, slow, fixedRes; string busy = "";
    static string Arg(string n) { var e = Environment.GetEnvironmentVariable(n); if (!string.IsNullOrEmpty(e)) return e; var a = Environment.GetCommandLineArgs(); int i = Array.IndexOf(a, "--" + n.ToLower()); return i >= 0 && i + 1 < a.Length ? a[i + 1] : null; }
    static Material M(string n) => Resources.Load<Material>("Mat/" + n);

    void Start() {
        Application.runInBackground = true; QualitySettings.vSyncCount = 1; Application.targetFrameRate = 60; shot = Arg("SHOT"); dataDir = Arg("DATA") ?? Application.persistentDataPath; js = new JS("engine.js", "live.js", "site.js", "robots.js", "bridge.js"); lists = js.Call("lists"); stage = new Stage(); air = new Air(stage.cam); world = gameObject.AddComponent<World>(); world.view = stage.cam;
        DynamicResolutionHandler.SetDynamicResScaler(() => shot != null && Arg("CHECK") == null ? 100 : res, DynamicResScalePolicyType.ReturnsPercentage);
        try { var f = Path.Combine(dataDir, "my-robots.json"); if (shot == null && File.Exists(f)) js.Call("restore", new { robots = JArray.Parse(File.ReadAllText(f)) }); } catch (Exception e) { Debug.LogWarning("saved robots: " + e.Message); }
        BuildUi(); site = Arg("SITE") ?? "building"; if (site == "scan") { site = "building"; OpenSite(Path.Combine(Application.streamingAssetsPath, "js", "example.json")); UseScan(12, 1); } else { js.Call("set", new { site }); LoadSite(); Compare(); }
        if (Arg("EXPORT") is { } ex) Export(ex); else if (Arg("PERF") != null) StartCoroutine(Perf()); else if (Arg("CHECK") != null) StartCoroutine(Check()); else if (shot != null) StartCoroutine(Shots());
    }
    void LoadSite() { Home(); var s = js.Call("site", new { id = site }); world.Build(s); if ((bool)s["scan"]) world.Scanned(s, scanFile); Marks(s["start"], s["goal"]); ShowSite(s); }
    void Marks(JToken s, JToken g) { startRing = Ring(startRing, s, .45f, new Color(.25f, .62f, 1f)); goalRing = Ring(goalRing, g, .55f, new Color(1f, .62f, .08f)); }
    LineRenderer Line(Color c, float w, bool loop = false) { var l = new GameObject("line").AddComponent<LineRenderer>(); var m = new Material(M("Line")); m.SetColor("_UnlitColor", c); m.SetColor("_EmissiveColor", c * 9000); l.sharedMaterial = m; l.widthMultiplier = w; l.loop = loop; l.shadowCastingMode = ShadowCastingMode.Off; l.numCornerVertices = 3; l.alignment = LineAlignment.TransformZ; l.transform.rotation = Quaternion.Euler(90, 0, 0); return l; }
    LineRenderer Ring(LineRenderer old, JToken at, float r, Color c, float w = .05f) { if (old) Destroy(old.gameObject); var l = Line(c, w, true); float x = (float)at[0], y = (float)at[1]; l.positionCount = 48; for (int i = 0; i < 48; i++) { float a = i * Mathf.PI / 24, u = x + r * Mathf.Cos(a), v = y + r * Mathf.Sin(a); l.SetPosition(i, World.At(u, v, world.Ride(u, v) + .035f)); } return l; }
    JToken Robot(string id) => js.Call("robots").First(r => (string)r["id"] == id);

    // ---- Plan: the advised robots drive their routes over and over
    void Compare() { js.Call("set", new { weather, surface, mission, people, err }); advice = js.Call("compare"); if (!isLive) { PlanRunners(); } ShowAdvice(); stage.Weather(weather); air.Set(weather); }
    string weather = "clear", surface = "dry", mission = "search"; int people = 5; float err = 5; string only;
    void Clear() { foreach (var r in runners) { if (r.line) Destroy(r.line.gameObject); r.tag?.RemoveFromHierarchy(); } runners.Clear(); if (cast) Destroy(cast); cast = new GameObject("Robots"); follow = null; foreach (var (l, t, _) in spots) { Destroy(l.gameObject); t.RemoveFromHierarchy(); } spots.Clear(); foreach (var q in radio) Destroy(q.l.gameObject); radio.Clear(); }
    void PlanRunners() {
        Clear(); clock = 0; string[] ids = only != null ? new[] { only } : new[] { (string)advice["best"], (string)advice["partner"] }.Where(x => x != null).ToArray();
        foreach (var id in ids) { var c = advice["cards"].FirstOrDefault(q => (string)q["id"] == id); if (c == null) continue; var r = Robot(id); var p = c["path"].Select(v => (int)v).ToList(); if (p.Count < 2) p = new List<int> { (int)((float)advice["start"][1] / World.C) * World.NX + (int)((float)advice["start"][0] / World.C) }; Add(r, p.Select((i, k) => ((float)k, i))); }
    }
    Runner Add(JToken r, IEnumerable<(float, int)> keys) { var b = new Bot(r, world, cast.transform); var q = new Runner { b = b, t = new Trail(keys, world, b.fly), data = r, speed = Mathf.Min((float)r["speed"], b.fly ? 3 : 2) }; q.line = Line(Color.Lerp(b.hue, Color.white, .25f), b.fly ? .05f : .05f); var pts = new List<Vector3>(); for (float d = 0; d <= q.t.Length; d += .12f) { var p = q.t.At(d); pts.Add(World.At(p.x, p.y, b.fly ? q.t.High(d) : world.Ride(p.x, p.y) + .04f)); } q.line.positionCount = pts.Count; q.line.SetPositions(pts.ToArray()); q.tag = Tag(b.name, b.hue); runners.Add(q); return q; }
    // ---- Live deployment
    void Deploy() { try { seed = UnityEngine.Random.Range(1, 1000000); isLive = true; only = null; live = js.Call("deploy", new { talk = talkOn, seed }); clock = 0; Home(); StartLive(); Tab(2); Average(); } catch (Exception e) { isLive = false; Say(e.Message); } }
    void StartLive() { Clear(); seen = told = 0; foreach (var b in live["bots"]) { var r = Robot((string)b["id"]); var q = Add(r, b["keys"].Select(k => ((float)k["t"], (int)k["i"]))); q.tag.text = (string)b["name"]; if (runners.Count == 1) { } } foreach (var p in live["patches"]) { int i = (int)p["i"]; var at = new JArray((i % World.NX + .5f) * World.C, (i / World.NX + .5f) * World.C); var c = KIND[(string)p["kind"]]; var l = Ring(null, at, (float)p["rad"], c, .055f); l.enabled = false; var t = Tag($"{(int)p["id"] + 1} {(string)p["name"]}", c); t.style.display = DisplayStyle.None; spots.Add((l, t, p)); } ShowLog(true); }
    static readonly Dictionary<string, Color> KIND = new() { ["loose"] = new(.95f, .65f, .1f), ["weak"] = new(1f, .25f, .18f), ["slick"] = new(.3f, .62f, 1f), ["shift"] = new(.72f, .45f, 1f), ["firm"] = new(.3f, .85f, .42f) };
    void Home() { follow = null; look = new Vector3(0, .6f, 0); turn = 215; tilt = 24; far = 17; }
    void StopLive() { speedBox.index = 0; playing = true; playB.text = "Pause"; isLive = false; only = null; live = null; PlanRunners(); Tab(0); }
    void Shake() { var q = runners.Where(r => !r.b.fly && r.t.Dist(clock) < r.t.Length - 1.6f).OrderByDescending(r => r.t.Dist(clock)).FirstOrDefault(); if (q == null) { Say("No ground robot is still on its way."); return; } var p = q.t.At(q.t.Dist(clock) + 1.5f); int i = Mathf.Clamp((int)(p.y / World.C), 0, World.NY - 1) * World.NX + Mathf.Clamp((int)(p.x / World.C), 0, World.NX - 1); live = js.Call("shake", new { i, t = clock }); float keep = clock; string f = follow?.b.name; StartLive(); clock = keep; air.Puff(World.At(p.x, p.y, world.Ride(p.x, p.y) + .1f), 26, 1.1f, .7f); Say("The rubble ahead of the leading robot has moved."); if (f != null) follow = runners.FirstOrDefault(r => r.b.name == f); }
    async void Average() { avg.text = "Comparing 20 rubble layouts, with and without radio..."; var l = live; try { var s = await Task.Run(() => (string)js.Call("average", new { n = 20 })); if (isLive) avg.text = s; } catch (Exception e) { avg.text = e.Message; } }

    void Update() {
        if (stage == null) return; float dt = Mathf.Min(Time.deltaTime, .1f), go = playing ? dt * rate : 0; clock += go; if (jobs.TryDequeue(out var job)) job();
        for (int n = 0; n < runners.Count; n++) {
            var r = runners[n]; float d; if (lineup) d = 1.17f; else if (isLive) d = r.t.Dist(clock); else { float cycle = r.t.Length / r.speed + 4; d = Mathf.Clamp((clock % cycle) * r.speed - .001f, 0, r.t.Length); if (d + .5f < r.last) { r.b.go.SetActive(false); r.b.go.SetActive(true); } }
            var ahead = r.t.Ahead(d); float z = 0; if (r.b.fly) { float g(float e) { var p0 = r.t.At(e); return world.Ride(p0.x, p0.y) + .01f; } float up = Mathf.SmoothStep(0, 1, Mathf.Clamp01(d / 1.4f)), dn = Mathf.SmoothStep(0, 1, Mathf.Clamp01((r.t.Length - d) / 1.4f)); z = Mathf.Lerp(g(d), r.t.High(d), Mathf.Min(up, dn)); }
            r.b.Pose(r.t.At(d), ahead, d, z, Mathf.Max(go, 1e-5f), r.t.At); if (r.b.fly) r.b.go.transform.position = Vector3.Lerp(r.b.go.transform.position, new Vector3(r.b.go.transform.position.x, z, r.b.go.transform.position.z), .5f);
            float v = go > 0 ? (d - r.last) / go : 0; if (!r.b.fly && v > .05f && weather is "clear" or "wind" && (r.dustAt += (d - r.last)) > .22f) { r.dustAt = 0; air.Puff(r.b.go.transform.position - r.b.go.transform.forward * r.b.len * .4f + Vector3.up * .04f, 1, .16f + r.b.len * .12f, .22f); } r.last = d; r.line.enabled = routes; r.line.widthMultiplier = Mathf.Clamp(far * .0032f, .012f, .055f);
        }
        if (isLive && live != null) LiveTick(); Camera(dt); air.Follow(); Tags(); Pace();
    }
    void LiveTick() {
        foreach (var (l, t, p) in spots) { bool on = (float)p["found"] <= clock; if (on && !l.enabled) air.Puff(l.bounds.center, 16, .7f, .6f); l.enabled = on; t.style.display = on ? DisplayStyle.Flex : DisplayStyle.None; }
        var talks = (JArray)live["talks"]; while (told < talks.Count && (float)talks[told]["t"] <= clock) { var k = talks[told++]; if (clock - (float)k["t"] > 1.5f) continue; var l = Line(new Color(.35f, .8f, 1f), .02f); l.alignment = LineAlignment.View; l.positionCount = 18; radio.Add((l, clock + 1.3f * Mathf.Max(1, rate), runners[(int)k["a"]], runners[(int)k["b"]])); }
        for (int i = radio.Count - 1; i >= 0; i--) { var q = radio[i]; if (clock > q.until || q.until - clock > 20) { Destroy(q.l.gameObject); radio.RemoveAt(i); continue; } Vector3 a = q.a.b.go.transform.position + Vector3.up * (q.a.b.fly ? .1f : q.a.b.hgt), b = q.b.b.go.transform.position + Vector3.up * (q.b.b.fly ? .1f : q.b.b.hgt); for (int k = 0; k < 18; k++) { float s = k / 17f; q.l.SetPosition(k, Vector3.Lerp(a, b, s) + Vector3.up * Mathf.Sin(s * Mathf.PI) * .5f); } }
        ShowLog(false);
    }
    float lift; Runner was;
    float Land(Vector3 p) => Mathf.Abs(p.x) < 12 && Mathf.Abs(p.z) < 8 ? world.Ride(p.x + 12, 8 - p.z) : world.Rise(p.x + 12, 8 - p.z);
    bool Clear(Vector3 from, Vector3 to) { float L = Vector3.Distance(from, to); for (float s = .35f; s < L; s += .12f) { var c = Vector3.Lerp(from, to, s / L); if (Land(c) > c.y - .06f) return false; } return true; }
    void Camera(float dt) { // rises over rubble that would hide the robot it follows
        if (follow != null) { var to = follow.b.go.transform.position + Vector3.up * follow.b.hgt * .5f; look = follow != was ? to : Vector3.Lerp(look, to, 1 - Mathf.Exp(-dt * 25 * Mathf.Max(1, rate))); } float want = tilt; if (follow != null || far < 6) while (want < 82 && !Clear(look, look - Quaternion.Euler(want, turn, 0) * Vector3.forward * far)) want += 4;
        lift = follow != was ? want - tilt : Mathf.Lerp(lift, Mathf.Max(0, want - tilt), 1 - Mathf.Exp(-dt * 7)); was = follow; var q = Quaternion.Euler(Mathf.Min(88, tilt + lift), turn, 0); var p = look - q * Vector3.forward * far; p.y = Mathf.Max(p.y, Land(p) + .2f); var face = Quaternion.LookRotation(look - p, Vector3.up);
        float side = ui == null || float.IsNaN(ui.layout.width) || stage.cam.targetTexture ? 0 : 392f / ui.layout.width * far * Mathf.Tan(stage.cam.fieldOfView * Mathf.Deg2Rad / 2) * stage.cam.aspect; p -= face * Vector3.right * side; stage.cam.transform.SetPositionAndRotation(p, face); stage.Focus(Vector3.Distance(look, p), follow != null || far < 6);
    }
    void Pace() { if (fixedRes > 0) { res = fixedRes; return; } if (shot != null && Arg("CHECK") == null || Time.frameCount < 90) return; slow = Mathf.Lerp(slow, Time.unscaledDeltaTime, .05f); if (Time.frameCount % 45 == 0) { if (slow > 1 / 38f) res = Mathf.Max(50, res - 6); else if (slow < 1 / 52f) res = Mathf.Min(100, res + 3); } if (fps != null && Time.frameCount % 30 == 0) fps.text = $"{1 / Mathf.Max(slow, .001f):F0} fps"; }

    // ---- Own robots
    void Keep() { try { File.WriteAllText(Path.Combine(dataDir, "my-robots.json"), js.Call("mine").ToString(Formatting.None)); } catch (Exception e) { Say("Your robots could not be saved: " + e.Message); } }
    void Import(string text) { try { var r = js.Call("import", new { text }); var names = r["names"].Select(v => (string)v).ToList(); Say((names.Count > 0 ? "Added " + string.Join(", ", names) + ". " : "No robots were added. ") + string.Join(" ", r["notes"].Select(v => (string)v))); if (names.Count == 0) return; Keep(); picked = (string)r["ids"].LastOrDefault(); Compare(); ShowRobots(); } catch (Exception e) { Say(e.Message); } }
    // ---- Scans
    string scanFile; readonly System.Collections.Concurrent.ConcurrentQueue<Action> jobs = new(); System.Diagnostics.Process proc; JToken raw;
    void OpenSite(string file) { try { if (new FileInfo(file).Length > 20e6) throw new Exception("This file is too large to be a site file."); raw = js.Call("scan", new { text = File.ReadAllText(file) }); scanFile = file; Say(""); ShowSize(); } catch (Exception e) { Say(e.Message); } }
    void UseScan(float metres, float mag) { float longest = Mathf.Max((int)raw["w"], (int)raw["h"]) * (float)raw["cell"]; js.Call("fit", new { k = metres * mag / longest, mag }); site = "scan"; js.Call("set", new { site }); only = null; LoadSite(); Compare(); }
    static string Python() { foreach (var p in new[] { Environment.GetEnvironmentVariable("HOME") + "/miniforge3/bin/python3", "/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3" }) { if (!File.Exists(p)) continue; try { using var t = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(p, "-c \"import cv2, numpy\"") { UseShellExecute = false, RedirectStandardError = true }); if (t.WaitForExit(15000) && t.ExitCode == 0) return p; } catch { } } return null; }
    void ScanVideo(string video) {
        if (proc != null) { Say("A video is still being worked on."); return; } Say("Getting the scanner ready"); string dir = Path.Combine(Application.streamingAssetsPath, "scan"), into = Path.Combine(dataDir, "scans"); Directory.CreateDirectory(into); string made = Path.Combine(into, string.Concat(Path.GetFileNameWithoutExtension(video).Split(Path.GetInvalidFileNameChars())) + ".site.json"); 
        Task.Run(() => { string last = ""; try { var py = Python() ?? throw new Exception("The scanner needs Python with the numpy and opencv-python packages, and this Mac doesn't have them."); var i = new System.Diagnostics.ProcessStartInfo(py) { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = into }; i.ArgumentList.Add("-I"); i.ArgumentList.Add(Path.Combine(dir, "run.py")); i.ArgumentList.Add(video); i.ArgumentList.Add(made); proc = System.Diagnostics.Process.Start(i); proc.ErrorDataReceived += (_, e) => { if (!string.IsNullOrWhiteSpace(e.Data)) last = e.Data; }; proc.BeginErrorReadLine(); string s; while ((s = proc.StandardOutput.ReadLine()) != null) { var t = s; jobs.Enqueue(() => Say(t)); } proc.WaitForExit(); if (proc.ExitCode != 0) throw new Exception(last == "" ? "The scan stopped." : last); jobs.Enqueue(() => OpenSite(made)); } catch (Exception e) { jobs.Enqueue(() => Say(e.Message)); } finally { proc = null; } });
    }
    void OnApplicationQuit() { try { proc?.Kill(); } catch { } }

    IEnumerator Shots() { // SHOT=folder VIEWS="name:x,y,z,turn,tilt,distance;..." saves pictures for checking
        var cam = stage.cam; var rt = new RenderTexture(1600, 1000, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB); if (Arg("UI") == null) cam.targetTexture = rt; if (Arg("WEATHER") is { } w) { weather = w; Compare(); } if (Arg("ONLY") is { } o) { only = o; PlanRunners(); } if (Arg("LIVE") is { } lv) { seed = int.Parse(lv); isLive = true; live = js.Call("deploy", new { talk = true, seed }); StartLive(); } routes = Arg("ROUTES") != "0"; if (Arg("CLOCK") is { } ck) clock = float.Parse(ck, System.Globalization.CultureInfo.InvariantCulture);
        if (Arg("LINEUP") is { } lu) { Clear(); var q = lu.Split(','); float x = 2.2f; var y = float.Parse(Arg("ROW") ?? "8"); foreach (var id in q) { var r = Robot(id); x += Mathf.Max(.35f, (float)r["len"] * .55f); int c = (int)(y / .2f) * 120; var k = new List<(float, int)>(); for (int i = 0; i < 12; i++) k.Add((i, c + (int)(x / .2f) + i - 6)); var z = Add(r, k); z.line.enabled = false; z.speed = .001f; x += Mathf.Max(.35f, (float)r["len"] * .55f); lineup = true; } }
        foreach (var v in (Arg("VIEWS") ?? "wide:0,.6,0,215,24,17").Split(';')) { var n = v.Split(':'); var p = Array.ConvertAll(n[1].Split(','), s => float.Parse(s, System.Globalization.CultureInfo.InvariantCulture)); if (n[0].StartsWith("bot") && runners.Count > 0) { follow = runners[Mathf.Min(runners.Count - 1, n[0].Length > 3 ? n[0][3] - '0' : 0)]; look = follow.b.go.transform.position; } else { follow = null; look = new Vector3(p[0], p[1], p[2]); } turn = p[3]; tilt = p[4]; far = p[5]; Batch.Drawn = 0; for (int i = 0; i < 40; i++) yield return null; Debug.Log($"DRAWN {n[0]} {Batch.Drawn / 40e6f:F1} M"); Save(rt, Path.Combine(shot, n[0] + ".jpg")); }
        Debug.Log("SHOTS done");
#if UNITY_EDITOR
        UnityEditor.EditorApplication.Exit(0);
#else
        Application.Quit();
#endif
    }
    public static void Save(RenderTexture rt, string path) { var o = RenderTexture.active; RenderTexture.active = rt; var t = new Texture2D(rt.width, rt.height, TextureFormat.RGB24, false); t.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0); RenderTexture.active = o; File.WriteAllBytes(path, t.EncodeToJPG(92)); Destroy(t); }
}
