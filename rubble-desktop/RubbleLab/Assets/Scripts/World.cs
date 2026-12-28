// Builds the ruined site from the same numbers the robots are tested on: ground, broken blocks, loose rubble and the ruins around it.
using System; using System.Collections.Generic; using System.Linq; using Newtonsoft.Json.Linq; using UnityEngine; using UnityEngine.Rendering;
public class World : MonoBehaviour {
    public const int NX = 120, NY = 80; public const float C = 0.2f;
    public float[] h, add; public int[] off; public JToken data; public Batch batch = new(), brickwork = new(); public GameObject root; MeshFilter ground;
    readonly Dictionary<string, List<Piece>> kit = new(); readonly Dictionary<string, Material> mats = new(); System.Random R;
    public Camera view;
    public Material Mat(string n) { if (!mats.TryGetValue(n, out var m)) mats[n] = m = Resources.Load<Material>("Mat/" + n); return m; }
    float Rf(float a, float b) => a + (float)R.NextDouble() * (b - a);
    void Kit() {
        if (kit.Count > 0) return; var far = new Dictionary<string, Piece>();
        foreach (var f in Resources.Load<GameObject>("Kit/RubbleKit").GetComponentsInChildren<MeshFilter>()) {
            var names = f.GetComponent<MeshRenderer>().sharedMaterials; var p = new Piece { name = f.name, mesh = f.sharedMesh, mats = names.Select(m => Mat(m.name.Split(' ')[0])).ToArray(), size = f.sharedMesh.bounds.size, tris = 0 };
            for (int i = 0; i < f.sharedMesh.subMeshCount; i++) p.tris += (int)f.sharedMesh.GetIndexCount(i) / 3; var g = f.name.Split('_')[0]; if (g[0] == 'L' && g != "Lump") { far[f.name[1..]] = p; continue; } if (!kit.ContainsKey(g)) kit[g] = new(); kit[g].Add(p);
        }
        foreach (var p in kit.Values.SelectMany(l => l)) p.low = far[p.name];
    }
    public IEnumerable<Piece> Pieces => kit.Values.SelectMany(l => l);
    Piece Pick(string g) => kit[g][R.Next(kit[g].Count)];
    public static Vector3 At(float x, float y, float z) => new(x - 12, z, 8 - y); // engine metres to the 3D scene
    static float N(float x, float y) => Mathf.PerlinNoise(x + 100, y + 100) * 2 - 1;
    static float Fbm(float x, float y) => N(x, y) * .55f + N(x * 2.1f + 7, y * 2.1f) * .3f + N(x * 4.3f, y * 4.3f + 3) * .15f;
    int Cell(float x, float y) => Mathf.Clamp((int)(y / C), 0, NY - 1) * NX + Mathf.Clamp((int)(x / C), 0, NX - 1);
    public float Ride(float x, float y) { // the tested surface, eased over one cell so robots don't jump
        float u = Mathf.Clamp(x / C - .5f, 0, NX - 1.001f), v = Mathf.Clamp(y / C - .5f, 0, NY - 1.001f); int a = (int)u, b = (int)v; u -= a; v -= b; int i = b * NX + a; float s = Mathf.Lerp(Mathf.Lerp(h[i], h[i + 1], u), Mathf.Lerp(h[i + NX], h[i + NX + 1], u), v), hi = Mathf.Max(h[i], h[i + 1], Mathf.Max(h[i + NX], h[i + NX + 1])), lo = Mathf.Min(h[i], h[i + 1], Mathf.Min(h[i + NX], h[i + NX + 1])); return hi - lo > .6f ? h[Cell(x, y)] : s; }
    public float Top(float x, float y) => h[Cell(x, y)];
    float Base(int i) => h[i] - add[i];
    public float Floor(float x, float y) { // ground without the blocks: smooth where it is smooth, a rough broken edge where it drops
        float u = x / C - .5f, v = y / C - .5f; int a = Mathf.Clamp(Mathf.FloorToInt(u), 0, NX - 2), b = Mathf.Clamp(Mathf.FloorToInt(v), 0, NY - 2); float p = Base(b * NX + a), q = Base(b * NX + a + 1), r = Base((b + 1) * NX + a), s = Base((b + 1) * NX + a + 1);
        float gap = Mathf.Max(p, q, r, s) - Mathf.Min(p, q, r, s); if (gap > .6f) return Base(Cell(x, y)); if (gap > .19f) return Base(Cell(x + N(x * 5, y * 5) * .02f + N(x * 14, y * 14) * .012f, y + N(x * 5 + 40, y * 5) * .02f + N(x * 14, y * 14 + 9) * .012f));
        float fu = Mathf.Clamp01(u - a), fv = Mathf.Clamp01(v - b); return Mathf.Lerp(Mathf.Lerp(p, q, fu), Mathf.Lerp(r, s, fu), fv);
    }
    float[] litter; // how much loose rubble lies around each spot
    void Litter() { var d = new float[NX * NY]; for (int i = 0; i < d.Length; i++) d[i] = add[i] > .03f ? 1 : Base(i) > .3f ? 1.2f : 0; for (int k = 0; k < 14; k++) { var e = (float[])d.Clone(); for (int y = 1; y < NY - 1; y++) for (int x = 1; x < NX - 1; x++) { int i = y * NX + x; e[i] = (d[i] * 4 + d[i - 1] + d[i + 1] + d[i - NX] + d[i + NX]) / 8; } d = e; } litter = d; }

