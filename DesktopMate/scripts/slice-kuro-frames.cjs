const { execFileSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const source = path.join(root, "src", "assets", "character", "_source", "kuro.png");
const outputDir = path.join(root, "src", "assets", "character");

const frames = [
  ["idle_1.png", 1],
  ["walk_1.png", 9],
  ["walk_2.png", 10],
  ["walk_3.png", 11],
  ["walk_4.png", 12],
  ["sit_1.png", 17],
  ["fall_1.png", 41],
  [path.join("_source", "land_1.png"), 42],
  [path.join("_source", "recover_1.png"), 43],
  ["drag_1.png", 49],
  ["cling_wall_1.png", 65],
  ["crawl_wall_1.png", 66],
  ["crawl_wall_2.png", 67],
  ["crawl_wall_3.png", 68],
  ["crawl_wall_4.png", 69],
  ["crawl_wall_5.png", 70],
  ["crawl_wall_6.png", 71],
  [path.join("_source", "crawl_wall_7.png"), 72],
];

const frameLiteral = frames
  .map(([name, index]) => `@{ Name = '${name}'; Index = ${index} }`)
  .join(",\n  ");

const script = `
Add-Type -AssemblyName System.Drawing
$source = '${source.replaceAll("'", "''")}'
$outputDir = '${outputDir.replaceAll("'", "''")}'
[System.IO.Directory]::CreateDirectory((Join-Path $outputDir '_source')) | Out-Null
$cellWidth = 128
$cellHeight = 128
$cols = 8
$frames = @(
  ${frameLiteral}
)
$sheet = [System.Drawing.Bitmap]::FromFile($source)
foreach ($frame in $frames) {
  $index = [int]$frame.Index
  $zero = $index - 1
  $col = $zero % $cols
  $row = [Math]::Floor($zero / $cols)
  $srcRect = New-Object System.Drawing.Rectangle ($col * $cellWidth), ($row * $cellHeight), $cellWidth, $cellHeight
  $crop = New-Object System.Drawing.Bitmap $cellWidth, $cellHeight, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($crop)
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $graphics.DrawImage($sheet, 0, 0, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  $graphics.Dispose()
  $crop.Save((Join-Path $outputDir $frame.Name), [System.Drawing.Imaging.ImageFormat]::Png)
  $crop.Dispose()
}
$sheet.Dispose()
`;

execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], {
  stdio: "inherit",
});

console.log(`Sliced ${frames.length} kuro frames into ${outputDir}`);
