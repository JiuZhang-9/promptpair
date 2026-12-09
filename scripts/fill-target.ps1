Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$dir = Join-Path $PSScriptRoot '..\build\shots-020'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$out = Join-Path $dir 'fill-target.txt'
Set-Content -Path $out -Value '' -Encoding UTF8

$form = New-Object System.Windows.Forms.Form
$form.Text = 'PromptPairFillTarget'
$form.Width = 560
$form.Height = 200
$form.StartPosition = 'CenterScreen'
$form.TopMost = $true

$tb = New-Object System.Windows.Forms.TextBox
$tb.Multiline = $true
$tb.Dock = 'Fill'
$tb.Font = New-Object System.Drawing.Font -ArgumentList 'Consolas', 11
$form.Controls.Add($tb)

$save = {
  try { Set-Content -Path $out -Value $tb.Text -Encoding UTF8 } catch { }
}
$tb.add_TextChanged($save)

$form.Add_Shown({
  $form.Activate()
  $tb.Focus()
})

[void]$form.ShowDialog()
