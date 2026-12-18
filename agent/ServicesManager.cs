using System.ComponentModel;
using System.Runtime.InteropServices;
using System.ServiceProcess;
using System.Text;
using Microsoft.Win32;

namespace PulseAgent;

public sealed class ServiceInfo
{
    public string Name { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string Description { get; set; } = "";
    public string Status { get; set; } = "Stopped";
    public string StartType { get; set; } = "manual";
    public int Pid { get; set; }
    public bool CanStop { get; set; }
    public bool CanStart { get; set; }
}

/// <summary>
/// Service enumeration uses ServiceController; all mutating actions use direct SCM API calls (advapi32).
/// </summary>
public static class ServicesManager
{
    private const uint SC_MANAGER_CONNECT = 0x0001;
    private const uint SERVICE_QUERY_STATUS = 0x0004;
    private const uint SERVICE_CHANGE_CONFIG = 0x0002;
    private const uint SERVICE_START = 0x0010;
    private const uint SERVICE_STOP = 0x0020;
    private const uint SERVICE_NO_CHANGE = 0xFFFFFFFF;
    private const int SC_STATUS_PROCESS_INFO = 0;
    private const uint SERVICE_CONTROL_STOP = 1;
    private const int ERROR_SERVICE_ALREADY_RUNNING = 1056;

    public static List<ServiceInfo> List()
    {
        var result = new List<ServiceInfo>();
        ServiceController[] controllers;
        try { controllers = ServiceController.GetServices(); }
        catch (Exception ex) { throw new InvalidOperationException("无法枚举 Windows 服务: " + ex.Message); }

        foreach (var sc in controllers)
        {
            try
            {
                string name = sc.ServiceName;
                string display = "";
                string status = "Unknown";
                bool canStop = false;
                try { display = sc.DisplayName; } catch { }
                try { status = sc.Status.ToString(); } catch { }
                try { canStop = sc.CanStop; } catch { }

                string description = "", startType = "unknown";
                try
                {
                    using var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\" + name);
                    description = ResolveDescription((key?.GetValue("Description") as string ?? "").Trim());
                    int start = 3;
                    try { start = Convert.ToInt32(key?.GetValue("Start") ?? 3); } catch { }
                    bool delayed = false;
                    if (start == 2)
                    {
                        try { delayed = Convert.ToInt32(key?.GetValue("DelayedAutostart") ?? 0) != 0; } catch { }
                    }
                    startType = start switch
                    {
                        0 => "boot",
                        1 => "system",
                        2 => delayed ? "autoDelayed" : "auto",
                        3 => "manual",
                        4 => "disabled",
                        _ => "unknown"
                    };
                }
                catch { }

                bool active = status is "Running" or "StartPending" or "StopPending" or "PausePending" or "Paused" or "ContinuePending";
                result.Add(new ServiceInfo
                {
                    Name = name,
                    DisplayName = string.IsNullOrWhiteSpace(display) ? name : display,
                    Description = description,
                    Status = status,
                    StartType = startType,
                    Pid = active ? GetServicePidNative(name) : 0,
                    CanStop = canStop,
                    CanStart = status == "Stopped"
                });
            }
            catch { }
            finally { try { sc.Dispose(); } catch { } }
        }
        result.Sort((a, b) =>
        {
            int ra = a.Status == "Running" ? 0 : 1;
            int rb = b.Status == "Running" ? 0 : 1;
            if (ra != rb) return ra.CompareTo(rb);
            return string.Compare(a.DisplayName, b.DisplayName, StringComparison.CurrentCultureIgnoreCase);
        });
        return result;
    }

    private static string ResolveDescription(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "";
        if (!raw.StartsWith("@", StringComparison.Ordinal)) return raw;
        try
        {
            var sb = new StringBuilder(1024);
            int hr = Native.SHLoadIndirectString(raw, sb, (uint)sb.Capacity, IntPtr.Zero);
            if (hr == 0) return sb.ToString().Trim();
        }
        catch { }
        // Never surface a raw resource reference like "@%SystemRoot%\System32\wscsvc.dll,-201".
        return "";
    }

    private static int GetServicePidNative(string name)
    {
        IntPtr scm = Native.OpenSCManagerW(null, null, SC_MANAGER_CONNECT);
        if (scm == IntPtr.Zero) return 0;
        try
        {
            IntPtr svc = Native.OpenServiceW(scm, name, SERVICE_QUERY_STATUS);
            if (svc == IntPtr.Zero) return 0;
            try
            {
                var st = QueryStatus(svc);
                return (int)st.dwProcessId;
            }
            catch { return 0; }
            finally { Native.CloseServiceHandle(svc); }
        }
        finally { Native.CloseServiceHandle(scm); }
    }

    public static string RunAction(string name, string action, string? startType = null)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new InvalidOperationException("缺少服务名称");
        if (name.Length > 256) throw new InvalidOperationException("服务名称无效");
        try
        {
            string result;
            if (action == "start") result = ServiceStart(name);
            else if (action == "stop") result = ServiceStop(name);
            else if (action == "restart") result = ServiceRestart(name);
            else if (action == "startType") result = UpdateStartType(name, startType ?? "manual");
            else throw new InvalidOperationException("不支持的服务操作");
            return result;
        }
        catch (Win32Exception ex)
        {
            throw new InvalidOperationException(Native.DescribeWin32Error(ex.NativeErrorCode));
        }
        catch (InvalidOperationException)
        {
            throw;
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException("服务操作失败: " + ex.Message);
        }
    }

