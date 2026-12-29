using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

internal static class Program
{
    private const string HealthText = "shinobi-director-v1";
    private const string Version = "0.3.3";
    internal static readonly bool SelfTest = Array.IndexOf(Environment.GetCommandLineArgs(), "--self-test") >= 0;
    private static readonly int Port = ServicePort();
    private static readonly string MutexName = @"Local\ShinobiDirector.TrayLauncher" + (Port == 13230 ? "" : "." + Port);
    internal static readonly string ConsoleUrl = "http://127.0.0.1:" + Port + "/";

    private static int ServicePort()
    {
        int port;
        if (SelfTest && Int32.TryParse(Environment.GetEnvironmentVariable("DIRECTOR_TEST_PORT"), out port)
            && port >= 1024 && port <= 65535)
            return port;
        return 13230;
    }

    private static void OpenExisting()
    {
        if (RespondsWith("version", Version, 1200))
            TryOpenConsole();
        else if (SelfTest)
            Environment.ExitCode = 2;
        else
            MessageBox.Show("另一个版本的导播台正在运行。请在直播结束后，右键任务栏托盘里的导播台图标，选择“退出”，然后重新打开新版。\n\n当前播出不会中断。",
                            "忍界导播台 v" + Version, MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    [STAThread]
    private static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        if (args.Length > 0 && args[0] == "--panel-test")
        {
            try { FloatingPanel.SelfCheck(args.Length > 1 ? args[1] : null); }
            catch (Exception ex) { Console.Error.WriteLine(ex); Environment.ExitCode = 3; }
            return;
        }

        bool createdNew;
        using (Mutex mutex = new Mutex(true, MutexName, out createdNew))
        {
            if (!createdNew)
            {
                if (WaitForHealth(null, 10000))
                    OpenExisting();
                else
                    MessageBox.Show("控制台尚未就绪，请稍后重试。", "忍界导播台",
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }

            if (IsHealthy(800))
            {
                OpenExisting();
                return;
            }

            Application.Run(new LauncherContext());
        }
    }

    internal static bool WaitForHealth(Process process, int totalMilliseconds)
    {
        Stopwatch watch = Stopwatch.StartNew();
        while (watch.ElapsedMilliseconds < totalMilliseconds)
        {
            if (process != null && SafeHasExited(process))
                return false;

            int remaining = totalMilliseconds - (int)watch.ElapsedMilliseconds;
            if (remaining > 0 && IsHealthy(Math.Min(1000, remaining)))
                return true;

            remaining = totalMilliseconds - (int)watch.ElapsedMilliseconds;
            if (remaining > 0)
                Thread.Sleep(Math.Min(200, remaining));
        }
        return false;
    }

    private static bool IsHealthy(int timeoutMilliseconds)
    {
        return RespondsWith("health", HealthText, timeoutMilliseconds);
    }

    private static bool RespondsWith(string path, string expected, int timeoutMilliseconds)
    {
        try
        {
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create(ConsoleUrl + path);
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.KeepAlive = false;
            request.Timeout = Math.Max(1, timeoutMilliseconds);
            request.ReadWriteTimeout = Math.Max(1, timeoutMilliseconds);

            using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream()))
                return reader.ReadToEnd().Trim() == expected;
        }
        catch
        {
            return false;
        }
    }

    private static bool SafeHasExited(Process process)
    {
        try
        {
            return process.HasExited;
        }
        catch
        {
            return false;
        }
    }

    internal static void TryOpenConsole()
    {
        if (SelfTest) return;
        try
        {
            if (!TryStartEdge())
                Process.Start(new ProcessStartInfo
                {
                    FileName = ConsoleUrl,
                    UseShellExecute = true
                });
        }
        catch (Exception ex)
        {
            MessageBox.Show("无法打开控制台。\n" + ex.Message, "忍界导播台",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private static bool TryStartEdge()
    {
        string[] paths =
        {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                @"Microsoft\Edge\Application\msedge.exe")
        };

        foreach (string path in paths)
        {
            if (!File.Exists(path))
                continue;
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = path,
                    Arguments = "--app=" + ConsoleUrl,
                    UseShellExecute = true
                });
                return true;
            }
            catch
            {
            }
        }

        return false;
    }
}

internal sealed class LauncherContext : ApplicationContext
{
    private static readonly string ObsUrl = Program.ConsoleUrl + "out";
    private FloatingPanel floating;

    private readonly NotifyIcon trayIcon;
    private readonly ContextMenuStrip menu;
    private readonly Icon ownedIcon;
    private Process nodeProcess;
    private SynchronizationContext uiContext;
    private volatile bool ready;
    private volatile bool exiting;
    private int terminated;

