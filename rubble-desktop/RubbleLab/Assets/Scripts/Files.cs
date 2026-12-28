// The normal Mac "Open" and "Save" windows.
using System; using System.Runtime.InteropServices; using System.Text;
public static class Files {
    const string O = "/usr/lib/libobjc.A.dylib"; [DllImport(O)] static extern IntPtr objc_getClass(string n); [DllImport(O)] static extern IntPtr sel_registerName(string n);
    [DllImport(O, EntryPoint = "objc_msgSend")] static extern IntPtr Msg(IntPtr o, IntPtr s); [DllImport(O, EntryPoint = "objc_msgSend")] static extern IntPtr Msg(IntPtr o, IntPtr s, IntPtr a); [DllImport(O, EntryPoint = "objc_msgSend")] static extern IntPtr Msg(IntPtr o, IntPtr s, [MarshalAs(UnmanagedType.I1)] bool a); [DllImport(O, EntryPoint = "objc_msgSend")] static extern IntPtr Str(IntPtr o, IntPtr s, byte[] a);
    static IntPtr S(string n) => sel_registerName(n); static IntPtr N(string t) => Str(objc_getClass("NSString"), S("stringWithUTF8String:"), Encoding.UTF8.GetBytes(t + "\0")); static string T(IntPtr s) => s == IntPtr.Zero ? null : Marshal.PtrToStringUTF8(Msg(s, S("UTF8String")));
    static IntPtr Types(string[] ext) { var a = Msg(objc_getClass("NSMutableArray"), S("array")); foreach (var e in ext) Msg(a, S("addObject:"), N(e)); return a; }
    public static string Open(string say, params string[] ext) { var p = Msg(objc_getClass("NSOpenPanel"), S("openPanel")); Msg(p, S("setMessage:"), N(say)); Msg(p, S("setAllowedFileTypes:"), Types(ext)); Msg(p, S("setAllowsMultipleSelection:"), false); return (long)Msg(p, S("runModal")) == 1 ? T(Msg(Msg(p, S("URL")), S("path"))) : null; }
    public static string Save(string say, string name, params string[] ext) { var p = Msg(objc_getClass("NSSavePanel"), S("savePanel")); Msg(p, S("setMessage:"), N(say)); Msg(p, S("setNameFieldStringValue:"), N(name)); Msg(p, S("setAllowedFileTypes:"), Types(ext)); return (long)Msg(p, S("runModal")) == 1 ? T(Msg(Msg(p, S("URL")), S("path"))) : null; }
}
