// Writes the robots, rubble pieces and finished sites to small files for the browser version: "Rubble Lab" --export <folder>
using System; using System.Collections.Generic; using System.IO; using System.Linq; using Newtonsoft.Json; using Newtonsoft.Json.Linq; using UnityEngine;
public partial class App {
    class Pack { // one .json with sizes and one .bin with the numbers: positions as 16 bits inside the mesh's box, normals as 8 bits
        public readonly JObject head = new(); readonly MemoryStream s = new(); readonly BinaryWriter w; public Pack() { w = new BinaryWriter(s); }
        void Pad() { while (s.Length % 4 != 0) w.Write((byte)0); }
        public JObject Mesh(Mesh m, IEnumerable<string> mats, bool uv, bool col) {
            var v = m.vertices; var n = m.normals; var b = m.bounds; var z = Vector3.Max(b.size, Vector3.one * 1e-5f); var o = new JObject { ["n"] = v.Length, ["min"] = V(b.min), ["size"] = V(z), ["pos"] = At() };
            foreach (var p in v) for (int k = 0; k < 3; k++) w.Write((ushort)Mathf.RoundToInt(Mathf.Clamp01((p[k] - b.min[k]) / z[k]) * 65535)); Pad(); o["nor"] = At(); foreach (var p in n) { for (int k = 0; k < 3; k++) w.Write((sbyte)Mathf.RoundToInt(p[k] * 127)); w.Write((sbyte)0); }
            if (uv) { o["uv"] = At(); foreach (var p in m.uv) { w.Write(p.x); w.Write(p.y); } } if (col) { o["col"] = At(); foreach (var p in m.colors) { w.Write((byte)(p.r * 255)); w.Write((byte)(p.g * 255)); w.Write((byte)(p.b * 255)); w.Write((byte)255); } }
            var names = mats.ToArray(); var subs = new JArray(); for (int k = 0; k < m.subMeshCount; k++) { var t = m.GetIndices(k); if (t.Length == 0) continue; subs.Add(new JObject { ["mat"] = names[Mathf.Min(k, names.Length - 1)], ["at"] = At(), ["count"] = t.Length }); foreach (var i in t) if (v.Length > 65535) w.Write(i); else w.Write((ushort)i); Pad(); } o["subs"] = subs; return o;
        }
        public int At() => (int)s.Length; public void F(float f) => w.Write(f); public void S(float f) => w.Write((short)Mathf.RoundToInt(Mathf.Clamp(f, -1, 1) * 32767)); public void H(float f) => w.Write(Mathf.FloatToHalf(f));
        public static JArray V(Vector3 p) => new(p.x, p.y, p.z); public static JArray Q(Quaternion q) => new(q.x, q.y, q.z, q.w);
        public void Save(string path) { w.Flush(); File.WriteAllBytes(path + ".bin", s.ToArray()); File.WriteAllText(path + ".json", head.ToString(Formatting.None)); Debug.Log($"EXPORT {Path.GetFileName(path)} {s.Length / 1e6f:F1} MB"); }
    }
    static string Name(Material m) => m.name.Split(' ')[0];
    void Export(string into) {
        Directory.CreateDirectory(into); var kit = new Pack(); var ids = new Dictionary<Piece, int>(); var list = new JArray();
        foreach (var p in world.Pieces) { ids[p] = list.Count; var far = p.low ?? p; list.Add(new JObject { ["name"] = p.name, ["size"] = p.size.magnitude, ["near"] = kit.Mesh(p.mesh, p.mats.Select(Name), false, false), ["far"] = kit.Mesh(far.mesh, far.mats.Select(Name), false, false) }); Debug.Log($"PIECE {p.name} near {p.tris} far {far.tris}"); } kit.head["pieces"] = list; kit.Save(Path.Combine(into, "kit"));
        var bots = new Pack(); var all = new JObject(); foreach (Transform b in Resources.Load<GameObject>("Kit/Robots").transform) {
            var nodes = new JArray(); var idx = new Dictionary<Transform, int>(); int tris = 0; foreach (var t in b.GetComponentsInChildren<Transform>(true)) { int u = t.name.IndexOf("__"); idx[t] = nodes.Count; var j = new JObject { ["name"] = t == b ? "model" : u >= 0 ? t.name[(u + 2)..] : t.name, ["up"] = t == b ? -1 : idx[t.parent], ["p"] = Pack.V(t == b ? Vector3.zero : t.localPosition), ["q"] = Pack.Q(t.localRotation), ["s"] = Pack.V(t.localScale) }; var f = t.GetComponent<MeshFilter>(); if (f && f.sharedMesh) { j["mesh"] = bots.Mesh(f.sharedMesh, t.GetComponent<MeshRenderer>().sharedMaterials.Select(Name), false, false); tris += f.sharedMesh.triangles.Length / 3; } nodes.Add(j); }
            all[b.name] = nodes; Debug.Log($"BOT {b.name} {tris} triangles"); } bots.head["bots"] = all; bots.Save(Path.Combine(into, "robots"));
        foreach (var id in new[] { "building", "street", "slab" }) {
            var s = js.Call("site", new { id }); world.Build(s); var p = new Pack(); var meshes = new JArray(); var props = new JArray(); var done = new Dictionary<Mesh, int>(); var shapes = new JArray();
            foreach (var r in world.root.GetComponentsInChildren<MeshRenderer>()) { var m = r.GetComponent<MeshFilter>().sharedMesh; bool ground = r.name is "Ground" or "Outside", prop = r.sharedMaterials[0].name.StartsWith("P_"); if (!done.TryGetValue(m, out int k)) { done[m] = k = shapes.Count; shapes.Add(p.Mesh(m, r.sharedMaterials.Select(Name), prop, ground)); } var t = r.transform; props.Add(new JObject { ["name"] = r.name, ["mesh"] = k, ["p"] = Pack.V(t.position), ["q"] = Pack.Q(t.rotation), ["s"] = Pack.V(t.lossyScale) }); }
            p.head["shapes"] = shapes; p.head["parts"] = props; var sets = new JArray();
            foreach (var g in world.batch.All.Concat(world.brickwork.All).GroupBy(q => (q.p, q.shadow))) { var R = new System.Random(3); var l = g.OrderBy(_ => R.Next()).ToList(); sets.Add(new JObject { ["piece"] = ids[g.Key.p], ["shadow"] = g.Key.shadow, ["count"] = l.Count, ["at"] = p.At() }); foreach (var (_, m, _) in l) { var c = (Vector3)m.GetColumn(3); var q = m.rotation; var z = m.lossyScale; p.F(c.x); p.F(c.y); p.F(c.z); p.S(q.x); p.S(q.y); p.S(q.z); p.S(q.w); p.H(z.x); p.H(z.y); p.H(z.z); p.H(0); } }
            p.head["sets"] = sets; p.Save(Path.Combine(into, id));
        }
        Debug.Log("EXPORT done"); Application.Quit();
    }
}
