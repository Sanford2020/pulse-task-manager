using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;

namespace PulseAgent;

public sealed class ProcessInfo
{
    public int Pid { get; set; }
    public int Ppid { get; set; }
    public string Name { get; set; } = "";
    public double Cpu { get; set; }
    public double Mem { get; set; }
    public double Private { get; set; }
    public double Gpu { get; set; }
    public double GpuMem { get; set; }
    public double ReadBps { get; set; }
    public double WriteBps { get; set; }
    public double IoRead { get; set; }
    public double IoWrite { get; set; }
    public int Threads { get; set; }
    public int Handles { get; set; }
    public string Priority { get; set; } = "正常";
    public int BasePriority { get; set; }
    public int Session { get; set; }
    public double? StartTime { get; set; }
    public string User { get; set; } = "";
    public string Path { get; set; } = "";
    public string Title { get; set; } = "";
    public bool Suspended { get; set; }
    public bool Eco { get; set; }
    public string Status { get; set; } = "running";
    public int Connections { get; set; }
}

internal sealed class RawProcess
{
    public int Pid;
    public int Ppid;
    public string Name = "";
    public int Threads;
    public int Handles;
    public int BasePriority;
    public int Session;
    public long CreateTime;
    public long KernelTime;
    public long UserTime;
    public long WorkingSet;
    public long PrivateBytes;
    public long ReadBytes;
    public long WriteBytes;
    public long TotalTime => KernelTime + UserTime;
}

internal sealed class ProcessMeta
{
    public string Path = "";
    public string User = "";
    public string CommandLine = "";
    public bool CommandLineLoaded;
    public bool Resolved;
}

public sealed class ProcessCollector
{
    private sealed class PrevProc
    {
        public long CreateTime;
        public long Time;
        public long Read;
        public long Write;
    }

    private readonly int _logicalCores;
    private readonly Dictionary<int, PrevProc> _prev = new();
    private readonly Dictionary<string, ProcessMeta> _meta = new();
    private readonly object _lock = new();
    private Dictionary<int, RawProcess> _lastRaw = new();
    private bool _seeded;

    public ProcessCollector(int logicalCores)
    {
        _logicalCores = Math.Max(1, logicalCores);
    }

    public void Seed()
    {
        lock (_lock)
        {
            var raw = ReadRawProcesses();
            var now = Stopwatch.GetTimestamp();
            foreach (var r in raw)
            {
                _prev[r.Pid] = new PrevProc { CreateTime = r.CreateTime, Time = r.TotalTime, Read = r.ReadBytes, Write = r.WriteBytes };
            }
            _lastRaw = raw.ToDictionary(r => r.Pid);
            _seeded = true;
            _ = now;
        }
    }

    internal Dictionary<int, RawProcess> GetRawMap()
    {
        lock (_lock) return _lastRaw;
    }

    public int Count() => _lastRaw.Count;

