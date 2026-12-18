Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$build = Join-Path $project 'build'
$assets = Join-Path $project 'assets'
New-Item -ItemType Directory -Force -Path $build, $assets | Out-Null

function New-PulseIcon([int]$size, [string]$outPath) {
    $bmp = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)

    $s = $size / 512.0
    $pad = 30 * $s
    $inner = $size - (2 * $pad)
    $rect = [System.Drawing.RectangleF]::new($pad, $pad, $inner, $inner)
    $radius = 112 * $s
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $d = $radius * 2
    $path.AddArc($rect.X, $rect.Y, $d, $d, 180, 90)
    $path.AddArc(($rect.Right - $d), $rect.Y, $d, $d, 270, 90)
    $path.AddArc(($rect.Right - $d), ($rect.Bottom - $d), $d, $d, 0, 90)
    $path.AddArc($rect.X, ($rect.Bottom - $d), $d, $d, 90, 90)
    $path.CloseFigure()

    # Deep navy body with a subtle diagonal gradient.
    $bgBrush = [System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, [System.Drawing.Color]::FromArgb(255, 10, 16, 30), [System.Drawing.Color]::FromArgb(255, 20, 29, 54), 55.0)
    $g.FillPath($bgBrush, $path)

    # Inner rim highlight.
    $rimPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(52, 120, 220, 255), [float](3.0 * $s))
    $g.DrawPath($rimPen, $path)

    # Soft corner glows clipped to the tile.
    $oldClip = $g.Clip
    $g.SetClip($path)
    $glow1 = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(46, 34, 211, 238))
    $g.FillEllipse($glow1, ($size * 0.05), ($size * 0.08), ($size * 0.55), ($size * 0.55))
    $glow2 = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(40, 167, 139, 250))
    $g.FillEllipse($glow2, ($size * 0.42), ($size * 0.40), ($size * 0.60), ($size * 0.55))
    $glow1.Dispose()
    $glow2.Dispose()
    $g.Clip = $oldClip

    # Pulse waveform points on a normalized 512 canvas.
    $rawPoints = @(
        @(86, 272), @(168, 272), @(210, 178), @(258, 352), @(304, 208), @(340, 272), @(428, 272)
    )
    $points = [System.Collections.Generic.List[System.Drawing.PointF]]::new()
    foreach ($p in $rawPoints) {
        $points.Add([System.Drawing.PointF]::new([float]($p[0] * $s), [float]($p[1] * $s)))
    }
    $pointArray = $points.ToArray()

    # Outer neon glow layers.
    foreach ($layer in @(@(64, 16, 34, 211, 238), @(44, 30, 34, 211, 238), @(26, 70, 34, 211, 238))) {
        $pen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb($layer[1], $layer[2], $layer[3], $layer[4]), [float]($layer[0] * $s))
        $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
        $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
        $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
        $g.DrawLines($pen, $pointArray)
        $pen.Dispose()
    }

    # Core gradient stroke.
    $strokeRect = [System.Drawing.RectangleF]::new($rect.X, $rect.Y, $rect.Width, $rect.Height)
    $strokeBrush = [System.Drawing.Drawing2D.LinearGradientBrush]::new($strokeRect, [System.Drawing.Color]::FromArgb(255, 103, 232, 249), [System.Drawing.Color]::FromArgb(255, 192, 150, 255), 20.0)
    $corePen = [System.Drawing.Pen]::new($strokeBrush, [float](27.0 * $s))
    $corePen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $corePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $corePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawLines($corePen, $pointArray)

    # Bright node at the end of the pulse.
    $nodeGlow = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(100, 103, 232, 249))
    $g.FillEllipse($nodeGlow, [float]((428 - 30) * $s), [float]((272 - 30) * $s), [float](60 * $s), [float](60 * $s))
    $node = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 240, 253, 255))
    $g.FillEllipse($node, [float]((428 - 12) * $s), [float]((272 - 12) * $s), [float](24 * $s), [float](24 * $s))

    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $corePen.Dispose()
    $strokeBrush.Dispose()
    $node.Dispose()
    $nodeGlow.Dispose()
    $bgBrush.Dispose()
    $rimPen.Dispose()
    $path.Dispose()
    $g.Dispose()
    $bmp.Dispose()
}

New-PulseIcon 512 (Join-Path $build 'icon.png')
New-PulseIcon 512 (Join-Path $assets 'icon.png')
New-PulseIcon 64 (Join-Path $assets 'tray.png')
Write-Output 'icons generated'
