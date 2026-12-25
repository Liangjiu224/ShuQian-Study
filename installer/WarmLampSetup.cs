using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using Microsoft.Win32;

namespace WarmLampInstaller
{
    public class SubReadStream : Stream
    {
        private readonly Stream _baseStream;
        private readonly long _offset;
        private readonly long _length;
        private long _pos;

        public SubReadStream(Stream baseStream, long offset, long length)
        {
            _baseStream = baseStream;
            _offset = offset;
            _length = length;
            _pos = 0;
            _baseStream.Seek(_offset, SeekOrigin.Begin);
        }

        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return _length; } }
        public override long Position
        {
            get { return _pos; }
            set { Seek(value, SeekOrigin.Begin); }
        }

        public override void Flush() { }

        public override int Read(byte[] buffer, int offset, int count)
        {
            long remaining = _length - _pos;
            if (remaining <= 0) return 0;
            if (count > remaining) count = (int)remaining;
            _baseStream.Seek(_offset + _pos, SeekOrigin.Begin);
            int read = _baseStream.Read(buffer, offset, count);
            _pos += read;
            return read;
        }

        public override long Seek(long offset, SeekOrigin origin)
        {
            long next = _pos;
            if (origin == SeekOrigin.Begin) next = offset;
            else if (origin == SeekOrigin.Current) next = _pos + offset;
            else if (origin == SeekOrigin.End) next = _length + offset;
            if (next < 0) next = 0;
            if (next > _length) next = _length;
            _pos = next;
            _baseStream.Seek(_offset + _pos, SeekOrigin.Begin);
            return _pos;
        }

        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
    }

    public class SetupApp : Application
    {
        public const string AppId = "WarmLampStudy";
        public const string DisplayName = "舒芊 (ShuQian)";
        public const string ShortName = "舒芊";
        public const string ExeName = "ShuQian.exe";
        public const string AppVersion = "3.3.5";
        public const string MagicFooter = "WLMPZIP1";

        [STAThread]
        public static void Main(string[] args)
        {
            bool uninstallMode = string.Equals(System.IO.Path.GetFileName(
                Process.GetCurrentProcess().MainModule.FileName), "Uninstall.exe", StringComparison.OrdinalIgnoreCase);
            string uninstallTarget = "";
            string previewShotPath = "";
            string previewState = "";
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], "--uninstall", StringComparison.OrdinalIgnoreCase))
                {
                    uninstallMode = true;
                }
                else if (string.Equals(args[i], "--target", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    uninstallTarget = args[++i];
                }
                else if (string.Equals(args[i], "--preview-shot", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    previewShotPath = args[++i];
                }
                else if (string.Equals(args[i], "--preview-state", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    previewState = (args[++i] ?? "").Trim().ToLowerInvariant();
                }
            }

            if (previewState == "uninstall") uninstallMode = true;

            var app = new SetupApp();
            var win = new MainSetupWindow(uninstallMode, uninstallTarget, previewState);
            if (!string.IsNullOrWhiteSpace(previewShotPath))
            {
                win.RenderPreviewScreenshot(previewShotPath);
                return;
            }
            app.Run(win);
        }
    }

    public class MainSetupWindow : Window
    {
        [DllImport("shell32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern void SHChangeNotify(uint wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

        private readonly bool _uninstallMode;
        private readonly string _uninstallTarget;

        // Warm-Paper Clean Whitespace (方案 C · 暖纸米白清爽留白风) Palette
        private static readonly Color PaperColor = Color.FromRgb(0xFA, 0xF7, 0xF2);
        private static readonly Color LeftTintColor = Color.FromRgb(0xF4, 0xEF, 0xE6);
        private static readonly Color RightBgColor = Color.FromRgb(0xFF, 0xFF, 0xFF);
        private static readonly Color InputBgColor = Color.FromRgb(0xFC, 0xFB, 0xF8);
        private static readonly Color BorderColor = Color.FromRgb(0xE5, 0xDD, 0xD1);
        private static readonly Color BorderHoverColor = Color.FromRgb(0xCB, 0xBB, 0xA6);
        private static readonly Color DividerColor = Color.FromRgb(0xEF, 0xE9, 0xDF);
        private static readonly Color TrackColor = Color.FromRgb(0xEC, 0xE4, 0xD8);
        private static readonly Color InkColor = Color.FromRgb(0x29, 0x22, 0x1D);
        private static readonly Color Ink2Color = Color.FromRgb(0x6B, 0x60, 0x56);
        private static readonly Color Ink3Color = Color.FromRgb(0x9A, 0x8E, 0x82);
        private static readonly Color AccentColor = Color.FromRgb(0xB4, 0x60, 0x3E);
        private static readonly Color AccentHoverColor = Color.FromRgb(0x96, 0x49, 0x2B);
        private static readonly Color AccentSoftColor = Color.FromRgb(0xF6, 0xEA, 0xE3);
        private static readonly Color OkColor = Color.FromRgb(0x43, 0x7A, 0x5C);
        private static readonly Color OkSoftColor = Color.FromRgb(0xEA, 0xF3, 0xED);
        private static readonly Color ErrColor = Color.FromRgb(0xB8, 0x4A, 0x39);

        private ContentControl _bodyHost;
        private TextBox _pathBox;
        private TextBlock _diskInfoText;
        private CheckBox _desktopShortcutCb;
        private CheckBox _startMenuShortcutCb;
        private CheckBox _keepUserDataCb;
        private ColumnDefinition _filled;
        private ColumnDefinition _unfilled;
        private const string ManifestHeader = "WarmLampStudy installed files v1";
        private const string RegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + SetupApp.AppId;
        private const string InstallManifest = "warmlamp-installed-files.txt";
        private TextBlock _progressLabel;
        private TextBlock _progressPercentText;
        private bool _isBusy = false;

        public MainSetupWindow(bool uninstallMode, string uninstallTarget, string previewState = "")
        {
            _uninstallMode = uninstallMode;
            _uninstallTarget = uninstallTarget;

            Title = uninstallMode ? "卸载舒芊" : "安装舒芊 · ShuQian";
            Width = 736;
            Height = 472;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            ResizeMode = ResizeMode.NoResize;
            FontFamily = new FontFamily("Microsoft YaHei UI, Segoe UI");
            UseLayoutRounding = true;
            SnapsToDevicePixels = true;
            TextOptions.SetTextFormattingMode(this, TextFormattingMode.Display);
            TextOptions.SetTextRenderingMode(this, TextRenderingMode.ClearType);
            RenderOptions.SetBitmapScalingMode(this, BitmapScalingMode.HighQuality);

            Closing += (s, e) => { if (_isBusy) e.Cancel = true; };
            Content = BuildShell();

            if (previewState == "progress")
            {
                ShowProgressView("正在解压「舒芊」核心程序...");
                SetProgress(68, "正在安装组件 (102/150)...");
            }
            else if (previewState == "complete")
            {
                ShowCompleteView(GetDefaultInstallPath(), false);
            }
            else if (_uninstallMode)
            {
                ShowUninstallConfigView();
            }
            else
            {
                ShowInstallConfigView();
            }
        }

        public void RenderPreviewScreenshot(string outPath)
        {
            var root = Content as FrameworkElement;
            if (root == null) return;
            Content = null;
            var host = new Border
            {
                Width = Width,
                Height = Height,
                Background = new SolidColorBrush(Color.FromRgb(0xEA, 0xE6, 0xDF)),
                Child = root
            };
            host.Measure(new Size(Width, Height));
            host.Arrange(new Rect(0, 0, Width, Height));
            host.UpdateLayout();

            var rtb = new RenderTargetBitmap((int)Math.Round(Width * 2), (int)Math.Round(Height * 2), 192, 192, PixelFormats.Pbgra32);
            rtb.Render(host);
            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(rtb));
            string dir = System.IO.Path.GetDirectoryName(outPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            using (var fs = File.Create(outPath))
            {
                encoder.Save(fs);
            }
        }

        private static BitmapImage LoadEmbeddedImage(string resourceName)
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                using (var stream = asm.GetManifestResourceStream(resourceName))
                {
                    if (stream == null) return null;
                    var bmp = new BitmapImage();
                    bmp.BeginInit();
                    bmp.CacheOption = BitmapCacheOption.OnLoad;
                    bmp.StreamSource = stream;
                    bmp.EndInit();
                    bmp.Freeze();
                    return bmp;
                }
            }
            catch
            {
                return null;
            }
        }

        private static BitmapImage LoadEmbeddedJournalBg()
        {
            return LoadEmbeddedImage("WarmLampJournalBg.jpg");
        }

        private void SetBodyContent(UIElement content, bool animate = true)
        {
            _bodyHost.Content = content;
            if (!animate || !IsLoaded) return;
            try
            {
                content.Opacity = 0;
                var anim = new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(320))
                {
                    EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
                };
                content.BeginAnimation(UIElement.OpacityProperty, anim);
            }
            catch { }
        }

        private CheckBox MakeCleanCheckBox(string text, bool isChecked)
        {
            var cb = new CheckBox
            {
                Content = text,
                IsChecked = isChecked,
                FontSize = 13,
                Foreground = new SolidColorBrush(InkColor),
                Cursor = Cursors.Hand,
                VerticalContentAlignment = VerticalAlignment.Center
            };

            var template = new ControlTemplate(typeof(CheckBox));
            var row = new FrameworkElementFactory(typeof(StackPanel));
            row.SetValue(StackPanel.OrientationProperty, Orientation.Horizontal);

            var box = new FrameworkElementFactory(typeof(Border));
            box.Name = "chkBox";
            box.SetValue(FrameworkElement.WidthProperty, 16.0);
            box.SetValue(FrameworkElement.HeightProperty, 16.0);
            box.SetValue(Border.CornerRadiusProperty, new CornerRadius(4.5));
            box.SetValue(Border.BackgroundProperty, new SolidColorBrush(RightBgColor));
            box.SetValue(Border.BorderBrushProperty, new SolidColorBrush(BorderHoverColor));
            box.SetValue(Border.BorderThicknessProperty, new Thickness(1.4));
            box.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);

            var tick = new FrameworkElementFactory(typeof(TextBlock));
            tick.Name = "chkTick";
            tick.SetValue(TextBlock.TextProperty, "✓");
            tick.SetValue(TextBlock.FontSizeProperty, 10.5);
            tick.SetValue(TextBlock.FontWeightProperty, FontWeights.Bold);
            tick.SetValue(TextBlock.ForegroundProperty, new SolidColorBrush(Colors.White));
            tick.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            tick.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            tick.SetValue(UIElement.VisibilityProperty, Visibility.Collapsed);
            box.AppendChild(tick);

            var cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(FrameworkElement.MarginProperty, new Thickness(8, 0, 0, 0));
            cp.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);

            row.AppendChild(box);
            row.AppendChild(cp);
            template.VisualTree = row;

            var checkedTrigger = new Trigger { Property = System.Windows.Controls.Primitives.ToggleButton.IsCheckedProperty, Value = true };
            checkedTrigger.Setters.Add(new Setter(Border.BackgroundProperty, new SolidColorBrush(AccentColor), "chkBox"));
            checkedTrigger.Setters.Add(new Setter(Border.BorderBrushProperty, new SolidColorBrush(AccentColor), "chkBox"));
            checkedTrigger.Setters.Add(new Setter(UIElement.VisibilityProperty, Visibility.Visible, "chkTick"));
            template.Triggers.Add(checkedTrigger);

            cb.Template = template;
            return cb;
        }

        private UIElement BuildShell()
        {
            var outerGrid = new Grid { Margin = new Thickness(18), UseLayoutRounding = true };

            // Sibling soft ambient shadow so ClearType text inside the shell stays razor-sharp
            var windowShadow = new Border
            {
                CornerRadius = new CornerRadius(20),
                Background = new SolidColorBrush(RightBgColor),
                IsHitTestVisible = false,
                Effect = new DropShadowEffect
                {
                    Color = Color.FromRgb(0x3A, 0x2A, 0x1C),
                    Opacity = 0.16,
                    BlurRadius = 26,
                    ShadowDepth = 7,
                    Direction = 270
                }
            };
            outerGrid.Children.Add(windowShadow);

            var card = new Border
            {
                CornerRadius = new CornerRadius(20),
                Background = new SolidColorBrush(RightBgColor),
                BorderBrush = new SolidColorBrush(BorderColor),
                BorderThickness = new Thickness(1.2),
                UseLayoutRounding = true
            };

            var clipGrid = new Grid { ClipToBounds = true };
            clipGrid.SizeChanged += (s, e) =>
            {
                clipGrid.Clip = new RectangleGeometry(new Rect(0, 0, e.NewSize.Width, e.NewSize.Height), 19, 19);
            };

            // Two-column Plan C split: Left 232px Warm-Paper Botanical Showcase + Right Pure White Workspace
            var splitGrid = new Grid();
            splitGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(232) });
            splitGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            // LEFT COLUMN: Warm-Paper Showcase
            var leftPane = new Border
            {
                Background = new SolidColorBrush(LeftTintColor),
                BorderBrush = new SolidColorBrush(DividerColor),
                BorderThickness = new Thickness(0, 0, 1, 0)
            };
            leftPane.MouseLeftButtonDown += (s, e) =>
            {
                if (e.LeftButton != MouseButtonState.Pressed) return;
                e.Handled = true;
                DragMove();
            };

            var leftLayers = new Grid { ClipToBounds = true };

            var bgBmp = LoadEmbeddedJournalBg();
            if (bgBmp != null)
            {
                int pw = bgBmp.PixelWidth;
                int ph = bgBmp.PixelHeight;
                if (pw > 100 && ph > 100)
                {
                    int brW = (int)(pw * 0.44);
                    int brH = (int)(ph * 0.56);
                    var botRightCrop = new CroppedBitmap(bgBmp, new Int32Rect(pw - brW, ph - brH, brW, brH));
                    botRightCrop.Freeze();
                    var brMask = new RadialGradientBrush
                    {
                        Center = new Point(0.84, 0.84),
                        GradientOrigin = new Point(0.84, 0.84),
                        RadiusX = 0.88,
                        RadiusY = 0.88,
                        GradientStops = new GradientStopCollection
                        {
                            new GradientStop(Color.FromArgb(0xFF, 0, 0, 0), 0.0),
                            new GradientStop(Color.FromArgb(0xDD, 0, 0, 0), 0.55),
                            new GradientStop(Color.FromArgb(0x00, 0, 0, 0), 1.0)
                        }
                    };
                    leftLayers.Children.Add(new Image
                    {
                        Source = botRightCrop,
                        Stretch = Stretch.Uniform,
                        Width = 228,
                        HorizontalAlignment = HorizontalAlignment.Right,
                        VerticalAlignment = VerticalAlignment.Bottom,
                        Margin = new Thickness(0, 0, -6, -6),
                        Opacity = 0.46,
                        OpacityMask = brMask,
                        IsHitTestVisible = false
                    });
                }
            }

            var leftContent = new DockPanel { LastChildFill = true, Margin = new Thickness(24, 24, 20, 22) };

            var topBrand = new StackPanel();
            var logo = BuildGinkgoLogo(46);
            logo.HorizontalAlignment = HorizontalAlignment.Left;
            topBrand.Children.Add(logo);

            var titleRow = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                Margin = new Thickness(0, 14, 0, 0),
                VerticalAlignment = VerticalAlignment.Center
            };
            titleRow.Children.Add(new TextBlock
            {
                Text = _uninstallMode ? "卸载 舒芊" : "舒芊",
                FontSize = 19.5,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(InkColor)
            });
            var versionTag = new Border
            {
                CornerRadius = new CornerRadius(10),
                Background = new SolidColorBrush(RightBgColor),
                BorderBrush = new SolidColorBrush(BorderColor),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(8, 2, 8, 2),
                Margin = new Thickness(8, 0, 0, 0),
                VerticalAlignment = VerticalAlignment.Center,
                Child = new TextBlock
                {
                    Text = _uninstallMode ? "安全卸载" : "v" + SetupApp.AppVersion,
                    FontSize = 11,
                    FontWeight = FontWeights.SemiBold,
                    Foreground = new SolidColorBrush(AccentHoverColor)
                }
            };
            titleRow.Children.Add(versionTag);
            topBrand.Children.Add(titleRow);

            topBrand.Children.Add(new TextBlock
            {
                Text = "ShuQian\nAI 视觉苏格拉底伴学书桌",
                FontSize = 12,
                Foreground = new SolidColorBrush(Ink2Color),
                LineHeight = 19,
                Margin = new Thickness(0, 6, 0, 0)
            });

            DockPanel.SetDock(topBrand, Dock.Top);
            leftContent.Children.Add(topBrand);

            var bottomNote = new TextBlock
            {
                Text = _uninstallMode ? "安全清理本机组件" : "简约留白 · 舒朗护眼",
                FontSize = 11.2,
                Foreground = new SolidColorBrush(Ink3Color),
                VerticalAlignment = VerticalAlignment.Bottom
            };
            leftContent.Children.Add(bottomNote);

            leftLayers.Children.Add(leftContent);
            leftPane.Child = leftLayers;
            Grid.SetColumn(leftPane, 0);
            splitGrid.Children.Add(leftPane);

            // RIGHT COLUMN: Pure White Zero-Noise Workspace
            var rightPane = new Border { Background = new SolidColorBrush(RightBgColor) };
            var rightDock = new DockPanel { LastChildFill = true };

            var rightHeader = new Grid
            {
                Height = 46,
                Background = Brushes.Transparent,
                Margin = new Thickness(26, 10, 18, 0)
            };
            var winBtns = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                HorizontalAlignment = HorizontalAlignment.Right,
                VerticalAlignment = VerticalAlignment.Center
            };
            var minBtn = MakeCircleIconButton("—", Ink2Color, DividerColor);
            minBtn.Click += (s, e) => WindowState = WindowState.Minimized;
            var closeBtn = MakeCircleIconButton("✕", Ink2Color, Color.FromRgb(0xF7, 0xDF, 0xDB));
            closeBtn.Margin = new Thickness(6, 0, 0, 0);
            closeBtn.Click += (s, e) => { if (!_isBusy) Close(); };
            winBtns.Children.Add(minBtn);
            winBtns.Children.Add(closeBtn);
            rightHeader.Children.Add(winBtns);
            rightHeader.MouseLeftButtonDown += (s, e) =>
            {
                if (winBtns.IsMouseOver || e.LeftButton != MouseButtonState.Pressed) return;
                e.Handled = true;
                DragMove();
            };
            DockPanel.SetDock(rightHeader, Dock.Top);
            rightDock.Children.Add(rightHeader);

            _bodyHost = new ContentControl
            {
                HorizontalContentAlignment = HorizontalAlignment.Stretch,
                VerticalContentAlignment = VerticalAlignment.Stretch,
                Margin = new Thickness(28, 4, 28, 26)
            };
            rightDock.Children.Add(_bodyHost);

            rightPane.Child = rightDock;
            Grid.SetColumn(rightPane, 1);
            splitGrid.Children.Add(rightPane);

            clipGrid.Children.Add(splitGrid);
            card.Child = clipGrid;
            outerGrid.Children.Add(card);
            return outerGrid;
        }

        private Border BuildGinkgoLogo(double size)
        {
            var container = new Border
            {
                Width = size,
                Height = size,
                CornerRadius = new CornerRadius(12),
                ClipToBounds = true,
                BorderBrush = new SolidColorBrush(Color.FromArgb(0x88, 0xCE, 0xAC, 0x76)),
                BorderThickness = new Thickness(1.0),
                Background = new SolidColorBrush(Color.FromRgb(0xFE, 0xF8, 0xEA))
            };

            var iconBmp = LoadEmbeddedImage("ShuQianAppIcon.png");
            if (iconBmp != null)
            {
                var img = new Image
                {
                    Source = iconBmp,
                    Stretch = Stretch.UniformToFill
                };
                RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);
                container.Child = img;
                return container;
            }

            var inkBrush = new SolidColorBrush(Color.FromRgb(0xC9, 0x8A, 0x2F));
            var canvas = new Canvas { Width = 64, Height = 64 };
            var book = new System.Windows.Shapes.Path
            {
                Data = Geometry.Parse("M 10,46 C 18,42 26,43 32,49 C 38,43 46,42 54,46 M 14,43 L 15,34 C 22,32 29,34 32,38 C 35,34 42,32 49,34 L 50,43"),
                Stroke = inkBrush,
                StrokeThickness = 2.2,
                StrokeStartLineCap = PenLineCap.Round,
                StrokeEndLineCap = PenLineCap.Round,
                StrokeLineJoin = PenLineJoin.Round
            };
            canvas.Children.Add(book);
            var leaf = new System.Windows.Shapes.Path
            {
                Data = Geometry.Parse("M 31,42 C 33.5,36.5 35,32 34,27.5 C 26,28 20.5,27 20,24 C 19.5,20 25,14 31,14 C 32,16 32.8,18.2 33.2,20.5 C 33,16.5 33,13 34.5,12 C 38.8,11.5 44.5,15.5 47.8,20.8 C 49.2,24 48.8,26.2 45.5,26.8 C 41.8,27.2 38,27.5 34,27.5"),
                Stroke = inkBrush,
                StrokeThickness = 2.0,
                StrokeStartLineCap = PenLineCap.Round,
                StrokeEndLineCap = PenLineCap.Round,
                StrokeLineJoin = PenLineJoin.Round
            };
            canvas.Children.Add(leaf);
            var vb = new Viewbox { Child = canvas, Stretch = Stretch.Uniform, Margin = new Thickness(1) };
            container.Child = vb;
            return container;
        }

        private Button MakeCircleIconButton(string text, Color fg, Color hoverBg)
        {
            var btn = new Button
            {
                Content = text,
                Width = 28,
                Height = 28,
                FontSize = 12,
                Foreground = new SolidColorBrush(fg),
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                Cursor = Cursors.Hand
            };
            var template = new ControlTemplate(typeof(Button));
            var borderFactory = new FrameworkElementFactory(typeof(Border));
            borderFactory.Name = "bd";
            borderFactory.SetValue(Border.CornerRadiusProperty, new CornerRadius(14));
            borderFactory.SetValue(Border.BackgroundProperty, new SolidColorBrush(Colors.Transparent));
            borderFactory.SetValue(Border.BorderBrushProperty, new SolidColorBrush(Colors.Transparent));
            borderFactory.SetValue(Border.BorderThicknessProperty, new Thickness(0));
            var cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            borderFactory.AppendChild(cp);
            template.VisualTree = borderFactory;

            var trigger = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
            trigger.Setters.Add(new Setter(Border.BackgroundProperty, new SolidColorBrush(hoverBg), "bd"));
            template.Triggers.Add(trigger);
            btn.Template = template;
            return btn;
        }

        private Button MakePillButton(string text, bool primary, double width = 0, Color? primaryColorOverride = null)
        {
            Color pColor = primaryColorOverride.HasValue ? primaryColorOverride.Value : AccentColor;
            var bg = primary ? pColor : RightBgColor;
            var hover = primary ? (primaryColorOverride.HasValue ? Color.FromRgb(0x9E, 0x39, 0x29) : AccentHoverColor) : PaperColor;
            var fg = primary ? Colors.White : InkColor;
            var border = primary ? pColor : BorderColor;

            var btn = new Button
            {
                Content = text,
                Height = 40,
                Padding = new Thickness(22, 0, 22, 0),
                FontSize = 13.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(fg),
                Cursor = Cursors.Hand
            };
            if (width > 0) btn.Width = width;

            var template = new ControlTemplate(typeof(Button));
            var bd = new FrameworkElementFactory(typeof(Border));
            bd.Name = "pill";
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(20));
            bd.SetValue(Border.BackgroundProperty, new SolidColorBrush(bg));
            bd.SetValue(Border.BorderBrushProperty, new SolidColorBrush(border));
            bd.SetValue(Border.BorderThicknessProperty, new Thickness(primary ? 0 : 1.2));
            bd.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Control.PaddingProperty));
            var cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            template.VisualTree = bd;

            var hoverTrigger = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
            hoverTrigger.Setters.Add(new Setter(Border.BackgroundProperty, new SolidColorBrush(hover), "pill"));
            template.Triggers.Add(hoverTrigger);

            var disTrigger = new Trigger { Property = UIElement.IsEnabledProperty, Value = false };
            disTrigger.Setters.Add(new Setter(UIElement.OpacityProperty, 0.55, "pill"));
            template.Triggers.Add(disTrigger);

            btn.Template = template;
            return btn;
        }

        private static string GetDefaultInstallPath()
        {
            // 1. If already installed previously on this PC, remember that path for seamless upgrades
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + SetupApp.AppId))
                {
                    string existing = key != null ? key.GetValue("InstallLocation") as string : null;
                    if (!string.IsNullOrWhiteSpace(existing))
                    {
                        string normalized = NormalizeInstallPath(existing);
                        string root = System.IO.Path.GetPathRoot(normalized);
                        var d = new DriveInfo(root);
                        if (d.IsReady) return normalized;
                    }
                }
            }
            catch { }

            // 2. Prefer a ready fixed non-system drive (e.g., D:\WarmLamp) so C: drive stays clean
            try
            {
                string sysRoot = (System.IO.Path.GetPathRoot(Environment.SystemDirectory) ?? "C:\\").ToUpperInvariant();
                const long minFreeBytes = 500L * 1024 * 1024;
                var candidates = DriveInfo.GetDrives()
                    .Where(d => d.DriveType == DriveType.Fixed && d.IsReady)
                    .Where(d => !string.Equals(d.Name.ToUpperInvariant(), sysRoot, StringComparison.OrdinalIgnoreCase))
                    .Where(d => d.AvailableFreeSpace >= minFreeBytes)
                    .OrderBy(d => string.Equals(d.Name.ToUpperInvariant(), "D:\\", StringComparison.OrdinalIgnoreCase) ? 0 : 1)
                    .ThenBy(d => d.Name, StringComparer.OrdinalIgnoreCase)
                    .ToList();

                if (candidates.Count > 0)
                {
                    return System.IO.Path.Combine(candidates[0].Name, "ShuQian");
                }
            }
            catch { }

            // 3. Fallback only for single-drive (C:-only) laptops
            return System.IO.Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs",
                "ShuQian");
        }

        private static string NormalizeInstallPath(string input)
        {
            if (string.IsNullOrWhiteSpace(input))
                throw new ArgumentException("请填写安装目录，或点击「更改路径」选择文件夹。");
            string raw = input.Trim().Replace('/', '\\');
            if (raw.Length < 3 || raw[1] != ':' || raw[2] != '\\' || !char.IsLetter(raw[0]))
                throw new ArgumentException("请输入带盘符的完整本地路径，例如 D:\\Apps\\ShuQian。");
            if (raw.Substring(3).Split('\\').Any(part => part.IndexOfAny(System.IO.Path.GetInvalidFileNameChars()) >= 0))
                throw new ArgumentException("安装目录含有无效字符，请重新选择文件夹。");
            string full = System.IO.Path.GetFullPath(raw);
            string root = System.IO.Path.GetPathRoot(full);
            full = full.TrimEnd('\\');
            if (full.Length <= root.Length - 1)
                throw new ArgumentException("请选择磁盘下的专用文件夹，不能直接安装到磁盘根目录。");
            if (!Directory.Exists(root))
                throw new ArgumentException("所选磁盘不存在或尚未就绪，请更换盘符。");
            if (File.Exists(full))
                throw new ArgumentException("安装位置已被同名文件占用，请选择文件夹。");
            return full;
        }

        private void UpdateDiskSpaceLabel()
        {
            if (_pathBox == null || _diskInfoText == null) return;
            try
            {
                string full = NormalizeInstallPath(_pathBox.Text);
                var drive = new DriveInfo(System.IO.Path.GetPathRoot(full));
                double freeGb = drive.AvailableFreeSpace / (1024.0 * 1024.0 * 1024.0);
                _diskInfoText.Text = string.Format("可用 {0:F1} GB / 需 260 MB", freeGb);
                _diskInfoText.Foreground = new SolidColorBrush(Ink3Color);
            }
            catch (Exception ex)
            {
                _diskInfoText.Text = PathError(ex);
                _diskInfoText.Foreground = new SolidColorBrush(ErrColor);
            }
        }

        private static string PathError(Exception ex)
        {
            return ex is PathTooLongException ? "安装路径太长，请选择较短的目录，例如 D:\\ShuQian。" : ex.Message;
        }

        private void ShowInstallConfigView()
        {
            var layout = new DockPanel { LastChildFill = false };

            // Top clean heading + subtitle
            var intro = new StackPanel { Margin = new Thickness(0, 0, 0, 22) };
            intro.Children.Add(new TextBlock
            {
                Text = "准备安装",
                FontSize = 17,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(InkColor)
            });
            intro.Children.Add(new TextBlock
            {
                Text = "选择程序存放目录，片刻即可开始陪伴学习",
                FontSize = 12.5,
                Foreground = new SolidColorBrush(Ink2Color),
                Margin = new Thickness(0, 4, 0, 0)
            });
            DockPanel.SetDock(intro, Dock.Top);
            layout.Children.Add(intro);

            // Install path block
            var pathBlock = new StackPanel { Margin = new Thickness(0, 0, 0, 18) };
            var labelRow = new Grid { Margin = new Thickness(0, 0, 0, 8) };
            labelRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            labelRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            var dirLabel = new TextBlock
            {
                Text = "安装目录",
                FontSize = 12.8,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(InkColor)
            };
            Grid.SetColumn(dirLabel, 0);
            labelRow.Children.Add(dirLabel);

            _diskInfoText = new TextBlock
            {
                FontSize = 11.8,
                Foreground = new SolidColorBrush(Ink3Color),
                VerticalAlignment = VerticalAlignment.Center
            };
            Grid.SetColumn(_diskInfoText, 1);
            labelRow.Children.Add(_diskInfoText);
            pathBlock.Children.Add(labelRow);

            var pathRow = new Grid();
            pathRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            pathRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            var pathBorder = new Border
            {
                CornerRadius = new CornerRadius(11),
                Background = new SolidColorBrush(InputBgColor),
                BorderBrush = new SolidColorBrush(BorderColor),
                BorderThickness = new Thickness(1.2),
                Padding = new Thickness(12, 0, 12, 0),
                Height = 38
            };
            _pathBox = new TextBox
            {
                Text = GetDefaultInstallPath(),
                BorderThickness = new Thickness(0),
                Background = Brushes.Transparent,
                VerticalContentAlignment = VerticalAlignment.Center,
                FontSize = 13.2,
                Foreground = new SolidColorBrush(InkColor)
            };
            _pathBox.TextChanged += (s, e) => UpdateDiskSpaceLabel();
            pathBorder.Child = _pathBox;
            Grid.SetColumn(pathBorder, 0);
            pathRow.Children.Add(pathBorder);
            UpdateDiskSpaceLabel();

            var browseBtn = MakePillButton("更改", false);
            browseBtn.Height = 38;
            browseBtn.FontSize = 12.8;
            browseBtn.Padding = new Thickness(16, 0, 16, 0);
            browseBtn.Margin = new Thickness(8, 0, 0, 0);
            browseBtn.Click += (s, e) =>
            {
                using (var dlg = new System.Windows.Forms.FolderBrowserDialog())
                {
                    dlg.Description = "选择「舒芊」的安装目录";
                    dlg.ShowNewFolderButton = true;
                    if (Directory.Exists(_pathBox.Text)) dlg.SelectedPath = _pathBox.Text;
                    if (dlg.ShowDialog() == System.Windows.Forms.DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.SelectedPath))
                    {
                        string chosen = dlg.SelectedPath;
                        if (!string.Equals(System.IO.Path.GetFileName(chosen), "ShuQian", StringComparison.OrdinalIgnoreCase))
                        {
                            chosen = System.IO.Path.Combine(chosen, "ShuQian");
                        }
                        _pathBox.Text = chosen;
                    }
                }
            };
            Grid.SetColumn(browseBtn, 1);
            pathRow.Children.Add(browseBtn);
            pathBlock.Children.Add(pathRow);

            DockPanel.SetDock(pathBlock, Dock.Top);
            layout.Children.Add(pathBlock);

            // Subtle divider + clean custom checkboxes
            var optBar = new Border
            {
                BorderBrush = new SolidColorBrush(DividerColor),
                BorderThickness = new Thickness(0, 1, 0, 0),
                Padding = new Thickness(0, 16, 0, 0)
            };
            var optStack = new StackPanel { Orientation = Orientation.Horizontal };
            _desktopShortcutCb = MakeCleanCheckBox("创建桌面快捷方式", true);
            _desktopShortcutCb.Margin = new Thickness(0, 0, 24, 0);
            _startMenuShortcutCb = MakeCleanCheckBox("添加到开始菜单", true);
            optStack.Children.Add(_desktopShortcutCb);
            optStack.Children.Add(_startMenuShortcutCb);
            optBar.Child = optStack;

            DockPanel.SetDock(optBar, Dock.Top);
            layout.Children.Add(optBar);

            // Bottom action row pinned cleanly to bottom of workspace
            var footer = new Grid { VerticalAlignment = VerticalAlignment.Bottom };
            footer.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            footer.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            var footerHint = new TextBlock
            {
                Text = "离线解压 · 完整卸载",
                FontSize = 11.8,
                Foreground = new SolidColorBrush(Ink3Color),
                VerticalAlignment = VerticalAlignment.Center
            };
            Grid.SetColumn(footerHint, 0);
            footer.Children.Add(footerHint);

            var installBtn = MakePillButton("开始安装", true);
            installBtn.Height = 40;
            installBtn.Padding = new Thickness(26, 0, 26, 0);
            installBtn.FontSize = 13.8;
            installBtn.Click += async (s, e) => await StartInstallationAsync();
            Grid.SetColumn(installBtn, 1);
            footer.Children.Add(installBtn);

            DockPanel.SetDock(footer, Dock.Bottom);
            layout.Children.Add(footer);

            SetBodyContent(layout, false);
        }

        private void ShowProgressView(string initialMessage)
        {
            var outer = new Grid();
            var card = new Border
            {
                CornerRadius = new CornerRadius(14),
                Background = new SolidColorBrush(PaperColor),
                BorderBrush = new SolidColorBrush(BorderColor),
                BorderThickness = new Thickness(1.2),
                Padding = new Thickness(24, 26, 24, 24),
                VerticalAlignment = VerticalAlignment.Center
            };

            var inner = new StackPanel();
            var topRow = new Grid { Margin = new Thickness(0, 0, 0, 14) };
            topRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            topRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            _progressLabel = new TextBlock
            {
                Text = initialMessage,
                FontSize = 14.2,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(InkColor),
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            Grid.SetColumn(_progressLabel, 0);
            topRow.Children.Add(_progressLabel);

            _progressPercentText = new TextBlock
            {
                Text = "0%",
                FontSize = 13,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(AccentColor),
                Margin = new Thickness(12, 0, 0, 0),
                VerticalAlignment = VerticalAlignment.Center
            };
            Grid.SetColumn(_progressPercentText, 1);
            topRow.Children.Add(_progressPercentText);
            inner.Children.Add(topRow);

            var track = new Border
            {
                Height = 8,
                CornerRadius = new CornerRadius(4),
                Background = new SolidColorBrush(TrackColor),
                ClipToBounds = true
            };
            var trackGrid = new Grid();
            _filled = new ColumnDefinition { Width = new GridLength(0, GridUnitType.Star) };
            _unfilled = new ColumnDefinition { Width = new GridLength(100, GridUnitType.Star) };
            trackGrid.ColumnDefinitions.Add(_filled);
            trackGrid.ColumnDefinitions.Add(_unfilled);
            var progressFill = new Border
            {
                CornerRadius = new CornerRadius(4),
                Background = new SolidColorBrush(AccentColor)
            };
            trackGrid.Children.Add(progressFill);
            track.Child = trackGrid;
            inner.Children.Add(track);

            inner.Children.Add(new TextBlock
            {
                Text = "片刻就好，正在安静为您安置好书桌…",
                FontSize = 12,
                Foreground = new SolidColorBrush(Ink3Color),
                Margin = new Thickness(0, 18, 0, 0),
                HorizontalAlignment = HorizontalAlignment.Center
            });

            card.Child = inner;
            outer.Children.Add(card);
            SetBodyContent(outer, true);
        }

        private void SetProgress(double percent, string message)
        {
            Dispatcher.Invoke(() =>
            {
                double clamped = Math.Max(0, Math.Min(100, percent));
                _filled.Width = new GridLength(clamped, GridUnitType.Star);
                _unfilled.Width = new GridLength(100 - clamped, GridUnitType.Star);
                if (_progressLabel != null) _progressLabel.Text = message;
                if (_progressPercentText != null) _progressPercentText.Text = string.Format("{0:F0}%", clamped);
            });
        }

        private void ShowCompleteView(string installedDir, bool isUninstall)
        {
            var stack = new StackPanel
            {
                VerticalAlignment = VerticalAlignment.Center,
                HorizontalAlignment = HorizontalAlignment.Center
            };

            var badge = new Border
            {
                Width = 54,
                Height = 54,
                CornerRadius = new CornerRadius(27),
                Background = new SolidColorBrush(OkSoftColor),
                HorizontalAlignment = HorizontalAlignment.Center,
                Margin = new Thickness(0, 0, 0, 14),
                Child = new TextBlock
                {
                    Text = "✓",
                    FontSize = 24,
                    FontWeight = FontWeights.Bold,
                    Foreground = new SolidColorBrush(OkColor),
                    HorizontalAlignment = HorizontalAlignment.Center,
                    VerticalAlignment = VerticalAlignment.Center
                }
            };
            stack.Children.Add(badge);

            stack.Children.Add(new TextBlock
            {
                Text = isUninstall ? "已安全卸载 舒芊" : "安装完成，欢迎来到舒芊",
                FontSize = 18,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(InkColor),
                HorizontalAlignment = HorizontalAlignment.Center,
                Margin = new Thickness(0, 0, 0, 6)
            });

            stack.Children.Add(new TextBlock
            {
                Text = isUninstall
                    ? "程序文件与快捷方式已清理干净。"
                    : "已安置到：" + installedDir,
                FontSize = 12.5,
                Foreground = new SolidColorBrush(Ink2Color),
                TextWrapping = TextWrapping.Wrap,
                TextAlignment = TextAlignment.Center,
                MaxWidth = 380,
                Margin = new Thickness(0, 0, 0, 26)
            });

            var btnRow = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                HorizontalAlignment = HorizontalAlignment.Center
            };

            if (!isUninstall)
            {
                var launchBtn = MakePillButton("立即打开 舒芊", true);
                launchBtn.Click += (s, e) =>
                {
                    try
                    {
                        string exePath = System.IO.Path.Combine(installedDir, SetupApp.ExeName);
                        if (File.Exists(exePath))
                        {
                            Process.Start(new ProcessStartInfo
                            {
                                FileName = exePath,
                                WorkingDirectory = installedDir,
                                UseShellExecute = true
                            });
                        }
                    }
                    catch { }
                    Close();
                };
                btnRow.Children.Add(launchBtn);

                var doneBtn = MakePillButton("稍后再说", false);
                doneBtn.Margin = new Thickness(10, 0, 0, 0);
                doneBtn.Click += (s, e) => Close();
                btnRow.Children.Add(doneBtn);
            }
            else
            {
                var closeBtn = MakePillButton("完成并关闭", true);
                closeBtn.Click += (s, e) => Close();
                btnRow.Children.Add(closeBtn);
            }

            stack.Children.Add(btnRow);
            SetBodyContent(stack, true);
        }

        private void ShowErrorView(string message)
        {
            var outer = new Grid();
            var card = new Border
            {
                CornerRadius = new CornerRadius(14),
                Background = new SolidColorBrush(PaperColor),
                BorderBrush = new SolidColorBrush(BorderColor),
                BorderThickness = new Thickness(1.2),
                Padding = new Thickness(22, 22, 22, 22),
                VerticalAlignment = VerticalAlignment.Center
            };
            var stack = new StackPanel();
            stack.Children.Add(new TextBlock
            {
                Text = "安装遇到了一个小问题",
                FontSize = 16.5,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(ErrColor),
                Margin = new Thickness(0, 0, 0, 8)
            });
            stack.Children.Add(new TextBlock
            {
                Text = message,
                FontSize = 13,
                Foreground = new SolidColorBrush(Ink2Color),
                TextWrapping = TextWrapping.Wrap,
                LineHeight = 20,
                Margin = new Thickness(0, 0, 0, 20)
            });
            var retryBtn = MakePillButton(_uninstallMode ? "返回卸载确认" : "返回重新选择路径", false);
            retryBtn.HorizontalAlignment = HorizontalAlignment.Left;
            retryBtn.Click += (s, e) => { if (_uninstallMode) ShowUninstallConfigView(); else ShowInstallConfigView(); };
            stack.Children.Add(retryBtn);
            card.Child = stack;
            outer.Children.Add(card);
            SetBodyContent(outer, true);
        }

        private async Task StartInstallationAsync()
        {
            string targetDir = (_pathBox.Text ?? "").Trim();
            bool createDesktop = _desktopShortcutCb.IsChecked == true;
            bool createStartMenu = _startMenuShortcutCb.IsChecked == true;

            try { targetDir = NormalizeInstallPath(targetDir); }
            catch (Exception ex)
            {
                MessageBox.Show(PathError(ex), "安装位置", MessageBoxButton.OK, MessageBoxImage.Information);
                return;
            }

            _isBusy = true;
            ShowProgressView("正在检查安装包载荷...");

            try
            {
                await Task.Run(() =>
                {
                    string selfExe = Process.GetCurrentProcess().MainModule.FileName;
                    long payloadOffset = -1;
                    long payloadLength = 0;
                    bool upgrading = false;

                    using (var fs = new FileStream(selfExe, FileMode.Open, FileAccess.Read, FileShare.Read))
                    {
                        if (fs.Length < 32)
                            throw new InvalidOperationException("安装包不完整，未找到程序数据。");

                        fs.Seek(-16, SeekOrigin.End);
                        byte[] trailer = new byte[16];
                        fs.Read(trailer, 0, 16);
                        string magic = Encoding.ASCII.GetString(trailer, 8, 8);
                        if (magic != SetupApp.MagicFooter)
                            throw new InvalidOperationException("当前文件是未打包载荷的安装器模板，请使用完整版 ShuQian-Setup 安装包。");

                        payloadOffset = BitConverter.ToInt64(trailer, 0);
                        payloadLength = fs.Length - 16 - payloadOffset;
                        if (payloadOffset <= 0 || payloadLength <= 0)
                            throw new InvalidOperationException("安装包载荷偏移量无效。");

                        var owned = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                        string manifest = System.IO.Path.Combine(targetDir, InstallManifest);
                        string registered = Registry.GetValue(@"HKEY_CURRENT_USER\" + RegistryPath,
                            "InstallLocation", "") as string;
                        upgrading = string.Equals(targetDir, registered, StringComparison.OrdinalIgnoreCase);
                        if (File.Exists(manifest))
                        {
                            owned.UnionWith(ReadManifest(PayloadPath(targetDir, InstallManifest)));
                        }
                        if (!upgrading && !File.Exists(manifest) && File.Exists(System.IO.Path.Combine(targetDir, "Uninstall.exe")))
                            throw new IOException("此目录已有其他卸载程序，请选择专用文件夹。");

                        // Gracefully ask any running ShuQian instance in targetDir to flush & exit before Kill fallback
                        SetProgress(6, "正在检查运行中的舒芊进程...");
                        CloseRunningShuQianProcesses(targetDir);

                        Directory.CreateDirectory(targetDir);
                        SetProgress(8, "正在解压「舒芊」核心程序...");

                        using (var sub = new SubReadStream(fs, payloadOffset, payloadLength))
                        using (var zip = new ZipArchive(sub, ZipArchiveMode.Read))
                        {
                            int total = Math.Max(1, zip.Entries.Count);
                            int done = 0;
                            // Validate every destination before extracting the first component.
                            foreach (var entry in zip.Entries)
                            {
                                string destination = PayloadPath(targetDir, entry.FullName);
                                // Classic .NET extraction also needs room for the containing directory.
                                if (System.IO.Path.GetDirectoryName(destination).Length >= 248 || destination.Length >= 260)
                                    throw new PathTooLongException();
                                if (!string.IsNullOrEmpty(entry.Name))
                                {
                                    if (!upgrading && File.Exists(destination) && !owned.Contains(entry.FullName))
                                        throw new IOException("安装文件与目录中已有的文件重名，请选择空文件夹。");
                                    owned.Add(entry.FullName);
                                }
                            }
                            File.WriteAllLines(manifest, new[] { ManifestHeader }.Concat(owned), Encoding.UTF8);
                            foreach (var entry in zip.Entries)
                            {
                                string destPath = PayloadPath(targetDir, entry.FullName);
                                if (string.IsNullOrEmpty(entry.Name))
                                {
                                    Directory.CreateDirectory(destPath);
                                }
                                else
                                {
                                    Directory.CreateDirectory(System.IO.Path.GetDirectoryName(destPath));
                                    entry.ExtractToFile(destPath, true);
                                }

                                done++;
                                if (done % 3 == 0 || done == total)
                                {
                                    double pct = 10 + (done * 76.0 / total);
                                    SetProgress(pct, string.Format("正在安装组件 ({0}/{1})...", done, total));
                                }
                            }
                        }

                        // Write standalone versioned multi-size DIB .ico file so Windows Desktop & Taskbar bypass stale icon cache immediately!
                        string versionedIconName = "app-icon-" + SetupApp.AppVersion + ".ico";
                        string versionedIconPath = System.IO.Path.Combine(targetDir, versionedIconName);
                        try
                        {
                            foreach (string oldIco in Directory.GetFiles(targetDir, "app-icon-*.ico"))
                            {
                                if (!string.Equals(oldIco, versionedIconPath, StringComparison.OrdinalIgnoreCase))
                                {
                                    try { File.Delete(oldIco); } catch { }
                                }
                            }
                            using (var icoStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("ShuQianAppIcon.ico"))
                            {
                                if (icoStream != null)
                                {
                                    using (var outIco = new FileStream(versionedIconPath, FileMode.Create, FileAccess.Write))
                                    {
                                        icoStream.CopyTo(outIco);
                                    }
                                    owned.Add(versionedIconName);
                                    File.WriteAllLines(manifest, new[] { ManifestHeader }.Concat(owned), Encoding.UTF8);
                                }
                            }
                        }
                        catch { }

                        // Write standalone lightweight Uninstall.exe (stub bytes only!)
                        SetProgress(89, "正在生成现代风格卸载程序...");
                        string uninstPath = System.IO.Path.Combine(targetDir, "Uninstall.exe");
                        fs.Seek(0, SeekOrigin.Begin);
                        using (var outStub = new FileStream(uninstPath, FileMode.Create, FileAccess.Write))
                        {
                            byte[] buf = new byte[65536];
                            long remaining = payloadOffset;
                            while (remaining > 0)
                            {
                                int toRead = (int)Math.Min(buf.Length, remaining);
                                int n = fs.Read(buf, 0, toRead);
                                if (n <= 0) break;
                                outStub.Write(buf, 0, n);
                                remaining -= n;
                            }
                        }
                    }

                    // Create Shortcuts (point IconLocation to fresh versioned .ico so Explorer & Taskbar never serve old cached icons!)
                    SetProgress(94, "正在创建快捷方式、刷新图标缓存与系统注册项...");
                    string mainExe = System.IO.Path.Combine(targetDir, SetupApp.ExeName);
                    string uninstExe = System.IO.Path.Combine(targetDir, "Uninstall.exe");
                    string iconFile = System.IO.Path.Combine(targetDir, "app-icon-" + SetupApp.AppVersion + ".ico");
                    string iconLoc = File.Exists(iconFile) ? (iconFile + ",0") : (mainExe + ",0");

                    if (createDesktop)
                    {
                        string desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                        string legacyDesktopLnk = System.IO.Path.Combine(desktopDir, "暖灯伴学.lnk");
                        if (upgrading && File.Exists(legacyDesktopLnk))
                        {
                            try { File.Delete(legacyDesktopLnk); } catch { }
                        }
                        string desktopLnk = System.IO.Path.Combine(desktopDir, SetupApp.ShortName + ".lnk");
                        if (File.Exists(desktopLnk)) { try { File.Delete(desktopLnk); } catch { } }
                        CreateShortcut(desktopLnk, mainExe, targetDir, "舒芊 · 简约治愈 AI 伴学软件", "", iconLoc);
                    }

                    if (createStartMenu)
                    {
                        string programsDir = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                        string legacyStartDir = System.IO.Path.Combine(programsDir, "暖灯伴学");
                        if (upgrading && Directory.Exists(legacyStartDir))
                        {
                            try { Directory.Delete(legacyStartDir, true); } catch { }
                        }
                        string startDir = System.IO.Path.Combine(programsDir, SetupApp.ShortName);
                        Directory.CreateDirectory(startDir);
                        string startMainLnk = System.IO.Path.Combine(startDir, SetupApp.ShortName + ".lnk");
                        if (File.Exists(startMainLnk)) { try { File.Delete(startMainLnk); } catch { } }
                        CreateShortcut(startMainLnk, mainExe, targetDir, "打开舒芊", "", iconLoc);
                        CreateShortcut(
                            System.IO.Path.Combine(startDir, "卸载舒芊.lnk"),
                            uninstExe, targetDir, "卸载舒芊", "--uninstall --target \"" + targetDir + "\"", iconLoc);
                    }

                    // Refresh any existing pinned Windows Taskbar shortcut for ShuQian / WarmLamp so Taskbar updates immediately
                    RefreshPinnedTaskbarShortcuts(mainExe, targetDir, iconLoc);

                    // Register Windows Add/Remove Programs under HKCU (no admin required!)
                    using (var key = Registry.CurrentUser.CreateSubKey(RegistryPath))
                    {
                        if (key != null)
                        {
                            key.SetValue("DisplayName", SetupApp.DisplayName);
                            key.SetValue("DisplayVersion", SetupApp.AppVersion);
                            key.SetValue("Publisher", "ShuQian Studio");
                            key.SetValue("InstallLocation", targetDir);
                            key.SetValue("DisplayIcon", File.Exists(iconFile) ? iconFile : mainExe);
                            key.SetValue("UninstallString", "\"" + uninstExe + "\" --uninstall --target \"" + targetDir + "\"");
                            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                        }
                    }

                    // Notify Windows Explorer shell to immediately reload Desktop & Taskbar icons
                    try { SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero); } catch { }

                    SetProgress(100, "全部准备就绪！");
                });

                _isBusy = false;
                ShowCompleteView(targetDir, false);
            }
            catch (Exception ex)
            {
                _isBusy = false;
                ShowErrorView(PathError(ex));
            }
        }

        private void ShowUninstallConfigView()
        {
            string resolvedDir = _uninstallTarget;
            if (string.IsNullOrWhiteSpace(resolvedDir))
            {
                resolvedDir = System.IO.Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName);
            }
            if (string.IsNullOrWhiteSpace(resolvedDir))
            {
                resolvedDir = GetDefaultInstallPath();
            }

            var panel = new DockPanel { LastChildFill = false };

            var headerBlock = new StackPanel { Margin = new Thickness(0, 0, 0, 18) };
            headerBlock.Children.Add(new TextBlock
            {
                Text = "安全卸载",
                FontSize = 17,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(InkColor)
            });
            headerBlock.Children.Add(new TextBlock
            {
                Text = "即将从以下位置安全移除舒芊与快捷方式",
                FontSize = 12.5,
                Foreground = new SolidColorBrush(Ink2Color),
                Margin = new Thickness(0, 4, 0, 0)
            });
            DockPanel.SetDock(headerBlock, Dock.Top);
            panel.Children.Add(headerBlock);

            var bodyCard = new Border
            {
                CornerRadius = new CornerRadius(14),
                Background = new SolidColorBrush(PaperColor),
                BorderBrush = new SolidColorBrush(BorderColor),
                BorderThickness = new Thickness(1.2),
                Padding = new Thickness(18, 16, 18, 16)
            };
            var uninstStack = new StackPanel();
            var dirBox = new Border
            {
                CornerRadius = new CornerRadius(10),
                Background = new SolidColorBrush(InputBgColor),
                BorderBrush = new SolidColorBrush(BorderColor),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(12, 9, 12, 9),
                Margin = new Thickness(0, 0, 0, 14),
                Child = new TextBlock
                {
                    Text = resolvedDir,
                    FontSize = 12.8,
                    Foreground = new SolidColorBrush(Ink2Color),
                    TextWrapping = TextWrapping.Wrap
                }
            };
            _keepUserDataCb = MakeCleanCheckBox("保留我的学习资料、思维模型与学习记忆（推荐）", true);
            var resolvedDataDirs = ResolveUserDataDirs(resolvedDir);
            var dataPathNotice = new TextBlock
            {
                Text = resolvedDataDirs.Count > 0
                    ? "若取消勾选，将一并清除以下学习数据目录（含离线语音包）：\n" + string.Join("\n", resolvedDataDirs)
                    : "勾选后仅清除程序文件与快捷方式，下次重装即可无缝继续。",
                FontSize = 11.5,
                Foreground = new SolidColorBrush(Ink3Color),
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 8, 0, 0)
            };
            _keepUserDataCb.Checked += (s, e) =>
            {
                dataPathNotice.Text = "勾选后仅清除程序文件与快捷方式，下次重装即可无缝继续。";
                dataPathNotice.Foreground = new SolidColorBrush(Ink3Color);
            };
            _keepUserDataCb.Unchecked += (s, e) =>
            {
                dataPathNotice.Text = resolvedDataDirs.Count > 0
                    ? "注意：取消勾选将删除以下学习数据目录（含离线语音包，不可恢复）：\n" + string.Join("\n", resolvedDataDirs)
                    : "注意：取消勾选将清理本地学习数据与配置目录。";
                dataPathNotice.Foreground = new SolidColorBrush(ErrColor);
            };
            dataPathNotice.Text = "勾选后仅清除程序文件与快捷方式，下次重装即可无缝继续。";
            uninstStack.Children.Add(dirBox);
            uninstStack.Children.Add(_keepUserDataCb);
            uninstStack.Children.Add(dataPathNotice);
            bodyCard.Child = uninstStack;

            DockPanel.SetDock(bodyCard, Dock.Top);
            panel.Children.Add(bodyCard);

            var btnRow = new Grid { VerticalAlignment = VerticalAlignment.Bottom };
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            var cancelBtn = MakePillButton("取消", false);
            cancelBtn.Click += (s, e) => Close();
            Grid.SetColumn(cancelBtn, 0);
            btnRow.Children.Add(cancelBtn);

            var uninstBtn = MakePillButton("确认安全卸载", true, 0, ErrColor);
            uninstBtn.Click += async (s, e) => await StartUninstallAsync(resolvedDir, _keepUserDataCb.IsChecked != true);
            Grid.SetColumn(uninstBtn, 2);
            btnRow.Children.Add(uninstBtn);

            DockPanel.SetDock(btnRow, Dock.Bottom);
            panel.Children.Add(btnRow);

            SetBodyContent(panel, false);
        }

        private static IEnumerable<string> ReadManifest(string path)
        {
            string[] lines = File.ReadAllLines(path);
            if (lines.Length == 0 || lines[0] != ManifestHeader)
                throw new InvalidDataException("安装清单无法识别，请检查安装目录。");
            return lines.Skip(1);
        }

        private static string PayloadPath(string root, string relative)
        {
            string path = System.IO.Path.GetFullPath(System.IO.Path.Combine(root, relative));
            if (System.IO.Path.IsPathRooted(relative) || !path.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("安装清单包含无效的文件路径。");
            for (string directory = path; directory != null; directory = System.IO.Path.GetDirectoryName(directory))
            {
                if ((Directory.Exists(directory) || File.Exists(directory)) &&
                    (File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("安装路径经过链接或重解析点，请选择普通文件夹。");
                if (string.Equals(directory, root, StringComparison.OrdinalIgnoreCase)) break;
            }
            return path;
        }

        private async Task StartUninstallAsync(string installDir, bool removeUserData)
        {
            _isBusy = true;
            ShowProgressView("正在安全清理程序文件...");
            try
            {
                await Task.Run(() =>
                {
                    installDir = NormalizeInstallPath(installDir);
                    string self = Process.GetCurrentProcess().MainModule.FileName;
                    string uninstaller = System.IO.Path.Combine(installDir, "Uninstall.exe");
                    if (!string.Equals(self, uninstaller, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("请在原安装目录中打开 Uninstall.exe。");
                    string manifest = PayloadPath(installDir, InstallManifest);
                    var installedFiles = ReadManifest(manifest).Select(name => PayloadPath(installDir, name)).ToArray();
                    SetProgress(20, "正在关闭运行中的舒芊...");
                    CloseRunningShuQianProcesses(installDir);

                    SetProgress(45, "正在安排清理安装目录...");
                    foreach (string file in installedFiles) { if (File.Exists(file)) File.Delete(file); }
                    foreach (string file in installedFiles)
                    {
                        string directory = System.IO.Path.GetDirectoryName(file);
                        while (!string.Equals(directory, installDir, StringComparison.OrdinalIgnoreCase) &&
                               Directory.Exists(directory) && !Directory.EnumerateFileSystemEntries(directory).Any())
                        {
                            Directory.Delete(directory);
                            directory = System.IO.Path.GetDirectoryName(directory);
                        }
                    }
                    SetProgress(80, "正在移除快捷方式与注册项...");
                    string registered = Registry.GetValue(@"HKEY_CURRENT_USER\" + RegistryPath, "InstallLocation", "") as string;
                    if (string.Equals(installDir, registered, StringComparison.OrdinalIgnoreCase))
                    {
                        string desktopLnk = System.IO.Path.Combine(
                            Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                            SetupApp.ShortName + ".lnk");
                        if (File.Exists(desktopLnk)) File.Delete(desktopLnk);

                        string startDir = System.IO.Path.Combine(
                            Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                            SetupApp.ShortName);
                        if (Directory.Exists(startDir))
                        {
                            string mainLnk = System.IO.Path.Combine(startDir, SetupApp.ShortName + ".lnk");
                            string unLnk = System.IO.Path.Combine(startDir, "卸载舒芊.lnk");
                            if (File.Exists(mainLnk)) File.Delete(mainLnk);
                            if (File.Exists(unLnk)) File.Delete(unLnk);
                            if (!Directory.EnumerateFileSystemEntries(startDir).Any()) Directory.Delete(startDir);
                        }

                        try
                        {
                            Registry.CurrentUser.DeleteSubKeyTree(RegistryPath, false);
                        }
                        catch { }
                    }

                    if (removeUserData)
                    {
                        foreach (string dataDir in ResolveUserDataDirs(installDir))
                        {
                            if (Directory.Exists(dataDir))
                            {
                                try { Directory.Delete(dataDir, true); } catch { }
                            }
                        }
                    }

                    // Only the running executable must wait for the window to close.
                    const string cleanupScript =
                        "Wait-Process -Id $env:WL_UNINSTALL_PID -ErrorAction SilentlyContinue; " +
                        "[IO.File]::Delete($env:WL_UNINSTALL_EXE); " +
                        "if (![IO.Directory]::GetFileSystemEntries($env:WL_UNINSTALL_DIR).Length) " +
                        "{ [IO.Directory]::Delete($env:WL_UNINSTALL_DIR) }";
                    var cleanup = new ProcessStartInfo
                    {
                        FileName = System.IO.Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                        Arguments = "-NoProfile -NonInteractive -EncodedCommand " + Convert.ToBase64String(Encoding.Unicode.GetBytes(cleanupScript)),
                        UseShellExecute = false,
                        WindowStyle = ProcessWindowStyle.Hidden,
                        CreateNoWindow = true
                    };
                    cleanup.EnvironmentVariables["WL_UNINSTALL_PID"] = Process.GetCurrentProcess().Id.ToString();
                    cleanup.EnvironmentVariables["WL_UNINSTALL_EXE"] = self;
                    cleanup.EnvironmentVariables["WL_UNINSTALL_DIR"] = installDir;
                    Process.Start(cleanup);
                    File.Delete(manifest);
                    SetProgress(100, "卸载已完成！");
                });

                _isBusy = false;
                ShowCompleteView(installDir, true);
            }
            catch (Exception ex)
            {
                _isBusy = false;
                ShowErrorView(PathError(ex));
            }
        }

        private static void CloseRunningShuQianProcesses(string targetDir)
        {
            foreach (var p in Process.GetProcessesByName("ShuQian").Concat(Process.GetProcessesByName("WarmLamp")))
            {
                using (p)
                {
                    try
                    {
                        string fn = p.MainModule.FileName;
                        if (string.Equals(fn, System.IO.Path.Combine(targetDir, SetupApp.ExeName), StringComparison.OrdinalIgnoreCase) ||
                            string.Equals(fn, System.IO.Path.Combine(targetDir, "WarmLamp.exe"), StringComparison.OrdinalIgnoreCase))
                        {
                            bool exited = false;
                            try
                            {
                                if (p.CloseMainWindow())
                                {
                                    exited = p.WaitForExit(3500);
                                }
                            }
                            catch { }
                            if (!exited && !p.HasExited)
                            {
                                p.Kill();
                                p.WaitForExit(3000);
                            }
                        }
                    }
                    catch { }
                }
            }
        }

        private static List<string> ResolveUserDataDirs(string installDir)
        {
            var found = new List<string>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Action<string> addIfExists = (p) =>
            {
                if (string.IsNullOrWhiteSpace(p)) return;
                try
                {
                    string full = System.IO.Path.GetFullPath(p);
                    if (seen.Add(full) && Directory.Exists(full))
                    {
                        found.Add(full);
                    }
                }
                catch { }
            };

            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string[] appDataDirs = new[]
            {
                System.IO.Path.Combine(appData, "warmlamp-study"),
                System.IO.Path.Combine(appData, "舒芊"),
            };

            // Read custom dataDir from data-dir.json BEFORE deleting %APPDATA% directories
            foreach (string ud in appDataDirs)
            {
                string cfgFile = System.IO.Path.Combine(ud, "data-dir.json");
                if (File.Exists(cfgFile))
                {
                    try
                    {
                        string raw = File.ReadAllText(cfgFile, Encoding.UTF8);
                        var m = Regex.Match(raw, "\"dataDir\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
                        if (m.Success)
                        {
                            string unescaped = Regex.Unescape(m.Groups[1].Value);
                            addIfExists(unescaped);
                        }
                    }
                    catch { }
                }
                addIfExists(ud);
            }

            // Also include default non-C ShuQianData location (install drive or D:\..Z:\ShuQianData)
            try
            {
                string sysDrive = (Environment.GetEnvironmentVariable("SystemDrive") ?? "C:").Substring(0, 2).ToUpperInvariant();
                string installRoot = System.IO.Path.GetPathRoot(installDir) ?? "";
                if (!string.IsNullOrEmpty(installRoot) && !installRoot.StartsWith(sysDrive, StringComparison.OrdinalIgnoreCase))
                {
                    addIfExists(System.IO.Path.Combine(installRoot, "ShuQianData"));
                }
                foreach (char drvLetter in "DEFGHIJKLMNOPQRSTUVWXYZ")
                {
                    string candidate = drvLetter + ":\\ShuQianData";
                    if (Directory.Exists(candidate))
                    {
                        addIfExists(candidate);
                        break;
                    }
                }
            }
            catch { }

            return found;
        }

        private static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string description, string args, string iconLocation)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            dynamic shell = Activator.CreateInstance(shellType);
            try
            {
                dynamic shortcut = shell.CreateShortcut(shortcutPath);
                shortcut.TargetPath = targetPath;
                shortcut.WorkingDirectory = workingDir;
                shortcut.Description = description;
                shortcut.IconLocation = string.IsNullOrEmpty(iconLocation) ? (targetPath + ",0") : iconLocation;
                if (!string.IsNullOrEmpty(args)) shortcut.Arguments = args;
                shortcut.Save();
            }
            finally
            {
                Marshal.FinalReleaseComObject(shell);
            }
        }

        private static void RefreshPinnedTaskbarShortcuts(string mainExe, string targetDir, string iconLocation)
        {
            try
            {
                string pinnedDir = System.IO.Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                    @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar");
                if (!Directory.Exists(pinnedDir)) return;

                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                if (shellType == null) return;
                dynamic shell = Activator.CreateInstance(shellType);
                try
                {
                    foreach (string lnk in Directory.GetFiles(pinnedDir, "*.lnk"))
                    {
                        try
                        {
                            dynamic sc = shell.CreateShortcut(lnk);
                            string tgt = (sc.TargetPath as string) ?? "";
                            string exeBase = System.IO.Path.GetFileName(tgt);
                            if (string.Equals(exeBase, "ShuQian.exe", StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(exeBase, "WarmLamp.exe", StringComparison.OrdinalIgnoreCase))
                            {
                                sc.TargetPath = mainExe;
                                sc.WorkingDirectory = targetDir;
                                sc.IconLocation = iconLocation;
                                sc.Save();
                            }
                        }
                        catch { }
                    }
                }
                finally
                {
                    Marshal.FinalReleaseComObject(shell);
                }
            }
            catch { }
        }
    }
}