    public List<ProcessInfo> Collect(double elapsedSec,
        Dictionary<int, double> gpuByPid,
        Dictionary<int, double> gpuMemByPid,
        ConcurrentDictionary<int, long> suspended,
        ConcurrentDictionary<int, long> eco,
        Dictionary<int, int> connectionCounts)
    {
        lock (_lock)
        {
            if (!_seeded) Seed();
            if (elapsedSec <= 0.001) elapsedSec = 1.0;
            var raw = ReadRawProcesses();
            var titles = WindowTitles.Collect();
            var currentPids = new HashSet<int>();

            // Refresh metadata cache size when it becomes stale.
            if (_meta.Count > 6000)
            {
                var keys = _meta.Keys.ToList();
                foreach (var k in keys.Skip(_meta.Count / 2)) _meta.Remove(k);
            }

            var result = new List<ProcessInfo>(raw.Count);
            foreach (var r in raw)
            {
                if (r.Pid == 0) continue;
                currentPids.Add(r.Pid);

                double cpu = 0, readBps = 0, writeBps = 0;
                if (_prev.TryGetValue(r.Pid, out PrevProc? p) && p.CreateTime == r.CreateTime)
                {
                    long dTime = r.TotalTime - p.Time;
                    long dRead = r.ReadBytes - p.Read;
                    long dWrite = r.WriteBytes - p.Write;
                    if (dTime > 0) cpu = (dTime / 1e7) / elapsedSec / _logicalCores * 100.0;
                    if (dRead > 0) readBps = dRead / elapsedSec;
                    if (dWrite > 0) writeBps = dWrite / elapsedSec;
                    p.Time = r.TotalTime;
                    p.Read = r.ReadBytes;
                    p.Write = r.WriteBytes;
                }
                else
                {
                    _prev[r.Pid] = new PrevProc { CreateTime = r.CreateTime, Time = r.TotalTime, Read = r.ReadBytes, Write = r.WriteBytes };
                }
                if (cpu < 0) cpu = 0;
                double maxCpu = 100.0 * _logicalCores;
                if (cpu > maxCpu) cpu = maxCpu;

                string key = r.Pid.ToString() + ":" + r.CreateTime.ToString();
                if (!_meta.TryGetValue(key, out ProcessMeta? meta))
                {
                    meta = ResolveMeta(r.Pid);
                    _meta[key] = meta;
                }

                string name = string.IsNullOrEmpty(r.Name) ? (r.Pid == 4 ? "System" : $"PID {r.Pid}") : r.Name;
                string priority = PriorityLabel(r.BasePriority);
                titles.TryGetValue(r.Pid, out string? title);
                bool isSuspended = suspended.TryGetValue(r.Pid, out long sCreate) && sCreate == r.CreateTime;
                bool isEco = eco.TryGetValue(r.Pid, out long eCreate) && eCreate == r.CreateTime;
                double? start = null;
                if (r.CreateTime > 0)
                {
                    try { start = DateTimeOffset.FromFileTime(r.CreateTime).ToUnixTimeMilliseconds(); } catch { }
                }

                gpuByPid.TryGetValue(r.Pid, out double gpu);
                gpuMemByPid.TryGetValue(r.Pid, out double gpuMem);
                connectionCounts.TryGetValue(r.Pid, out int conns);

                result.Add(new ProcessInfo
                {
                    Pid = r.Pid,
                    Ppid = r.Ppid,
                    Name = name,
                    Cpu = Math.Round(cpu, 3),
                    Mem = r.WorkingSet,
                    Private = r.PrivateBytes,
                    Gpu = Math.Round(gpu, 3),
                    GpuMem = gpuMem,
                    ReadBps = Math.Round(readBps),
                    WriteBps = Math.Round(writeBps),
                    IoRead = r.ReadBytes,
                    IoWrite = r.WriteBytes,
                    Threads = r.Threads,
                    Handles = r.Handles,
                    Priority = priority,
                    BasePriority = r.BasePriority,
                    Session = r.Session,
                    StartTime = start,
                    User = meta.User,
                    Path = meta.Path,
                    Title = title ?? "",
                    Suspended = isSuspended,
                    Eco = isEco,
                    Status = isSuspended ? "suspended" : "running",
                    Connections = conns
                });
            }

            // Drop state for exited processes.
            foreach (int pid in _prev.Keys.Where(pid => !currentPids.Contains(pid)).ToList()) _prev.Remove(pid);
            _lastRaw = raw.ToDictionary(r => r.Pid);
            result.Sort((a, b) => b.Cpu != a.Cpu ? b.Cpu.CompareTo(a.Cpu) : b.Mem.CompareTo(a.Mem));
            return result;
        }
    }

    public object GetDetail(int pid)
    {
        lock (_lock)
        {
            if (!_lastRaw.TryGetValue(pid, out RawProcess? raw)) throw new InvalidOperationException("进程已退出或不存在");
            string key = raw.Pid.ToString() + ":" + raw.CreateTime.ToString();
            if (!_meta.TryGetValue(key, out ProcessMeta? meta))
            {
                meta = ResolveMeta(raw.Pid);
                _meta[key] = meta;
            }
            if (!meta.CommandLineLoaded)
            {
                meta.CommandLine = QueryCommandLine(raw.Pid);
                meta.CommandLineLoaded = true;
            }

            string description = "", product = "", company = "", fileVersion = "", productVersion = "", originalName = "";
            if (!string.IsNullOrEmpty(meta.Path))
            {
                try
                {
                    var vi = FileVersionInfo.GetVersionInfo(meta.Path);
                    description = vi.FileDescription ?? "";
                    product = vi.ProductName ?? "";
                    company = vi.CompanyName ?? "";
                    fileVersion = vi.FileVersion ?? "";
                    productVersion = vi.ProductVersion ?? "";
                    originalName = vi.OriginalFilename ?? "";
                }
                catch { }
            }
            double? start = null;
            if (raw.CreateTime > 0)
            {
                try { start = DateTimeOffset.FromFileTime(raw.CreateTime).ToUnixTimeMilliseconds(); } catch { }
            }
            return new
            {
                pid = raw.Pid,
                ppid = raw.Ppid,
                name = raw.Name,
                path = meta.Path,
                commandLine = meta.CommandLine,
                user = meta.User,
                description,
                product,
                company,
                fileVersion,
                productVersion,
                originalName,
                startTime = start,
                threads = raw.Threads,
                handles = raw.Handles,
                session = raw.Session,
                basePriority = raw.BasePriority,
                priority = PriorityLabel(raw.BasePriority),
                privateBytes = raw.PrivateBytes,
                workingSet = raw.WorkingSet,
                ioRead = raw.ReadBytes,
                ioWrite = raw.WriteBytes
            };
        }
    }

