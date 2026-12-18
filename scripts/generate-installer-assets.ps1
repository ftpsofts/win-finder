# Generates 24-bit RGB BMP installer images for Tauri v2 NSIS (.exe) and WiX (.msi)
# using docs/assets/winfinder-banner.gif and apps/winfinder-core/src-tauri/icons/128x128.png.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$gifPath = Join-Path $repoRoot 'docs\assets\winfinder-banner.gif'
$iconPath = Join-Path $repoRoot 'apps\winfinder-core\src-tauri\icons\128x128.png'
$outDir = Join-Path $repoRoot 'apps\winfinder-core\src-tauri\icons'

# Load source banner (middle frame) and crisp brand icon
$gif = [System.Drawing.Image]::FromFile($gifPath)
$frameDim = New-Object System.Drawing.Imaging.FrameDimension($gif.FrameDimensionsList[0])
$midFrame = [int][Math]::Floor($gif.GetFrameCount($frameDim) / 2)
[void]$gif.SelectActiveFrame($frameDim, $midFrame)

$bannerBmp = New-Object System.Drawing.Bitmap($gif.Width, $gif.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$gBanner = [System.Drawing.Graphics]::FromImage($bannerBmp)
$gBanner.DrawImage($gif, 0, 0, $gif.Width, $gif.Height)
$gBanner.Dispose()
$gif.Dispose()

$icon = [System.Drawing.Image]::FromFile($iconPath)

function New-24BitBitmap([int]$w, [int]$h) {
    return New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
}

function Set-HighQuality([System.Drawing.Graphics]$g) {
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
}

function Draw-RoundedIcon([System.Drawing.Graphics]$g, [System.Drawing.Image]$img, [int]$x, [int]$y, [int]$size, [int]$radius) {
    $d = $radius * 2
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $gp.AddArc($x, $y, $d, $d, 180, 90)
    $gp.AddArc(($x + $size - $d), $y, $d, $d, 270, 90)
    $gp.AddArc(($x + $size - $d), ($y + $size - $d), $d, $d, 0, 90)
    $gp.AddArc($x, ($y + $size - $d), $d, $d, 90, 90)
    $gp.CloseFigure()
    $state = $g.Save()
    $g.SetClip($gp)
    $g.DrawImage($img, $x, $y, $size, $size)
    $g.Restore($state)
    $gp.Dispose()
}

function Draw-AuroraSidebar([System.Drawing.Graphics]$g, [int]$w, [int]$h) {
    Set-HighQuality $g

    # Base deep aurora navy background matching docs/assets/winfinder-banner.gif
    $baseGrad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.Point(0, 0)),
        (New-Object System.Drawing.Point($w, $h)),
        [System.Drawing.Color]::FromArgb(255, 6, 10, 22),
        [System.Drawing.Color]::FromArgb(255, 9, 20, 42)
    )
    $dstRect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
    $g.FillRectangle($baseGrad, $dstRect)
    $baseGrad.Dispose()

    # Soft cyan/blue aurora glow blobs matching the featured banner mood
    $glow1 = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(46, 14, 165, 233))
    $g.FillEllipse($glow1, -40, 20, 200, 170)
    $glow1.Dispose()
    $glow2 = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(40, 99, 102, 241))
    $g.FillEllipse($glow2, 25, 165, 210, 180)
    $glow2.Dispose()

    # Subtle preview strip cropped strictly from the UI window area (no left-side text)
    $srcRect = New-Object System.Drawing.Rectangle(320, 75, 270, 220)
    $uiDst = New-Object System.Drawing.Rectangle(14, 214, ($w - 28), 54)
    $g.DrawImage($bannerBmp, $uiDst, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $uiScrim = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(115, 7, 12, 26))
    $g.FillRectangle($uiScrim, $uiDst)
    $uiScrim.Dispose()
    $framePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(95, 148, 197, 255), 1)
    $g.DrawRectangle($framePen, $uiDst)
    $framePen.Dispose()

    # Soft bottom glow fade behind footer text
    $scrim = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.Point(0, 0)),
        (New-Object System.Drawing.Point(0, $h)),
        [System.Drawing.Color]::FromArgb(30, 5, 10, 22),
        [System.Drawing.Color]::FromArgb(120, 5, 10, 22)
    )
    $g.FillRectangle($scrim, $dstRect)
    $scrim.Dispose()

    # Soft halo behind the brand icon
    $haloBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(45, 56, 189, 248))
    $g.FillEllipse($haloBrush, [int](($w - 114) / 2), 28, 114, 114)
    $haloBrush.Dispose()

    # Crisp rounded brand icon (clips out the opaque white corners of 128x128.png)
    $iconSize = 82
    $iconX = [int](($w - $iconSize) / 2)
    $iconY = 44
    Draw-RoundedIcon $g $icon $iconX $iconY $iconSize 20

    # Title & publisher typography
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center

    $titleFont = New-Object System.Drawing.Font('Segoe UI', 17, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 248, 250, 252))
    $rectTitle = New-Object System.Drawing.RectangleF(8, 140, ($w - 16), 28)
    $g.DrawString('WinFinder', $titleFont, $whiteBrush, $rectTitle, $sf)

    $subFont = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $mutedBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(225, 203, 213, 225))
    $rectSub = New-Object System.Drawing.RectangleF(10, 168, ($w - 20), 34)
    $g.DrawString("Liquid Glass File Manager`nfor Windows", $subFont, $mutedBrush, $rectSub, $sf)

    # Subtle bottom footer cleanly below the preview card
    $footerBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(215, 148, 163, 184))
    $footerFont = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $rectFooter = New-Object System.Drawing.RectangleF(8, ($h - 36), ($w - 16), 28)
    $g.DrawString("Fintech Point`nSoftware Solutions", $footerFont, $footerBrush, $rectFooter, $sf)

    # Subtle right-edge accent hairline
    $edgePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(110, 56, 189, 248), 1)
    $g.DrawLine($edgePen, ($w - 1), 0, ($w - 1), $h)
    $edgePen.Dispose()

    $titleFont.Dispose(); $subFont.Dispose(); $footerFont.Dispose()
    $whiteBrush.Dispose(); $mutedBrush.Dispose(); $footerBrush.Dispose()
    $sf.Dispose()
}

