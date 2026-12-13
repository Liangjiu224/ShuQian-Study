using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public class GenIcon
{
    private static readonly Color CreamBg = Color.FromArgb(255, 0xFE, 0xF8, 0xEA);

    public static void Main(string[] args)
    {
        if (args.Length < 1) return;
        string outIco = args[0];
        string outPng = args.Length > 1 ? args[1] : null;
        string outPublicPng = args.Length > 2 ? args[2] : null;
        string outAndroidRes = args.Length > 3 ? args[3] : null;
        string outDir = Path.GetDirectoryName(Path.GetFullPath(outIco));
        Directory.CreateDirectory(outDir);

        string sourceArt = Path.Combine(outDir, "icon-source.jpg");
        if (!File.Exists(sourceArt))
        {
            string altPng = Path.Combine(outDir, "icon-source.png");
            if (File.Exists(altPng)) sourceArt = altPng;
        }

        using (var master = File.Exists(sourceArt) ? BuildCrispMasterFromArtwork(sourceArt, 1024) : RenderFallbackMaster(1024))
        {
            if (!string.IsNullOrEmpty(outPng))
            {
                using (var squircle = ApplySquircleFrame(master, 256))
                {
                    squircle.Save(outPng, ImageFormat.Png);
                }
            }
            if (!string.IsNullOrEmpty(outPublicPng))
            {
                Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(outPublicPng)));
                using (var fullBleed = ProgressiveResize(master, 256, 0.2f))
                {
                    fullBleed.Save(outPublicPng, ImageFormat.Png);
                }
            }

            if (!string.IsNullOrEmpty(outAndroidRes))
            {
                ExportAndroidMipmaps(master, outAndroidRes);
            }

            int[] sizes = { 256, 64, 48, 32, 24, 16 };
            var frames = new List<byte[]>();
            foreach (int sz in sizes)
            {
                using (var frame = ApplySquircleFrame(master, sz))
                {
                    if (sz >= 256)
                    {
                        using (var ms = new MemoryStream())
                        {
                            frame.Save(ms, ImageFormat.Png);
                            frames.Add(ms.ToArray());
                        }
                    }
                    else
                    {
                        frames.Add(EncodeBmpDibFrame(frame));
                    }
                }
            }

            using (var fs = new FileStream(outIco, FileMode.Create, FileAccess.Write))
            using (var bw = new BinaryWriter(fs))
            {
                bw.Write((ushort)0);
                bw.Write((ushort)1);
                bw.Write((ushort)sizes.Length);

                uint offset = (uint)(6 + 16 * sizes.Length);
                for (int i = 0; i < sizes.Length; i++)
                {
                    int sz = sizes[i];
                    byte dim = sz >= 256 ? (byte)0 : (byte)sz;
                    bw.Write(dim);
                    bw.Write(dim);
                    bw.Write((byte)0);
                    bw.Write((byte)0);
                    bw.Write((ushort)1);
                    bw.Write((ushort)32);
                    bw.Write((uint)frames[i].Length);
                    bw.Write(offset);
                    offset += (uint)frames[i].Length;
                }
                for (int i = 0; i < frames.Count; i++)
                {
                    bw.Write(frames[i]);
                }
            }
        }
    }

    private static Bitmap BuildCrispMasterFromArtwork(string imagePath, int masterSize)
    {
        var canvas = new Bitmap(masterSize, masterSize, PixelFormat.Format32bppArgb);
        using (var src = new Bitmap(imagePath))
        using (var g = Graphics.FromImage(canvas))
        {
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.Clear(CreamBg);

            // Crop cleanly inside the cream squircle (trimming outer white margin ~7.5% + balancing subject vertically)
            int minDim = Math.Min(src.Width, src.Height);
            int cropDim = (int)Math.Round(minDim * 0.795);
            int cropX = (src.Width - cropDim) / 2;
            int cropY = (int)Math.Round((src.Height - cropDim) / 2.0 - minDim * 0.014);
            if (cropY < 0) cropY = 0;
            if (cropY + cropDim > src.Height) cropY = src.Height - cropDim;

            g.DrawImage(
                src,
                new RectangleF(0, 0, masterSize, masterSize),
                new RectangleF(cropX, cropY, cropDim, cropDim),
                GraphicsUnit.Pixel);
        }

        // Denoise cream background JPEG compression artifacts & subtly enrich warm gold line clarity
        CleanCreamAndEnhanceGold(canvas);
        // Apply crisp 3x3 unsharp mask on 1024px master so edges hold razor sharp at every scale
        ApplyUnsharpMask(canvas, 0.55f);
        return canvas;
    }

    private static void CleanCreamAndEnhanceGold(Bitmap bmp)
    {
        int w = bmp.Width;
        int h = bmp.Height;
        var rect = new Rectangle(0, 0, w, h);
        BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        try
        {
            int stride = data.Stride;
            int totalBytes = stride * h;
            byte[] buf = new byte[totalBytes];
            Marshal.Copy(data.Scan0, buf, 0, totalBytes);

            for (int y = 0; y < h; y++)
            {
                int row = y * stride;
                for (int x = 0; x < w; x++)
                {
                    int idx = row + x * 4;
                    int b = buf[idx];
                    int g = buf[idx + 1];
                    int r = buf[idx + 2];

                    // Distance from pristine warm cream #FEF8EA (254, 248, 234) or neutral white corner background
                    int dr = r - 254;
                    int dg = g - 248;
                    int db = b - 234;
                    double dist = Math.Sqrt(dr * dr + dg * dg + db * db);
                    bool isCornerWhite = r >= 244 && g >= 242 && b >= 232 && (r - b) <= 22;

                    if (dist < 14.0 || isCornerWhite)
                    {
                        buf[idx] = 0xEA;
                        buf[idx + 1] = 0xF8;
                        buf[idx + 2] = 0xFE;
                        buf[idx + 3] = 255;
                    }
                    else
                    {
                        // Mild gold clarity & contrast lift (~8%) without clipping anti-aliased edge gradients
                        double lum = 0.299 * r + 0.587 * g + 0.114 * b;
                        int nr = ClampByte((int)Math.Round(r - (245 - lum) * 0.06 + (r - b) * 0.04));
                        int ng = ClampByte((int)Math.Round(g - (245 - lum) * 0.08));
                        int nb = ClampByte((int)Math.Round(b - (245 - lum) * 0.14));
                        buf[idx] = (byte)nb;
                        buf[idx + 1] = (byte)ng;
                        buf[idx + 2] = (byte)nr;
                        buf[idx + 3] = 255;
                    }
                }
            }

            Marshal.Copy(buf, 0, data.Scan0, totalBytes);
        }
        finally
        {
            bmp.UnlockBits(data);
        }
    }

    private static void ApplyUnsharpMask(Bitmap bmp, float amount)
    {
        if (amount <= 0.01f) return;
        int w = bmp.Width;
        int h = bmp.Height;
        var rect = new Rectangle(0, 0, w, h);
        BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        try
        {
            int stride = data.Stride;
            int totalBytes = stride * h;
            byte[] src = new byte[totalBytes];
            byte[] dst = new byte[totalBytes];
            Marshal.Copy(data.Scan0, src, 0, totalBytes);
            Buffer.BlockCopy(src, 0, dst, 0, totalBytes);

            for (int y = 1; y < h - 1; y++)
            {
                int rPrev = (y - 1) * stride;
                int rCurr = y * stride;
                int rNext = (y + 1) * stride;
                for (int x = 1; x < w - 1; x++)
                {
                    int xOff = x * 4;
                    int lOff = xOff - 4;
                    int rOff = xOff + 4;
                    int c = rCurr + xOff;
                    for (int ch = 0; ch < 3; ch++)
                    {
                        int blur = (
                            src[rPrev + lOff + ch] + 2 * src[rPrev + xOff + ch] + src[rPrev + rOff + ch] +
                            2 * src[rCurr + lOff + ch] + 4 * src[rCurr + xOff + ch] + 2 * src[rCurr + rOff + ch] +
                            src[rNext + lOff + ch] + 2 * src[rNext + xOff + ch] + src[rNext + rOff + ch]
                        ) >> 4;
                        int orig = src[c + ch];
                        int sharpened = (int)Math.Round(orig + amount * (orig - blur));
                        dst[c + ch] = (byte)ClampByte(sharpened);
                    }
                    dst[c + 3] = src[c + 3];
                }
            }

            Marshal.Copy(dst, 0, data.Scan0, totalBytes);
        }
        finally
        {
            bmp.UnlockBits(data);
        }
    }

    private static void ExportAndroidMipmaps(Bitmap master, string resDir)
    {
        var specs = new[]
        {
            new { Folder = "mipmap-mdpi", Launcher = 48, Foreground = 108 },
            new { Folder = "mipmap-hdpi", Launcher = 72, Foreground = 162 },
            new { Folder = "mipmap-xhdpi", Launcher = 96, Foreground = 216 },
            new { Folder = "mipmap-xxhdpi", Launcher = 144, Foreground = 324 },
            new { Folder = "mipmap-xxxhdpi", Launcher = 192, Foreground = 432 },
        };

        foreach (var spec in specs)
        {
            string dir = Path.Combine(resDir, spec.Folder);
            Directory.CreateDirectory(dir);

            using (var sq = ApplySquircleFrame(master, spec.Launcher))
            {
                sq.Save(Path.Combine(dir, "ic_launcher.png"), ImageFormat.Png);
            }
            using (var rd = ApplyCircleFrame(master, spec.Launcher))
            {
                rd.Save(Path.Combine(dir, "ic_launcher_round.png"), ImageFormat.Png);
            }
            using (var fg = ApplyAdaptiveForeground(master, spec.Foreground))
            {
                fg.Save(Path.Combine(dir, "ic_launcher_foreground.png"), ImageFormat.Png);
            }
        }
    }

    private static Bitmap ApplyCircleFrame(Bitmap master, int targetSize)
    {
        using (var resized = ProgressiveResize(master, targetSize, targetSize >= 32 ? 0.35f : 0.2f))
        {
            var dst = new Bitmap(targetSize, targetSize, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(dst))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.CompositingQuality = CompositingQuality.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);

                float pad = targetSize * 0.03125f;
                float side = targetSize - pad * 2f;
                var rect = new RectangleF(pad, pad, side, side);

                using (var clipPath = new GraphicsPath())
                {
                    clipPath.AddEllipse(rect);
                    var state = g.Save();
                    g.SetClip(clipPath);
                    g.DrawImage(resized, rect, new RectangleF(0, 0, targetSize, targetSize), GraphicsUnit.Pixel);
                    g.Restore(state);

                    float borderWidth = Math.Max(1.0f, targetSize * 0.012f);
                    using (var borderPen = new Pen(Color.FromArgb(135, 0xCE, 0xAC, 0x76), borderWidth))
                    {
                        g.DrawPath(borderPen, clipPath);
                    }
                }
            }
            return dst;
        }
    }

    private static Bitmap ApplyAdaptiveForeground(Bitmap master, int fgSize)
    {
        int contentSize = Math.Max(32, (int)Math.Round(fgSize * 0.68));
        using (var scaled = ProgressiveResize(master, contentSize, 0.3f))
        {
            var dst = new Bitmap(fgSize, fgSize, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(dst))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.CompositingQuality = CompositingQuality.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(CreamBg);

                int offset = (fgSize - contentSize) / 2;
                g.DrawImage(scaled, new Rectangle(offset, offset, contentSize, contentSize), new Rectangle(0, 0, contentSize, contentSize), GraphicsUnit.Pixel);
            }
            return dst;
        }
    }

    private static Bitmap ApplySquircleFrame(Bitmap master, int targetSize)
    {
        float postSharpen = targetSize <= 32 ? 0.38f : (targetSize <= 64 ? 0.25f : 0.16f);
        using (var resized = ProgressiveResize(master, targetSize, postSharpen))
        {
            var dst = new Bitmap(targetSize, targetSize, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(dst))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.CompositingQuality = CompositingQuality.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);

                float pad = targetSize * 0.03125f;
                float side = targetSize - pad * 2f;
                float radius = side * 0.22f;
                var rect = new RectangleF(pad, pad, side, side);

                using (var clipPath = RoundedRect(rect, radius))
                {
                    var state = g.Save();
                    g.SetClip(clipPath);
                    g.DrawImage(resized, rect, new RectangleF(0, 0, targetSize, targetSize), GraphicsUnit.Pixel);
                    g.Restore(state);

                    // Ultra-delicate warm champagne hairline so squircle stands cleanly on both dark & light taskbars
                    float borderWidth = Math.Max(1.0f, targetSize * 0.012f);
                    using (var borderPen = new Pen(Color.FromArgb(135, 0xCE, 0xAC, 0x76), borderWidth))
                    {
                        g.DrawPath(borderPen, clipPath);
                    }
                }
            }
            return dst;
        }
    }

    private static Bitmap ProgressiveResize(Bitmap src, int targetSize, float sharpenAmount)
    {
        Bitmap current = ResizeStep(src, src.Width);
        try
        {
            while (current.Width / 2 >= targetSize && current.Width > targetSize * 2)
            {
                int nextDim = current.Width / 2;
                var next = ResizeStep(current, nextDim);
                current.Dispose();
                current = next;
            }
            var finalBmp = ResizeStep(current, targetSize);
            if (sharpenAmount > 0.01f && targetSize >= 16)
            {
                ApplyUnsharpMask(finalBmp, sharpenAmount);
            }
            return finalBmp;
        }
        finally
        {
            if (current != null) current.Dispose();
        }
    }

    private static Bitmap ResizeStep(Bitmap src, int size)
    {
        var dst = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(dst))
        using (var ia = new ImageAttributes())
        {
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.Clear(CreamBg);
            ia.SetWrapMode(WrapMode.TileFlipXY);
            g.DrawImage(
                src,
                new Rectangle(0, 0, size, size),
                0,
                0,
                src.Width,
                src.Height,
                GraphicsUnit.Pixel,
                ia);
        }
        return dst;
    }

    private static Bitmap RenderFallbackMaster(int size)
    {
        var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(bmp))
        {
            g.Clear(CreamBg);
        }
        return bmp;
    }

    private static int ClampByte(int val)
    {
        if (val < 0) return 0;
        if (val > 255) return 255;
        return val;
    }

    private static byte[] EncodeBmpDibFrame(Bitmap bmp)
    {
        int w = bmp.Width;
        int h = bmp.Height;
        int andStride = ((w + 31) / 32) * 4;
        int xorSize = w * h * 4;
        int andSize = andStride * h;

        using (var ms = new MemoryStream(40 + xorSize + andSize))
        using (var bw = new BinaryWriter(ms))
        {
            bw.Write((uint)40);
            bw.Write((int)w);
            bw.Write((int)(h * 2));
            bw.Write((ushort)1);
            bw.Write((ushort)32);
            bw.Write((uint)0);
            bw.Write((uint)(xorSize + andSize));
            bw.Write((int)0);
            bw.Write((int)0);
            bw.Write((uint)0);
            bw.Write((uint)0);

            for (int y = h - 1; y >= 0; y--)
            {
                for (int x = 0; x < w; x++)
                {
                    Color c = bmp.GetPixel(x, y);
                    bw.Write(c.B);
                    bw.Write(c.G);
                    bw.Write(c.R);
                    bw.Write(c.A);
                }
            }

            byte[] rowBuf = new byte[andStride];
            for (int y = h - 1; y >= 0; y--)
            {
                Array.Clear(rowBuf, 0, andStride);
                for (int x = 0; x < w; x++)
                {
                    if (bmp.GetPixel(x, y).A == 0)
                    {
                        rowBuf[x >> 3] |= (byte)(0x80 >> (x & 7));
                    }
                }
                bw.Write(rowBuf);
            }

            return ms.ToArray();
        }
    }

    private static GraphicsPath RoundedRect(RectangleF bounds, float radius)
    {
        float d = radius * 2;
        var path = new GraphicsPath();
        path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
        path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
        path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
        path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }
}