    public string GetProcessName(int pid)
    {
        return _lastRaw.TryGetValue(pid, out RawProcess? r) ? r.Name : "";
    }

    private ProcessMeta ResolveMeta(int pid)
    {
        var meta = new ProcessMeta { Resolved = true };
        IntPtr h = Native.OpenProcess(Native.PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (h == IntPtr.Zero)
        {
            if (pid == 4) meta.User = "NT AUTHORITY\\SYSTEM";
            return meta;
        }
        try
        {
            var sb = new StringBuilder(1024);
            int len = sb.Capacity;
            if (Native.QueryFullProcessImageNameW(h, 0, sb, ref len)) meta.Path = sb.ToString();
            if (Native.OpenProcessToken(h, Native.TOKEN_QUERY, out IntPtr token))
            {
                try
                {
                    Native.GetTokenInformation(token, 1, IntPtr.Zero, 0, out int needed);
                    if (needed > 0)
                    {
                        IntPtr buf = Marshal.AllocHGlobal(needed);
                        try
                        {
                            if (Native.GetTokenInformation(token, 1, buf, needed, out _))
                            {
                                IntPtr sid = Marshal.ReadIntPtr(buf, 0);
                                var name = new StringBuilder(256);
                                var domain = new StringBuilder(256);
                                int cchName = name.Capacity, cchDomain = domain.Capacity;
                                if (Native.LookupAccountSidW(null, sid, name, ref cchName, domain, ref cchDomain, out _))
                                {
                                    string d = domain.ToString();
                                    string n = name.ToString();
                                    meta.User = d.Length > 0 ? d + "\\" + n : n;
                                }
                            }
                        }
                        finally { Marshal.FreeHGlobal(buf); }
                    }
                }
                finally { Native.CloseHandle(token); }
            }
        }
        finally { Native.CloseHandle(h); }
        return meta;
    }

    private string QueryCommandLine(int pid)
    {
        IntPtr h = Native.OpenProcess(Native.PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (h == IntPtr.Zero) return "";
        try
        {
            const int ProcessCommandLineInformation = 60;
            int status = Native.NtQueryInformationProcess(h, ProcessCommandLineInformation, IntPtr.Zero, 0, out int needed);
            if (needed <= 0) needed = 4096;
            for (int attempt = 0; attempt < 3; attempt++)
            {
                int size = needed + 64;
                IntPtr buf = Marshal.AllocHGlobal(size);
                try
                {
                    status = Native.NtQueryInformationProcess(h, ProcessCommandLineInformation, buf, size, out int returned);
                    if (status == 0)
                    {
                        ushort byteLen = (ushort)Marshal.ReadInt16(buf);
                        IntPtr strPtr = Marshal.ReadIntPtr(buf, 8);
                        if (byteLen == 0) return "";
                        string value = strPtr != IntPtr.Zero
                            ? Marshal.PtrToStringUni(strPtr, byteLen / 2) ?? ""
                            : Marshal.PtrToStringUni(buf + 16, byteLen / 2) ?? "";
                        return value.TrimEnd('\0');
                    }
                    if (status == Native.STATUS_INFO_LENGTH_MISMATCH || status == unchecked((int)0xC0000023) || status == unchecked((int)0x80000005))
                    {
                        needed = Math.Max(returned + 64, size);
                        continue;
                    }
                    return "";
                }
                finally { Marshal.FreeHGlobal(buf); }
            }
            return "";
        }
        finally { Native.CloseHandle(h); }
    }

    private static string PriorityLabel(int basePriority)
    {
        if (basePriority <= 4) return "低";
        if (basePriority <= 6) return "低于正常";
        if (basePriority <= 8) return "正常";
        if (basePriority <= 10) return "高于正常";
        if (basePriority <= 13) return "高";
        return "实时";
    }

    private static List<RawProcess> ReadRawProcesses()
    {
        int size = 4 * 1024 * 1024;
        IntPtr buffer = Marshal.AllocHGlobal(size);
        try
        {
            int status = 0;
            int returned = 0;
            for (int attempt = 0; attempt < 8; attempt++)
            {
                status = Native.NtQuerySystemInformation(5, buffer, size, out returned);
                if (status == 0) break;
                if (status == Native.STATUS_INFO_LENGTH_MISMATCH)
                {
                    size = Math.Max(size * 2, returned + 262144);
                    buffer = Marshal.ReAllocHGlobal(buffer, (IntPtr)size);
                    continue;
                }
                throw new InvalidOperationException($"NtQuerySystemInformation failed: 0x{status:X8}");
            }
            if (status != 0) throw new InvalidOperationException("无法枚举系统进程");

            var list = new List<RawProcess>(700);
            IntPtr ptr = buffer;
            for (int guard = 0; guard < 20000; guard++)
            {
                int next = Marshal.ReadInt32(ptr, 0x00);
                int threads = Marshal.ReadInt32(ptr, 0x04);
                long create = Marshal.ReadInt64(ptr, 0x20);
                long user = Marshal.ReadInt64(ptr, 0x28);
                long kernel = Marshal.ReadInt64(ptr, 0x30);
                ushort nameLen = (ushort)Marshal.ReadInt16(ptr, 0x38);
                IntPtr nameBuf = Marshal.ReadIntPtr(ptr, 0x40);
                string name = "";
                if (nameLen > 0 && nameBuf != IntPtr.Zero)
                {
                    try { name = Marshal.PtrToStringUni(nameBuf, nameLen / 2) ?? ""; } catch { }
                }
                int basePriority = Marshal.ReadInt32(ptr, 0x48);
                int pid = (int)Marshal.ReadIntPtr(ptr, 0x50).ToInt64();
                int ppid = (int)Marshal.ReadIntPtr(ptr, 0x58).ToInt64();
                int handles = Marshal.ReadInt32(ptr, 0x60);
                int session = Marshal.ReadInt32(ptr, 0x64);
                long workingSet = Marshal.ReadInt64(ptr, 0x88);
                long privateBytes = Marshal.ReadInt64(ptr, 0xC0);
                long readBytes = Marshal.ReadInt64(ptr, 0xE0);
                long writeBytes = Marshal.ReadInt64(ptr, 0xE8);

                list.Add(new RawProcess
                {
                    Pid = pid, Ppid = ppid, Name = name, Threads = threads, Handles = handles,
                    BasePriority = basePriority, Session = session, CreateTime = create,
                    KernelTime = kernel, UserTime = user, WorkingSet = Math.Max(0, workingSet),
                    PrivateBytes = Math.Max(0, privateBytes), ReadBytes = Math.Max(0, readBytes), WriteBytes = Math.Max(0, writeBytes)
                });
                if (next == 0) break;
                ptr += next;
            }
            return list;
        }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }
    }
}

internal static class WindowTitles
{
    private static readonly HashSet<string> IgnoredClasses = new(StringComparer.OrdinalIgnoreCase)
    {
        "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"
    };