# 1. NSIS Sidebar (164x314, 24-bit BMP)
$nsisSide = New-24BitBitmap 164 314
$g = [System.Drawing.Graphics]::FromImage($nsisSide)
Draw-AuroraSidebar $g 164 314
$g.Dispose()
$nsisSide.Save((Join-Path $outDir 'nsis-sidebar.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$nsisSide.Dispose()

# 2. NSIS Header (150x57, 24-bit BMP) — pure white surface, crisp brand icon on the right
$nsisHead = New-24BitBitmap 150 57
$g = [System.Drawing.Graphics]::FromImage($nsisHead)
Set-HighQuality $g
$g.Clear([System.Drawing.Color]::White)
$linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(226, 232, 240), 1)
$g.DrawLine($linePen, 0, 56, 150, 56)
$g.DrawImage($icon, 102, 10, 36, 36)
$linePen.Dispose()
$g.Dispose()
$nsisHead.Save((Join-Path $outDir 'nsis-header.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$nsisHead.Dispose()

# 3. WiX Banner (493x58, 24-bit BMP) — white surface, title space on left, brand icon on right
$wixBanner = New-24BitBitmap 493 58
$g = [System.Drawing.Graphics]::FromImage($wixBanner)
Set-HighQuality $g
$g.Clear([System.Drawing.Color]::White)
$accentGrad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Point(0, 56)),
    (New-Object System.Drawing.Point(493, 56)),
    [System.Drawing.Color]::FromArgb(14, 165, 233),
    [System.Drawing.Color]::FromArgb(37, 99, 235)
)
$g.FillRectangle($accentGrad, 0, 56, 493, 2)
$g.DrawImage($icon, 441, 9, 40, 40)
$accentGrad.Dispose()
$g.Dispose()
$wixBanner.Save((Join-Path $outDir 'wix-banner.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$wixBanner.Dispose()

# 4. WiX Dialog (493x312, 24-bit BMP) — left aurora panel (164x312), clean white text panel on right
$wixDialog = New-24BitBitmap 493 312
$g = [System.Drawing.Graphics]::FromImage($wixDialog)
Set-HighQuality $g
$g.Clear([System.Drawing.Color]::White)
$leftClip = $g.Save()
$g.SetClip((New-Object System.Drawing.Rectangle(0, 0, 164, 312)))
Draw-AuroraSidebar $g 164 312
$g.Restore($leftClip)
$g.Dispose()
$wixDialog.Save((Join-Path $outDir 'wix-dialog.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$wixDialog.Dispose()

$icon.Dispose()
$bannerBmp.Dispose()

Write-Host 'Generated installer BMP assets:'
Get-ChildItem $outDir -Filter '*.bmp' | Select-Object Name, Length