    private static IntPtr OpenServiceChecked(IntPtr scm, string name, uint access)
    {
        IntPtr svc = Native.OpenServiceW(scm, name, access);
        if (svc == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
        return svc;
    }

    private static Native.SERVICE_STATUS_PROCESS QueryStatus(IntPtr svc)
    {
        int size = Marshal.SizeOf<Native.SERVICE_STATUS_PROCESS>();
        IntPtr buffer = Marshal.AllocHGlobal(size);
        try
        {
            if (!Native.QueryServiceStatusEx(svc, SC_STATUS_PROCESS_INFO, buffer, size, out _))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            return Marshal.PtrToStructure<Native.SERVICE_STATUS_PROCESS>(buffer);
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    private static bool WaitForState(IntPtr svc, uint target, int timeoutMs)
    {
        int waited = 0;
        while (waited <= timeoutMs)
        {
            try
            {
                var st = QueryStatus(svc);
                if (st.dwCurrentState == target) return true;
            }
            catch { return false; }
            Thread.Sleep(180);
            waited += 180;
        }
        return false;
    }

    private static string ServiceStart(string name)
    {
        IntPtr scm = Native.OpenSCManagerW(null, null, SC_MANAGER_CONNECT);
        if (scm == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
        try
        {
            IntPtr svc = OpenServiceChecked(scm, name, SERVICE_START | SERVICE_QUERY_STATUS);
            try
            {
                var before = QueryStatus(svc);
                if (before.dwCurrentState == 4) return "服务已在运行";
                if (before.dwCurrentState == 2) return WaitForState(svc, 4, 8000) ? "服务已启动" : "服务正在启动，请稍后刷新";
                if (!Native.StartServiceW(svc, 0, IntPtr.Zero))
                {
                    int err = Marshal.GetLastWin32Error();
                    if (err == ERROR_SERVICE_ALREADY_RUNNING) return "服务已在运行";
                    throw new Win32Exception(err);
                }
                return WaitForState(svc, 4, 8000) ? "服务已启动" : "服务启动请求已发送，请稍后刷新";
            }
            finally { Native.CloseServiceHandle(svc); }
        }
        finally { Native.CloseServiceHandle(scm); }
    }

    private static bool StopCore(IntPtr svc)
    {
        var before = QueryStatus(svc);
        if (before.dwCurrentState == 1) return true;
        if ((before.dwControlsAccepted & 1) == 0) throw new InvalidOperationException("该服务不允许停止（可能受系统保护）");
        if (!Native.ControlService(svc, SERVICE_CONTROL_STOP, out _))
        {
            int err = Marshal.GetLastWin32Error();
            if (err == 1062) return true;
            throw new Win32Exception(err);
        }
        return WaitForState(svc, 1, 8000);
    }

    private static string ServiceStop(string name)
    {
        IntPtr scm = Native.OpenSCManagerW(null, null, SC_MANAGER_CONNECT);
        if (scm == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
        try
        {
            IntPtr svc = OpenServiceChecked(scm, name, SERVICE_STOP | SERVICE_QUERY_STATUS);
            try
            {
                bool stopped = StopCore(svc);
                return stopped ? "服务已停止" : "停止请求已发送，请稍后刷新状态";
            }
            finally { Native.CloseServiceHandle(svc); }
        }
        finally { Native.CloseServiceHandle(scm); }
    }

    private static string ServiceRestart(string name)
    {
        IntPtr scm = Native.OpenSCManagerW(null, null, SC_MANAGER_CONNECT);
        if (scm == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
        try
        {
            IntPtr svc = OpenServiceChecked(scm, name, SERVICE_START | SERVICE_STOP | SERVICE_QUERY_STATUS);
            try
            {
                var before = QueryStatus(svc);
                if (before.dwCurrentState != 1)
                {
                    bool stopped = StopCore(svc);
                    if (!stopped && QueryStatus(svc).dwCurrentState != 1)
                        throw new InvalidOperationException("服务未能在限定时间内停止，无法重启");
                }
                if (!Native.StartServiceW(svc, 0, IntPtr.Zero))
                {
                    int err = Marshal.GetLastWin32Error();
                    if (err != ERROR_SERVICE_ALREADY_RUNNING) throw new Win32Exception(err);
                }
                return WaitForState(svc, 4, 8000) ? "服务已重新启动" : "服务重启请求已发送，请稍后刷新";
            }
            finally { Native.CloseServiceHandle(svc); }
        }
        finally { Native.CloseServiceHandle(scm); }
    }

    private static string UpdateStartType(string name, string startType)
    {
        uint type = startType switch
        {
            "auto" or "autoDelayed" => 2u,
            "manual" => 3u,
            "disabled" => 4u,
            _ => throw new InvalidOperationException("不支持的启动类型")
        };
        IntPtr scm = Native.OpenSCManagerW(null, null, SC_MANAGER_CONNECT);
        if (scm == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
        try
        {
            IntPtr svc = OpenServiceChecked(scm, name, SERVICE_CHANGE_CONFIG | SERVICE_QUERY_STATUS);
            try
            {
                if (!Native.ChangeServiceConfigW(svc, SERVICE_NO_CHANGE, type, SERVICE_NO_CHANGE, null, null, IntPtr.Zero, null, null, null, null))
                    throw new Win32Exception(Marshal.GetLastWin32Error());
                if (type == 2)
                {
                    var info = new Native.SERVICE_DELAYED_AUTO_START_INFO { fDelayedAutostart = startType == "autoDelayed" };
                    if (!Native.ChangeServiceConfig2W(svc, 3, ref info))
                        throw new Win32Exception(Marshal.GetLastWin32Error());
                }
                return "启动类型已更新";
            }
            finally { Native.CloseServiceHandle(svc); }
        }
        finally { Native.CloseServiceHandle(scm); }
    }
}
