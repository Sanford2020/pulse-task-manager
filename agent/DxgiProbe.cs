using System.Runtime.InteropServices;

namespace PulseAgent;

public sealed class DxgiAdapterInfo
{
    public string Name { get; set; } = "";
    public uint VendorId { get; set; }
    public ulong DedicatedVideoMemory { get; set; }
    public string LuidKey { get; set; } = "";
    public bool IsSoftware { get; set; }
}

/// <summary>
/// Enumerates DXGI adapters to map PDH GPU Engine LUIDs to human-readable adapter names.
/// This is a read-only COM query in-process; no external process or shell is used.
/// </summary>
public static class DxgiProbe
{
    private static readonly Guid IidFactory1 = new("770aae78-f26f-4dba-a829-253c83d1b387");

    [DllImport("dxgi.dll")]
    private static extern int CreateDXGIFactory1(ref Guid riid, out IntPtr factory);

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int EnumAdapters1Delegate(IntPtr factory, uint index, out IntPtr adapter);

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int GetDesc1Delegate(IntPtr adapter, IntPtr desc);

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate uint ReleaseDelegate(IntPtr obj);

    private static T Vtable<T>(IntPtr obj, int slot) where T : Delegate
    {
        IntPtr vtable = Marshal.ReadIntPtr(obj);
        IntPtr fn = Marshal.ReadIntPtr(vtable, slot * IntPtr.Size);
        return Marshal.GetDelegateForFunctionPointer<T>(fn);
    }

    public static string LuidKey(uint low, int high) => $"luid_0x{unchecked((uint)high):X8}_0x{low:X8}";

    public static List<DxgiAdapterInfo> Enumerate()
    {
        var list = new List<DxgiAdapterInfo>();
        IntPtr factory = IntPtr.Zero;
        try
        {
            Guid iid = IidFactory1;
            int hr = CreateDXGIFactory1(ref iid, out factory);
            if (hr != 0 || factory == IntPtr.Zero) return list;
            var enumAdapters = Vtable<EnumAdapters1Delegate>(factory, 12);
            IntPtr descBuffer = Marshal.AllocHGlobal(512);
            try
            {
                for (uint i = 0; i < 16; i++)
                {
                    hr = enumAdapters(factory, i, out IntPtr adapter);
                    if (hr != 0 || adapter == IntPtr.Zero) break;
                    try
                    {
                        var getDesc = Vtable<GetDesc1Delegate>(adapter, 10);
                        if (getDesc(adapter, descBuffer) == 0)
                        {
                            string rawName = Marshal.PtrToStringUni(descBuffer, 128) ?? "";
                            int zero = rawName.IndexOf('\0');
                            if (zero >= 0) rawName = rawName.Substring(0, zero);
                            rawName = rawName.Trim();
                            uint vendorId = unchecked((uint)Marshal.ReadInt32(descBuffer, 256));
                            ulong dedicated = unchecked((ulong)Marshal.ReadInt64(descBuffer, 272));
                            uint luidLow = unchecked((uint)Marshal.ReadInt32(descBuffer, 296));
                            int luidHigh = Marshal.ReadInt32(descBuffer, 300);
                            uint flags = unchecked((uint)Marshal.ReadInt32(descBuffer, 304));
                            if (rawName.Length > 0)
                            {
                                list.Add(new DxgiAdapterInfo
                                {
                                    Name = rawName,
                                    VendorId = vendorId,
                                    DedicatedVideoMemory = dedicated,
                                    LuidKey = LuidKey(luidLow, luidHigh),
                                    IsSoftware = (flags & 2) != 0
                                });
                            }
                        }
                    }
                    finally
                    {
                        try { Vtable<ReleaseDelegate>(adapter, 2)(adapter); } catch { }
                    }
                }
            }
            finally { Marshal.FreeHGlobal(descBuffer); }
        }
        catch { }
        finally
        {
            if (factory != IntPtr.Zero)
            {
                try { Vtable<ReleaseDelegate>(factory, 2)(factory); } catch { }
            }
        }
        return list;
    }
}
