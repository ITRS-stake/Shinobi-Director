using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Net;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class FloatingPanel : Form
{
    private static readonly string[] KeysByScene = { "bracket", "ban", "pick", "hud", "overview" };
    private static readonly string[] Names = { "分区赛程", "禁用忍者", "出战阵容", "直播底栏", "全局赛程" };
    private static readonly Color Ink = Color.FromArgb(19, 23, 32);
    private static readonly Color TextMain = Color.FromArgb(238, 241, 248);
    private static readonly Color Muted = Color.FromArgb(157, 172, 194);
    private static readonly Color Green = Color.FromArgb(75, 226, 188);
    private static readonly Color Red = Color.FromArgb(255, 99, 90);
    private static readonly Color Orange = Color.FromArgb(255, 112, 68);
    private readonly Font body = new Font("Microsoft YaHei UI", 13, FontStyle.Regular, GraphicsUnit.Pixel);
    private readonly Font bold = new Font("Microsoft YaHei UI", 14, FontStyle.Bold, GraphicsUnit.Pixel);
    private readonly Font small = new Font("Segoe UI", 11, FontStyle.Bold, GraphicsUnit.Pixel);
    private readonly Timer clock = new Timer { Interval = 700 };
    private readonly Tile pin, take;
    private readonly Tile[] scenes = new Tile[5];
    private bool sending, polling, dragging;
    private Point origin;
    private int epoch;
    private View view;
    private string notice;
    private DateTime noticeUntil;

    private sealed class View
    {
        public string scene { get; set; }
        public string live { get; set; }
        public string label { get; set; }
        public bool ready { get; set; }
        public long token { get; set; }
        public long revision { get; set; }
    }

    internal FloatingPanel()
    {
        Text = "忍界导播台 · 悬浮小窗";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        DoubleBuffered = true;
        BackColor = Ink;
        ClientSize = new Size(416, 181);
        Rectangle screen = Screen.FromPoint(Cursor.Position).WorkingArea;
        Location = new Point(screen.Right - Width - 18, screen.Top + 28);
        pin = Add("置顶", 298, 9, 68, 28, delegate { SetPinned(!TopMost); });
        Tile close = Add("×", 373, 9, 30, 28, delegate { Hide(); });
        close.AccessibleName = "隐藏小窗";
        for (int i = 0; i < scenes.Length; i++)
        {
            int index = i;
            scenes[i] = Add(Names[i], 13 + i * 79, 70, 74, 53, delegate { Choose(index); });
            scenes[i].Number = "0" + (i + 1);
        }
        take = Add("推送播出", 13, 132, 390, 36, delegate { Submit(null); });
        take.Primary = true;
        clock.Tick += delegate { Poll(); };
        Bind(null);
    }

    internal void Reveal()
    {
        if (!Screen.FromRectangle(Bounds).WorkingArea.IntersectsWith(Bounds))
        {
            Rectangle area = Screen.FromPoint(Cursor.Position).WorkingArea;
            Location = new Point(area.Right - Width - 18, area.Top + 28);
        }
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        BringToFront();
        Activate();
    }

    protected override void OnVisibleChanged(EventArgs e)
    {
        base.OnVisibleChanged(e);
        if (clock == null || IsDisposed || Disposing) return;
        clock.Enabled = Visible;
        if (Visible) { Bind(null); Poll(); }
    }

    private void SetPinned(bool value)
    {
        TopMost = value;
        pin.Selected = value;
        pin.Text = value ? "已置顶" : "置顶";
        pin.Invalidate();
    }

    private void Bind(View state)
    {
        view = state;
        bool usable = state != null && !sending;
        for (int i = 0; i < scenes.Length; i++)
        {
            Tile tile = scenes[i];
            tile.Selected = state != null && state.scene == KeysByScene[i];
            tile.OnAir = state != null && state.live == KeysByScene[i];
            tile.Enabled = usable;
            tile.Invalidate();
        }
        take.Enabled = usable && state.ready && Array.IndexOf(KeysByScene, state.scene) >= 0;
        take.Text = sending ? "正在同步…" : "推送播出";
        Invalidate();
    }

    private void Choose(int index)
    {
        if (scenes[index].Enabled && !scenes[index].Selected) Submit(KeysByScene[index]);
    }

    private bool Shortcut(ref Message message, Keys key)
    {
        if (key == Keys.Escape) { Hide(); return true; }
        int index = (int)key - (int)Keys.D1;
        if (index >= 0 && index < scenes.Length) { Choose(index); return true; }
        if (key != Keys.Space) return false;
        if ((message.LParam.ToInt64() & (1L << 30)) == 0) Submit(null);
        return true;
    }

    protected override bool ProcessCmdKey(ref Message message, Keys key)
    {
        return Shortcut(ref message, key) || base.ProcessCmdKey(ref message, key);
    }

    protected override bool ProcessKeyPreview(ref Message message)
    {
        // A focused button treats Space as input rather than a command.
        const int WmKeyDown = 0x0100;
        if (message.Msg == WmKeyDown && Shortcut(ref message, (Keys)message.WParam.ToInt32() | ModifierKeys))
            return true;
        return base.ProcessKeyPreview(ref message);
    }

    private static HttpWebRequest Request(string path)
    {
        HttpWebRequest req = (HttpWebRequest)WebRequest.Create(Program.ConsoleUrl + path);
        req.Proxy = null;
        req.AllowAutoRedirect = false;
        req.Timeout = req.ReadWriteTimeout = 1800;
        req.KeepAlive = false;
        return req;
    }

    private static string ReadResponse(HttpWebRequest req)
    {
        try
        {
            using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
            using (var reader = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
            {
                if (res.StatusCode != HttpStatusCode.OK) throw new IOException();
                return reader.ReadToEnd();
            }
        }
        catch (WebException ex)
        {
            using (var res = ex.Response as HttpWebResponse)
            {
                if (res == null || res.StatusCode != HttpStatusCode.BadRequest) throw;
                using (var reader = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
                    throw new InvalidDataException(reader.ReadToEnd());
            }
        }
    }

    private static View Fetch()
    {
        return new JavaScriptSerializer().Deserialize<View>(ReadResponse(Request("panel")));
    }

    private static string Command(View current, string scene)
    {
        var json = new JavaScriptSerializer();
        return scene == null
            ? json.Serialize(new { action = "panelTake", token = current.token, revision = current.revision })
            : json.Serialize(new { action = "panelScene", scene = scene, token = current.token });
    }

    private static void Send(string json)
    {
        HttpWebRequest req = Request("action");
        req.Method = "POST";
        req.Headers["Origin"] = Program.ConsoleUrl.TrimEnd('/');
        req.ContentType = "application/json";
        byte[] data = Encoding.UTF8.GetBytes(json);
        req.ContentLength = data.Length;
        using (var stream = req.GetRequestStream()) stream.Write(data, 0, data.Length);
        if (ReadResponse(req) != "ok") throw new IOException();
    }

    private async void Poll()
    {
        if (polling || sending || !Visible) return;
        polling = true;
        int snapshot = epoch;
        View fresh = null;
        try { fresh = await Task.Run(new Func<View>(Fetch)); }
        catch (Exception) { /* Disable actions until the next successful refresh. */ }
        polling = false;
        if (!IsDisposed && snapshot == epoch && Visible) Bind(fresh);
    }

    private async void Submit(string scene)
    {
        if (sending || view == null || (scene == null && !take.Enabled)) return;
        string json = Command(view, scene);
        // Ignore a periodic GET that started before this click.
        epoch++;
        sending = true;
        notice = null;
        Bind(view);
        try { await Task.Run(delegate { Send(json); }); }
        catch (InvalidDataException ex) { notice = ex.Message; }
        catch (Exception) { notice = "指令未确认，请核对播出状态"; }
        View fresh = null;
        try { fresh = await Task.Run(new Func<View>(Fetch)); }
        catch (Exception) { notice = "无法同步，请核对播出状态"; }
        if (IsDisposed) return;
        sending = false;
        noticeUntil = DateTime.UtcNow.AddSeconds(2.5);
        Bind(fresh);
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (e.Button == MouseButtons.Left && e.Y < 68)
        {
            origin = e.Location;
            dragging = Capture = true;
        }
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        if (!dragging || !Capture || e.Button != MouseButtons.Left) return;
        Point cursor = Cursor.Position;
        Rectangle area = Screen.FromPoint(cursor).WorkingArea;
        Location = new Point(Math.Max(area.Left, Math.Min(area.Right - Width, cursor.X - origin.X)),
                             Math.Max(area.Top, Math.Min(area.Bottom - Height, cursor.Y - origin.Y)));
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        dragging = Capture = false;
        base.OnMouseUp(e);
    }

    private Tile Add(string title, int x, int y, int w, int h, EventHandler click)
    {
        var tile = new Tile(this) { Text = title, Bounds = new Rectangle(x, y, w, h), Cursor = Cursors.Hand };
        tile.Click += click;
        Controls.Add(tile);
        return tile;
    }

    private static void Letter(Graphics g, string text, Rectangle rect, Font font, Color color, bool center)
    {
        TextRenderer.DrawText(g, text, font, rect, color, TextFormatFlags.VerticalCenter |
            TextFormatFlags.SingleLine | TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis |
            TextFormatFlags.NoPrefix | (center ? TextFormatFlags.HorizontalCenter : TextFormatFlags.Left));
    }

    private void PaintBackground(Graphics g)
    {
        g.Clear(Ink);
        using (var pen = new Pen(Color.FromArgb(62, 70, 89))) g.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
        using (var brush = new SolidBrush(Orange))
            g.FillPolygon(brush, new Point[] { new Point(13, 15), new Point(13, 31), new Point(26, 23) });
        Letter(g, "导播小窗", new Rectangle(33, 8, 86, 30), bold, TextMain, false);
        int live = view == null ? -1 : Array.IndexOf(KeysByScene, view.live);
        Letter(g, live < 0 ? "○  待机" : "●  播出   " + Names[live], new Rectangle(128, 8, 160, 30),
            body, live < 0 ? Muted : Red, false);
        bool warning = !String.IsNullOrEmpty(notice) && DateTime.UtcNow < noticeUntil;
        string status = warning ? notice : view == null ? "正在连接本机导播台…" : view.label;
        Letter(g, status, new Rectangle(14, 40, 388, 23), body, warning ? Orange : Muted, false);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        PaintBackground(e.Graphics);
    }

    private sealed class Tile : Button
    {
        private readonly FloatingPanel host;
        internal bool Selected, OnAir, Primary;
        internal string Number;

        internal Tile(FloatingPanel owner)
        {
            host = owner;
            FlatStyle = FlatStyle.Flat;
            SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint |
                     ControlStyles.AllPaintingInWmPaint | ControlStyles.ResizeRedraw, true);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            PaintTile(e.Graphics);
        }

        internal void PaintTile(Graphics g)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Ink);
            bool hover = Enabled && Visible && ClientRectangle.Contains(PointToClient(Cursor.Position));
            Color fill = Primary && Enabled ? Orange : Selected ? Color.FromArgb(24, 59, 52) : Color.FromArgb(34, 40, 54);
            if (hover) fill = ControlPaint.Light(fill, .15f);
            Color border = Selected ? Green : Primary && Enabled ? Orange : Color.FromArgb(57, 65, 83);
            Color ink = !Enabled ? Muted : Primary ? Ink : Selected ? Green : TextMain;
            using (var path = new GraphicsPath())
            {
                path.AddArc(1, 1, 10, 10, 180, 90);
                path.AddArc(Width - 12, 1, 10, 10, 270, 90);
                path.AddArc(Width - 12, Height - 12, 10, 10, 0, 90);
                path.AddArc(1, Height - 12, 10, 10, 90, 90);
                path.CloseFigure();
                using (var brush = new SolidBrush(fill)) g.FillPath(brush, path);
                using (var pen = new Pen(border)) g.DrawPath(pen, path);
            }
            if (Number != null)
                Letter(g, Number, new Rectangle(9, 4, 30, 17), host.small, Selected ? Green : Muted, false);
            Rectangle caption = Number == null ? ClientRectangle : new Rectangle(0, 19, Width, 28);
            Letter(g, Text, caption, Primary || Text == "×" ? host.bold : host.body, ink, true);
            if (OnAir) using (var brush = new SolidBrush(Red)) g.FillEllipse(brush, Width - 17, 9, 7, 7);
            if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(g, Rectangle.Inflate(ClientRectangle, -4, -4));
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && !IsDisposed)
        {
            clock.Dispose();
            body.Dispose();
            bold.Dispose();
            small.Dispose();
        }
        base.Dispose(disposing);
    }

    internal static void SelfCheck(string path)
    {
        using (var panel = new FloatingPanel())
        {
            View sample = new JavaScriptSerializer().Deserialize<View>(
                "{\"scene\":\"overview\",\"live\":\"hud\",\"label\":\"模拟演练 · 风间 vs 绯月\",\"ready\":true,\"token\":42,\"revision\":5}");
            panel.Bind(sample);
            panel.SetPinned(true);
            if (!panel.TopMost || !panel.scenes[4].Selected || !panel.scenes[3].OnAir || !panel.take.Enabled
                || !Command(sample, null).Contains("panelTake") || !Command(sample, "pick").Contains("panelScene"))
                throw new InvalidOperationException("Panel state mismatch");
            if (!String.IsNullOrEmpty(path))
            {
                using (var image = new Bitmap(panel.Width, panel.Height))
                using (var canvas = Graphics.FromImage(image))
                {
                    panel.PaintBackground(canvas);
                    foreach (Tile tile in panel.Controls)
                    {
                        using (var part = new Bitmap(tile.Width, tile.Height))
                        using (var g = Graphics.FromImage(part))
                        {
                            tile.PaintTile(g);
                            canvas.DrawImageUnscaled(part, tile.Location);
                        }
                    }
                    image.Save(path, ImageFormat.Png);
                }
            }
            panel.SetPinned(false);
            panel.sending = true;
            panel.Bind(sample);
            if (panel.take.Enabled || panel.TopMost) throw new InvalidOperationException("Pending state mismatch");
            panel.sending = false;
            panel.Bind(null);
            if (panel.take.Enabled) throw new InvalidOperationException("Offline take enabled");
        }
    }
}
