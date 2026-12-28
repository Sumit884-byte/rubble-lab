// Runs the tested JavaScript engine with the copy of JavaScriptCore that is part of macOS.
using System; using System.IO; using System.Runtime.InteropServices; using System.Text; using Newtonsoft.Json.Linq; using UnityEngine;
public class JS {
    const string L = "/System/Library/Frameworks/JavaScriptCore.framework/JavaScriptCore";
    [DllImport(L)] static extern IntPtr JSGlobalContextCreate(IntPtr c);
    [DllImport(L)] static extern IntPtr JSStringCreateWithUTF8CString(byte[] s);
    [DllImport(L)] static extern void JSStringRelease(IntPtr s);
    [DllImport(L)] static extern IntPtr JSEvaluateScript(IntPtr c, IntPtr s, IntPtr self, IntPtr url, int line, ref IntPtr ex);
    [DllImport(L)] static extern IntPtr JSValueToStringCopy(IntPtr c, IntPtr v, IntPtr ex);
    [DllImport(L)] static extern UIntPtr JSStringGetMaximumUTF8CStringSize(IntPtr s);
    [DllImport(L)] static extern UIntPtr JSStringGetUTF8CString(IntPtr s, byte[] b, UIntPtr n);
    readonly IntPtr ctx; readonly object gate = new object();
    public JS(params string[] files) {
        ctx = JSGlobalContextCreate(IntPtr.Zero);
        Eval("var atob=function(s){var k='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',o='',b=0,n=0;s=s.replace(/[^A-Za-z0-9+\\/]/g,'');for(var i=0;i<s.length;i++){b=(b<<6)|k.indexOf(s[i]);n+=6;if(n>=8){n-=8;o+=String.fromCharCode((b>>n)&255)}}return o};");
        foreach (var f in files) Eval(File.ReadAllText(Path.Combine(Application.streamingAssetsPath, "js", f)));
    }
    static string Text(IntPtr s) { var n = JSStringGetMaximumUTF8CStringSize(s); var b = new byte[(int)n]; int k = (int)JSStringGetUTF8CString(s, b, n); JSStringRelease(s); return Encoding.UTF8.GetString(b, 0, Math.Max(0, k - 1)); }
    public string Eval(string code) {
        lock (gate) { var s = JSStringCreateWithUTF8CString(Encoding.UTF8.GetBytes(code + "\0")); IntPtr ex = IntPtr.Zero; var v = JSEvaluateScript(ctx, s, IntPtr.Zero, IntPtr.Zero, 1, ref ex); JSStringRelease(s);
            if (ex != IntPtr.Zero) throw new Exception("Engine: " + Text(JSValueToStringCopy(ctx, ex, IntPtr.Zero))); return Text(JSValueToStringCopy(ctx, v, IntPtr.Zero)); }
    }
    public JToken Call(string name, object arg = null) {
        var r = JObject.Parse(Eval("Api.call(" + JToken.FromObject(name).ToString(Newtonsoft.Json.Formatting.None) + "," + JToken.FromObject(Newtonsoft.Json.JsonConvert.SerializeObject(arg ?? new { })).ToString(Newtonsoft.Json.Formatting.None) + ")"));
        if (r["error"] != null) throw new Exception((string)r["error"]); return r["ok"];
    }
}
