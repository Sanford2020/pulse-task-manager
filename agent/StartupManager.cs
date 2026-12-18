using System.Diagnostics;
using Microsoft.Win32;

namespace PulseAgent;

public sealed class StartupItem
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string ValueName { get; set; } = "";
    public string Command { get; set; } = "";
    public string Source { get; set; } = "registry";
    public string Scope { get; set; } = "user";
    public string Location { get; set; } = "";
    public bool Enabled { get; set; }
    public bool CanToggle { get; set; }
    public string IconTarget { get; set; } = "";

    // Internal routing data (not serialized to the UI).
    [System.Text.Json.Serialization.JsonIgnore] public string ApprovalPath { get; set; } = "";
    [System.Text.Json.Serialization.JsonIgnore] public string HiveName { get; set; } = "HKCU";
    [System.Text.Json.Serialization.JsonIgnore] public string RegistryValueName { get; set; } = "";
}

public sealed class StartupManager
{
    private const string RunPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string ApprovedRoot = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved";
    private readonly Func<bool> _isAdmin;
    private readonly object _lock = new();
    private readonly Dictionary<string, StartupItem> _index = new();

    public StartupManager(Func<bool> isAdmin)
    {
        _isAdmin = isAdmin;
    }

    public List<StartupItem> List()
    {
        lock (_lock)
        {
            _index.Clear();
            var items = new List<StartupItem>();
            try { ReadRun(items, RegistryHive.CurrentUser, RegistryView.Registry64, "user", RunPath, "Run", "HKCU", "64"); } catch { }
            try { ReadRun(items, RegistryHive.CurrentUser, RegistryView.Registry64, "user", @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run", "Run32", "HKCU", "32"); } catch { }
            try { ReadRun(items, RegistryHive.LocalMachine, RegistryView.Registry64, "machine", RunPath, "Run", "HKLM", "64"); } catch { }
            try { ReadRun(items, RegistryHive.LocalMachine, RegistryView.Registry32, "machine", RunPath, "Run32", "HKLM", "32"); } catch { }
            try { ReadFolder(items, Environment.GetFolderPath(Environment.SpecialFolder.Startup), RegistryHive.CurrentUser, "user"); } catch { }
            try { ReadFolder(items, Environment.GetFolderPath(Environment.SpecialFolder.CommonStartup), RegistryHive.LocalMachine, "machine"); } catch { }
            items.Sort((a, b) =>
            {
                if (a.Enabled != b.Enabled) return a.Enabled ? -1 : 1;
                return string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase);
            });
            foreach (var item in items) _index[item.Id] = item;
            return items;
        }
    }

    private void ReadRun(List<StartupItem> items, RegistryHive hive, RegistryView view, string scope, string runPath, string approvedSub, string hiveName, string viewTag)
    {
        bool admin = _isAdmin();
        try
        {
            using var baseKey = RegistryKey.OpenBaseKey(hive, view);
            using var runKey = baseKey.OpenSubKey(runPath);
            if (runKey == null) return;
            foreach (string valueName in runKey.GetValueNames())
            {
                if (string.IsNullOrWhiteSpace(valueName)) continue;
                string command = runKey.GetValue(valueName) as string ?? "";
                if (command.Length == 0) continue;
                string approvalPath = ApprovedRoot + "\\" + approvedSub;
                using var approved = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64).OpenSubKey(approvalPath);
                bool enabled = ReadApproval(approved, valueName);

                string id = "run|" + hiveName + "|" + viewTag + "|" + valueName;
                string exe = ExtractExecutable(command);
                string iconTarget = File.Exists(exe) ? exe : "";
                items.Add(new StartupItem
                {
                    Id = id,
                    Name = FriendlyName(valueName, exe),
                    ValueName = valueName,
                    Command = command,
                    Source = "registry",
                    Scope = scope,
                    Location = hiveName + "\\" + runPath + (viewTag == "32" ? " (32 位)" : ""),
                    Enabled = enabled,
                    CanToggle = scope == "user" || admin,
                    IconTarget = iconTarget,
                    ApprovalPath = approvalPath,
                    HiveName = hiveName,
                    RegistryValueName = valueName
                });
            }
        }
        catch { }
    }