    private static readonly HashSet<string> IgnoredTitles = new(StringComparer.OrdinalIgnoreCase)
    {
        "Program Manager", "Windows Input Experience", "Default IME", "MSCTFIME UI", "Pulse"
    };

    public static Dictionary<int, string> Collect()
    {
        var result = new Dictionary<int, string>();
        var ranked = new Dictionary<int, (string Title, bool Minimized)>();
        try
        {
            Native.EnumWindows((hWnd, _) =>
            {
                try
                {
                    if (!Native.IsWindowVisible(hWnd)) return true;
                    int len = Native.GetWindowTextLengthW(hWnd);
                    if (len <= 0 || len > 400) return true;
                    Native.GetWindowThreadProcessId(hWnd, out uint pid);
                    if (pid == 0) return true;
                    var cls = new StringBuilder(128);
                    Native.GetClassNameW(hWnd, cls, cls.Capacity);
                    string clsName = cls.ToString();
                    var sb = new StringBuilder(len + 2);
                    int copied = Native.GetWindowTextW(hWnd, sb, sb.Capacity);
                    string title = copied > 0 ? sb.ToString().Trim() : "";
                    bool rectOk = Native.GetWindowRect(hWnd, out Native.RECT rect);
                    bool minimized = Native.IsIconic(hWnd) || (rectOk && (rect.Left <= -10000 || rect.Top <= -10000));
                    bool small = !rectOk || (!minimized && (rect.Right - rect.Left < 40 || rect.Bottom - rect.Top < 30));
                    if (title.Length == 0 || IgnoredClasses.Contains(clsName) || small || IgnoredTitles.Contains(title)) return true;

                    int ipid = (int)pid;
                    if (!ranked.TryGetValue(ipid, out var existing)
                        || (existing.Minimized && !minimized)
                        || (existing.Minimized == minimized && title.Length > existing.Title.Length))
                    {
                        ranked[ipid] = (title, minimized);
                    }
                }
                catch { }
                return true;
            }, IntPtr.Zero);
            foreach (var kv in ranked) result[kv.Key] = WebUtility.HtmlDecode(kv.Value.Title);
        }
        catch { }
        return result;
    }
}
