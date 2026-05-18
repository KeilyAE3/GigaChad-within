const { execFileSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const source = path.join(root, "src", "assets", "character", "_source", "kuro.png");
const output = path.join(root, "src", "assets", "character", "_source", "kuro_preview_grid.png");

const script = `
Add-Type -AssemblyName System.Drawing
$source = '${source.replaceAll("'", "''")}'
$output = '${output.replaceAll("'", "''")}'
$cellWidth = 128
$cellHeight = 128
$image = [System.Drawing.Bitmap]::FromFile($source)
$preview = New-Object System.Drawing.Bitmap $image.Width, $image.Height, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [System.Drawing.Graphics]::FromImage($preview)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.DrawImage($image, 0, 0, $image.Width, $image.Height)
$gridPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(220, 0, 255, 230)), 2
$shadowBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(210, 0, 0, 0))
$labelBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 255, 255))
$labelFont = New-Object System.Drawing.Font "Arial", 22, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$smallFont = New-Object System.Drawing.Font "Arial", 12, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$cols = [int]($image.Width / $cellWidth)
$rows = [int]($image.Height / $cellHeight)
$index = 1
for ($row = 0; $row -lt $rows; $row++) {
  for ($col = 0; $col -lt $cols; $col++) {
    $x = $col * $cellWidth
    $y = $row * $cellHeight
    $graphics.DrawRectangle($gridPen, $x, $y, $cellWidth, $cellHeight)
    $graphics.FillRectangle($shadowBrush, $x + 4, $y + 4, 58, 38)
    $graphics.DrawString([string]$index, $labelFont, $labelBrush, $x + 8, $y + 4)
    $graphics.DrawString(("r{0}c{1}" -f ($row + 1), ($col + 1)), $smallFont, $labelBrush, $x + 8, $y + 30)
    $index++
  }
}
$preview.Save($output, [System.Drawing.Imaging.ImageFormat]::Png)
$labelFont.Dispose()
$smallFont.Dispose()
$labelBrush.Dispose()
$shadowBrush.Dispose()
$gridPen.Dispose()
$graphics.Dispose()
$preview.Dispose()
$image.Dispose()
`;

execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], {
  stdio: "inherit",
});

console.log(`Created ${output}`);