    internal LauncherContext()
    {
        menu = new ContextMenuStrip();
        menu.Items.Add("打开控制台", null, delegate { Program.TryOpenConsole(); });
        menu.Items.Add("悬浮小窗", null, delegate { OpenPanel(); });
        menu.Items.Add("复制 OBS 地址", null, delegate { CopyObsUrl(); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出", null, delegate { ConfirmExit(); });

        ownedIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        trayIcon = new NotifyIcon
        {
            Text = "忍界导播台",
            Icon = ownedIcon ?? SystemIcons.Application,
            ContextMenuStrip = menu,
            Visible = !Program.SelfTest
        };
        trayIcon.DoubleClick += delegate { Program.TryOpenConsole(); };
        Application.Idle += Start;
    }

    private void OpenPanel()
    {
        if (Program.SelfTest || exiting || terminated != 0) return;
        if (floating == null || floating.IsDisposed)
            floating = new FloatingPanel();
        floating.Reveal();
    }

    private void Start(object sender, EventArgs e)
    {
        Application.Idle -= Start;
        uiContext = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();

        try
        {
            string baseDirectory = AppDomain.CurrentDomain.BaseDirectory;
            string nodePath = Path.Combine(baseDirectory, @"runtime\node.exe");
            if (!File.Exists(nodePath))
                throw new FileNotFoundException("未找到 Node 运行时。", nodePath);

            Process process = new Process
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = nodePath,
                    Arguments = "--use-system-ca server.mjs --tray",
                    WorkingDirectory = baseDirectory,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                },
                EnableRaisingEvents = true
            };
            if (!Program.SelfTest) process.StartInfo.EnvironmentVariables.Remove("DIRECTOR_TEST_PORT");
            nodeProcess = process;
            process.Exited += delegate { OnNodeExited(); };
            process.OutputDataReceived += delegate(object source, DataReceivedEventArgs line)
            {
                if (line.Data == "SHOW_PANEL")
                    PostToUi(delegate { OpenPanel(); });
            };
            process.Start();
            process.BeginOutputReadLine();

            Thread healthThread = new Thread(WaitForNode);
            healthThread.IsBackground = true;
            healthThread.Name = "Shinobi Director health check";
            healthThread.Start();
        }
        catch (Exception ex)
        {
            FinishWithError("无法启动 Node 进程。\n" + ex.Message +
                "\n请确认 runtime\\node.exe 和 server.mjs 存在。");
        }
    }

    private void WaitForNode()
    {
        if (Program.WaitForHealth(nodeProcess, 10000))
        {
            OnServiceReady();
            return;
        }

        if (exiting || terminated != 0)
            return;

        if (SafeHasExited())
            OnNodeExited();
        else
            FinishWithError("启动失败：10 秒内未通过健康检查。请检查 13230 端口是否被占用，以及 Node 服务是否正常。");
    }

    private void OnServiceReady()
    {
        if (exiting || terminated != 0)
            return;
        if (SafeHasExited())
        {
            OnNodeExited();
            return;
        }

        ready = true;
        if (SafeHasExited())
        {
            ready = false;
            OnNodeExited();
            return;
        }

        if (Program.SelfTest)
        {
            Thread.Sleep(5000);
            PostToUi(delegate { ExitCore(); });
        }
        else PostToUi(delegate { Program.TryOpenConsole(); });
    }

    private void OnNodeExited()
    {
        if (exiting)
            return;

        string message = ready
            ? "Node 进程已异常退出，忍界导播台将退出。"
            : "启动失败：Node 进程异常退出。可能是 13230 端口已被占用，或 Node 运行环境异常。";
        FinishWithError(message);
    }

    private void FinishWithError(string message)
    {
        if (exiting || Interlocked.CompareExchange(ref terminated, 1, 0) != 0)
            return;

        PostToUi(delegate
        {
            if (exiting)
                return;
            if (Program.SelfTest) Environment.ExitCode = 1;
            else MessageBox.Show(message, "忍界导播台", MessageBoxButtons.OK, MessageBoxIcon.Error);
            ExitCore();
        });
    }

    private void PostToUi(SendOrPostCallback callback)
    {
        SynchronizationContext context = uiContext;
        if (context != null && !exiting)
            context.Post(callback, null);
    }

    private bool SafeHasExited()
    {
        try
        {
            return nodeProcess == null || nodeProcess.HasExited;
        }
        catch
        {
            return false;
        }
    }

    private void CopyObsUrl()
    {
        try
        {
            Clipboard.SetText(ObsUrl);
        }
        catch (Exception ex)
        {
            MessageBox.Show("复制失败，请稍后重试。\n" + ex.Message, "忍界导播台",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private void ConfirmExit()
    {
        if (MessageBox.Show("确定退出忍界导播台吗？\n仅会结束本程序启动的 Node 进程。",
                "忍界导播台", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                MessageBoxDefaultButton.Button2) == DialogResult.Yes)
            ExitCore();
    }

    private void ExitCore()
    {
        if (exiting)
            return;
        exiting = true;
        ready = false;
        if (floating != null) floating.Dispose();

        string cleanupError = null;
        Process process = nodeProcess;
        if (process != null)
        {
            try
            {
                if (!process.HasExited)
                {
                    process.Kill();
                    if (!process.WaitForExit(3000))
                        cleanupError = "Node 进程未能在 3 秒内结束，请在任务管理器中检查。";
                }
            }
            catch (Exception ex)
            {
                cleanupError = "结束 Node 进程时发生错误：" + ex.Message;
            }
            finally
            {
                process.Dispose();
                nodeProcess = null;
            }
        }

        trayIcon.Visible = false;
        trayIcon.Dispose();
        menu.Dispose();
        if (ownedIcon != null)
            ownedIcon.Dispose();

        if (cleanupError != null)
            MessageBox.Show(cleanupError, "忍界导播台",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        ExitThread();
    }
}