    private void ReadFolder(List<StartupItem> items, string folder, RegistryHive hive, string scope)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder)) return;
        bool admin = _isAdmin();
        string hiveName = hive == RegistryHive.CurrentUser ? "HKCU" : "HKLM";
        try
        {
            using var approved = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64).OpenSubKey(ApprovedRoot + "\\StartupFolder");
            foreach (string file in Directory.EnumerateFiles(folder))
            {
                string fileName = Path.GetFileName(file);
                if (fileName.Equals("desktop.ini", StringComparison.OrdinalIgnoreCase)) continue;
                bool enabled = ReadApproval(approved, fileName);
                string id = "folder|" + hiveName + "|" + fileName;
                items.Add(new StartupItem
                {
                    Id = id,
                    Name = FriendlyName(Path.GetFileNameWithoutExtension(fileName), file),
                    ValueName = fileName,
                    Command = file,
                    Source = "folder",
                    Scope = scope,
                    Location = folder,
                    Enabled = enabled,
                    CanToggle = scope == "user" || admin,
                    IconTarget = file,
                    ApprovalPath = ApprovedRoot + "\\StartupFolder",
                    HiveName = hiveName,
                    RegistryValueName = fileName
                });
            }
        }
        catch { }
    }

    private static bool ReadApproval(RegistryKey? approvedKey, string valueName)
    {
        if (approvedKey == null) return true;
        try
        {
            object? raw = approvedKey.GetValue(valueName);
            if (raw is byte[] bytes && bytes.Length > 0) return (bytes[0] & 1) == 0;
        }
        catch { }
        return true;
    }

    private static string FriendlyName(string valueName, string exePath)
    {
        if (!string.IsNullOrEmpty(exePath) && File.Exists(exePath))
        {
            try
            {
                var vi = FileVersionInfo.GetVersionInfo(exePath);
                string desc = (vi.FileDescription ?? "").Trim();
                if (desc.Length > 0 && desc.Length <= 48) return desc;
            }
            catch { }
            string file = Path.GetFileNameWithoutExtension(exePath);
            if (file.Length > 0) return file;
        }
        return valueName;
    }

    public static string ExtractExecutable(string command)
    {
        if (string.IsNullOrWhiteSpace(command)) return "";
        string text = Environment.ExpandEnvironmentVariables(command).Trim();
        string candidate;
        if (text.StartsWith('"'))
        {
            int end = text.IndexOf('"', 1);
            candidate = end > 1 ? text.Substring(1, end - 1) : text.Trim('"');
        }
        else
        {
            int idx = text.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
            if (idx > 0) candidate = text.Substring(0, idx + 4);
            else
            {
                int space = text.IndexOf(' ');
                candidate = space > 0 ? text.Substring(0, space) : text;
            }
        }
        candidate = candidate.Trim().Trim('"');
        return candidate;
    }

    public List<StartupItem> Toggle(string id)
    {
        lock (_lock)
        {
            if (!_index.TryGetValue(id, out StartupItem? item)) throw new InvalidOperationException("启动项已不存在，请刷新列表");
            if (!item.CanToggle) throw new InvalidOperationException("系统级启动项需要管理员权限，请以管理员身份重启 Pulse");
            bool enable = !item.Enabled;
            try
            {
                RegistryHive hive = item.HiveName == "HKCU" ? RegistryHive.CurrentUser : RegistryHive.LocalMachine;
                using var baseKey = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64);
                using var approved = baseKey.CreateSubKey(item.ApprovalPath, true);
                if (approved == null) throw new InvalidOperationException("无法写入启动项审批状态");
                byte[] data = new byte[12];
                if (enable)
                {
                    data[0] = 0x02;
                }
                else
                {
                    data[0] = 0x03;
                    long ft = DateTime.UtcNow.ToFileTimeUtc();
                    BitConverter.GetBytes(ft).CopyTo(data, 4);
                }
                approved.SetValue(item.RegistryValueName, data, RegistryValueKind.Binary);
            }
            catch (UnauthorizedAccessException)
            {
                throw new InvalidOperationException("拒绝访问：修改此启动项需要管理员权限");
            }
            catch (System.Security.SecurityException)
            {
                throw new InvalidOperationException("拒绝访问：修改此启动项需要管理员权限");
            }
        }
        return List();
    }
}