    public void Build(JToken s) {
        Kit(); if (root) Destroy(root); batch.Clear(); brickwork.Clear(); data = s; root = new GameObject("Site"); R = new System.Random(7);
        h = s["h"].Select(v => (int)v / 1000f).ToArray(); add = s["add"].Select(v => (int)v / 1000f).ToArray(); off = s["off"].Select(v => (int)v).ToArray(); Litter();
        if ((bool)s["scan"]) { Ground(); return; }
        Ground(); Outside(); Blocks(); Loose();
        if ((string)s["id"] == "street") { Facade(0, 1.0f, 24, 1, 3); Facade(0, 15.0f, 24, -1, 5); }
        Debug.Log($"SITE {s["id"]}: {batch.Count + brickwork.Count} pieces, {(batch.Tris + brickwork.Tris) / 1e6f:F1} M triangles");
    }
    // A scan from video: the real 3D model with its own photo texture, laid exactly over the ground the robots are tested on.
    public void Scanned(JToken s, string file) {
        string mesh = file == null ? null : System.IO.Path.ChangeExtension(file, "mesh"), pic = file == null ? null : System.IO.Path.ChangeExtension(file, "jpg"); var g = ground.GetComponent<MeshRenderer>(); float k = (float)s["scale"];
        if (mesh == null || !System.IO.File.Exists(mesh) || !System.IO.File.Exists(pic)) { var t = new Texture2D(NX, NY, TextureFormat.RGB24, true); var c = s["col"].Select(v => (byte)(int)v).ToArray(); var px = new Color32[NX * NY]; for (int i = 0; i < px.Length; i++) px[i] = new Color32(c[i * 3], c[i * 3 + 1], c[i * 3 + 2], 255); t.SetPixels32(px); t.Apply(); var m0 = new Material(Mat("Scan")); m0.SetTexture("_BaseColorMap", t); var m1 = ground.sharedMesh; m1.SetUVs(0, m1.vertices.Select(p => new Vector2((p.x + 12) / 24, (8 - p.z) / 16)).ToArray()); g.sharedMaterials = new[] { m0, m0 }; return; }
        using var r = new System.IO.BinaryReader(System.IO.File.OpenRead(mesh)); int nv = r.ReadInt32(), nt = r.ReadInt32(); if (nv < 3 || nt < 1 || nv > 5000000 || nt > 5000000 || r.BaseStream.Length != 8 + nv * 20L + nt * 12L) throw new Exception("The 3D model next to this site file is damaged."); var raw = s["raw"]; float cell = (float)raw["cell"] * k, ox = (24 - (int)raw["w"] * cell) / 2, oy = (16 - (int)raw["h"] * cell) / 2; var V = new Vector3[nv]; var U = new Vector2[nv]; var T = new int[nt * 3];
        for (int i = 0; i < nv; i++) { V[i] = At(ox + r.ReadSingle() * k, oy + r.ReadSingle() * k, r.ReadSingle() * k); U[i] = new Vector2(r.ReadSingle(), r.ReadSingle()); } for (int i = 0; i < T.Length; i++) { T[i] = r.ReadInt32(); if (T[i] < 0 || T[i] >= nv) throw new Exception("The 3D model next to this site file is damaged."); }
        float up = 0; for (int i = 0; i < T.Length; i += 3) up += Vector3.Cross(V[T[i + 1]] - V[T[i]], V[T[i + 2]] - V[T[i]]).y; if (up < 0) for (int i = 0; i < T.Length; i += 3) (T[i + 1], T[i + 2]) = (T[i + 2], T[i + 1]); var m = new Mesh { indexFormat = IndexFormat.UInt32, vertices = V, uv = U, triangles = T }; m.RecalculateNormals(); m.RecalculateTangents(); var x = new Texture2D(2, 2, TextureFormat.RGBA32, true) { anisoLevel = 8, filterMode = FilterMode.Trilinear }; x.LoadImage(System.IO.File.ReadAllBytes(pic)); var m2 = new Material(Mat("Scan")); m2.SetTexture("_BaseColorMap", x); Show("Scan", root.transform, m, m2); g.enabled = false; foreach (var q in root.GetComponentsInChildren<MeshRenderer>()) if (q.name == "Edge") q.enabled = false; Debug.Log($"SCAN {nv} points, {nt} triangles, texture {x.width}");
    }
    static GameObject Show(string name, Transform p, Mesh m, params Material[] mat) { var g = new GameObject(name); g.transform.parent = p; g.AddComponent<MeshFilter>().sharedMesh = m; g.AddComponent<MeshRenderer>().sharedMaterials = mat; return g; }
    void Ground() {
        const float d = .05f; int w = Mathf.RoundToInt(24 / d) + 1, l = Mathf.RoundToInt(16 / d) + 1; var v = new Vector3[w * l]; var c = new Color[w * l]; var t = new List<int>(w * l * 6); var steep = new List<int>(); void tri(int a, int b, int e) { var nn = Vector3.Cross(v[b] - v[a], v[e] - v[a]); (nn.normalized.y < .5f ? steep : t).AddRange(new[] { a, b, e }); }
        for (int y = 0; y < l; y++) for (int x = 0; x < w; x++) { float X = x * d, Y = y * d, f = Floor(X, Y), k = litter[Cell(X, Y)], n = Fbm(X * .7f, Y * .7f); int i = y * w + x; v[i] = At(X, Y, f + Fbm(X * 6, Y * 6) * .012f + Fbm(X * 1.3f, Y * 1.3f) * .012f);
            c[i] = new Color(Mathf.Clamp01(k * 2.2f + n * .7f), Mathf.Clamp01(.45f + n * .9f - k), f > .25f && f < 1.45f ? Mathf.Clamp01(.35f + n) : Mathf.Clamp01(n - .35f), 1); }
        for (int y = 0; y < l - 1; y++) for (int x = 0; x < w - 1; x++) { int i = y * w + x; if (off[Cell((x + .5f) * d, (y + .5f) * d)] != 0) continue; tri(i, i + 1, i + w); tri(i + 1, i + w + 1, i + w); }
        Skirt(w, l, v); var m = new Mesh { indexFormat = IndexFormat.UInt32, vertices = v, colors = c, subMeshCount = 2 }; m.SetTriangles(steep, 1); m.SetUVs(0, v.Select(p => new Vector2(p.x, p.z)).ToArray()); m.SetTriangles(t, 0); m.RecalculateNormals(); m.RecalculateTangents(); m.RecalculateBounds(); var g = Show("Ground", root.transform, m, Mat("Ground"), Mat("Brick")); g.AddComponent<MeshCollider>().sharedMesh = m; ground = g.GetComponent<MeshFilter>();
    }
    void Skirt(int w, int l, Vector3[] g) { var v = new List<Vector3>(); var t = new List<int>(); void side(Func<int, int> at, int n) { for (int k = 0; k < n; k++) { int i = v.Count; v.Add(g[at(k)]); v.Add(g[at(k)] - Vector3.up * (g[at(k)].y + .6f)); if (k > 0) t.AddRange(new[] { i - 2, i, i - 1, i, i + 1, i - 1 }); } } side(k => w - 1 - k, w); side(k => (l - 1) * w + k, w); side(k => k * w, l); side(k => (l - 1 - k) * w + w - 1, l); var m = new Mesh { indexFormat = IndexFormat.UInt32 }; m.SetVertices(v); m.SetTriangles(t, 0); m.RecalculateNormals(); m.RecalculateTangents(); Show("Edge", root.transform, m, Mat("Brick")); }
    void Put(Piece p, Vector3 at, Quaternion q, Vector3 s, bool shadow = true) => batch.Add(p, Matrix4x4.TRS(at, q, s), shadow);
    void Blocks() {
        foreach (var p in data["parts"]) { // every tested block, at its tested place, size and turn
            float x = (float)p["x"], y = (float)p["y"], w = (float)p["w"], d = (float)p["d"], ht = (float)p["h"], z = (float)p["z"]; var q = Quaternion.Euler(Rf(-2.5f, 2.5f), (float)p["rot"] * Mathf.Rad2Deg, Rf(-2.5f, 2.5f));
            if (ht > 1.2f) { Prop("covered_car", At(x, y, Floor(x, y)), q * Quaternion.Euler(0, 90, 0), Mathf.Max(w, d)); continue; }
            var k = Pick("Slab"); Put(k, At(x, y, z), q, new Vector3(w * 1.12f / k.size.x, ht / k.size.y, d * 1.12f / k.size.z));
        }
        foreach (var p in data["slabs"]) { var k = Pick("Floor"); Put(k, At((float)p["x"], (float)p["y"], (float)p["z"]), Quaternion.identity, new Vector3((float)p["w"] / k.size.x, (float)p["t"] / k.size.y, (float)p["d"] / k.size.z)); }
        for (int k = 0; k < 9000; k++) { // the inside of a pile: tilted pieces whose tops stay level with the tested surface
            float x = Rf(.2f, 23.8f), y = Rf(.2f, 15.8f), f = Floor(x, y); if (off[Cell(x, y)] != 0 || f < .14f || (string)data["id"] == "slab" && f > .1f || (string)data["id"] == "street" && f > 1) continue; bool cap = f > 1.42f; if (cap && R.NextDouble() < .55) continue;
            var pc = Pick(R.NextDouble() < .55 ? "Slab" : "Block"); float s = Rf(.25f, cap ? .7f : 1f); var q = Quaternion.Euler(Rf(-24, 24), Rf(0, 360), Rf(-24, 24)); var M = Matrix4x4.TRS(Vector3.zero, q, Vector3.one * s); float top = -9; var b = pc.mesh.bounds; for (int i = 0; i < 8; i++) top = Mathf.Max(top, M.MultiplyPoint3x4(b.center + Vector3.Scale(b.extents, new Vector3((i & 1) * 2 - 1, (i >> 1 & 1) * 2 - 1, (i >> 2) * 2 - 1))).y);
            Put(pc, At(x, y, f + Rf(-.03f, cap ? .22f : .075f) - top * .86f), q, Vector3.one * s);
        }
    }
    void Loose() {
        for (int k = 0; k < 85000; k++) { float x = Rf(.05f, 23.95f), y = Rf(.05f, 15.95f), l = litter[Cell(x, y)]; int i = Cell(x, y); if (off[i] != 0 || add[i] > 1.2f) continue; if (R.NextDouble() > l * .95f + Mathf.Max(0, Fbm(x * .9f, y * .9f) - .1f) * .35f + .02f) continue;
            float f = Mathf.Max(Floor(x, y), add[i] > 0 ? h[i] : -9), z = (float)R.NextDouble(); var q = Quaternion.Euler(Rf(0, 360), Rf(0, 360), Rf(0, 360));
            float w = (float)R.NextDouble(); if (z < .86f) Put(Pick("Grit"), At(x, y, f), q, Vector3.Scale(Vector3.one * (.12f + .95f * w * w * w), new Vector3(1, Rf(.45f, 1), Rf(.6f, 1))), false); else if (z < .955f) Put(Pick("Lump"), At(x, y, f - .02f), q, Vector3.one * Rf(.15f, .42f)); else if (z < .994f && l > .1f) Put(Pick(R.NextDouble() < .3 ? "Brick" : "BrickHalf"), At(x, y, f + .012f), Quaternion.Euler(Rf(-14, 14), Rf(0, 360), Rf(-14, 14)), Vector3.one * Rf(.75f, 1)); else if (l > .3f) Put(Pick("Bars"), At(x, y, f - .05f), Quaternion.Euler(Rf(35, 80), Rf(0, 360), 0), Vector3.one * Rf(.3f, .7f)); }
    }
    public float Rise(float X, float Y) { float dx = Mathf.Max(0, Mathf.Max(-X, X - 24)), dy = Mathf.Max(0, Mathf.Max(-Y, Y - 16)), d = Mathf.Sqrt(dx * dx + dy * dy); return Mathf.Clamp01((d - 1.5f) / 9) * (.35f + 1.5f * Mathf.Max(0, Fbm(X * .13f, Y * .13f) + .2f)) * Mathf.Lerp(1, .35f, Mathf.Clamp01((d - 14) / 14)) + Mathf.Clamp01(d / 2) * Fbm(X * .5f, Y * .5f) * .16f; }
    void Outside() { // ruins all around; robots never go here
        const float d = .5f; int w = 241, l = 221; var v = new Vector3[w * l]; var c = new Color[w * l]; var t = new List<int>(); float edge(float X, float Y) => Floor(Mathf.Clamp(X, .02f, 23.98f), Mathf.Clamp(Y, .02f, 15.98f));
        for (int y = 0; y < l; y++) for (int x = 0; x < w; x++) { float X = x * d - 48, Y = y * d - 47; float dd = Mathf.Max(Mathf.Max(-X, X - 24), Mathf.Max(-Y, Y - 16)), n = Fbm(X * .4f, Y * .4f); bool scan = (bool)data["scan"]; v[y * w + x] = At(X, Y, Mathf.Lerp(scan ? -.02f : Mathf.Min(edge(X, Y), .15f), 0, Mathf.Clamp01(dd / 2)) + Rise(X, Y)); c[y * w + x] = new Color(Mathf.Clamp01(.8f + n), Mathf.Clamp01(.15f - n), Mathf.Clamp01(n * .8f - .1f), 1); }
        for (int y = 0; y < l - 1; y++) for (int x = 0; x < w - 1; x++) { float X = (x + .5f) * d - 48, Y = (y + .5f) * d - 47; if (X > 0 && X < 24 && Y > 0 && Y < 16) continue; int i = y * w + x; t.Add(i); t.Add(i + 1); t.Add(i + w); t.Add(i + 1); t.Add(i + w + 1); t.Add(i + w); }
        var m = new Mesh { indexFormat = IndexFormat.UInt32, vertices = v, colors = c }; m.SetUVs(0, v.Select(p => new Vector2(p.x, p.z)).ToArray()); m.SetTriangles(t, 0); m.RecalculateNormals(); m.RecalculateTangents(); Show("Outside", root.transform, m, Mat("Ground"));
        for (int k = 0; k < 9000; k++) { float X = Rf(-34, 58), Y = Rf(-32, 48), dd = Mathf.Max(Mathf.Max(-X, X - 24), Mathf.Max(-Y, Y - 16)); if (dd < .5f || (string)data["id"] == "street" && (X > -3 && X < 27)) continue; float r = Rise(X, Y); if (R.NextDouble() > .3f + r * .6f) continue; var pc = Pick(R.NextDouble() < .06 ? "Floor" : R.NextDouble() < .6 ? "Slab" : "Block"); float s = pc.name[0] == 'F' ? Rf(.4f, .9f) : Rf(.4f, 1.9f); float tilt = 32; Put(pc, At(X, Y, r - .12f * s), Quaternion.Euler(Rf(-tilt, tilt), Rf(0, 360), Rf(-tilt, tilt)), Vector3.one * s, dd < 14); }
        for (int k = 0; k < 26000; k++) { float X = Rf(-7, 31), Y = Rf(-7, 23), dd = Mathf.Max(Mathf.Max(-X, X - 24), Mathf.Max(-Y, Y - 16)); if (dd < .05f) continue; float r = Rise(X, Y); double z = R.NextDouble(); var q = Quaternion.Euler(Rf(0, 360), Rf(0, 360), Rf(0, 360)); if (z < .7) Put(Pick("Grit"), At(X, Y, r), q, Vector3.one * Rf(.5f, 1.6f), false); else if (z < .85) Put(Pick(R.NextDouble() < .25 ? "Lump" : "Block"), At(X, Y, r), q, Vector3.one * Rf(.3f, 1.4f)); else Put(Pick(z < .89 ? "Brick" : "BrickHalf"), At(X, Y, r + .02f), q, Vector3.one); }
        string[] ps = { "old_tyre", "old_bed_frame", "metal_office_desk", "steel_frame_shelves_01", "painted_wooden_chair_01", "cement_bag", "rusted_wheel_rim_01", "concrete_road_barrier" }; float[] sz = { .65f, 2, 1.5f, 1.8f, .9f, .6f, .45f, 2 };
        for (int k = 0; k < 26; k++) { bool side = R.NextDouble() < .5; float X = side ? Rf(-1, 25) : R.NextDouble() < .5 ? Rf(-4, -.8f) : Rf(24.8f, 28), Y = side ? (R.NextDouble() < .5 ? Rf(-4, -.8f) : Rf(16.8f, 20)) : Rf(-2, 18); if ((string)data["id"] == "street" && side) continue; int j = k % ps.Length; Prop(ps[j], At(X, Y, Rise(X, Y) - .05f), Quaternion.Euler(Rf(-14, 14), Rf(0, 360), Rf(-20, 20)), sz[j]); }
        if ((string)data["id"] != "street") { Facade(-3, -9f, 14, 1, 11); Facade(13, -11f, 13, 1, 12); Facade(2, 26f, 16, -1, 13); FacadeSide(-12f, 0, 13, 1, 14); FacadeSide(36f, 2, 12, -1, 15); } else { FacadeSide(-14f, -2, 20, 1, 16); FacadeSide(38f, -2, 20, -1, 17); }
        Frame(-24, 24, 4, 2, 4, 21); Frame(8, 38, 5, 2, 5, 22); Frame(38, 22, 3, 3, 3, 23); Frame(36, -26, 4, 2, 4, 24); Frame(-32, -22, 4, 3, 5, 25); Frame(4, -32, 4, 2, 3, 26);
    }
    readonly Dictionary<string, GameObject> props = new();
    public GameObject Prop(string n, Vector3 at, Quaternion q, float longest) {
        if (!props.TryGetValue(n, out var src)) props[n] = src = Resources.Load<GameObject>($"Models/{n}/{n}"); var hold = new GameObject(n); hold.transform.parent = root.transform; var g = Instantiate(src, hold.transform); g.transform.localPosition = Vector3.zero; var rs = g.GetComponentsInChildren<MeshRenderer>(); var b = rs[0].bounds; foreach (var r in rs) b.Encapsulate(r.bounds); foreach (var r in rs) { r.sharedMaterials = r.sharedMaterials.Select(m => Mat("P_" + n) ?? m).ToArray(); }
        float k = longest / Mathf.Max(b.size.x, b.size.y, b.size.z); g.transform.localScale *= k; g.transform.localPosition = new Vector3(-b.center.x * k, -b.min.y * k, -b.center.z * k); hold.transform.SetPositionAndRotation(at, q); return hold;
    }
    // A ruined brick wall, laid brick by brick, with a broken top, window holes and plaster that has partly fallen off.
    void Facade(float x0, float y, float len, int face, int seed) => Wall(p => At(x0 + p.x, y - face * p.z, p.y), Quaternion.Euler(0, face > 0 ? 180 : 0, 0), len, seed, (x) => (string)data["id"] == "street" ? 0 : Rise(x0 + x, y) - .5f);
    void FacadeSide(float x, float y0, float len, int face, int seed) => Wall(p => At(x + face * p.z, y0 + p.x, p.y), Quaternion.Euler(0, 90 * face, 0), len, seed, (u) => Rise(x, y0 + u) - .5f);
    void Wall(Func<Vector3, Vector3> at, Quaternion turn, float len, int seed, Func<float, float> foot) {
        const float bw = .225f, bh = .075f; var st = new System.Random(seed); float s = seed * 13.7f; float crest(float x) => 4.6f + Fbm(x * .22f + s, s) * 4.4f + N(x * 1.7f, s) * .35f; bool hole(float x, float z) { float u = (x + s) % 3.1f, f = z % 3.05f; bool win = u > 1 && u < 2.15f && f > .95f && f < 2.35f; return win || N(x * .55f + s, z * .6f) + N(x * 3, z * 3) * .16f > .74f; } bool solid(float x, float z) => x > 0 && x < len && z < crest(x) && !hole(x, z);
        int cols = (int)(len / bw * 2), rows = (int)(9.5f / bh); float hw = bw / 2; const float th = .25f; var V = new List<Vector3>(); var T = new[] { new List<int>(), new List<int>(), new List<int>() }; // front plaster, back brick, broken edges
        bool on(int c, int r) { int b = r % 2 == 0 ? c / 2 * 2 : (c + 1) / 2 * 2 - 1; return c >= 0 && c < cols && r >= 0 && solid((b + 1) * hw, (r + .5f) * bh); } // whole bricks fall out, never half of one
        void quad(int k, Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3) { int i = V.Count; V.Add(at(p0)); V.Add(at(p1)); V.Add(at(p2)); V.Add(at(p3)); T[k].AddRange(new[] { i, i + 1, i + 2, i, i + 2, i + 3 }); }
        bool flip = Vector3.Dot(Vector3.Cross(at(new(1, 0, 0)) - at(new(0, 0, 0)), at(new(0, 1, 0)) - at(new(0, 0, 0))), at(new(0, 0, 1)) - at(new(0, 0, 0))) < 0;
        for (int r = 0; r < rows; r++) for (int c = 0; c < cols; c++) { if (!on(c, r)) continue; float x = c * hw, z = r * bh, X = x + hw, Z = z + bh; if (Z < foot(x) - .2f) continue;
            quad(0, new(x, z, 0), new(X, z, 0), new(X, Z, 0), new(x, Z, 0)); quad(1, new(X, z, -th), new(x, z, -th), new(x, Z, -th), new(X, Z, -th));
            bool up = !on(c, r + 1), dn = !on(c, r - 1), ri = !on(c + 1, r), le = !on(c - 1, r); if (up) quad(2, new(x, Z, 0), new(X, Z, 0), new(X, Z, -th), new(x, Z, -th)); if (dn) quad(2, new(x, z, -th), new(X, z, -th), new(X, z, 0), new(x, z, 0)); if (ri) quad(2, new(X, z, 0), new(X, z, -th), new(X, Z, -th), new(X, Z, 0)); if (le) quad(2, new(x, z, -th), new(x, z, 0), new(x, Z, 0), new(x, Z, -th));
            if ((up || ri || le) && z > 0) for (int q = 0; q < 2; q++) if (st.NextDouble() < .62) brickwork.Add(kit[st.NextDouble() < .55 ? "BrickHalf" : "Brick"][st.Next(4)], Matrix4x4.TRS(at(new Vector3(x + hw / 2 + ((float)st.NextDouble() - .5f) * .05f, z + ((float)st.NextDouble() * .5f + (up ? .25f : 0)) * bh, -.06f - q * .13f)), turn * Quaternion.Euler(((float)st.NextDouble() - .5f) * 9, ((float)st.NextDouble() - .5f) * 26, ((float)st.NextDouble() - .5f) * 9), Vector3.one * 1.01f)); }
        if (flip) foreach (var l in T) for (int i = 0; i < l.Count; i += 3) (l[i + 1], l[i + 2]) = (l[i + 2], l[i + 1]);
        var m = new Mesh { indexFormat = IndexFormat.UInt32, subMeshCount = 3 }; m.SetVertices(V); for (int k = 0; k < 3; k++) m.SetTriangles(T[k], k); m.RecalculateNormals(); m.RecalculateTangents(); Show("Wall", root.transform, m, Mat("Plaster"), Mat("Brick"), Mat("Brick"));
    }
    // A concrete frame building: walls gone, one side collapsed, floors sagging from the edge that still holds them.
    void Frame(float x0, float y0, int nx, int ny, int floors, int seed) { var st = new System.Random(seed); float g(float a, float b) => a + (float)st.NextDouble() * (b - a); const float S = 4.6f, H = 3.1f; var V = new List<Vector3>(); var T = new List<int>(); var top = new int[nx, ny];
        void slabbox(Matrix4x4 m, Vector3 s) { for (int a = 0; a < 6; a++) { var n = Vector3.zero; n[a / 2] = a % 2 * 2 - 1; var u = new Vector3(n.y, n.z, n.x); var w = Vector3.Cross(n, u); int k = V.Count; foreach (var (p, q) in new[] { (-1, -1), (1, -1), (1, 1), (-1, 1) }) V.Add(m.MultiplyPoint3x4(Vector3.Scale((n + u * p + w * q) * .5f, s))); T.AddRange(new[] { k, k + 1, k + 2, k, k + 2, k + 3 }); } }
        for (int i = 0; i < nx; i++) for (int j = 0; j < ny; j++) top[i, j] = Mathf.Clamp(Mathf.RoundToInt(floors * (1.15f - 1.0f * i / nx) + g(-.8f, .8f)), 1, floors); int at(int i, int j) => i < 0 || j < 0 || i >= nx || j >= ny ? 0 : top[i, j]; Vector3 P(float i, float j, float h) => At(x0 + i * S, y0 + j * S, h);
        for (int i = 0; i <= nx; i++) for (int j = 0; j <= ny; j++) { int n = Mathf.Max(at(i, j), at(i - 1, j), Mathf.Max(at(i, j - 1), at(i - 1, j - 1))); float extra = g(0, 1) < .3f ? g(.4f, 1.8f) : 0; slabbox(Matrix4x4.Translate(P(i, j, (n * H + extra) / 2 - .5f)), new Vector3(.45f, n * H + extra + 1, .45f)); if (extra > 0) batch.Add(Pick("Bars"), Matrix4x4.TRS(P(i, j, n * H + extra - .1f), Quaternion.Euler(0, g(0, 360), 0), Vector3.one * 1.3f)); }
        for (int i = 0; i < nx; i++) for (int j = 0; j < ny; j++) { for (int f = 1; f <= top[i, j]; f++) { bool sag = f == top[i, j] && at(i + 1, j) < f; var q = sag ? Matrix4x4.TRS(P(i, j + .5f, f * H), Quaternion.Euler(0, 0, -g(14, 34)), Vector3.one) * Matrix4x4.Translate(new Vector3(S / 2, 0, 0)) : Matrix4x4.Translate(P(i + .5f, j + .5f, f * H)); slabbox(q, new Vector3(S, .24f, S)); if (!sag) { slabbox(Matrix4x4.Translate(P(i + .5f, j, f * H - .3f)), new Vector3(S, .4f, .3f)); slabbox(Matrix4x4.Translate(P(i, j + .5f, f * H - .3f)), new Vector3(.3f, .4f, S)); } if (sag) for (int b = 0; b < 3; b++) batch.Add(Pick("Bars"), Matrix4x4.TRS(q.MultiplyPoint3x4(new Vector3(S / 2, 0, g(-1.8f, 1.8f))), Quaternion.Euler(0, 0, -90 + g(-20, 20)), Vector3.one * 1.2f)); } }
        var m2 = new Mesh { indexFormat = IndexFormat.UInt32 }; m2.SetVertices(V); m2.SetTriangles(T, 0); m2.RecalculateNormals(); if (Vector3.Dot(m2.normals[0], new Vector3(-1, 0, 0)) < 0) { T.Reverse(); m2.SetTriangles(T, 0); m2.RecalculateNormals(); } m2.RecalculateTangents(); Show("Frame", root.transform, m2, Mat("Cast"));
        for (int j = 0; j < 2; j++) if (g(0, 1) < .8f) { float y = y0 + (j == 0 ? 0 : ny * S); Wall(p => At(x0 + p.x, y - (j == 0 ? 1 : -1) * p.z, p.y), Quaternion.Euler(0, j == 0 ? 180 : 0, 0), nx * S * g(.4f, .7f), seed * 3 + j, x => -.3f); }
    }
    void LateUpdate() { if (!root) return; batch.Draw(Camera.main ?? view); brickwork.Draw(Camera.main ?? view); }
}
