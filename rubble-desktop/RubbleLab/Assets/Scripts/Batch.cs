// Draws tens of thousands of pieces quickly. In 6 m squares: detailed copies near the camera; far pieces and all shadows are one merged simple mesh per square.
using System.Collections.Generic; using System.Linq; using UnityEngine; using UnityEngine.Rendering;
public class Piece { public Mesh mesh; public Material[] mats; public int tris; public Vector3 size; public string name; public Piece low; }
public class Batch {
    class Set { public Piece p; public List<Matrix4x4> all = new(); public Matrix4x4[] a; }
    class Group { public float turn; public bool shadow; public Dictionary<Piece, Set> sets = new(); public Mesh far; public Material[] mats; public int tris; } // pieces that turn simple at the same distance
    class Cell { public Bounds b; public Dictionary<(float, bool), Group> groups = new(); }
    readonly Dictionary<(int, int), Cell> cells = new(); readonly Plane[] planes = new Plane[6]; public int Count, Tris; public static float Detail = 1; public static int Drawn; public static bool Hide;
    static float Turn(Piece p) => p.size.magnitude > 1.2f ? .55f : p.size.magnitude > .5f ? .8f : 1.8f; // small pieces turn simple sooner
    public void Add(Piece p, Matrix4x4 m, bool shadow = true) {
        var at = (Vector3)m.GetColumn(3); var k = (Mathf.FloorToInt(at.x / 6), Mathf.FloorToInt(at.z / 6)); if (!cells.TryGetValue(k, out var c)) cells[k] = c = new Cell { b = new Bounds(at, Vector3.one) };
        c.b.Encapsulate(new Bounds(at, Vector3.one * (p.size.magnitude * Mathf.Max(m.GetColumn(0).magnitude, m.GetColumn(1).magnitude, m.GetColumn(2).magnitude) * 2)));
        var g = (Turn(p), shadow); if (!c.groups.TryGetValue(g, out var q)) c.groups[g] = q = new Group { turn = g.Item1, shadow = shadow }; if (!q.sets.TryGetValue(p, out var s)) q.sets[p] = s = new Set { p = p }; s.all.Add(m); s.a = null; Count++; Tris += p.tris;
    }
    public IEnumerable<(Piece p, Matrix4x4 m, bool shadow)> All => cells.Values.SelectMany(c => c.groups.Values).SelectMany(g => g.sets.Values.SelectMany(s => s.all.Select(m => (s.p, m, g.shadow))));
    public void Clear() { foreach (var g in cells.Values.SelectMany(c => c.groups.Values)) if (g.far) Object.Destroy(g.far); cells.Clear(); Count = Tris = 0; }
    static void Merge(Group g) {
        var by = new Dictionary<Material, List<CombineInstance>>(); foreach (var s in g.sets.Values) { var p = s.p.low ?? s.p; for (int k = 0; k < p.mats.Length; k++) { if (!by.TryGetValue(p.mats[k], out var l)) by[p.mats[k]] = l = new(); foreach (var m in s.all) l.Add(new CombineInstance { mesh = p.mesh, subMeshIndex = k, transform = m }); } g.tris += p.tris * s.all.Count; }
        g.mats = by.Keys.ToArray(); var parts = by.Values.Select(l => { var m = new Mesh { indexFormat = IndexFormat.UInt32 }; m.CombineMeshes(l.ToArray(), true, true); return m; }).ToArray(); g.far = new Mesh { indexFormat = IndexFormat.UInt32 }; g.far.CombineMeshes(parts.Select(m => new CombineInstance { mesh = m, transform = Matrix4x4.identity }).ToArray(), false, true); foreach (var m in parts) Object.Destroy(m); g.far.UploadMeshData(true);
    }
    public void Draw(Camera cam) {
        if (Hide) return; GeometryUtility.CalculateFrustumPlanes(cam, planes); var eye = cam.transform.position;
        foreach (var c in cells.Values) {
            float d = Mathf.Sqrt(c.b.SqrDistance(eye)); bool seen = GeometryUtility.TestPlanesAABB(planes, c.b); if (!seen && d > 45) continue;
            foreach (var g in c.groups.Values) {
                if (!g.shadow && (!seen || d > 22)) continue; if (!g.far) Merge(g); bool near = seen && d * g.turn < 9 * Detail;
                if (g.shadow || !near) { var mode = !seen || near ? ShadowCastingMode.ShadowsOnly : g.shadow ? ShadowCastingMode.On : ShadowCastingMode.Off; for (int k = 0; k < g.mats.Length; k++) Graphics.RenderMesh(new RenderParams(g.mats[k]) { worldBounds = c.b, shadowCastingMode = mode, receiveShadows = true, renderingLayerMask = uint.MaxValue }, g.far, k, Matrix4x4.identity); Drawn += g.tris; }
                if (!near) continue; foreach (var s in g.sets.Values) { s.a ??= s.all.ToArray(); Drawn += s.p.tris * s.a.Length; for (int k = 0; k < s.p.mats.Length; k++) { var rp = new RenderParams(s.p.mats[k]) { worldBounds = c.b, shadowCastingMode = ShadowCastingMode.Off, receiveShadows = true, renderingLayerMask = uint.MaxValue }; for (int i = 0; i < s.a.Length; i += 500) Graphics.RenderMeshInstanced(rp, s.p.mesh, k, s.a, Mathf.Min(500, s.a.Length - i), i); } }
            }
        }
    }
}
