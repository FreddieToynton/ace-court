// Ad-hoc sign the macOS app so Apple Silicon Macs open it (instead of reporting it as "damaged").
const { execSync } = require('child_process');
const path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return;
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  execSync(`xattr -cr "${app}"`, { stdio: 'inherit' });
  execSync(`codesign --force --deep --sign - "${app}"`, { stdio: 'inherit' });
};
